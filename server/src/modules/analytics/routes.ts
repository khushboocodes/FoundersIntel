import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";

export async function analyticsRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get("/dashboard", { preHandler: [requirePermission("analytics:read")] }, async (request) => {
    const orgId = request.tenant!.organizationId;

    const [tasks, milestones, financials, budgets, members, rounds, recentEvents] = await Promise.all([
      prisma.task.findMany({ where: { organizationId: orgId, deletedAt: null } }),
      prisma.milestone.findMany({ where: { organizationId: orgId } }),
      prisma.financialRecord.findMany({ where: { organizationId: orgId }, orderBy: { periodMonth: "asc" } }),
      prisma.budgetAndExpense.findMany({ where: { organizationId: orgId } }),
      prisma.organizationMembership.count({ where: { organizationId: orgId, status: "active" } }),
      prisma.fundingRound.findMany({ where: { organizationId: orgId } }),
      prisma.auditEvent.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

    const completedTasks = tasks.filter((t) => t.status === "done").length;
    const totalTasks = tasks.length;
    const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    const latestFinance = financials[financials.length - 1] ?? null;
    const totalRaised = rounds.reduce((sum, r) => sum + r.raisedAmount, 0);

    // Group budget spend by department
    const deptMap = new Map<string, { allocated: number; spent: number }>();
    for (const b of budgets) {
      const curr = deptMap.get(b.department) ?? { allocated: 0, spent: 0 };
      curr.allocated += b.allocatedAmount;
      curr.spent += b.spentAmount;
      deptMap.set(b.department, curr);
    }

    return {
      data: {
        summary: {
          goalCompletionRate: completionRate,
          teamMembers: members,
          tasksCompleted: completedTasks,
          totalTasks,
          cashBalance: latestFinance?.cashBalance ?? 0,
          monthlyBurn: latestFinance?.burnRate ?? 0,
          runwayMonths: latestFinance?.runwayMonths ?? 0,
          mrr: latestFinance?.mrr ?? 0,
          arr: latestFinance?.arr ?? 0,
          activeUsers: latestFinance?.activeUsers ?? 0,
          totalRaised,
        },
        financialTimeline: financials,
        departmentSpend: Array.from(deptMap.entries()).map(([department, totals]) => ({
          department,
          ...totals,
        })),
        milestones,
        recentActivity: recentEvents,
      },
      error: null,
    };
  });

  app.get("/kpis", { preHandler: [requirePermission("analytics:read")] }, async (request) => {
    const kpis = await prisma.goalAndKpi.findMany({
      where: { organizationId: request.tenant!.organizationId },
      orderBy: { recordedAt: "desc" },
    });
    return { data: kpis, error: null };
  });

  app.post("/kpis", { preHandler: [requirePermission("analytics:write")] }, async (request, reply) => {
    const body = z
      .object({
        name: z.string().min(2),
        category: z.enum(["revenue", "growth", "product", "efficiency"]),
        currentValue: z.number(),
        targetValue: z.number(),
        unit: z.string().default(""),
        period: z.string().default("monthly"),
      })
      .parse(request.body);

    const kpi = await prisma.goalAndKpi.create({
      data: { organizationId: request.tenant!.organizationId, ...body },
    });
    return reply.status(201).send({ data: kpi, error: null });
  });

  app.get("/export", { preHandler: [requirePermission("analytics:read")] }, async (request, reply) => {
    const financials = await prisma.financialRecord.findMany({
      where: { organizationId: request.tenant!.organizationId },
      orderBy: { periodMonth: "asc" },
    });

    const header = "Month,Revenue,Operating Cost,Cash Balance,Burn Rate,Runway Months,Active Users\n";
    const rows = financials
      .map((f) =>
        [
          f.periodMonth,
          f.revenue,
          f.operatingCost,
          f.cashBalance,
          f.burnRate,
          f.runwayMonths,
          f.activeUsers,
        ].join(","),
      )
      .join("\n");

    reply.header("Content-Type", "text/csv");
    reply.header("Content-Disposition", 'attachment; filename="foundersintel-analytics.csv"');
    return reply.send(header + rows);
  });
}
