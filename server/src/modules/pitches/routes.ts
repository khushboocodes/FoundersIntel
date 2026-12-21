import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { generateOpaqueToken } from "../../lib/jwt.js";
import { recordAuditEvent } from "../../lib/audit.js";
import { AppError } from "../../plugins/errorHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";

export async function pitchRoutes(app: FastifyInstance) {
  app.get("/pitches", { preHandler: [requireAuth, requirePermission("pitches:read")] }, async (request) => {
    const pitches = await prisma.pitch.findMany({
      where: { organizationId: request.tenant!.organizationId, deletedAt: null },
      include: { versions: { orderBy: { versionNumber: "desc" }, take: 5 } },
      orderBy: { updatedAt: "desc" },
    });
    return { data: pitches, error: null };
  });

  app.post("/pitches", { preHandler: [requireAuth, requirePermission("pitches:write")] }, async (request, reply) => {
    const body = z
      .object({
        title: z.string().min(2),
        slidesJson: z.array(z.any()).default([]),
        valuationProjection: z.array(z.any()).default([]),
      })
      .parse(request.body);

    const orgId = request.tenant!.organizationId;
    const pitch = await prisma.$transaction(async (tx) => {
      const created = await tx.pitch.create({
        data: {
          organizationId: orgId,
          title: body.title,
          createdById: request.authUser!.id,
        },
      });
      await tx.pitchVersion.create({
        data: {
          pitchId: created.id,
          versionNumber: 1,
          slidesJson: body.slidesJson,
          valuationProjection: body.valuationProjection,
          createdById: request.authUser!.id,
        },
      });
      return tx.pitch.findUnique({
        where: { id: created.id },
        include: { versions: true },
      });
    });

    return reply.status(201).send({ data: pitch, error: null });
  });

  app.post("/pitches/:id/versions", { preHandler: [requireAuth, requirePermission("pitches:write")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const pitch = await prisma.pitch.findFirst({ where: { id, organizationId: orgId, deletedAt: null } });
    if (!pitch) throw new AppError(404, "PITCH_NOT_FOUND", "Pitch not found");

    const latest = await prisma.pitchVersion.findFirst({
      where: { pitchId: id },
      orderBy: { versionNumber: "desc" },
    });

    const body = z
      .object({
        slidesJson: z.array(z.any()).default([]),
        valuationProjection: z.array(z.any()).default([]),
        documentId: z.string().uuid().optional(),
      })
      .parse(request.body);

    const version = await prisma.pitchVersion.create({
      data: {
        pitchId: id,
        versionNumber: (latest?.versionNumber ?? 0) + 1,
        slidesJson: body.slidesJson,
        valuationProjection: body.valuationProjection,
        documentId: body.documentId ?? null,
        createdById: request.authUser!.id,
      },
    });
    return reply.status(201).send({ data: version, error: null });
  });

  app.post("/pitches/:id/share-link", { preHandler: [requireAuth, requirePermission("pitches:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const { revoke } = z.object({ revoke: z.boolean().default(false) }).parse(request.body ?? {});
    const shareToken = revoke ? null : generateOpaqueToken().slice(0, 24);

    const updated = await prisma.pitch.update({
      where: { id, organizationId: request.tenant!.organizationId },
      data: { shareToken, isPublic: !revoke },
    });

    await recordAuditEvent({
      organizationId: request.tenant!.organizationId,
      actorUserId: request.authUser!.id,
      action: revoke ? "pitch.share_revoked" : "pitch.share_created",
      resourceType: "pitch",
      resourceId: id,
    });

    return { data: { shareToken: updated.shareToken, isPublic: updated.isPublic }, error: null };
  });

  app.delete("/pitches/:id", { preHandler: [requireAuth, requirePermission("pitches:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    await prisma.pitch.update({
      where: { id, organizationId: request.tenant!.organizationId },
      data: { deletedAt: new Date() },
    });
    return { data: { deleted: true }, error: null };
  });

  // Read-only Investor View (via shareToken or authenticated investor/member)
  app.get("/investor-view/:shareToken", async (request) => {
    const { shareToken } = request.params as { shareToken: string };
    const pitch = await prisma.pitch.findFirst({
      where: { shareToken, isPublic: true, deletedAt: null },
      include: {
        organization: { include: { startupProfile: true } },
        versions: { orderBy: { versionNumber: "desc" }, take: 1 },
      },
    });
    if (!pitch) throw new AppError(404, "SHARE_NOT_FOUND", "Invalid or revoked investor link");

    const orgId = pitch.organizationId;
    const [financials, milestones, rounds, bm] = await Promise.all([
      prisma.financialRecord.findMany({ where: { organizationId: orgId }, orderBy: { periodMonth: "asc" } }),
      prisma.milestone.findMany({ where: { organizationId: orgId }, orderBy: { targetDate: "asc" } }),
      prisma.fundingRound.findMany({ where: { organizationId: orgId } }),
      prisma.businessModel.findUnique({ where: { organizationId: orgId } }),
    ]);

    await recordAuditEvent({
      organizationId: orgId,
      action: "investor_view.accessed",
      resourceType: "pitch",
      resourceId: pitch.id,
      ipAddress: request.ip,
    });

    return {
      data: {
        organization: pitch.organization,
        pitchTitle: pitch.title,
        latestVersion: pitch.versions[0] ?? null,
        financials,
        milestones,
        rounds,
        businessModel: bm,
      },
      error: null,
    };
  });
}
