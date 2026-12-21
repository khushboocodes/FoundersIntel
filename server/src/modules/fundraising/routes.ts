import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";
import { AppError } from "../../plugins/errorHandler.js";
import { emitOrgEvent } from "../../plugins/socket.js";
import { recordAuditEvent } from "../../lib/audit.js";
import { generateCompletion } from "../../lib/aiGateway.js";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const DEFAULT_DD_ITEMS = [
  { category: "Corporate", title: "Certificate of Incorporation & Bylaws" },
  { category: "Corporate", title: "Cap Table & Option Pool Ledger" },
  { category: "Financial", title: "Historical P&L, Cash Flow & Balance Sheet (12–24 mo)" },
  { category: "Financial", title: "18-Month Financial Model & Runway Forecast" },
  { category: "Legal", title: "Signed SAFEs, Convertible Notes & Prior Term Sheets" },
  { category: "Legal", title: "Material Customer & Vendor Contracts" },
  { category: "IP", title: "Founder IP Assignment & NDA Agreements" },
  { category: "Product", title: "Product Roadmap & Architecture Overview" },
  { category: "HR", title: "Org Chart, Key Hires & Compensation Summary" },
  { category: "Corporate", title: "Investor Update Archive & Board Minutes" },
];

export async function fundraisingRoutes(app: FastifyInstance) {
  // Public shareable Data Room link (tracked access logs)
  app.get("/data-rooms/share/:shareToken", async (request) => {
    const { shareToken } = request.params as { shareToken: string };
    const query = z.object({ email: z.string().email().optional() }).parse(request.query);

    const room = await prisma.dataRoom.findUnique({
      where: { shareToken },
      include: {
        organization: { select: { id: true, name: true, stage: true, industry: true } },
        folders: { orderBy: { sortOrder: "asc" } },
      },
    });

    if (!room || !room.isActive) {
      throw new AppError(404, "NOT_FOUND", "Data room link is invalid or inactive");
    }
    if (room.expiresAt && room.expiresAt.getTime() < Date.now()) {
      throw new AppError(410, "LINK_EXPIRED", "This data room link has expired");
    }

    const allDocIds = Array.from(new Set(room.folders.flatMap((f) => f.documentIds)));
    const docs =
      allDocIds.length > 0
        ? await prisma.document.findMany({
            where: { organizationId: room.organizationId, id: { in: allDocIds } },
            select: { id: true, fileName: true, mimeType: true, sizeBytes: true, category: true, createdAt: true },
          })
        : [];
    const docMap = new Map(docs.map((d) => [d.id, d]));

    await prisma.dataRoomAccessLog.create({
      data: {
        dataRoomId: room.id,
        viewerEmail: query.email ?? null,
        ipAddress: request.ip,
        action: "view",
      },
    });

    return {
      data: {
        id: room.id,
        name: room.name,
        description: room.description,
        watermarkEnabled: room.watermarkEnabled,
        expiresAt: room.expiresAt,
        organization: room.organization,
        folders: room.folders.map((f) => ({
          id: f.id,
          name: f.name,
          documents: f.documentIds.map((id) => docMap.get(id)).filter(Boolean),
        })),
      },
      error: null,
    };
  });

  // Protected Tenant Routes (Fastify encapsulated scope)
  app.register(async (protectedApp) => {
    protectedApp.addHook("preHandler", requireAuth);

    // ==========================================
    // 1. Dynamic Cap Table, Grants & Convertibles
    // ==========================================

    protectedApp.get("/cap-table", { preHandler: [requirePermission("funding:read")] }, async (request) => {
      const orgId = request.tenant!.organizationId;
      const [shareholders, grants, convertibles, simulations] = await Promise.all([
        prisma.capTableShareholder.findMany({
          where: { organizationId: orgId },
          orderBy: [{ shares: "desc" }, { createdAt: "asc" }],
        }),
        prisma.equityGrant.findMany({
          where: { organizationId: orgId },
          include: { shareholder: { select: { id: true, name: true, holderType: true } } },
          orderBy: { grantDate: "desc" },
        }),
        prisma.convertibleInstrument.findMany({
          where: { organizationId: orgId },
          orderBy: { issuedDate: "desc" },
        }),
        prisma.dilutionSimulation.findMany({
          where: { organizationId: orgId },
          orderBy: { createdAt: "desc" },
          take: 10,
        }),
      ]);

      const totalShares = shareholders.reduce((s, sh) => s + sh.shares, 0);
      const outstandingSafeAmount = convertibles
        .filter((c) => c.status === "outstanding")
        .reduce((s, c) => s + c.principalAmount, 0);

      return {
        data: {
          totals: {
            totalShares,
            shareholderCount: shareholders.length,
            grantCount: grants.length,
            outstandingSafeAmount: round2(outstandingSafeAmount),
          },
          shareholders: shareholders.map((sh) => ({
            ...sh,
            ownershipPct: totalShares > 0 ? round2((sh.shares / totalShares) * 100) : 0,
          })),
          grants,
          convertibles,
          simulations,
        },
        error: null,
      };
    });

    protectedApp.post(
      "/cap-table/shareholders",
      { preHandler: [requirePermission("funding:write")] },
      async (request, reply) => {
        const body = z
          .object({
            name: z.string().min(2),
            email: z.string().email().optional(),
            holderType: z.enum(["founder", "investor", "employee", "advisor", "pool"]).default("founder"),
            shareClass: z.enum(["common", "preferred_seed", "preferred_a", "options"]).default("common"),
            shares: z.number().min(0),
            issuePrice: z.number().min(0).default(0),
            vestedPercent: z.number().min(0).max(100).default(100),
          })
          .parse(request.body);

        const orgId = request.tenant!.organizationId;
        const created = await prisma.capTableShareholder.create({
          data: { organizationId: orgId, ...body },
        });
        emitOrgEvent(orgId, "fundraising:changed", { action: "shareholder_created" });
        return reply.status(201).send({ data: created, error: null });
      },
    );

    protectedApp.patch(
      "/cap-table/shareholders/:id",
      { preHandler: [requirePermission("funding:write")] },
      async (request) => {
        const { id } = request.params as { id: string };
        const orgId = request.tenant!.organizationId;
        const existing = await prisma.capTableShareholder.findFirst({ where: { id, organizationId: orgId } });
        if (!existing) throw new AppError(404, "NOT_FOUND", "Shareholder not found");

        const body = z
          .object({
            name: z.string().min(2).optional(),
            shares: z.number().min(0).optional(),
            vestedPercent: z.number().min(0).max(100).optional(),
            shareClass: z.enum(["common", "preferred_seed", "preferred_a", "options"]).optional(),
          })
          .parse(request.body);

        const updated = await prisma.capTableShareholder.update({ where: { id }, data: body });
        emitOrgEvent(orgId, "fundraising:changed", { action: "shareholder_updated" });
        return { data: updated, error: null };
      },
    );

    protectedApp.delete(
      "/cap-table/shareholders/:id",
      { preHandler: [requirePermission("funding:write")] },
      async (request) => {
        const { id } = request.params as { id: string };
        const orgId = request.tenant!.organizationId;
        const existing = await prisma.capTableShareholder.findFirst({ where: { id, organizationId: orgId } });
        if (!existing) throw new AppError(404, "NOT_FOUND", "Shareholder not found");
        await prisma.capTableShareholder.delete({ where: { id } });
        emitOrgEvent(orgId, "fundraising:changed", { action: "shareholder_deleted" });
        return { data: { deleted: true }, error: null };
      },
    );

    protectedApp.post(
      "/cap-table/grants",
      { preHandler: [requirePermission("funding:write")] },
      async (request, reply) => {
        const body = z
          .object({
            shareholderId: z.string().uuid(),
            grantType: z.enum(["iso", "nso", "rsu", "common_stock"]).default("iso"),
            sharesGranted: z.number().positive(),
            strikePrice: z.number().min(0).default(0),
            vestingMonths: z.number().int().min(1).max(120).default(48),
            cliffMonths: z.number().int().min(0).max(48).default(12),
            grantDate: z.string().min(4),
          })
          .parse(request.body);

        const orgId = request.tenant!.organizationId;
        const sh = await prisma.capTableShareholder.findFirst({
          where: { id: body.shareholderId, organizationId: orgId },
        });
        if (!sh) throw new AppError(404, "NOT_FOUND", "Shareholder not found");

        const grant = await prisma.equityGrant.create({
          data: {
            organizationId: orgId,
            shareholderId: body.shareholderId,
            grantType: body.grantType,
            sharesGranted: body.sharesGranted,
            strikePrice: body.strikePrice,
            vestingMonths: body.vestingMonths,
            cliffMonths: body.cliffMonths,
            grantDate: new Date(body.grantDate),
          },
          include: { shareholder: { select: { id: true, name: true, holderType: true } } },
        });
        emitOrgEvent(orgId, "fundraising:changed", { action: "grant_created" });
        return reply.status(201).send({ data: grant, error: null });
      },
    );

    protectedApp.delete(
      "/cap-table/grants/:id",
      { preHandler: [requirePermission("funding:write")] },
      async (request) => {
        const { id } = request.params as { id: string };
        const orgId = request.tenant!.organizationId;
        const existing = await prisma.equityGrant.findFirst({ where: { id, organizationId: orgId } });
        if (!existing) throw new AppError(404, "NOT_FOUND", "Equity grant not found");
        await prisma.equityGrant.delete({ where: { id } });
        emitOrgEvent(orgId, "fundraising:changed", { action: "grant_deleted" });
        return { data: { deleted: true }, error: null };
      },
    );

    protectedApp.post(
      "/cap-table/convertibles",
      { preHandler: [requirePermission("funding:write")] },
      async (request, reply) => {
        const body = z
          .object({
            investorName: z.string().min(2),
            instrumentType: z
              .enum(["safe_post_money", "safe_pre_money", "convertible_note"])
              .default("safe_post_money"),
            principalAmount: z.number().positive(),
            valuationCap: z.number().positive().optional(),
            discountPct: z.number().min(0).max(50).default(20),
            interestRatePct: z.number().min(0).max(20).default(0),
            issuedDate: z.string().min(4),
          })
          .parse(request.body);

        const orgId = request.tenant!.organizationId;
        const item = await prisma.convertibleInstrument.create({
          data: {
            organizationId: orgId,
            ...body,
            issuedDate: new Date(body.issuedDate),
          },
        });
        emitOrgEvent(orgId, "fundraising:changed", { action: "convertible_created" });
        return reply.status(201).send({ data: item, error: null });
      },
    );

    protectedApp.delete(
      "/cap-table/convertibles/:id",
      { preHandler: [requirePermission("funding:write")] },
      async (request) => {
        const { id } = request.params as { id: string };
        const orgId = request.tenant!.organizationId;
        const existing = await prisma.convertibleInstrument.findFirst({
          where: { id, organizationId: orgId },
        });
        if (!existing) throw new AppError(404, "NOT_FOUND", "Convertible instrument not found");
        await prisma.convertibleInstrument.delete({ where: { id } });
        emitOrgEvent(orgId, "fundraising:changed", { action: "convertible_deleted" });
        return { data: { deleted: true }, error: null };
      },
    );

    // ==========================================
    // 2. Equity Dilution Simulator (SAFE + Priced Round)
    // ==========================================

    protectedApp.post(
      "/cap-table/dilution-simulate",
      { preHandler: [requirePermission("funding:write")] },
      async (request, reply) => {
        const body = z
          .object({
            name: z.string().min(2).default("Series A Term Sheet"),
            preMoneyValuation: z.number().positive(),
            newInvestmentAmount: z.number().positive(),
            optionPoolPct: z.number().min(0).max(40).default(10),
            save: z.boolean().default(true),
          })
          .parse(request.body);

        const orgId = request.tenant!.organizationId;
        const [shareholders, convertibles] = await Promise.all([
          prisma.capTableShareholder.findMany({ where: { organizationId: orgId } }),
          prisma.convertibleInstrument.findMany({
            where: { organizationId: orgId, status: "outstanding" },
          }),
        ]);

        const baseShares = shareholders.reduce((s, sh) => s + sh.shares, 0) || 10_000_000;
        const postMoneyValuation = body.preMoneyValuation + body.newInvestmentAmount;
        const newInvestorPctRaw = body.newInvestmentAmount / postMoneyValuation;

        // Calculate SAFE / convertible ownership at min(cap, discounted priced round)
        const safeConversions = convertibles.map((c) => {
          const discountedPrice = body.preMoneyValuation * (1 - c.discountPct / 100);
          const effectiveVal = c.valuationCap ? Math.min(c.valuationCap, discountedPrice) : discountedPrice;
          const pct = Math.min(0.49, c.principalAmount / effectiveVal);
          return {
            id: c.id,
            investorName: c.investorName,
            instrumentType: c.instrumentType,
            principalAmount: c.principalAmount,
            effectiveValuation: round2(effectiveVal),
            ownershipPct: round2(pct * 100),
          };
        });

        const totalSafePct = Math.min(
          0.45,
          safeConversions.reduce((s, c) => s + c.ownershipPct / 100, 0),
        );
        const optionPoolPctFrac = body.optionPoolPct / 100;
        const existingRetention = Math.max(0.05, 1 - newInvestorPctRaw - totalSafePct - optionPoolPctFrac);

        const breakdown = [
          ...(shareholders.length > 0
            ? shareholders.map((sh) => {
                const prePct = sh.shares / baseShares;
                return {
                  label: sh.name,
                  group: sh.holderType,
                  prePct: round2(prePct * 100),
                  postPct: round2(prePct * existingRetention * 100),
                  dilutionPct: round2((prePct - prePct * existingRetention) * 100),
                };
              })
            : [
                {
                  label: "Existing Founders & Team",
                  group: "founder",
                  prePct: 100,
                  postPct: round2(existingRetention * 100),
                  dilutionPct: round2((1 - existingRetention) * 100),
                },
              ]),
          ...safeConversions.map((c) => ({
            label: `${c.investorName} (${c.instrumentType.replaceAll("_", " ")})`,
            group: "safe",
            prePct: 0,
            postPct: c.ownershipPct,
            dilutionPct: 0,
          })),
          ...(body.optionPoolPct > 0
            ? [
                {
                  label: "Option Pool Top-Up",
                  group: "pool",
                  prePct: 0,
                  postPct: round2(body.optionPoolPct),
                  dilutionPct: 0,
                },
              ]
            : []),
          {
            label: "New Priced Round Investor",
            group: "new_investor",
            prePct: 0,
            postPct: round2(newInvestorPctRaw * 100),
            dilutionPct: 0,
          },
        ];

        const resultJson = {
          preMoneyValuation: body.preMoneyValuation,
          newInvestmentAmount: body.newInvestmentAmount,
          postMoneyValuation,
          optionPoolPct: body.optionPoolPct,
          existingRetentionPct: round2(existingRetention * 100),
          newInvestorPct: round2(newInvestorPctRaw * 100),
          safeTotalPct: round2(totalSafePct * 100),
          sharePriceEstimate: round2(body.preMoneyValuation / baseShares),
          breakdown,
          safeConversions,
        };

        let saved = null;
        if (body.save) {
          saved = await prisma.dilutionSimulation.create({
            data: {
              organizationId: orgId,
              name: body.name,
              preMoneyValuation: body.preMoneyValuation,
              newInvestmentAmount: body.newInvestmentAmount,
              optionPoolPct: body.optionPoolPct,
              resultJson,
            },
          });
          emitOrgEvent(orgId, "fundraising:changed", { action: "dilution_simulated" });
        }

        return reply.status(201).send({ data: { simulation: saved, result: resultJson }, error: null });
      },
    );

    // ==========================================
    // 3. Secure Data Rooms & Access Logs
    // ==========================================

    protectedApp.get("/data-rooms", { preHandler: [requirePermission("funding:read")] }, async (request) => {
      const rooms = await prisma.dataRoom.findMany({
        where: { organizationId: request.tenant!.organizationId },
        include: {
          folders: { orderBy: { sortOrder: "asc" } },
          accessLogs: { orderBy: { accessedAt: "desc" }, take: 20 },
        },
        orderBy: { createdAt: "desc" },
      });
      return { data: rooms, error: null };
    });

    protectedApp.post("/data-rooms", { preHandler: [requirePermission("funding:write")] }, async (request, reply) => {
      const body = z
        .object({
          name: z.string().min(2),
          description: z.string().optional(),
          watermarkEnabled: z.boolean().default(true),
          expiresInDays: z.number().int().min(1).max(365).default(30),
        })
        .parse(request.body);

      const orgId = request.tenant!.organizationId;
      const shareToken = `dr_${crypto.randomBytes(12).toString("hex")}`;
      const expiresAt = new Date(Date.now() + body.expiresInDays * 86_400_000);

      const room = await prisma.dataRoom.create({
        data: {
          organizationId: orgId,
          name: body.name,
          description: body.description,
          shareToken,
          watermarkEnabled: body.watermarkEnabled,
          expiresAt,
          folders: {
            create: [
              { name: "01. Corporate & Cap Table", sortOrder: 1 },
              { name: "02. Financials & Model", sortOrder: 2 },
              { name: "03. Legal & Contracts", sortOrder: 3 },
            ],
          },
        },
        include: { folders: { orderBy: { sortOrder: "asc" } }, accessLogs: true },
      });

      await recordAuditEvent({
        organizationId: orgId,
        actorUserId: request.authUser!.id,
        action: "data_room.created",
        resourceType: "data_room",
        resourceId: room.id,
      });
      emitOrgEvent(orgId, "fundraising:changed", { action: "data_room_created" });
      return reply.status(201).send({ data: room, error: null });
    });

    protectedApp.post(
      "/data-rooms/:id/folders",
      { preHandler: [requirePermission("funding:write")] },
      async (request, reply) => {
        const { id } = request.params as { id: string };
        const orgId = request.tenant!.organizationId;
        const room = await prisma.dataRoom.findFirst({ where: { id, organizationId: orgId } });
        if (!room) throw new AppError(404, "NOT_FOUND", "Data room not found");

        const body = z
          .object({
            name: z.string().min(1),
            documentIds: z.array(z.string().uuid()).default([]),
          })
          .parse(request.body);

        const folder = await prisma.dataRoomFolder.create({
          data: { dataRoomId: id, name: body.name, documentIds: body.documentIds },
        });
        emitOrgEvent(orgId, "fundraising:changed", { action: "data_room_folder_added" });
        return reply.status(201).send({ data: folder, error: null });
      },
    );

    protectedApp.delete(
      "/data-rooms/:id",
      { preHandler: [requirePermission("funding:write")] },
      async (request) => {
        const { id } = request.params as { id: string };
        const orgId = request.tenant!.organizationId;
        const room = await prisma.dataRoom.findFirst({ where: { id, organizationId: orgId } });
        if (!room) throw new AppError(404, "NOT_FOUND", "Data room not found");
        await prisma.dataRoom.delete({ where: { id } });
        emitOrgEvent(orgId, "fundraising:changed", { action: "data_room_deleted" });
        return { data: { deleted: true }, error: null };
      },
    );

    protectedApp.get(
      "/data-rooms/:id/access-logs",
      { preHandler: [requirePermission("funding:read")] },
      async (request) => {
        const { id } = request.params as { id: string };
        const orgId = request.tenant!.organizationId;
        const room = await prisma.dataRoom.findFirst({ where: { id, organizationId: orgId } });
        if (!room) throw new AppError(404, "NOT_FOUND", "Data room not found");

        const logs = await prisma.dataRoomAccessLog.findMany({
          where: { dataRoomId: id },
          orderBy: { accessedAt: "desc" },
          take: 100,
        });
        return { data: logs, error: null };
      },
    );

    // ==========================================
    // 4. Due Diligence Checklists
    // ==========================================

    protectedApp.get("/due-diligence", { preHandler: [requirePermission("funding:read")] }, async (request) => {
      const items = await prisma.dueDiligenceItem.findMany({
        where: { organizationId: request.tenant!.organizationId },
        orderBy: [{ category: "asc" }, { createdAt: "asc" }],
      });
      const ready = items.filter((i) => i.status === "ready" || i.status === "not_applicable").length;
      const completionPct = items.length > 0 ? Math.round((ready / items.length) * 100) : 0;
      return { data: { completionPct, total: items.length, ready, items }, error: null };
    });

    protectedApp.post(
      "/due-diligence/seed-defaults",
      { preHandler: [requirePermission("funding:write")] },
      async (request, reply) => {
        const orgId = request.tenant!.organizationId;
        const existingCount = await prisma.dueDiligenceItem.count({ where: { organizationId: orgId } });
        if (existingCount === 0) {
          await prisma.dueDiligenceItem.createMany({
            data: DEFAULT_DD_ITEMS.map((item) => ({ organizationId: orgId, ...item, status: "pending" })),
          });
        }
        const items = await prisma.dueDiligenceItem.findMany({
          where: { organizationId: orgId },
          orderBy: [{ category: "asc" }, { createdAt: "asc" }],
        });
        emitOrgEvent(orgId, "fundraising:changed", { action: "dd_seeded" });
        return reply.status(201).send({ data: items, error: null });
      },
    );

    protectedApp.post(
      "/due-diligence",
      { preHandler: [requirePermission("funding:write")] },
      async (request, reply) => {
        const body = z
          .object({
            category: z.enum(["Corporate", "Financial", "Legal", "Product", "IP", "HR"]).default("Corporate"),
            title: z.string().min(2),
            status: z.enum(["pending", "in_progress", "ready", "not_applicable"]).default("pending"),
            ownerName: z.string().optional(),
            notes: z.string().optional(),
          })
          .parse(request.body);

        const orgId = request.tenant!.organizationId;
        const item = await prisma.dueDiligenceItem.create({
          data: { organizationId: orgId, ...body },
        });
        emitOrgEvent(orgId, "fundraising:changed", { action: "dd_created" });
        return reply.status(201).send({ data: item, error: null });
      },
    );

    protectedApp.patch(
      "/due-diligence/:id",
      { preHandler: [requirePermission("funding:write")] },
      async (request) => {
        const { id } = request.params as { id: string };
        const orgId = request.tenant!.organizationId;
        const existing = await prisma.dueDiligenceItem.findFirst({ where: { id, organizationId: orgId } });
        if (!existing) throw new AppError(404, "NOT_FOUND", "Due diligence item not found");

        const body = z
          .object({
            status: z.enum(["pending", "in_progress", "ready", "not_applicable"]).optional(),
            ownerName: z.string().optional(),
            notes: z.string().optional(),
          })
          .parse(request.body);

        const updated = await prisma.dueDiligenceItem.update({ where: { id }, data: body });
        emitOrgEvent(orgId, "fundraising:changed", { action: "dd_updated" });
        return { data: updated, error: null };
      },
    );

    protectedApp.delete(
      "/due-diligence/:id",
      { preHandler: [requirePermission("funding:write")] },
      async (request) => {
        const { id } = request.params as { id: string };
        const orgId = request.tenant!.organizationId;
        const existing = await prisma.dueDiligenceItem.findFirst({ where: { id, organizationId: orgId } });
        if (!existing) throw new AppError(404, "NOT_FOUND", "Due diligence item not found");
        await prisma.dueDiligenceItem.delete({ where: { id } });
        emitOrgEvent(orgId, "fundraising:changed", { action: "dd_deleted" });
        return { data: { deleted: true }, error: null };
      },
    );

    // ==========================================
    // 5. Pipeline Intelligence & Fundraising Strategy Generator
    // ==========================================

    protectedApp.get(
      "/pipeline-intelligence",
      { preHandler: [requirePermission("funding:read")] },
      async (request) => {
        const orgId = request.tenant!.organizationId;
        const [org, rounds, rels] = await Promise.all([
          prisma.organization.findUnique({ where: { id: orgId }, select: { stage: true } }),
          prisma.fundingRound.findMany({ where: { organizationId: orgId } }),
          prisma.investorRelationship.findMany({
            where: { organizationId: orgId },
            include: { investor: true },
          }),
        ]);

        const stages = ["prospect", "contacted", "pitched", "due_diligence", "committed", "passed"];
        const funnel = stages.map((st) => ({
          stage: st,
          count: rels.filter((r) => r.stage === st).length,
          amount: round2(
            rels.filter((r) => r.stage === st).reduce((s, r) => s + r.committedAmount, 0),
          ),
        }));

        const totalTarget = rounds.reduce((s, r) => s + r.targetAmount, 0);
        const totalRaised = rounds.reduce((s, r) => s + r.raisedAmount, 0);
        const committedFromPipeline = rels
          .filter((r) => r.stage === "committed")
          .reduce((s, r) => s + r.committedAmount, 0);
        const now = Date.now();
        const staleRelationships = rels
          .filter(
            (r) =>
              r.stage !== "committed" &&
              r.stage !== "passed" &&
              r.lastContactedAt &&
              now - r.lastContactedAt.getTime() > 14 * 86_400_000,
          )
          .map((r) => ({
            id: r.id,
            investorName: r.investor.name,
            stage: r.stage,
            daysSinceContact: Math.floor((now - (r.lastContactedAt?.getTime() ?? now)) / 86_400_000),
          }));

        const activeCount = rels.filter((r) => r.stage !== "passed").length;
        const committedCount = rels.filter((r) => r.stage === "committed").length;
        const conversionRatePct = activeCount > 0 ? round2((committedCount / activeCount) * 100) : 0;

        const marketStats = await prisma.fundingBenchmarkRound.aggregate({
          where: org?.stage
            ? { stage: { contains: org.stage.replace("-", " "), mode: "insensitive" } }
            : undefined,
          _count: { id: true },
          _avg: { amountUsd: true },
        });

        return {
          data: {
            funnel,
            totalTarget,
            totalRaised,
            committedFromPipeline,
            fundingGap: Math.max(0, totalTarget - totalRaised),
            conversionRatePct,
            staleRelationships,
            marketContext: {
              sampleRounds: marketStats._count.id,
              avgRoundAmountUsd: Math.round(marketStats._avg.amountUsd ?? 0),
            },
          },
          error: null,
        };
      },
    );

    protectedApp.post(
      "/strategy/generate",
      { preHandler: [requirePermission("funding:read")] },
      async (request) => {
        const orgId = request.tenant!.organizationId;
        const [org, latestFin, rounds, topInvestors] = await Promise.all([
          prisma.organization.findUnique({ where: { id: orgId }, select: { name: true, stage: true, industry: true } }),
          prisma.financialRecord.findFirst({ where: { organizationId: orgId }, orderBy: { periodMonth: "desc" } }),
          prisma.fundingRound.findMany({ where: { organizationId: orgId } }),
          prisma.investorDirectory.findMany({ orderBy: { investments: "desc" }, take: 5 }),
        ]);

        const targetRaise = rounds[0]?.targetAmount ?? 1_500_000;
        const runway = latestFin?.runwayMonths ?? 0;
        const mrr = latestFin?.revenue ?? 0;
        const invNames = topInvestors.map((i) => `${i.name} (${i.region})`).join(", ");

        const fallback = [
          `Fundraising Strategy — ${org?.name ?? "Startup"} (${(org?.stage ?? "seed").toUpperCase()})`,
          `• Target Raise: $${targetRaise.toLocaleString()} | Current MRR: $${mrr.toLocaleString()} | Runway: ${runway} months.`,
          `• Investor Sequencing: Start with 15 warm-intro Tier-2 funds to refine your narrative before pitching lead candidates such as ${invNames}.`,
          `• Data Room Prep: Ensure Cap Table, 18-month CFO forecast, and IP assignments are marked Ready before opening due diligence.`,
          `• Closing Cadence: Run tight 2-week partner meeting sprints to generate competitive term-sheet momentum.`,
        ].join("\n");

        const completion = await generateCompletion({
          role: "reasoning",
          messages: [
            {
              role: "system",
              content:
                "You are a startup fundraising advisor. Generate a sharp, actionable 4-bullet fundraising strategy grounded in the founder's metrics.",
            },
            {
              role: "user",
              content: `Company: ${org?.name}, Industry: ${org?.industry}, Stage: ${org?.stage}, Target Raise: $${targetRaise}, MRR: $${mrr}, Runway: ${runway} mo, Top Directory Matches: ${invNames}.`,
            },
          ],
          fallbackContent: fallback,
        });

        return {
          data: {
            strategy: completion.content,
            recommendedInvestors: topInvestors.map((i) => ({
              id: i.id,
              name: i.name,
              region: i.region,
              investments: i.investments,
            })),
            provider: completion.provider,
            modelId: completion.modelId,
          },
          error: null,
        };
      },
    );
  });
}
