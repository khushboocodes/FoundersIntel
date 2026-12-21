import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";
import { AppError } from "../../plugins/errorHandler.js";
import { emitOrgEvent } from "../../plugins/socket.js";
import { recordAuditEvent } from "../../lib/audit.js";

function computeOkrProgress(keyResults: Array<{ currentValue: number; targetValue: number }>): number {
  if (keyResults.length === 0) return 0;
  const ratios = keyResults.map((kr) => {
    if (kr.targetValue <= 0) return 0;
    return Math.min(1, Math.max(0, kr.currentValue / kr.targetValue));
  });
  const avg = ratios.reduce((acc, r) => acc + r, 0) / ratios.length;
  return Math.round(avg * 100);
}

function deriveOkrStatus(progressPercent: number, currentStatus?: string): string {
  if (currentStatus === "completed" || progressPercent >= 100) return "completed";
  if (progressPercent >= 70) return "on_track";
  if (progressPercent >= 40) return "at_risk";
  return "behind";
}

function computeHealthSummary(params: {
  runwayMonths: number;
  avgOkrProgress: number;
  taskCompletionRate: number;
  validationScore: number;
  hasUpcomingBoard: boolean;
  decisionCount: number;
}) {
  const runwayScore =
    params.runwayMonths >= 18
      ? 100
      : params.runwayMonths >= 12
        ? 85
        : params.runwayMonths >= 6
          ? 60
          : params.runwayMonths > 0
            ? 30
            : 50;
  const governanceScore = Math.min(
    100,
    (params.hasUpcomingBoard ? 55 : 20) + Math.min(45, params.decisionCount * 15),
  );

  const pillars = [
    { key: "runway", label: "Financial Runway", score: Math.round(runwayScore), weight: 0.3 },
    { key: "okrs", label: "OKR Execution", score: Math.round(params.avgOkrProgress), weight: 0.25 },
    { key: "velocity", label: "Task Velocity", score: Math.round(params.taskCompletionRate), weight: 0.2 },
    { key: "readiness", label: "Validation Readiness", score: Math.round(params.validationScore), weight: 0.15 },
    { key: "governance", label: "Governance Hygiene", score: Math.round(governanceScore), weight: 0.1 },
  ];

  const healthScore = Math.round(pillars.reduce((sum, p) => sum + p.score * p.weight, 0));
  const healthStatus = healthScore >= 75 ? "healthy" : healthScore >= 50 ? "watch" : "critical";

  return { healthScore, healthStatus, pillars };
}

async function recomputeAndSaveOkr(okrId: string) {
  const okr = await prisma.okr.findUnique({
    where: { id: okrId },
    include: { keyResults: true },
  });
  if (!okr) return null;
  const progressPercent = computeOkrProgress(okr.keyResults);
  const status = deriveOkrStatus(progressPercent, okr.status === "completed" ? "completed" : undefined);
  return prisma.okr.update({
    where: { id: okrId },
    data: { progressPercent, status },
    include: {
      keyResults: { orderBy: { createdAt: "asc" } },
      checkins: {
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { author: { select: { id: true, fullName: true } } },
      },
      owner: { select: { id: true, fullName: true, email: true } },
    },
  });
}

const agendaItemSchema = z.object({
  topic: z.string().min(1),
  owner: z.string().default("Founder"),
  durationMinutes: z.number().int().min(1).max(240).default(15),
  notes: z.string().optional(),
});

const actionItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  owner: z.string().default("Founder"),
  dueDate: z.string().optional(),
  done: z.boolean().default(false),
});

export async function strategyRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  // ==========================================
  // 1. Multi-company Portfolio & Company Health
  // ==========================================

  app.get("/portfolio", async (request) => {
    const memberships = await prisma.organizationMembership.findMany({
      where: { userId: request.authUser!.id, status: "active" },
      include: {
        role: { select: { name: true } },
        organization: {
          include: {
            startupProfile: { select: { teamSize: true } },
            financialRecords: { orderBy: { periodMonth: "desc" }, take: 1 },
            okrs: { select: { progressPercent: true, status: true } },
            tasks: { select: { status: true } },
            validationAssessments: { orderBy: { assessedAt: "desc" }, take: 1 },
            boardMeetings: {
              where: { status: { in: ["scheduled", "in_progress"] } },
              orderBy: { meetingDate: "asc" },
              take: 1,
            },
            decisionLogs: { select: { status: true } },
          },
        },
      },
      orderBy: { joinedAt: "asc" },
    });

    const companies = memberships.map((m) => {
      const org = m.organization;
      const latestFin = org.financialRecords[0];
      const cashBalance = latestFin?.cashBalance ?? 0;
      const monthlyBurn = latestFin?.burnRate ?? 0;
      const runwayMonths = latestFin?.runwayMonths ?? 0;
      const avgOkrProgress =
        org.okrs.length > 0
          ? Math.round(org.okrs.reduce((s, o) => s + o.progressPercent, 0) / org.okrs.length)
          : 0;
      const totalTasks = org.tasks.length;
      const completedTasks = org.tasks.filter((t) => t.status === "done").length;
      const openTasks = totalTasks - completedTasks;
      const taskCompletionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 50;
      const validationScore = org.validationAssessments[0]?.score ?? 50;
      const activeDecisions = org.decisionLogs.filter((d) => d.status === "active").length;
      const nextBoard = org.boardMeetings[0] ?? null;

      const { healthScore, healthStatus } = computeHealthSummary({
        runwayMonths,
        avgOkrProgress,
        taskCompletionRate,
        validationScore,
        hasUpcomingBoard: !!nextBoard,
        decisionCount: org.decisionLogs.length,
      });

      return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        stage: org.stage,
        industry: org.industry,
        role: m.role.name,
        teamSize: org.startupProfile?.teamSize ?? 1,
        cashBalance,
        monthlyBurn,
        runwayMonths,
        okrCount: org.okrs.length,
        avgOkrProgress,
        openTasks,
        completedTasks,
        validationScore,
        activeDecisions,
        nextBoardMeeting: nextBoard
          ? { id: nextBoard.id, title: nextBoard.title, meetingDate: nextBoard.meetingDate }
          : null,
        healthScore,
        healthStatus,
      };
    });

    return {
      data: {
        totalCompanies: companies.length,
        totalCashBalance: companies.reduce((s, c) => s + c.cashBalance, 0),
        avgHealthScore:
          companies.length > 0
            ? Math.round(companies.reduce((s, c) => s + c.healthScore, 0) / companies.length)
            : 0,
        companies,
      },
      error: null,
    };
  });

  app.get("/health", { preHandler: [requirePermission("startup:read")] }, async (request) => {
    const orgId = request.tenant!.organizationId;
    const [latestFin, okrs, tasks, latestValidation, upcomingBoard, decisions] = await Promise.all([
      prisma.financialRecord.findFirst({
        where: { organizationId: orgId },
        orderBy: { periodMonth: "desc" },
      }),
      prisma.okr.findMany({ where: { organizationId: orgId } }),
      prisma.task.findMany({ where: { organizationId: orgId }, select: { status: true } }),
      prisma.validationAssessment.findFirst({
        where: { organizationId: orgId },
        orderBy: { assessedAt: "desc" },
      }),
      prisma.boardMeeting.findFirst({
        where: { organizationId: orgId, status: { in: ["scheduled", "in_progress"] } },
        orderBy: { meetingDate: "asc" },
      }),
      prisma.decisionLog.findMany({
        where: { organizationId: orgId },
        select: { status: true, impactLevel: true },
      }),
    ]);

    const avgOkrProgress =
      okrs.length > 0 ? Math.round(okrs.reduce((s, o) => s + o.progressPercent, 0) / okrs.length) : 0;
    const totalTasks = tasks.length;
    const doneTasks = tasks.filter((t) => t.status === "done").length;
    const taskCompletionRate = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 50;

    const health = computeHealthSummary({
      runwayMonths: latestFin?.runwayMonths ?? 0,
      avgOkrProgress,
      taskCompletionRate,
      validationScore: latestValidation?.score ?? 50,
      hasUpcomingBoard: !!upcomingBoard,
      decisionCount: decisions.length,
    });

    const signals: string[] = [];
    if ((latestFin?.runwayMonths ?? 0) > 0 && (latestFin?.runwayMonths ?? 0) < 9) {
      signals.push("Runway is below 9 months — prioritize burn optimization or fundraising.");
    }
    if (okrs.some((o) => o.status === "behind")) {
      signals.push(`${okrs.filter((o) => o.status === "behind").length} OKR(s) are currently behind target.`);
    }
    if (!upcomingBoard) {
      signals.push("No upcoming board meeting scheduled — add a cadence for investor governance.");
    }
    if (decisions.length === 0) {
      signals.push("Start recording strategic decisions to build institutional memory.");
    }

    return {
      data: {
        ...health,
        metrics: {
          cashBalance: latestFin?.cashBalance ?? 0,
          monthlyBurn: latestFin?.burnRate ?? 0,
          runwayMonths: latestFin?.runwayMonths ?? 0,
          okrCount: okrs.length,
          avgOkrProgress,
          openTasks: totalTasks - doneTasks,
          completedTasks: doneTasks,
          validationScore: latestValidation?.score ?? 0,
          activeDecisions: decisions.filter((d) => d.status === "active").length,
          highImpactDecisions: decisions.filter((d) => d.impactLevel === "high").length,
        },
        signals,
      },
      error: null,
    };
  });

  // ==========================================
  // 2. OKRs, Key Results & Weekly Check-ins
  // ==========================================

  app.get("/okrs", { preHandler: [requirePermission("startup:read")] }, async (request) => {
    const query = z.object({ period: z.string().trim().optional() }).parse(request.query);
    const okrs = await prisma.okr.findMany({
      where: {
        organizationId: request.tenant!.organizationId,
        ...(query.period ? { period: query.period } : {}),
      },
      include: {
        keyResults: { orderBy: { createdAt: "asc" } },
        checkins: {
          orderBy: { createdAt: "desc" },
          take: 10,
          include: { author: { select: { id: true, fullName: true } } },
        },
        owner: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: [{ period: "desc" }, { createdAt: "desc" }],
    });
    return { data: okrs, error: null };
  });

  app.post("/okrs", { preHandler: [requirePermission("startup:write")] }, async (request, reply) => {
    const body = z
      .object({
        title: z.string().min(3),
        description: z.string().optional(),
        period: z.string().min(2).default("2026-Q4"),
        department: z.enum(["Company", "Product", "Engineering", "Growth", "Finance"]).default("Company"),
        keyResults: z
          .array(
            z.object({
              title: z.string().min(2),
              currentValue: z.number().default(0),
              targetValue: z.number().positive(),
              unit: z.string().default("%"),
            }),
          )
          .default([]),
      })
      .parse(request.body);

    const progressPercent = computeOkrProgress(body.keyResults);
    const status = deriveOkrStatus(progressPercent);
    const orgId = request.tenant!.organizationId;

    const okr = await prisma.okr.create({
      data: {
        organizationId: orgId,
        ownerId: request.authUser!.id,
        title: body.title,
        description: body.description,
        period: body.period,
        department: body.department,
        progressPercent,
        status,
        keyResults: { create: body.keyResults },
      },
      include: {
        keyResults: { orderBy: { createdAt: "asc" } },
        checkins: true,
        owner: { select: { id: true, fullName: true, email: true } },
      },
    });

    await recordAuditEvent({
      organizationId: orgId,
      actorUserId: request.authUser!.id,
      action: "okr.created",
      resourceType: "okr",
      resourceId: okr.id,
    });
    emitOrgEvent(orgId, "strategy:changed", { action: "okr_created", okrId: okr.id });
    emitOrgEvent(orgId, "dashboard:refresh", { reason: "okr_updated" });
    return reply.status(201).send({ data: okr, error: null });
  });

  app.patch("/okrs/:id", { preHandler: [requirePermission("startup:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const body = z
      .object({
        title: z.string().min(3).optional(),
        description: z.string().optional(),
        period: z.string().optional(),
        department: z.enum(["Company", "Product", "Engineering", "Growth", "Finance"]).optional(),
        status: z.enum(["on_track", "at_risk", "behind", "completed"]).optional(),
      })
      .parse(request.body);

    const existing = await prisma.okr.findFirst({ where: { id, organizationId: orgId } });
    if (!existing) throw new AppError(404, "NOT_FOUND", "OKR not found");

    const updated = await prisma.okr.update({
      where: { id },
      data: body,
      include: {
        keyResults: { orderBy: { createdAt: "asc" } },
        checkins: {
          orderBy: { createdAt: "desc" },
          take: 10,
          include: { author: { select: { id: true, fullName: true } } },
        },
        owner: { select: { id: true, fullName: true, email: true } },
      },
    });
    emitOrgEvent(orgId, "strategy:changed", { action: "okr_updated", okrId: id });
    return { data: updated, error: null };
  });

  app.delete("/okrs/:id", { preHandler: [requirePermission("startup:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const existing = await prisma.okr.findFirst({ where: { id, organizationId: orgId } });
    if (!existing) throw new AppError(404, "NOT_FOUND", "OKR not found");
    await prisma.okr.delete({ where: { id } });
    emitOrgEvent(orgId, "strategy:changed", { action: "okr_deleted", okrId: id });
    return { data: { deleted: true }, error: null };
  });

  app.post("/okrs/:id/key-results", { preHandler: [requirePermission("startup:write")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const okr = await prisma.okr.findFirst({ where: { id, organizationId: orgId } });
    if (!okr) throw new AppError(404, "NOT_FOUND", "OKR not found");

    const body = z
      .object({
        title: z.string().min(2),
        currentValue: z.number().default(0),
        targetValue: z.number().positive(),
        unit: z.string().default("%"),
      })
      .parse(request.body);

    await prisma.keyResult.create({ data: { okrId: id, ...body } });
    const updatedOkr = await recomputeAndSaveOkr(id);
    emitOrgEvent(orgId, "strategy:changed", { action: "kr_created", okrId: id });
    return reply.status(201).send({ data: updatedOkr, error: null });
  });

  app.patch("/key-results/:krId", { preHandler: [requirePermission("startup:write")] }, async (request) => {
    const { krId } = request.params as { krId: string };
    const orgId = request.tenant!.organizationId;
    const existing = await prisma.keyResult.findFirst({
      where: { id: krId, okr: { organizationId: orgId } },
    });
    if (!existing) throw new AppError(404, "NOT_FOUND", "Key Result not found");

    const body = z
      .object({
        title: z.string().min(2).optional(),
        currentValue: z.number().min(0).optional(),
        targetValue: z.number().positive().optional(),
        unit: z.string().optional(),
      })
      .parse(request.body);

    await prisma.keyResult.update({ where: { id: krId }, data: body });
    const updatedOkr = await recomputeAndSaveOkr(existing.okrId);
    emitOrgEvent(orgId, "strategy:changed", { action: "kr_updated", okrId: existing.okrId });
    return { data: updatedOkr, error: null };
  });

  app.delete("/key-results/:krId", { preHandler: [requirePermission("startup:write")] }, async (request) => {
    const { krId } = request.params as { krId: string };
    const orgId = request.tenant!.organizationId;
    const existing = await prisma.keyResult.findFirst({
      where: { id: krId, okr: { organizationId: orgId } },
    });
    if (!existing) throw new AppError(404, "NOT_FOUND", "Key Result not found");

    await prisma.keyResult.delete({ where: { id: krId } });
    const updatedOkr = await recomputeAndSaveOkr(existing.okrId);
    emitOrgEvent(orgId, "strategy:changed", { action: "kr_deleted", okrId: existing.okrId });
    return { data: updatedOkr, error: null };
  });

  app.post("/okrs/:id/checkins", { preHandler: [requirePermission("startup:write")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const okr = await prisma.okr.findFirst({ where: { id, organizationId: orgId } });
    if (!okr) throw new AppError(404, "NOT_FOUND", "OKR not found");

    const body = z
      .object({
        confidence: z.enum(["high", "medium", "low"]).default("high"),
        note: z.string().min(2),
      })
      .parse(request.body);

    const checkin = await prisma.okrCheckin.create({
      data: {
        okrId: id,
        authorId: request.authUser!.id,
        confidence: body.confidence,
        progressSnapshot: okr.progressPercent,
        note: body.note,
      },
      include: { author: { select: { id: true, fullName: true } } },
    });
    emitOrgEvent(orgId, "strategy:changed", { action: "okr_checkin", okrId: id });
    return reply.status(201).send({ data: checkin, error: null });
  });

  // ==========================================
  // 3. Board Meetings & Auto-Generated Board Packs
  // ==========================================

  app.get("/board-meetings", { preHandler: [requirePermission("startup:read")] }, async (request) => {
    const meetings = await prisma.boardMeeting.findMany({
      where: { organizationId: request.tenant!.organizationId },
      include: {
        packs: {
          orderBy: { version: "desc" },
          include: { generatedBy: { select: { id: true, fullName: true } } },
        },
      },
      orderBy: { meetingDate: "desc" },
    });
    return { data: meetings, error: null };
  });

  app.post("/board-meetings", { preHandler: [requirePermission("org:write")] }, async (request, reply) => {
    const body = z
      .object({
        title: z.string().min(3),
        meetingDate: z.string().min(4),
        agenda: z.array(agendaItemSchema).default([]),
        minutes: z.string().optional(),
        actionItems: z.array(actionItemSchema).default([]),
      })
      .parse(request.body);

    const orgId = request.tenant!.organizationId;
    const meeting = await prisma.boardMeeting.create({
      data: {
        organizationId: orgId,
        title: body.title,
        meetingDate: new Date(body.meetingDate),
        agenda: body.agenda,
        minutes: body.minutes,
        actionItems: body.actionItems,
      },
      include: { packs: true },
    });

    await recordAuditEvent({
      organizationId: orgId,
      actorUserId: request.authUser!.id,
      action: "board_meeting.created",
      resourceType: "board_meeting",
      resourceId: meeting.id,
    });
    emitOrgEvent(orgId, "strategy:changed", { action: "board_meeting_created", id: meeting.id });
    return reply.status(201).send({ data: meeting, error: null });
  });

  app.patch("/board-meetings/:id", { preHandler: [requirePermission("org:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const existing = await prisma.boardMeeting.findFirst({ where: { id, organizationId: orgId } });
    if (!existing) throw new AppError(404, "NOT_FOUND", "Board meeting not found");

    const body = z
      .object({
        title: z.string().min(3).optional(),
        meetingDate: z.string().optional(),
        status: z.enum(["scheduled", "in_progress", "completed"]).optional(),
        agenda: z.array(agendaItemSchema).optional(),
        minutes: z.string().optional(),
        actionItems: z.array(actionItemSchema).optional(),
      })
      .parse(request.body);

    const updated = await prisma.boardMeeting.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.meetingDate !== undefined ? { meetingDate: new Date(body.meetingDate) } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.agenda !== undefined ? { agenda: body.agenda } : {}),
        ...(body.minutes !== undefined ? { minutes: body.minutes } : {}),
        ...(body.actionItems !== undefined ? { actionItems: body.actionItems } : {}),
      },
      include: { packs: { orderBy: { version: "desc" } } },
    });
    emitOrgEvent(orgId, "strategy:changed", { action: "board_meeting_updated", id });
    return { data: updated, error: null };
  });

  app.delete("/board-meetings/:id", { preHandler: [requirePermission("org:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const existing = await prisma.boardMeeting.findFirst({ where: { id, organizationId: orgId } });
    if (!existing) throw new AppError(404, "NOT_FOUND", "Board meeting not found");
    await prisma.boardMeeting.delete({ where: { id } });
    emitOrgEvent(orgId, "strategy:changed", { action: "board_meeting_deleted", id });
    return { data: { deleted: true }, error: null };
  });

  app.post(
    "/board-meetings/:id/generate-pack",
    { preHandler: [requirePermission("org:write")] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const orgId = request.tenant!.organizationId;
      const meeting = await prisma.boardMeeting.findFirst({
        where: { id, organizationId: orgId },
        include: { packs: { orderBy: { version: "desc" }, take: 1 } },
      });
      if (!meeting) throw new AppError(404, "NOT_FOUND", "Board meeting not found");

      const [org, latestFin, okrs, rounds, validation, decisions, memberCount] = await Promise.all([
        prisma.organization.findUnique({
          where: { id: orgId },
          select: { name: true, stage: true, industry: true },
        }),
        prisma.financialRecord.findFirst({
          where: { organizationId: orgId },
          orderBy: { periodMonth: "desc" },
        }),
        prisma.okr.findMany({
          where: { organizationId: orgId },
          include: { keyResults: true },
          orderBy: { createdAt: "desc" },
          take: 8,
        }),
        prisma.fundingRound.findMany({
          where: { organizationId: orgId },
          orderBy: { createdAt: "desc" },
          take: 5,
        }),
        prisma.validationAssessment.findFirst({
          where: { organizationId: orgId },
          orderBy: { assessedAt: "desc" },
        }),
        prisma.decisionLog.findMany({
          where: { organizationId: orgId },
          orderBy: { createdAt: "desc" },
          take: 5,
        }),
        prisma.organizationMembership.count({ where: { organizationId: orgId, status: "active" } }),
      ]);

      const nextVersion = (meeting.packs[0]?.version ?? 0) + 1;
      const snapshot = {
        generatedAt: new Date().toISOString(),
        company: org,
        teamMembers: memberCount,
        financials: {
          periodMonth: latestFin?.periodMonth ?? null,
          revenue: latestFin?.revenue ?? 0,
          cashBalance: latestFin?.cashBalance ?? 0,
          burnRate: latestFin?.burnRate ?? 0,
          runwayMonths: latestFin?.runwayMonths ?? 0,
        },
        validationScore: validation?.score ?? null,
        okrs: okrs.map((o) => ({
          title: o.title,
          period: o.period,
          department: o.department,
          progressPercent: o.progressPercent,
          status: o.status,
          keyResultsCount: o.keyResults.length,
        })),
        fundingRounds: rounds.map((r) => ({
          roundName: r.roundName,
          stage: r.stage,
          raisedAmount: r.raisedAmount,
          targetAmount: r.targetAmount,
          status: r.status,
        })),
        recentDecisions: decisions.map((d) => ({
          title: d.title,
          finalChoice: d.finalChoice,
          impactLevel: d.impactLevel,
          status: d.status,
        })),
      };

      const pack = await prisma.boardPack.create({
        data: {
          boardMeetingId: id,
          generatedById: request.authUser!.id,
          version: nextVersion,
          title: `${meeting.title} — Board Pack v${nextVersion}`,
          snapshot,
        },
        include: { generatedBy: { select: { id: true, fullName: true } } },
      });

      await recordAuditEvent({
        organizationId: orgId,
        actorUserId: request.authUser!.id,
        action: "board_pack.generated",
        resourceType: "board_pack",
        resourceId: pack.id,
      });
      emitOrgEvent(orgId, "strategy:changed", { action: "board_pack_generated", meetingId: id });
      return reply.status(201).send({ data: pack, error: null });
    },
  );

  // ==========================================
  // 4. Strategic Decision Logs
  // ==========================================

  app.get("/decision-logs", { preHandler: [requirePermission("startup:read")] }, async (request) => {
    const query = z
      .object({
        status: z.enum(["active", "validated", "revisited", "reversed"]).optional(),
        impact: z.enum(["high", "medium", "low"]).optional(),
      })
      .parse(request.query);

    const logs = await prisma.decisionLog.findMany({
      where: {
        organizationId: request.tenant!.organizationId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.impact ? { impactLevel: query.impact } : {}),
      },
      include: { owner: { select: { id: true, fullName: true, email: true } } },
      orderBy: { createdAt: "desc" },
    });
    return { data: logs, error: null };
  });

  app.post("/decision-logs", { preHandler: [requirePermission("org:write")] }, async (request, reply) => {
    const body = z
      .object({
        title: z.string().min(3),
        context: z.string().min(3),
        optionsConsidered: z.array(z.string().min(1)).default([]),
        finalChoice: z.string().min(2),
        rationale: z.string().optional(),
        impactLevel: z.enum(["high", "medium", "low"]).default("medium"),
        reviewDueDate: z.string().optional(),
      })
      .parse(request.body);

    const orgId = request.tenant!.organizationId;
    const log = await prisma.decisionLog.create({
      data: {
        organizationId: orgId,
        ownerId: request.authUser!.id,
        title: body.title,
        context: body.context,
        optionsConsidered: body.optionsConsidered,
        finalChoice: body.finalChoice,
        rationale: body.rationale,
        impactLevel: body.impactLevel,
        reviewDueDate: body.reviewDueDate ? new Date(body.reviewDueDate) : null,
      },
      include: { owner: { select: { id: true, fullName: true, email: true } } },
    });

    await recordAuditEvent({
      organizationId: orgId,
      actorUserId: request.authUser!.id,
      action: "decision_log.created",
      resourceType: "decision_log",
      resourceId: log.id,
    });
    emitOrgEvent(orgId, "strategy:changed", { action: "decision_created", id: log.id });
    return reply.status(201).send({ data: log, error: null });
  });

  app.patch("/decision-logs/:id", { preHandler: [requirePermission("org:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const existing = await prisma.decisionLog.findFirst({ where: { id, organizationId: orgId } });
    if (!existing) throw new AppError(404, "NOT_FOUND", "Decision log not found");

    const body = z
      .object({
        title: z.string().min(3).optional(),
        context: z.string().optional(),
        optionsConsidered: z.array(z.string()).optional(),
        finalChoice: z.string().optional(),
        rationale: z.string().optional(),
        impactLevel: z.enum(["high", "medium", "low"]).optional(),
        status: z.enum(["active", "validated", "revisited", "reversed"]).optional(),
        outcomeReview: z.string().optional(),
        reviewDueDate: z.string().nullable().optional(),
      })
      .parse(request.body);

    const updated = await prisma.decisionLog.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.context !== undefined ? { context: body.context } : {}),
        ...(body.optionsConsidered !== undefined ? { optionsConsidered: body.optionsConsidered } : {}),
        ...(body.finalChoice !== undefined ? { finalChoice: body.finalChoice } : {}),
        ...(body.rationale !== undefined ? { rationale: body.rationale } : {}),
        ...(body.impactLevel !== undefined ? { impactLevel: body.impactLevel } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.outcomeReview !== undefined ? { outcomeReview: body.outcomeReview } : {}),
        ...(body.reviewDueDate !== undefined
          ? { reviewDueDate: body.reviewDueDate ? new Date(body.reviewDueDate) : null }
          : {}),
      },
      include: { owner: { select: { id: true, fullName: true, email: true } } },
    });
    emitOrgEvent(orgId, "strategy:changed", { action: "decision_updated", id });
    return { data: updated, error: null };
  });

  app.delete("/decision-logs/:id", { preHandler: [requirePermission("org:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const existing = await prisma.decisionLog.findFirst({ where: { id, organizationId: orgId } });
    if (!existing) throw new AppError(404, "NOT_FOUND", "Decision log not found");
    await prisma.decisionLog.delete({ where: { id } });
    emitOrgEvent(orgId, "strategy:changed", { action: "decision_deleted", id });
    return { data: { deleted: true }, error: null };
  });
}
