import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";
import { AppError } from "../../plugins/errorHandler.js";
import { emitOrgEvent } from "../../plugins/socket.js";
import { recordAuditEvent } from "../../lib/audit.js";
import { generateCompletion } from "../../lib/aiGateway.js";

function addMonths(periodMonth: string, offset: number): string {
  const [yStr, mStr] = periodMonth.split("-");
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + offset, 1));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function simulateProjection(params: {
  startPeriod: string;
  startRevenue: number;
  startCost: number;
  startCash: number;
  monthlyGrowthRatePct: number;
  monthlyCostGrowthPct: number;
  hiringDeltaCount: number;
  avgHireMonthlyCost: number;
  pricingDeltaPct: number;
  costReductionPct: number;
  horizonMonths: number;
}) {
  const points: Array<{
    periodMonth: string;
    projectedRevenue: number;
    projectedCost: number;
    projectedNetBurn: number;
    projectedCash: number;
    projectedRunwayMonths: number;
  }> = [];

  let revenue = params.startRevenue * (1 + params.pricingDeltaPct / 100);
  let cost =
    Math.max(0, params.startCost * (1 - params.costReductionPct / 100)) +
    params.hiringDeltaCount * params.avgHireMonthlyCost;
  let cash = params.startCash;
  let breakEvenMonth: string | null = null;
  let cashOutMonth: string | null = null;
  let peakBurn = 0;

  for (let i = 1; i <= params.horizonMonths; i++) {
    revenue = Math.max(0, revenue * (1 + params.monthlyGrowthRatePct / 100));
    cost = Math.max(0, cost * (1 + params.monthlyCostGrowthPct / 100));
    const netBurn = Math.max(0, cost - revenue);
    const netCashDelta = revenue - cost;
    cash = cash + netCashDelta;
    const runwayMonths = netBurn > 0 ? round2(Math.max(0, cash) / netBurn) : 36;
    const periodMonth = addMonths(params.startPeriod, i);

    if (revenue >= cost && !breakEvenMonth) breakEvenMonth = periodMonth;
    if (cash <= 0 && !cashOutMonth) cashOutMonth = periodMonth;
    if (netBurn > peakBurn) peakBurn = netBurn;

    points.push({
      periodMonth,
      projectedRevenue: round2(revenue),
      projectedCost: round2(cost),
      projectedNetBurn: round2(netBurn),
      projectedCash: round2(cash),
      projectedRunwayMonths: Math.min(60, runwayMonths),
    });
  }

  const last = points[points.length - 1];
  return {
    points,
    summary: {
      endCash: last?.projectedCash ?? params.startCash,
      endRevenue: last?.projectedRevenue ?? params.startRevenue,
      endArr: round2((last?.projectedRevenue ?? params.startRevenue) * 12),
      endRunwayMonths: last?.projectedRunwayMonths ?? 0,
      peakBurn: round2(peakBurn),
      breakEvenMonth,
      cashOutMonth,
    },
  };
}

function normalizeBenchmarkStage(stage: string): "pre-seed" | "seed" | "series-a" {
  if (stage === "pre-seed" || stage === "seed" || stage === "series-a") return stage;
  return "series-a";
}

export async function cfoRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  // ==========================================
  // 1. Revenue, Burn, Cash & Runway Forecasts
  // ==========================================

  app.get("/forecasts", { preHandler: [requirePermission("finance:read")] }, async (request) => {
    const query = z
      .object({
        scenarioType: z.enum(["base", "upside", "downside"]).optional(),
      })
      .parse(request.query);

    const orgId = request.tenant!.organizationId;
    const [forecasts, history] = await Promise.all([
      prisma.financialForecast.findMany({
        where: {
          organizationId: orgId,
          ...(query.scenarioType ? { scenarioType: query.scenarioType } : {}),
        },
        orderBy: [{ periodMonth: "asc" }, { scenarioType: "asc" }],
      }),
      prisma.financialRecord.findMany({
        where: { organizationId: orgId },
        orderBy: { periodMonth: "asc" },
      }),
    ]);

    return {
      data: {
        baseline: history[history.length - 1] ?? null,
        historyMonths: history.length,
        forecasts,
      },
      error: null,
    };
  });

  app.post(
    "/forecasts/generate",
    { preHandler: [requirePermission("finance:write")] },
    async (request, reply) => {
      const body = z
        .object({
          horizonMonths: z.number().int().min(3).max(24).default(12),
          baseGrowthRatePct: z.number().min(-20).max(100).optional(),
        })
        .parse(request.body ?? {});

      const orgId = request.tenant!.organizationId;
      const history = await prisma.financialRecord.findMany({
        where: { organizationId: orgId },
        orderBy: { periodMonth: "asc" },
      });

      const latest = history[history.length - 1];
      const startPeriod = latest?.periodMonth ?? new Date().toISOString().slice(0, 7);
      const startRevenue = latest?.revenue ?? 0;
      const startCost = latest?.operatingCost ?? latest?.burnRate ?? 0;
      const startCash = latest?.cashBalance ?? 0;

      // Derive MoM growth rate from last 2 recorded periods if not supplied
      let derivedGrowthPct = 8;
      if (history.length >= 2) {
        const prev = history[history.length - 2];
        if (prev.revenue > 0) {
          derivedGrowthPct = Math.max(-15, Math.min(40, ((startRevenue - prev.revenue) / prev.revenue) * 100));
        }
      }
      const baseGrowth = body.baseGrowthRatePct ?? round2(derivedGrowthPct);

      const scenarios: Array<{
        type: "base" | "upside" | "downside";
        growth: number;
        costGrowth: number;
      }> = [
        { type: "base", growth: baseGrowth, costGrowth: 1.5 },
        { type: "upside", growth: baseGrowth + 5, costGrowth: 1.0 },
        { type: "downside", growth: Math.max(-10, baseGrowth - 5), costGrowth: 2.5 },
      ];

      await prisma.$transaction(async (tx) => {
        await tx.financialForecast.deleteMany({ where: { organizationId: orgId } });
        const rows = scenarios.flatMap((sc) => {
          const sim = simulateProjection({
            startPeriod,
            startRevenue,
            startCost,
            startCash,
            monthlyGrowthRatePct: sc.growth,
            monthlyCostGrowthPct: sc.costGrowth,
            hiringDeltaCount: 0,
            avgHireMonthlyCost: 0,
            pricingDeltaPct: 0,
            costReductionPct: 0,
            horizonMonths: body.horizonMonths,
          });
          return sim.points.map((p) => ({
            organizationId: orgId,
            scenarioType: sc.type,
            ...p,
          }));
        });
        await tx.financialForecast.createMany({ data: rows });
      });

      const created = await prisma.financialForecast.findMany({
        where: { organizationId: orgId },
        orderBy: [{ periodMonth: "asc" }, { scenarioType: "asc" }],
      });

      await recordAuditEvent({
        organizationId: orgId,
        actorUserId: request.authUser!.id,
        action: "cfo.forecasts_generated",
        resourceType: "financial_forecast",
        diff: { horizonMonths: body.horizonMonths, baseGrowthRatePct: baseGrowth },
      });
      emitOrgEvent(orgId, "cfo:changed", { action: "forecasts_generated" });
      return reply.status(201).send({
        data: { baseGrowthRatePct: baseGrowth, horizonMonths: body.horizonMonths, forecasts: created },
        error: null,
      });
    },
  );

  // ==========================================
  // 2. Financial Scenario Planning ("What-If")
  // ==========================================

  app.get("/scenarios", { preHandler: [requirePermission("finance:read")] }, async (request) => {
    const scenarios = await prisma.financialScenario.findMany({
      where: { organizationId: request.tenant!.organizationId },
      orderBy: { createdAt: "desc" },
    });
    return { data: scenarios, error: null };
  });

  app.post("/scenarios", { preHandler: [requirePermission("finance:write")] }, async (request, reply) => {
    const body = z
      .object({
        name: z.string().min(2),
        description: z.string().optional(),
        monthlyGrowthRatePct: z.number().min(-30).max(100).default(10),
        hiringDeltaCount: z.number().int().min(-20).max(100).default(0),
        avgHireMonthlyCost: z.number().min(0).max(100_000).default(8000),
        pricingDeltaPct: z.number().min(-50).max(200).default(0),
        costReductionPct: z.number().min(0).max(80).default(0),
        horizonMonths: z.number().int().min(3).max(24).default(12),
      })
      .parse(request.body);

    const orgId = request.tenant!.organizationId;
    const latest = await prisma.financialRecord.findFirst({
      where: { organizationId: orgId },
      orderBy: { periodMonth: "desc" },
    });

    const sim = simulateProjection({
      startPeriod: latest?.periodMonth ?? new Date().toISOString().slice(0, 7),
      startRevenue: latest?.revenue ?? 0,
      startCost: latest?.operatingCost ?? latest?.burnRate ?? 0,
      startCash: latest?.cashBalance ?? 0,
      monthlyGrowthRatePct: body.monthlyGrowthRatePct,
      monthlyCostGrowthPct: 1,
      hiringDeltaCount: body.hiringDeltaCount,
      avgHireMonthlyCost: body.avgHireMonthlyCost,
      pricingDeltaPct: body.pricingDeltaPct,
      costReductionPct: body.costReductionPct,
      horizonMonths: body.horizonMonths,
    });

    const baselineRunway = latest?.runwayMonths ?? 0;
    const scenario = await prisma.financialScenario.create({
      data: {
        organizationId: orgId,
        ...body,
        summaryJson: {
          ...sim.summary,
          baselineRunwayMonths: baselineRunway,
          runwayDeltaMonths: round2(sim.summary.endRunwayMonths - baselineRunway),
          points: sim.points,
        },
      },
    });

    emitOrgEvent(orgId, "cfo:changed", { action: "scenario_created", id: scenario.id });
    return reply.status(201).send({ data: scenario, error: null });
  });

  app.delete("/scenarios/:id", { preHandler: [requirePermission("finance:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const existing = await prisma.financialScenario.findFirst({ where: { id, organizationId: orgId } });
    if (!existing) throw new AppError(404, "NOT_FOUND", "Financial scenario not found");
    await prisma.financialScenario.delete({ where: { id } });
    emitOrgEvent(orgId, "cfo:changed", { action: "scenario_deleted", id });
    return { data: { deleted: true }, error: null };
  });

  // ==========================================
  // 3. Automated Statements (P&L, Cash Flow, Balance Sheet)
  // ==========================================

  app.get("/statements", { preHandler: [requirePermission("finance:read")] }, async (request) => {
    const query = z
      .object({
        period: z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM format").optional(),
      })
      .parse(request.query);

    const orgId = request.tenant!.organizationId;
    const records = await prisma.financialRecord.findMany({
      where: { organizationId: orgId },
      orderBy: { periodMonth: "asc" },
    });

    if (records.length === 0) {
      return {
        data: { period: query.period ?? null, availablePeriods: [], pnl: null, cashFlow: null, balanceSheet: null },
        error: null,
      };
    }

    const availablePeriods = records.map((r) => r.periodMonth);
    const targetPeriod = query.period ?? availablePeriods[availablePeriods.length - 1];
    const currentIndex = records.findIndex((r) => r.periodMonth === targetPeriod);
    const current = currentIndex >= 0 ? records[currentIndex] : records[records.length - 1];
    const previous = currentIndex > 0 ? records[currentIndex - 1] : null;

    const [businessModel, budgets, fundingRounds] = await Promise.all([
      prisma.businessModel.findUnique({ where: { organizationId: orgId } }),
      prisma.budgetAndExpense.findMany({
        where: { organizationId: orgId, periodMonth: current.periodMonth },
      }),
      prisma.fundingRound.findMany({ where: { organizationId: orgId } }),
    ]);

    const grossMarginPct = businessModel?.grossMargin ?? 75;
    const revenue = current.revenue;
    const cogs = round2(revenue * (1 - Math.min(100, Math.max(0, grossMarginPct)) / 100));
    const grossProfit = round2(revenue - cogs);
    const opexTotal = round2(Math.max(0, current.operatingCost - cogs));
    const ebitda = round2(grossProfit - opexTotal);
    const netIncome = ebitda;

    const byDeptMap = new Map<string, number>();
    for (const b of budgets) {
      const amount = b.spentAmount > 0 ? b.spentAmount : b.allocatedAmount;
      byDeptMap.set(b.department, round2((byDeptMap.get(b.department) ?? 0) + amount));
    }

    const pnl = {
      periodMonth: current.periodMonth,
      revenue: round2(revenue),
      cogs,
      grossProfit,
      grossMarginPct: revenue > 0 ? round2((grossProfit / revenue) * 100) : grossMarginPct,
      operatingExpenses: opexTotal,
      departmentBreakdown: Array.from(byDeptMap.entries()).map(([department, amount]) => ({
        department,
        amount,
      })),
      ebitda,
      netIncome,
      netMarginPct: revenue > 0 ? round2((netIncome / revenue) * 100) : 0,
    };

    const openingCash = previous?.cashBalance ?? round2(current.cashBalance + current.burnRate);
    const operatingCashFlow = round2(revenue - current.operatingCost);
    const financingCashFlow = round2(current.cashBalance - openingCash - operatingCashFlow);

    const cashFlow = {
      periodMonth: current.periodMonth,
      openingCash: round2(openingCash),
      cashInflows: round2(revenue),
      cashOutflows: round2(current.operatingCost),
      operatingCashFlow,
      financingCashFlow: Math.abs(financingCashFlow) > 1 ? financingCashFlow : 0,
      netCashChange: round2(current.cashBalance - openingCash),
      closingCash: round2(current.cashBalance),
      runwayMonths: current.runwayMonths,
    };

    const paidInCapital = round2(fundingRounds.reduce((s, r) => s + r.raisedAmount, 0));
    const accountsReceivable = round2(revenue * 0.15);
    const totalAssets = round2(current.cashBalance + accountsReceivable);
    const accountsPayable = round2(current.operatingCost * 0.1);
    const totalLiabilities = accountsPayable;
    const totalEquity = round2(totalAssets - totalLiabilities);
    const retainedEarnings = round2(totalEquity - paidInCapital);

    const balanceSheet = {
      periodMonth: current.periodMonth,
      assets: {
        cashAndEquivalents: round2(current.cashBalance),
        accountsReceivable,
        totalAssets,
      },
      liabilities: {
        accountsPayable,
        totalLiabilities,
      },
      equity: {
        paidInCapital,
        retainedEarnings,
        totalEquity,
      },
    };

    // Persist snapshots idempotently
    await Promise.all([
      prisma.financialStatement.upsert({
        where: {
          organizationId_periodMonth_statementType: {
            organizationId: orgId,
            periodMonth: current.periodMonth,
            statementType: "pnl",
          },
        },
        update: { dataJson: pnl, generatedAt: new Date() },
        create: { organizationId: orgId, periodMonth: current.periodMonth, statementType: "pnl", dataJson: pnl },
      }),
      prisma.financialStatement.upsert({
        where: {
          organizationId_periodMonth_statementType: {
            organizationId: orgId,
            periodMonth: current.periodMonth,
            statementType: "cash_flow",
          },
        },
        update: { dataJson: cashFlow, generatedAt: new Date() },
        create: {
          organizationId: orgId,
          periodMonth: current.periodMonth,
          statementType: "cash_flow",
          dataJson: cashFlow,
        },
      }),
      prisma.financialStatement.upsert({
        where: {
          organizationId_periodMonth_statementType: {
            organizationId: orgId,
            periodMonth: current.periodMonth,
            statementType: "balance_sheet",
          },
        },
        update: { dataJson: balanceSheet, generatedAt: new Date() },
        create: {
          organizationId: orgId,
          periodMonth: current.periodMonth,
          statementType: "balance_sheet",
          dataJson: balanceSheet,
        },
      }),
    ]);

    return {
      data: { period: current.periodMonth, availablePeriods, pnl, cashFlow, balanceSheet },
      error: null,
    };
  });

  // ==========================================
  // 4. Risk Detection, Profitability & Allocation Optimization
  // ==========================================

  app.get("/risk-alerts", { preHandler: [requirePermission("finance:read")] }, async (request) => {
    const orgId = request.tenant!.organizationId;
    const [org, records, budgets, businessModel] = await Promise.all([
      prisma.organization.findUnique({ where: { id: orgId }, select: { stage: true, name: true } }),
      prisma.financialRecord.findMany({ where: { organizationId: orgId }, orderBy: { periodMonth: "asc" } }),
      prisma.budgetAndExpense.findMany({ where: { organizationId: orgId } }),
      prisma.businessModel.findUnique({ where: { organizationId: orgId } }),
    ]);

    const benchmarkStage = normalizeBenchmarkStage(org?.stage ?? "seed");
    const benchmarks = await prisma.saasBenchmark.findMany({ where: { stage: benchmarkStage } });
    const benchMap = new Map(benchmarks.map((b) => [b.metricName, b]));

    const latest = records[records.length - 1];
    const prev = records.length >= 2 ? records[records.length - 2] : null;
    const alerts: Array<{
      id: string;
      severity: "high" | "medium" | "low";
      category: string;
      title: string;
      detail: string;
      recommendation: string;
    }> = [];

    const runwayBench = benchMap.get("runway_months")?.median ?? 18;
    const gmBench = benchMap.get("gross_margin")?.median ?? 75;
    const latestRunway = latest?.runwayMonths ?? 0;
    const latestBurn = latest?.burnRate ?? 0;
    const latestRev = latest?.revenue ?? 0;
    const grossMargin = businessModel?.grossMargin ?? 75;

    if (latest && latestRunway > 0 && latestRunway < 9) {
      alerts.push({
        id: "runway-critical",
        severity: "high",
        category: "Runway",
        title: `Runway below 9 months (${latestRunway} mo)`,
        detail: `Current runway is ${latestRunway} months vs ${benchmarkStage.toUpperCase()} median of ${runwayBench} months.`,
        recommendation: "Cut discretionary spend by 15–20% or initiate fundraising outreach immediately.",
      });
    } else if (latest && latestRunway > 0 && latestRunway < runwayBench) {
      alerts.push({
        id: "runway-watch",
        severity: "medium",
        category: "Runway",
        title: `Runway below stage median (${latestRunway} mo vs ${runwayBench} mo)`,
        detail: `You have less buffer than the ${benchmarkStage.toUpperCase()} peer median.`,
        recommendation: "Plan fundraising 6 months ahead of runway threshold.",
      });
    }

    if (latest && prev && prev.burnRate > 0) {
      const burnDeltaPct = ((latest.burnRate - prev.burnRate) / prev.burnRate) * 100;
      if (burnDeltaPct > 15) {
        alerts.push({
          id: "burn-spike",
          severity: "high",
          category: "Burn Rate",
          title: `Burn spiked +${burnDeltaPct.toFixed(1)}% MoM`,
          detail: `Monthly burn jumped from $${prev.burnRate.toLocaleString()} to $${latest.burnRate.toLocaleString()}.`,
          recommendation: "Audit new vendor commitments and headcount expenses before closing the month.",
        });
      }
    }

    if (grossMargin < gmBench - 5) {
      alerts.push({
        id: "gross-margin-gap",
        severity: "medium",
        category: "Profitability",
        title: `Gross margin below peers (${grossMargin}% vs ${gmBench}%)`,
        detail: `Lower gross margin increases the capital needed to scale revenue.`,
        recommendation: "Review cloud infrastructure COGS and enterprise pricing tiers.",
      });
    }

    // Fund allocation utilization analysis
    const deptTotals = new Map<string, { allocated: number; spent: number }>();
    for (const b of budgets) {
      const curr = deptTotals.get(b.department) ?? { allocated: 0, spent: 0 };
      curr.allocated += b.allocatedAmount;
      curr.spent += b.spentAmount;
      deptTotals.set(b.department, curr);
    }

    const totalAllocated = Array.from(deptTotals.values()).reduce((s, d) => s + d.allocated, 0);
    const allocation = Array.from(deptTotals.entries()).map(([department, totals]) => {
      const utilizationPct = totals.allocated > 0 ? round2((totals.spent / totals.allocated) * 100) : 0;
      const sharePct = totalAllocated > 0 ? round2((totals.allocated / totalAllocated) * 100) : 0;
      if (utilizationPct > 100) {
        alerts.push({
          id: `overbudget-${department.toLowerCase()}`,
          severity: "medium",
          category: "Budget",
          title: `${department} over budget (${utilizationPct}%)`,
          detail: `Spent $${totals.spent.toLocaleString()} vs allocated $${totals.allocated.toLocaleString()}.`,
          recommendation: `Reallocate unused budget or cap discretionary ${department} spend.`,
        });
      }
      return {
        department,
        allocated: round2(totals.allocated),
        spent: round2(totals.spent),
        utilizationPct,
        sharePct,
        status: utilizationPct > 100 ? "over_budget" : utilizationPct > 85 ? "watch" : "optimal",
      };
    });

    const netArrAdded = prev ? Math.max(0, (latestRev - prev.revenue) * 12) : latestRev * 12;
    const burnMultiple = latestBurn > 0 && netArrAdded > 0 ? round2(latestBurn / (netArrAdded / 12)) : null;

    return {
      data: {
        stage: benchmarkStage,
        profitability: {
          revenue: round2(latestRev),
          arr: round2(latestRev * 12),
          netBurn: round2(latestBurn),
          cashBalance: round2(latest?.cashBalance ?? 0),
          runwayMonths: latestRunway,
          grossMarginPct: grossMargin,
          benchmarkGrossMarginPct: gmBench,
          benchmarkRunwayMonths: runwayBench,
          burnMultiple,
          netMarginPct:
            latestRev > 0 ? round2(((latestRev - (latest?.operatingCost ?? latestBurn)) / latestRev) * 100) : 0,
        },
        alerts,
        allocation,
      },
      error: null,
    };
  });

  app.post("/brief", { preHandler: [requirePermission("finance:read")] }, async (request) => {
    const orgId = request.tenant!.organizationId;
    const [org, records, bm] = await Promise.all([
      prisma.organization.findUnique({ where: { id: orgId }, select: { name: true, stage: true } }),
      prisma.financialRecord.findMany({ where: { organizationId: orgId }, orderBy: { periodMonth: "desc" }, take: 3 }),
      prisma.businessModel.findUnique({ where: { organizationId: orgId } }),
    ]);

    const latest = records[0];
    const cash = latest?.cashBalance ?? 0;
    const rev = latest?.revenue ?? 0;
    const burn = latest?.burnRate ?? 0;
    const runway = latest?.runwayMonths ?? 0;
    const gm = bm?.grossMargin ?? 75;

    const fallback = [
      `Executive CFO Brief — ${org?.name ?? "Workspace"} (${(org?.stage ?? "seed").toUpperCase()})`,
      `• Cash & Runway: $${cash.toLocaleString()} cash on hand with ${runway} months of runway at $${burn.toLocaleString()}/mo net burn.`,
      `• Revenue & Margins: $${rev.toLocaleString()} MRR ($${(rev * 12).toLocaleString()} ARR) with ${gm}% gross margin.`,
      `• Top Priority: ${runway < 12 ? "Extend runway above 15 months via burn discipline and early fundraise prep." : "Deploy capital efficiently into high-ROI growth channels while protecting gross margins."}`,
    ].join("\n");

    const completion = await generateCompletion({
      role: "reasoning",
      messages: [
        {
          role: "system",
          content:
            "You are an experienced startup AI CFO. Write a concise, sharp 4-bullet executive financial brief with actionable recommendations.",
        },
        {
          role: "user",
          content: `Company: ${org?.name}, Stage: ${org?.stage}, Revenue/MRR: $${rev}, Net Burn: $${burn}/mo, Cash: $${cash}, Runway: ${runway} months, Gross Margin: ${gm}%. Give key risks and top 2 actions.`,
        },
      ],
      fallbackContent: fallback,
    });

    return {
      data: {
        brief: completion.content,
        provider: completion.provider,
        modelId: completion.modelId,
        generatedAt: new Date().toISOString(),
      },
      error: null,
    };
  });
}
