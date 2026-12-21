import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";
import { emitOrgEvent } from "../../plugins/socket.js";
import { recordAuditEvent } from "../../lib/audit.js";

export async function taskRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get("/tasks", { preHandler: [requirePermission("tasks:read")] }, async (request) => {
    const query = z
      .object({
        status: z.enum(["todo", "in_progress", "done"]).optional(),
        priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
        search: z.string().optional(),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(50),
      })
      .parse(request.query);

    const orgId = request.tenant!.organizationId;
    const where = {
      organizationId: orgId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" as const } },
              { description: { contains: query.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [tasks, total] = await Promise.all([
      prisma.task.findMany({
        where,
        include: {
          assignee: { select: { id: true, fullName: true, email: true } },
          milestone: { select: { id: true, title: true } },
        },
        orderBy: [{ position: "asc" }, { createdAt: "desc" }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.task.count({ where }),
    ]);

    return {
      data: tasks,
      meta: { page: query.page, limit: query.limit, total },
      error: null,
    };
  });

  app.post("/tasks", { preHandler: [requirePermission("tasks:write")] }, async (request, reply) => {
    const body = z
      .object({
        title: z.string().min(1),
        description: z.string().optional(),
        status: z.enum(["todo", "in_progress", "done"]).default("todo"),
        priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
        assigneeId: z.string().uuid().nullable().optional(),
        milestoneId: z.string().uuid().nullable().optional(),
        dueDate: z.string().datetime().nullable().optional(),
        tags: z.array(z.string()).default([]),
      })
      .parse(request.body);

    const orgId = request.tenant!.organizationId;
    const task = await prisma.task.create({
      data: {
        organizationId: orgId,
        title: body.title,
        description: body.description,
        status: body.status,
        priority: body.priority,
        assigneeId: body.assigneeId ?? null,
        milestoneId: body.milestoneId ?? null,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        tags: body.tags,
      },
      include: { assignee: { select: { id: true, fullName: true, email: true } } },
    });

    emitOrgEvent(orgId, "tasks:changed", { action: "created", task });
    emitOrgEvent(orgId, "dashboard:refresh", { reason: "task_created" });
    return reply.status(201).send({ data: task, error: null });
  });

  app.patch("/tasks/:id", { preHandler: [requirePermission("tasks:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const body = z
      .object({
        title: z.string().min(1).optional(),
        description: z.string().nullable().optional(),
        status: z.enum(["todo", "in_progress", "done"]).optional(),
        priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
        assigneeId: z.string().uuid().nullable().optional(),
        milestoneId: z.string().uuid().nullable().optional(),
        dueDate: z.string().datetime().nullable().optional(),
        tags: z.array(z.string()).optional(),
        position: z.number().int().optional(),
      })
      .parse(request.body);

    const task = await prisma.task.update({
      where: { id, organizationId: orgId },
      data: {
        ...body,
        dueDate: body.dueDate !== undefined ? (body.dueDate ? new Date(body.dueDate) : null) : undefined,
      },
      include: { assignee: { select: { id: true, fullName: true, email: true } } },
    });

    emitOrgEvent(orgId, "tasks:changed", { action: "updated", task });
    emitOrgEvent(orgId, "dashboard:refresh", { reason: "task_updated" });
    return { data: task, error: null };
  });

  app.patch("/tasks/:id/reorder", { preHandler: [requirePermission("tasks:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const body = z
      .object({
        status: z.enum(["todo", "in_progress", "done"]),
        position: z.number().int().min(0),
      })
      .parse(request.body);

    const task = await prisma.task.update({
      where: { id, organizationId: orgId },
      data: { status: body.status, position: body.position },
    });

    emitOrgEvent(orgId, "tasks:changed", { action: "reordered", task });
    emitOrgEvent(orgId, "dashboard:refresh", { reason: "task_reordered" });
    return { data: task, error: null };
  });

  app.delete("/tasks/:id", { preHandler: [requirePermission("tasks:delete")] }, async (request) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;

    await prisma.task.update({
      where: { id, organizationId: orgId },
      data: { deletedAt: new Date() },
    });

    await recordAuditEvent({
      organizationId: orgId,
      actorUserId: request.authUser!.id,
      action: "task.deleted",
      resourceType: "task",
      resourceId: id,
    });

    emitOrgEvent(orgId, "tasks:changed", { action: "deleted", taskId: id });
    emitOrgEvent(orgId, "dashboard:refresh", { reason: "task_deleted" });
    return { data: { deleted: true }, error: null };
  });

  // Milestones
  app.get("/milestones", { preHandler: [requirePermission("tasks:read")] }, async (request) => {
    const milestones = await prisma.milestone.findMany({
      where: { organizationId: request.tenant!.organizationId },
      orderBy: { targetDate: "asc" },
    });
    return { data: milestones, error: null };
  });

  app.post("/milestones", { preHandler: [requirePermission("tasks:write")] }, async (request, reply) => {
    const body = z
      .object({
        title: z.string().min(2),
        description: z.string().optional(),
        targetDate: z.string().datetime().optional(),
        progressPercent: z.number().int().min(0).max(100).default(0),
      })
      .parse(request.body);

    const milestone = await prisma.milestone.create({
      data: {
        organizationId: request.tenant!.organizationId,
        title: body.title,
        description: body.description,
        targetDate: body.targetDate ? new Date(body.targetDate) : null,
        progressPercent: body.progressPercent,
        ownerId: request.authUser!.id,
      },
    });
    return reply.status(201).send({ data: milestone, error: null });
  });

  app.patch("/milestones/:id", { preHandler: [requirePermission("tasks:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const body = z
      .object({
        title: z.string().min(2).optional(),
        progressPercent: z.number().int().min(0).max(100).optional(),
        completedAt: z.string().datetime().nullable().optional(),
      })
      .parse(request.body);

    const milestone = await prisma.milestone.update({
      where: { id, organizationId: request.tenant!.organizationId },
      data: {
        ...body,
        completedAt: body.completedAt !== undefined ? (body.completedAt ? new Date(body.completedAt) : null) : undefined,
      },
    });
    return { data: milestone, error: null };
  });
}
