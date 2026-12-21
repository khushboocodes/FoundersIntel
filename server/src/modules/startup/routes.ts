import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";

export async function startupRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get("/profile", { preHandler: [requirePermission("startup:read")] }, async (request) => {
    const orgId = request.tenant!.organizationId;
    const profile = await prisma.startupProfile.upsert({
      where: { organizationId: orgId },
      update: {},
      create: { organizationId: orgId },
    });
    return { data: profile, error: null };
  });

  app.put("/profile", { preHandler: [requirePermission("startup:write")] }, async (request) => {
    const orgId = request.tenant!.organizationId;
    const body = z
      .object({
        tagline: z.string().optional(),
        problem: z.string().optional(),
        solution: z.string().optional(),
        targetMarket: z.string().optional(),
        transparencyScore: z.number().int().min(0).max(100).optional(),
        teamSize: z.number().int().min(1).optional(),
      })
      .parse(request.body);

    const profile = await prisma.startupProfile.upsert({
      where: { organizationId: orgId },
      update: body,
      create: { organizationId: orgId, ...body },
    });
    return { data: profile, error: null };
  });

  app.get("/dna", { preHandler: [requirePermission("startup:read")] }, async (request) => {
    const orgId = request.tenant!.organizationId;
    const [latest, businessModel, profile] = await Promise.all([
      prisma.startupDnaRecord.findFirst({
        where: { organizationId: orgId },
        orderBy: { computedAt: "desc" },
      }),
      prisma.businessModel.findUnique({ where: { organizationId: orgId } }),
      prisma.startupProfile.findUnique({ where: { organizationId: orgId } }),
    ]);
    return { data: { dna: latest, businessModel, profile }, error: null };
  });

  app.post("/dna/recompute", { preHandler: [requirePermission("startup:write")] }, async (request) => {
    const orgId = request.tenant!.organizationId;
    const [tasks, latestFinance] = await Promise.all([
      prisma.task.findMany({ where: { organizationId: orgId, deletedAt: null } }),
      prisma.financialRecord.findFirst({
        where: { organizationId: orgId },
        orderBy: { periodMonth: "desc" },
      }),
    ]);

    const doneCount = tasks.filter((t) => t.status === "done").length;
    const velocityScore = tasks.length > 0 ? Math.min(100, Math.round((doneCount / tasks.length) * 100) + 15) : 78;

    const record = await prisma.startupDnaRecord.create({
      data: {
        organizationId: orgId,
        founderArchetype: "Builder-Optimizer",
        executionVelocityScore: velocityScore,
        pmfSignals: {
          runwayMonths: latestFinance?.runwayMonths ?? 18,
          mrr: latestFinance?.mrr ?? 0,
          activeUsers: latestFinance?.activeUsers ?? 0,
        },
        strengths: [
          `Execution completion at ${velocityScore}% score`,
          latestFinance && latestFinance.runwayMonths >= 12
            ? `Healthy ${latestFinance.runwayMonths} months cash runway`
            : "Lean early-stage operating structure",
        ],
        risks: [
          tasks.filter((t) => t.status !== "done" && t.priority === "urgent").length > 0
            ? "Urgent operational tasks pending completion"
            : "Monitor customer acquisition efficiency closely",
        ],
      },
    });
    return { data: record, error: null };
  });

  app.get("/business-model", { preHandler: [requirePermission("startup:read")] }, async (request) => {
    const orgId = request.tenant!.organizationId;
    const bm = await prisma.businessModel.upsert({
      where: { organizationId: orgId },
      update: {},
      create: {
        organizationId: orgId,
        revenueStreams: ["B2B SaaS Subscription"],
        pricingTiers: [{ name: "Pro", price: 49 }, { name: "Enterprise", price: 149 }],
      },
    });
    return { data: bm, error: null };
  });

  app.put("/business-model", { preHandler: [requirePermission("startup:write")] }, async (request) => {
    const orgId = request.tenant!.organizationId;
    const body = z
      .object({
        revenueStreams: z.array(z.string()).optional(),
        pricingTiers: z.array(z.any()).optional(),
        cac: z.number().min(0).optional(),
        ltv: z.number().min(0).optional(),
        paybackMonths: z.number().min(0).optional(),
        grossMargin: z.number().min(0).max(100).optional(),
        nps: z.number().int().min(-100).max(100).optional(),
      })
      .parse(request.body);

    const bm = await prisma.businessModel.upsert({
      where: { organizationId: orgId },
      update: body,
      create: {
        organizationId: orgId,
        revenueStreams: body.revenueStreams ?? ["B2B SaaS Subscription"],
        pricingTiers: body.pricingTiers ?? [],
        cac: body.cac ?? 0,
        ltv: body.ltv ?? 0,
        paybackMonths: body.paybackMonths ?? 0,
        grossMargin: body.grossMargin ?? 0,
        nps: body.nps ?? 0,
      },
    });
    return { data: bm, error: null };
  });

  app.get("/validations", { preHandler: [requirePermission("startup:read")] }, async (request) => {
    const assessments = await prisma.validationAssessment.findMany({
      where: { organizationId: request.tenant!.organizationId },
      orderBy: { assessedAt: "desc" },
      take: 10,
    });
    return { data: assessments, error: null };
  });

  app.post("/validations/run", { preHandler: [requirePermission("startup:write")] }, async (request) => {
    const orgId = request.tenant!.organizationId;
    const body = z
      .object({
        assessmentType: z.enum(["pmf", "series_a_readiness", "investor_readiness"]).default("series_a_readiness"),
      })
      .parse(request.body ?? {});

    const [org, bm, finance, tasks, rounds] = await Promise.all([
      prisma.organization.findUnique({ where: { id: orgId } }),
      prisma.businessModel.findUnique({ where: { organizationId: orgId } }),
      prisma.financialRecord.findFirst({ where: { organizationId: orgId }, orderBy: { periodMonth: "desc" } }),
      prisma.task.findMany({ where: { organizationId: orgId, deletedAt: null } }),
      prisma.fundingRound.findMany({ where: { organizationId: orgId } }),
    ]);

    const stage = org?.stage === "pre-seed" || org?.stage === "series-a" ? org.stage : "seed";
    const stageBenchmarks = await prisma.saasBenchmark.findMany({ where: { stage } });
    const getMedian = (name: string, fallback: number) =>
      stageBenchmarks.find((b) => b.metricName === name)?.median ?? fallback;

    const npsTarget = getMedian("nps", 55);
    const runwayTarget = getMedian("runway_months", 18);
    const marginTarget = getMedian("gross_margin", 76);

    const pmfScore = bm && bm.nps >= npsTarget ? 92 : bm && bm.nps >= npsTarget * 0.7 ? 76 : 60;
    const efficiencyScore =
      finance && finance.runwayMonths >= runwayTarget
        ? 90
        : finance && finance.runwayMonths >= runwayTarget * 0.65
          ? 74
          : 55;
    const marginBonus = bm && bm.grossMargin >= marginTarget ? 5 : 0;
    const execScore =
      tasks.length > 0
        ? Math.min(95, 55 + marginBonus + Math.round((tasks.filter((t) => t.status === "done").length / tasks.length) * 35))
        : 75;
    const fundingScore = rounds.length > 0 ? 82 : 60;
    const overall = Math.round((pmfScore + efficiencyScore + execScore + fundingScore) / 4);

    const created = await prisma.validationAssessment.create({
      data: {
        organizationId: orgId,
        assessmentType: body.assessmentType,
        score: overall,
        criteriaBreakdown: [
          { category: `Product-Market Fit (NPS vs ${npsTarget} median)`, score: pmfScore, status: pmfScore >= 80 ? "ready" : "in-progress" },
          { category: `Capital Efficiency (Runway vs ${runwayTarget}m median)`, score: efficiencyScore, status: efficiencyScore >= 80 ? "ready" : "in-progress" },
          { category: `Execution Velocity (Margin vs ${marginTarget}%)`, score: execScore, status: execScore >= 80 ? "ready" : "in-progress" },
          { category: "Fundraising Readiness", score: fundingScore, status: fundingScore >= 80 ? "ready" : "in-progress" },
        ],
        recommendations: [
          `Benchmark target for ${stage}: Runway >= ${runwayTarget} months, Gross Margin >= ${marginTarget}%, NPS >= ${npsTarget}.`,
          "Close open high-priority execution milestones before next round outreach.",
        ],
      },
    });
    return { data: created, error: null };
  });
}
