import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission, requireTenant } from "../../middleware/tenant.js";
import { AppError } from "../../plugins/errorHandler.js";
import { emitOrgEvent } from "../../plugins/socket.js";
import { generateCompletion } from "../../lib/aiGateway.js";
import { retrieveOrganizationContext } from "../../lib/rag.js";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const STAGE_ARR_MULTIPLES: Record<string, number> = {
  "pre-seed": 12,
  seed: 10,
  "series-a": 8,
  growth: 6,
};

export async function intelligenceRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  // ==========================================
  // 1. Ask Your Company Anything (RBAC SQL + RAG Citations)
  // ==========================================

  app.post("/ask", { preHandler: [requireTenant] }, async (request) => {
    const body = z.object({ question: z.string().min(3).max(800) }).parse(request.body);
    const orgId = request.tenant!.organizationId;
    const perms = request.tenant!.permissions;
    const canRead = (key: string) => perms.has("*") || perms.has(key);

    const citations: Array<{ sourceType: string; title: string; snippet: string; refId: string }> = [];

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      select: { id: true, name: true, stage: true, industry: true },
    });
    if (org) {
      citations.push({
        sourceType: "organization",
        title: `${org.name} Profile`,
        snippet: `Stage: ${org.stage.toUpperCase()} | Industry: ${org.industry}`,
        refId: org.id,
      });
    }

    if (canRead("finance:read")) {
      const fin = await prisma.financialRecord.findFirst({
        where: { organizationId: orgId },
        orderBy: { periodMonth: "desc" },
      });
      if (fin) {
        citations.push({
          sourceType: "financial",
          title: `Financial Record (${fin.periodMonth})`,
          snippet: `Revenue $${fin.revenue.toLocaleString()} | Cash $${fin.cashBalance.toLocaleString()} | Burn $${fin.burnRate.toLocaleString()}/mo | Runway ${fin.runwayMonths} mo`,
          refId: fin.id,
        });
      }
    }

    if (canRead("startup:read")) {
      const [okrs, tasks, decisions] = await Promise.all([
        prisma.okr.findMany({ where: { organizationId: orgId }, take: 5, orderBy: { createdAt: "desc" } }),
        prisma.task.findMany({
          where: { organizationId: orgId, deletedAt: null },
          take: 5,
          orderBy: { updatedAt: "desc" },
        }),
        prisma.decisionLog.findMany({
          where: { organizationId: orgId },
          take: 3,
          orderBy: { createdAt: "desc" },
        }),
      ]);
      for (const o of okrs) {
        citations.push({
          sourceType: "okr",
          title: `OKR: ${o.title}`,
          snippet: `${o.period} • ${o.progressPercent}% (${o.status.replace("_", " ")})`,
          refId: o.id,
        });
      }
      if (tasks.length > 0) {
        const done = tasks.filter((t) => t.status === "done").length;
        citations.push({
          sourceType: "tasks",
          title: "Execution Tasks Snapshot",
          snippet: `${done}/${tasks.length} recent tasks completed. Latest: ${tasks[0].title}`,
          refId: tasks[0].id,
        });
      }
      for (const d of decisions) {
        citations.push({
          sourceType: "decision",
          title: `Decision: ${d.title}`,
          snippet: `Choice: ${d.finalChoice} (${d.impactLevel} impact, ${d.status})`,
          refId: d.id,
        });
      }
    }

    if (canRead("funding:read")) {
      const round = await prisma.fundingRound.findFirst({
        where: { organizationId: orgId },
        orderBy: { createdAt: "desc" },
      });
      if (round) {
        citations.push({
          sourceType: "funding",
          title: `Funding Round: ${round.roundName}`,
          snippet: `Raised $${round.raisedAmount.toLocaleString()} / $${round.targetAmount.toLocaleString()} (${round.status})`,
          refId: round.id,
        });
      }
    }

    const ragChunks = await retrieveOrganizationContext(orgId, body.question, 4);
    const contextText = [
      ...citations.map((c) => `[${c.sourceType.toUpperCase()}] ${c.title}: ${c.snippet}`),
      ...ragChunks.map((rc, i) => `[RAG-${i + 1}] ${rc}`),
    ].join("\n");

    const fallbackAnswer = [
      `Based on your live ${org?.name ?? "workspace"} records (RBAC-filtered):`,
      ...citations.slice(0, 5).map((c) => `• ${c.title} — ${c.snippet}`),
      `Next step: Ask a focused follow-up on runway, OKR blockers, fundraising timing, or cap-table dilution.`,
    ].join("\n");

    const completion = await generateCompletion({
      role: "chat",
      messages: [
        {
          role: "system",
          content:
            "You are FoundersIntel Ask-Your-Company Intelligence. Answer accurately using ONLY the provided tenant-scoped context. Cite source titles concisely. Do not fabricate numbers.",
        },
        {
          role: "user",
          content: `Question: ${body.question}\n\nAuthorized Company Context:\n${contextText}`,
        },
      ],
      fallbackContent: fallbackAnswer,
    });

    return {
      data: {
        question: body.question,
        answer: completion.content,
        citations,
        provider: completion.provider,
        modelId: completion.modelId,
        rbacScope: {
          finance: canRead("finance:read"),
          funding: canRead("funding:read"),
          startup: canRead("startup:read"),
        },
      },
      error: null,
    };
  });

  // ==========================================
  // 2. Strategic Scenario Laboratory
  // ==========================================

  app.get("/scenarios", { preHandler: [requirePermission("startup:read")] }, async (request) => {
    const scenarios = await prisma.scenarioSimulation.findMany({
      where: { organizationId: request.tenant!.organizationId },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return { data: scenarios, error: null };
  });

  app.post(
    "/scenarios/simulate",
    { preHandler: [requirePermission("startup:read")] },
    async (request, reply) => {
      const body = z
        .object({
          name: z.string().min(2).default("Strategic What-If"),
          monthlyGrowthPct: z.number().min(-20).max(60).default(12),
          pricingDeltaPct: z.number().min(-40).max(150).default(0),
          churnDeltaPct: z.number().min(-15).max(25).default(0),
          hiringDelta: z.number().int().min(-15).max(50).default(0),
          avgHireMonthlyCost: z.number().min(0).max(100_000).default(8500),
          costCutPct: z.number().min(0).max(60).default(0),
          fundraiseAmount: z.number().min(0).max(100_000_000).default(0),
          horizonMonths: z.number().int().min(3).max(24).default(12),
        })
        .parse(request.body);

      const orgId = request.tenant!.organizationId;
      const [org, latestFin] = await Promise.all([
        prisma.organization.findUnique({ where: { id: orgId }, select: { stage: true } }),
        prisma.financialRecord.findFirst({
          where: { organizationId: orgId },
          orderBy: { periodMonth: "desc" },
        }),
      ]);

      const startRev = latestFin?.revenue ?? 25_000;
      const startCost = latestFin?.operatingCost ?? 60_000;
      let cash = (latestFin?.cashBalance ?? 500_000) + body.fundraiseAmount;
      let rev = startRev * (1 + body.pricingDeltaPct / 100);
      const effectiveGrowth = body.monthlyGrowthPct - body.churnDeltaPct;
      const cost = Math.max(0, startCost * (1 - body.costCutPct / 100)) + body.hiringDelta * body.avgHireMonthlyCost;
      let breakEvenMonth: number | null = null;
      let cashOutMonth: number | null = null;

      for (let m = 1; m <= body.horizonMonths; m++) {
        rev = Math.max(0, rev * (1 + effectiveGrowth / 100));
        cash += rev - cost;
        if (rev >= cost && !breakEvenMonth) breakEvenMonth = m;
        if (cash <= 0 && !cashOutMonth) cashOutMonth = m;
      }

      const endArr = round2(rev * 12);
      const endNetBurn = Math.max(0, cost - rev);
      const endRunwayMonths = endNetBurn > 0 ? round2(Math.max(0, cash) / endNetBurn) : 36;
      const multiple = STAGE_ARR_MULTIPLES[org?.stage ?? "seed"] ?? 8;
      const impliedValuation = round2(endArr * multiple);

      const recommendation = cashOutMonth
        ? `Cash runs out in month ${cashOutMonth}. Reduce hiring by ${Math.max(1, Math.ceil(body.hiringDelta / 2))} head(s), raise additional capital, or cut burn before scaling.`
        : breakEvenMonth
          ? `Strong path: reaches cash-flow break-even by month ${breakEvenMonth} with ~$${(impliedValuation / 1_000_000).toFixed(2)}M implied valuation (${multiple}x ARR).`
          : `Sustainable over ${body.horizonMonths} months (${endRunwayMonths} mo runway left). Accelerate net revenue growth above ${(effectiveGrowth + 3).toFixed(1)}%/mo to shorten path to break-even.`;

      const outputsJson = {
        effectiveMonthlyGrowthPct: round2(effectiveGrowth),
        endMonthlyRevenue: round2(rev),
        endMonthlyCost: round2(cost),
        endArr,
        endCash: round2(cash),
        endRunwayMonths: Math.min(60, endRunwayMonths),
        breakEvenMonth,
        cashOutMonth,
        impliedValuation,
        arrMultipleUsed: multiple,
      };

      const saved = await prisma.scenarioSimulation.create({
        data: {
          organizationId: orgId,
          name: body.name,
          inputsJson: body,
          outputsJson,
          recommendation,
        },
      });

      emitOrgEvent(orgId, "intelligence:changed", { action: "scenario_simulated" });
      return reply.status(201).send({ data: saved, error: null });
    },
  );

  app.delete(
    "/scenarios/:id",
    { preHandler: [requirePermission("startup:read")] },
    async (request) => {
      const { id } = request.params as { id: string };
      const orgId = request.tenant!.organizationId;
      const existing = await prisma.scenarioSimulation.findFirst({ where: { id, organizationId: orgId } });
      if (!existing) throw new AppError(404, "NOT_FOUND", "Scenario simulation not found");
      await prisma.scenarioSimulation.delete({ where: { id } });
      emitOrgEvent(orgId, "intelligence:changed", { action: "scenario_deleted" });
      return { data: { deleted: true }, error: null };
    },
  );

  // ==========================================
  // 3. Predictive Startup Radar
  // ==========================================

  app.get("/radar", { preHandler: [requirePermission("startup:read")] }, async (request) => {
    const alerts = await prisma.radarAlert.findMany({
      where: { organizationId: request.tenant!.organizationId },
      orderBy: [{ resolvedAt: "asc" }, { createdAt: "desc" }],
      take: 40,
    });
    const openCount = alerts.filter((a) => !a.resolvedAt).length;
    return { data: { openCount, alerts }, error: null };
  });

  app.post("/radar/scan", { preHandler: [requirePermission("startup:read")] }, async (request, reply) => {
    const orgId = request.tenant!.organizationId;
    const [records, okrs, tasks, rels, ddItems, upcomingBoard] = await Promise.all([
      prisma.financialRecord.findMany({
        where: { organizationId: orgId },
        orderBy: { periodMonth: "desc" },
        take: 2,
      }),
      prisma.okr.findMany({ where: { organizationId: orgId } }),
      prisma.task.findMany({ where: { organizationId: orgId, deletedAt: null } }),
      prisma.investorRelationship.findMany({ where: { organizationId: orgId } }),
      prisma.dueDiligenceItem.findMany({ where: { organizationId: orgId } }),
      prisma.boardMeeting.findFirst({
        where: { organizationId: orgId, status: { in: ["scheduled", "in_progress"] } },
      }),
    ]);

    const candidates: Array<{
      severity: "high" | "medium" | "low";
      category: string;
      metricRef: string;
      title: string;
      description: string;
      recommendation: string;
    }> = [];

    const latest = records[0];
    const prev = records[1];
    if (latest && latest.runwayMonths > 0 && latest.runwayMonths < 9) {
      candidates.push({
        severity: "high",
        category: "finance",
        metricRef: "runway_below_9m",
        title: `Runway dropped to ${latest.runwayMonths} months`,
        description: `Cash reserve ($${latest.cashBalance.toLocaleString()}) covers less than 9 months at current burn.`,
        recommendation: "Model a burn reduction scenario in Scenario Lab and initiate fundraising prep now.",
      });
    }
    if (latest && prev && prev.burnRate > 0 && latest.burnRate > prev.burnRate * 1.15) {
      const pct = (((latest.burnRate - prev.burnRate) / prev.burnRate) * 100).toFixed(1);
      candidates.push({
        severity: "high",
        category: "finance",
        metricRef: "burn_spike_mom",
        title: `Burn rate spiked +${pct}% MoM`,
        description: `Net burn moved from $${prev.burnRate.toLocaleString()} to $${latest.burnRate.toLocaleString()}.`,
        recommendation: "Audit recent vendor additions and department budget overruns in AI CFO.",
      });
    }

    const behindOkrs = okrs.filter((o) => o.status === "behind" || o.progressPercent < 40);
    if (behindOkrs.length > 0) {
      candidates.push({
        severity: "medium",
        category: "okr",
        metricRef: "okrs_behind",
        title: `${behindOkrs.length} OKR(s) behind target`,
        description: `Behind: ${behindOkrs.map((o) => o.title).slice(0, 3).join(", ")}.`,
        recommendation: "Run weekly OKR check-ins and re-scope blockers in Founder Command Center.",
      });
    }

    const now = Date.now();
    const overdueTasks = tasks.filter(
      (t) => t.status !== "done" && t.dueDate && t.dueDate.getTime() < now,
    );
    if (overdueTasks.length > 0) {
      candidates.push({
        severity: "medium",
        category: "execution",
        metricRef: "overdue_tasks",
        title: `${overdueTasks.length} overdue execution task(s)`,
        description: `Delayed milestones may slow quarterly OKR velocity.`,
        recommendation: "Triage overdue tasks in the Kanban board and reassign blocked owners.",
      });
    }

    const staleInvestors = rels.filter(
      (r) =>
        r.stage !== "committed" &&
        r.stage !== "passed" &&
        r.lastContactedAt &&
        now - r.lastContactedAt.getTime() > 14 * 86_400_000,
    );
    if (staleInvestors.length > 0) {
      candidates.push({
        severity: "low",
        category: "fundraising",
        metricRef: "stale_investor_outreach",
        title: `${staleInvestors.length} investor thread(s) stale >14 days`,
        description: `Active pipeline momentum cools rapidly without bi-weekly updates.`,
        recommendation: "Send a crisp monthly KPI update or share your Investor View link.",
      });
    }

    if (ddItems.length > 0) {
      const ready = ddItems.filter((i) => i.status === "ready" || i.status === "not_applicable").length;
      if (ready / ddItems.length < 0.5) {
        candidates.push({
          severity: "medium",
          category: "fundraising",
          metricRef: "dd_incomplete",
          title: `Due diligence checklist only ${Math.round((ready / ddItems.length) * 100)}% ready`,
          description: `${ddItems.length - ready} document(s) remain incomplete prior to investor diligence.`,
          recommendation: "Complete missing items inside Fundraising OS → DD & Pipeline.",
        });
      }
    }

    if (!upcomingBoard) {
      candidates.push({
        severity: "low",
        category: "governance",
        metricRef: "no_upcoming_board",
        title: "No upcoming board meeting scheduled",
        description: "Regular board governance keeps investors aligned and surfaces risks early.",
        recommendation: "Schedule your next board meeting and auto-generate a Board Pack.",
      });
    }

    // Deduplicate against unresolved existing alerts by metricRef
    const existingOpen = await prisma.radarAlert.findMany({
      where: { organizationId: orgId, resolvedAt: null },
      select: { metricRef: true },
    });
    const openRefs = new Set(existingOpen.map((e) => e.metricRef));
    const toCreate = candidates.filter((c) => !openRefs.has(c.metricRef));

    if (toCreate.length > 0) {
      await prisma.radarAlert.createMany({
        data: toCreate.map((c) => ({ organizationId: orgId, ...c })),
      });
    }

    const allAlerts = await prisma.radarAlert.findMany({
      where: { organizationId: orgId },
      orderBy: [{ resolvedAt: "asc" }, { createdAt: "desc" }],
      take: 40,
    });
    emitOrgEvent(orgId, "intelligence:changed", { action: "radar_scanned", newAlerts: toCreate.length });
    return reply.status(201).send({
      data: { newAlerts: toCreate.length, openCount: allAlerts.filter((a) => !a.resolvedAt).length, alerts: allAlerts },
      error: null,
    });
  });

  app.patch(
    "/radar/:id/resolve",
    { preHandler: [requirePermission("startup:read")] },
    async (request) => {
      const { id } = request.params as { id: string };
      const orgId = request.tenant!.organizationId;
      const existing = await prisma.radarAlert.findFirst({ where: { id, organizationId: orgId } });
      if (!existing) throw new AppError(404, "NOT_FOUND", "Radar alert not found");

      const updated = await prisma.radarAlert.update({
        where: { id },
        data: { resolvedAt: existing.resolvedAt ? null : new Date() },
      });
      emitOrgEvent(orgId, "intelligence:changed", { action: "radar_resolved" });
      return { data: updated, error: null };
    },
  );

  // ==========================================
  // 4. AI Decision Intelligence Memo & Continuous Learning
  // ==========================================

  app.post(
    "/decision-memo",
    { preHandler: [requirePermission("startup:read")] },
    async (request) => {
      const body = z
        .object({
          topic: z.string().min(4),
          options: z.array(z.string().min(1)).default([]),
        })
        .parse(request.body);

      const orgId = request.tenant!.organizationId;
      const [org, latestFin] = await Promise.all([
        prisma.organization.findUnique({ where: { id: orgId }, select: { name: true, stage: true } }),
        prisma.financialRecord.findFirst({ where: { organizationId: orgId }, orderBy: { periodMonth: "desc" } }),
      ]);

      const optionList = body.options.length > 0 ? body.options : ["Option A: Move aggressively now", "Option B: Phased validation", "Option C: Defer 1 quarter"];
      const fallbackMemo = [
        `Decision Memo — ${body.topic}`,
        `Context: ${org?.name ?? "Company"} (${(org?.stage ?? "seed").toUpperCase()}) | Cash: $${(latestFin?.cashBalance ?? 0).toLocaleString()} | Runway: ${latestFin?.runwayMonths ?? 0} mo`,
        `Options Evaluated:\n${optionList.map((o) => `• ${o}`).join("\n")}`,
        `Recommendation: Run a 30-day time-boxed experiment favoring the option that maximizes learning per dollar without reducing runway below 12 months.`,
        `Key Risk: Over-committing fixed costs before leading indicators confirm demand.`,
        `Success Metric: Track conversion/ROI weekly inside OKRs and review outcome in 30 days.`,
      ].join("\n\n");

      const completion = await generateCompletion({
        role: "reasoning",
        messages: [
          {
            role: "system",
            content:
              "You are a startup strategy partner writing a concise executive Decision Memo with: Context, Options Pros/Cons, Recommendation, Key Risks, and Success Metrics.",
          },
          {
            role: "user",
            content: `Topic: ${body.topic}\nOptions: ${optionList.join("; ")}\nStage: ${org?.stage}, Cash: $${latestFin?.cashBalance ?? 0}, Runway: ${latestFin?.runwayMonths ?? 0} mo.`,
          },
        ],
        fallbackContent: fallbackMemo,
      });

      return {
        data: {
          topic: body.topic,
          options: optionList,
          memo: completion.content,
          provider: completion.provider,
          modelId: completion.modelId,
        },
        error: null,
      };
    },
  );

  app.get("/feedback", { preHandler: [requirePermission("startup:read")] }, async (request) => {
    const items = await prisma.aiFeedbackOutcome.findMany({
      where: { organizationId: request.tenant!.organizationId },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    const avgRating =
      items.length > 0 ? round2(items.reduce((s, i) => s + i.rating, 0) / items.length) : 0;
    const helpfulPct =
      items.length > 0 ? Math.round((items.filter((i) => i.helpful).length / items.length) * 100) : 0;
    return { data: { total: items.length, avgRating, helpfulPct, items }, error: null };
  });

  app.post("/feedback", { preHandler: [requireTenant] }, async (request, reply) => {
    const body = z
      .object({
        featureKey: z.enum(["ask", "scenario", "decision_memo", "radar", "cfo_brief"]),
        rating: z.number().int().min(1).max(5).default(5),
        helpful: z.boolean().default(true),
        comment: z.string().optional(),
        outcomeNote: z.string().optional(),
      })
      .parse(request.body);

    const created = await prisma.aiFeedbackOutcome.create({
      data: {
        organizationId: request.tenant!.organizationId,
        userId: request.authUser!.id,
        ...body,
      },
    });
    return reply.status(201).send({ data: created, error: null });
  });
}
