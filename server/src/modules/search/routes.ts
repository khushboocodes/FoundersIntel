import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requireTenant } from "../../middleware/tenant.js";

export async function searchRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  app.addHook("preHandler", requireTenant);

  app.get("/", async (request) => {
    const { q } = z.object({ q: z.string().trim().min(1) }).parse(request.query);
    const orgId = request.tenant!.organizationId;

    const [tasks, pitches, investors, documents, members] = await Promise.all([
      prisma.task.findMany({
        where: {
          organizationId: orgId,
          deletedAt: null,
          title: { contains: q, mode: "insensitive" },
        },
        select: { id: true, title: true, status: true },
        take: 5,
      }),
      prisma.pitch.findMany({
        where: {
          organizationId: orgId,
          deletedAt: null,
          title: { contains: q, mode: "insensitive" },
        },
        select: { id: true, title: true, status: true },
        take: 5,
      }),
      prisma.investor.findMany({
        where: {
          organizationId: orgId,
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { firm: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true, name: true, firm: true },
        take: 5,
      }),
      prisma.document.findMany({
        where: {
          organizationId: orgId,
          fileName: { contains: q, mode: "insensitive" },
        },
        select: { id: true, fileName: true, category: true },
        take: 5,
      }),
      prisma.organizationMembership.findMany({
        where: {
          organizationId: orgId,
          user: { fullName: { contains: q, mode: "insensitive" } },
        },
        include: { user: { select: { id: true, fullName: true, email: true } } },
        take: 5,
      }),
    ]);

    return {
      data: { tasks, pitches, investors, documents, members },
      error: null,
    };
  });
}
