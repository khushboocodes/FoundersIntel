import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";
import { emitOrgEvent } from "../../plugins/socket.js";
import { recordAuditEvent } from "../../lib/audit.js";

export async function fundingRoutes(app: FastifyInstance) {
  // Public/shared read-only combined VC directory (Global + India)
  app.get("/directory", async (request) => {
    const query = z
      .object({
        region: z.enum(["all", "global", "india"]).default("all"),
        q: z.string().trim().optional(),
        limit: z.coerce.number().int().min(1).max(100).default(24),
      })
      .parse(request.query);

    const investors = await prisma.investorDirectory.findMany({
      where: {
        ...(query.region !== "all" ? { region: query.region } : {}),
        ...(query.q
          ? {
              OR: [
                { name: { contains: query.q, mode: "insensitive" } },
                { city: { contains: query.q, mode: "insensitive" } },
                { country: { contains: query.q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ investments: "desc" }, { name: "asc" }],
      take: query.limit,
    });

    return { data: investors, error: null };
  });

  app.get("/benchmark-rounds", async (request) => {
    const query = z
      .object({
        stage: z.string().trim().optional(),
        sector: z.string().trim().optional(),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      })
      .parse(request.query);

    const rounds = await prisma.fundingBenchmarkRound.findMany({
      where: {
        ...(query.stage ? { stage: { contains: query.stage, mode: "insensitive" } } : {}),
        ...(query.sector ? { sector: { contains: query.sector, mode: "insensitive" } } : {}),
      },
      orderBy: { amountUsd: "desc" },
      take: query.limit,
    });
    return { data: rounds, error: null };
  });

  app.register(async (protectedApp) => {
    protectedApp.addHook("preHandler", requireAuth);

    // Rounds
    protectedApp.get("/rounds", { preHandler: [requirePermission("funding:read")] }, async (request) => {
      const rounds = await prisma.fundingRound.findMany({
        where: { organizationId: request.tenant!.organizationId },
        include: { relationships: { include: { investor: true } } },
        orderBy: { createdAt: "desc" },
      });
      return { data: rounds, error: null };
    });

    protectedApp.post("/rounds", { preHandler: [requirePermission("funding:write")] }, async (request, reply) => {
      const body = z
        .object({
          roundName: z.string().min(2),
          stage: z.string().default("seed"),
          targetAmount: z.number().positive(),
          raisedAmount: z.number().min(0).default(0),
          preMoneyValuation: z.number().positive().optional(),
          status: z.enum(["planned", "active", "closed"]).default("active"),
        })
        .parse(request.body);

      const orgId = request.tenant!.organizationId;
      const round = await prisma.fundingRound.create({
        data: { organizationId: orgId, ...body },
      });

      await recordAuditEvent({
        organizationId: orgId,
        actorUserId: request.authUser!.id,
        action: "funding.round_created",
        resourceType: "funding_round",
        resourceId: round.id,
      });
      emitOrgEvent(orgId, "funding:changed", { action: "round_created", round });
      emitOrgEvent(orgId, "dashboard:refresh", { reason: "funding_updated" });
      return reply.status(201).send({ data: round, error: null });
    });

    protectedApp.patch("/rounds/:id", { preHandler: [requirePermission("funding:write")] }, async (request) => {
      const { id } = request.params as { id: string };
      const orgId = request.tenant!.organizationId;
      const body = z
        .object({
          roundName: z.string().min(2).optional(),
          targetAmount: z.number().positive().optional(),
          raisedAmount: z.number().min(0).optional(),
          preMoneyValuation: z.number().positive().optional(),
          status: z.enum(["planned", "active", "closed"]).optional(),
        })
        .parse(request.body);

      const round = await prisma.fundingRound.update({
        where: { id, organizationId: orgId },
        data: body,
      });
      emitOrgEvent(orgId, "funding:changed", { action: "round_updated", round });
      emitOrgEvent(orgId, "dashboard:refresh", { reason: "funding_updated" });
      return { data: round, error: null };
    });

    protectedApp.delete("/rounds/:id", { preHandler: [requirePermission("funding:write")] }, async (request) => {
      const { id } = request.params as { id: string };
      await prisma.fundingRound.delete({
        where: { id, organizationId: request.tenant!.organizationId },
      });
      emitOrgEvent(request.tenant!.organizationId, "funding:changed", { action: "round_deleted", id });
      return { data: { deleted: true }, error: null };
    });

    // Investors
    protectedApp.get("/investors", { preHandler: [requirePermission("funding:read")] }, async (request) => {
      const investors = await prisma.investor.findMany({
        where: { organizationId: request.tenant!.organizationId },
        orderBy: { createdAt: "desc" },
      });
      return { data: investors, error: null };
    });

    protectedApp.post("/investors", { preHandler: [requirePermission("funding:write")] }, async (request, reply) => {
      const body = z
        .object({
          name: z.string().min(2),
          firm: z.string().optional(),
          email: z.string().email().optional(),
          type: z.enum(["angel", "vc", "syndicate", "institutional"]).default("vc"),
          checkSizeMin: z.number().min(0).optional(),
          checkSizeMax: z.number().min(0).optional(),
        })
        .parse(request.body);

      const investor = await prisma.investor.create({
        data: { organizationId: request.tenant!.organizationId, ...body },
      });
      return reply.status(201).send({ data: investor, error: null });
    });

    // Relationships
    protectedApp.get("/relationships", { preHandler: [requirePermission("funding:read")] }, async (request) => {
      const rels = await prisma.investorRelationship.findMany({
        where: { organizationId: request.tenant!.organizationId },
        include: { investor: true, fundingRound: true },
        orderBy: { updatedAt: "desc" },
      });
      return { data: rels, error: null };
    });

    protectedApp.post("/relationships", { preHandler: [requirePermission("funding:write")] }, async (request, reply) => {
      const body = z
        .object({
          investorId: z.string().uuid(),
          fundingRoundId: z.string().uuid().optional(),
          stage: z
            .enum(["prospect", "contacted", "pitched", "due_diligence", "committed", "passed"])
            .default("prospect"),
          committedAmount: z.number().min(0).default(0),
          equityPercent: z.number().min(0).max(100).default(0),
          notes: z.string().optional(),
        })
        .parse(request.body);

      const rel = await prisma.investorRelationship.create({
        data: {
          organizationId: request.tenant!.organizationId,
          ...body,
          lastContactedAt: new Date(),
        },
        include: { investor: true, fundingRound: true },
      });
      emitOrgEvent(request.tenant!.organizationId, "funding:changed", { action: "relationship_created", rel });
      return reply.status(201).send({ data: rel, error: null });
    });

    protectedApp.patch("/relationships/:id", { preHandler: [requirePermission("funding:write")] }, async (request) => {
      const { id } = request.params as { id: string };
      const body = z
        .object({
          stage: z
            .enum(["prospect", "contacted", "pitched", "due_diligence", "committed", "passed"])
            .optional(),
          committedAmount: z.number().min(0).optional(),
          equityPercent: z.number().min(0).max(100).optional(),
          notes: z.string().optional(),
        })
        .parse(request.body);

      const rel = await prisma.investorRelationship.update({
        where: { id, organizationId: request.tenant!.organizationId },
        data: { ...body, lastContactedAt: new Date() },
        include: { investor: true, fundingRound: true },
      });
      emitOrgEvent(request.tenant!.organizationId, "funding:changed", { action: "relationship_updated", rel });
      return { data: rel, error: null };
    });

    // Cap Table Export (CSV)
    protectedApp.get("/cap-table/export", { preHandler: [requirePermission("funding:read")] }, async (request, reply) => {
      const rels = await prisma.investorRelationship.findMany({
        where: {
          organizationId: request.tenant!.organizationId,
          stage: "committed",
        },
        include: { investor: true, fundingRound: true },
      });

      const header = "Investor,Firm,Type,Round,Committed USD,Equity %\n";
      const rows = rels
        .map((r) =>
          [
            `"${r.investor.name}"`,
            `"${r.investor.firm ?? ""}"`,
            r.investor.type,
            `"${r.fundingRound?.roundName ?? "N/A"}"`,
            r.committedAmount,
            r.equityPercent,
          ].join(","),
        )
        .join("\n");

      reply.header("Content-Type", "text/csv");
      reply.header("Content-Disposition", 'attachment; filename="cap-table.csv"');
      return reply.send(header + rows);
    });
  });
}
