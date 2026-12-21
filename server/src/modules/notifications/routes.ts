import type { FastifyInstance } from "fastify";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requireTenant } from "../../middleware/tenant.js";

export async function notificationRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  app.addHook("preHandler", requireTenant);

  app.get("/", async (request) => {
    const notifications = await prisma.notification.findMany({
      where: {
        organizationId: request.tenant!.organizationId,
        userId: request.authUser!.id,
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    return { data: notifications, error: null };
  });

  app.patch("/:id/read", async (request) => {
    const { id } = request.params as { id: string };
    const updated = await prisma.notification.update({
      where: {
        id,
        organizationId: request.tenant!.organizationId,
        userId: request.authUser!.id,
      },
      data: { readAt: new Date() },
    });
    return { data: updated, error: null };
  });

  app.post("/read-all", async (request) => {
    await prisma.notification.updateMany({
      where: {
        organizationId: request.tenant!.organizationId,
        userId: request.authUser!.id,
        readAt: null,
      },
      data: { readAt: new Date() },
    });
    return { data: { updated: true }, error: null };
  });
}
