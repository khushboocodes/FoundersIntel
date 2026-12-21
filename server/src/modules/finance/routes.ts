import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";
import { emitOrgEvent } from "../../plugins/socket.js";
import { recordAuditEvent } from "../../lib/audit.js";

export async function financeRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  // Financial Records
  app.get("/records", { preHandler: [requirePermission("finance:read")] }, async (request) => {
    const records = await prisma.financialRecord.findMany({
      where: { organizationId: request.tenant!.organizationId },
      orderBy: { periodMonth: "asc" },
    });
    return { data: records, error: null };
  });

  app.post("/records", { preHandler: [requirePermission("finance:write")] }, async (request, reply) => {
    const body = z
      .object({
        periodMonth: z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM format"),
        revenue: z.number().min(0).default(0),
        operatingCost: z.number().min(0).default(0),
        cashBalance: z.number().min(0).default(0),
        burnRate: z.number().min(0).optional(),
        activeUsers: z.number().int().min(0).default(0),
        mrr: z.number().min(0).optional(),
      })
      .parse(request.body);

    const orgId = request.tenant!.organizationId;
    const netBurn = body.burnRate ?? Math.max(0, body.operatingCost - body.revenue);
    const runwayMonths = netBurn > 0 ? Number((body.cashBalance / netBurn).toFixed(1)) : 24;
    const mrr = body.mrr ?? body.revenue;

    const record = await prisma.financialRecord.upsert({
      where: { organizationId_periodMonth: { organizationId: orgId, periodMonth: body.periodMonth } },
      update: {
        revenue: body.revenue,
        operatingCost: body.operatingCost,
        cashBalance: body.cashBalance,
        burnRate: netBurn,
        runwayMonths,
        mrr,
        arr: mrr * 12,
        activeUsers: body.activeUsers,
      },
      create: {
        organizationId: orgId,
        periodMonth: body.periodMonth,
        revenue: body.revenue,
        operatingCost: body.operatingCost,
        cashBalance: body.cashBalance,
        burnRate: netBurn,
        runwayMonths,
        mrr,
        arr: mrr * 12,
        activeUsers: body.activeUsers,
      },
    });

    emitOrgEvent(orgId, "finance:changed", { action: "record_upserted", record });
    emitOrgEvent(orgId, "dashboard:refresh", { reason: "finance_updated" });
    return reply.status(201).send({ data: record, error: null });
  });

  // Budgets & Expenses
  app.get("/budgets", { preHandler: [requirePermission("finance:read")] }, async (request) => {
    const query = z.object({ periodMonth: z.string().optional() }).parse(request.query);
    const budgets = await prisma.budgetAndExpense.findMany({
      where: {
        organizationId: request.tenant!.organizationId,
        ...(query.periodMonth ? { periodMonth: query.periodMonth } : {}),
      },
      orderBy: [{ department: "asc" }, { category: "asc" }],
    });
    return { data: budgets, error: null };
  });

  app.post("/budgets", { preHandler: [requirePermission("finance:write")] }, async (request, reply) => {
    const body = z
      .object({
        department: z.string().min(1),
        category: z.string().min(1),
        allocatedAmount: z.number().min(0),
        spentAmount: z.number().min(0).default(0),
        periodMonth: z.string().regex(/^\d{4}-\d{2}$/),
        notes: z.string().optional(),
      })
      .parse(request.body);

    const orgId = request.tenant!.organizationId;
    const budget = await prisma.budgetAndExpense.create({
      data: { organizationId: orgId, ...body },
    });

    emitOrgEvent(orgId, "finance:changed", { action: "budget_created", budget });
    emitOrgEvent(orgId, "dashboard:refresh", { reason: "budget_updated" });
    return reply.status(201).send({ data: budget, error: null });
  });

  app.patch("/budgets/:id", { preHandler: [requirePermission("finance:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const body = z
      .object({
        allocatedAmount: z.number().min(0).optional(),
        spentAmount: z.number().min(0).optional(),
        isAiOptimized: z.boolean().optional(),
        notes: z.string().optional(),
      })
      .parse(request.body);

    const budget = await prisma.budgetAndExpense.update({
      where: { id, organizationId: orgId },
      data: body,
    });

    await recordAuditEvent({
      organizationId: orgId,
      actorUserId: request.authUser!.id,
      action: "budget.updated",
      resourceType: "budget_and_expense",
      resourceId: id,
    });
    emitOrgEvent(orgId, "finance:changed", { action: "budget_updated", budget });
    emitOrgEvent(orgId, "dashboard:refresh", { reason: "budget_updated" });
    return { data: budget, error: null };
  });

  app.delete("/budgets/:id", { preHandler: [requirePermission("finance:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    await prisma.budgetAndExpense.delete({
      where: { id, organizationId: request.tenant!.organizationId },
    });
    emitOrgEvent(request.tenant!.organizationId, "finance:changed", { action: "budget_deleted", id });
    return { data: { deleted: true }, error: null };
  });
}
