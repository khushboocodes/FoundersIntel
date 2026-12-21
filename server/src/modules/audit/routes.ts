import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";

export async function auditRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get("/", { preHandler: [requirePermission("audit:read")] }, async (request) => {
    const query = z
      .object({
        action: z.string().optional(),
        limit: z.coerce.number().int().min(1).max(100).default(50),
      })
      .parse(request.query);

    const events = await prisma.auditEvent.findMany({
      where: {
        organizationId: request.tenant!.organizationId,
        ...(query.action ? { action: query.action } : {}),
      },
      include: { actorUser: { select: { id: true, fullName: true, email: true } } },
      orderBy: { createdAt: "desc" },
      take: query.limit,
    });
    return { data: events, error: null };
  });
}
