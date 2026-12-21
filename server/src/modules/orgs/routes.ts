import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { hashPassword } from "../../lib/password.js";
import { generateOpaqueToken } from "../../lib/jwt.js";
import { recordAuditEvent } from "../../lib/audit.js";
import { AppError } from "../../plugins/errorHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission, requireTenant } from "../../middleware/tenant.js";

export async function orgRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get("/", async (request) => {
    const memberships = await prisma.organizationMembership.findMany({
      where: { userId: request.authUser!.id, status: "active" },
      include: { organization: { include: { startupProfile: true } }, role: true },
    });
    return {
      data: memberships.map((m) => ({
        ...m.organization,
        role: m.role.name,
        teamSize: m.organization.startupProfile?.teamSize ?? 1,
      })),
      error: null,
    };
  });

  app.post("/", async (request, reply) => {
    const body = z
      .object({
        name: z.string().min(2),
        industry: z.string().default("SaaS / B2B Software"),
        stage: z.enum(["pre-seed", "seed", "series-a", "growth"]).default("seed"),
        teamSize: z.number().int().min(1).default(1),
        cashBalance: z.number().min(0).default(0),
        monthlyBurn: z.number().min(0).default(0),
      })
      .parse(request.body);

    const org = await prisma.$transaction(async (tx) => {
      const founderRole = await tx.role.upsert({
        where: { name: "founder" },
        update: {},
        create: { name: "founder", description: "Startup Founder & Owner" },
      });

      const slugBase = body.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");

      const created = await tx.organization.create({
        data: {
          name: body.name,
          slug: `${slugBase || "startup"}-${Date.now().toString(36)}`,
          industry: body.industry,
          stage: body.stage,
        },
      });

      await tx.organizationMembership.create({
        data: {
          organizationId: created.id,
          userId: request.authUser!.id,
          roleId: founderRole.id,
          department: "Executive",
          title: "Founder & CEO",
          status: "active",
        },
      });

      await tx.startupProfile.create({
        data: { organizationId: created.id, teamSize: body.teamSize },
      });

      const nowMonth = new Date().toISOString().slice(0, 7);
      const runwayMonths =
        body.monthlyBurn > 0 ? Number((body.cashBalance / body.monthlyBurn).toFixed(1)) : 24;
      await tx.financialRecord.create({
        data: {
          organizationId: created.id,
          periodMonth: nowMonth,
          cashBalance: body.cashBalance,
          burnRate: body.monthlyBurn,
          operatingCost: body.monthlyBurn,
          runwayMonths,
        },
      });

      return created;
    });

    await recordAuditEvent({
      organizationId: org.id,
      actorUserId: request.authUser!.id,
      action: "org.created",
      resourceType: "organization",
      resourceId: org.id,
    });

    return reply.status(201).send({ data: org, error: null });
  });

  app.patch("/:orgId", { preHandler: [requirePermission("org:write")] }, async (request) => {
    const { orgId } = request.params as { orgId: string };
    if (orgId !== request.tenant!.organizationId) {
      throw new AppError(403, "FORBIDDEN", "Cannot modify another organization");
    }
    const body = z
      .object({
        name: z.string().min(2).optional(),
        industry: z.string().optional(),
        stage: z.enum(["pre-seed", "seed", "series-a", "growth"]).optional(),
        foundedYear: z.number().int().optional(),
        website: z.string().optional(),
      })
      .parse(request.body);

    const updated = await prisma.organization.update({
      where: { id: orgId },
      data: body,
    });
    return { data: updated, error: null };
  });

  app.get(
    "/:orgId/members",
    { preHandler: [requirePermission("teams:read")] },
    async (request) => {
      const { orgId } = request.params as { orgId: string };
      if (orgId !== request.tenant!.organizationId) {
        throw new AppError(403, "FORBIDDEN", "Cross-tenant access denied");
      }
      const members = await prisma.organizationMembership.findMany({
        where: { organizationId: orgId },
        include: {
          user: { select: { id: true, email: true, fullName: true, avatarUrl: true, lastLoginAt: true } },
          role: { select: { id: true, name: true } },
        },
        orderBy: { joinedAt: "asc" },
      });
      return { data: members, error: null };
    },
  );

  app.post(
    "/:orgId/members/invite",
    { preHandler: [requirePermission("teams:write")] },
    async (request, reply) => {
      const { orgId } = request.params as { orgId: string };
      if (orgId !== request.tenant!.organizationId) {
        throw new AppError(403, "FORBIDDEN", "Cross-tenant access denied");
      }
      const body = z
        .object({
          email: z.string().email(),
          fullName: z.string().min(2),
          roleName: z.enum(["founder", "co_founder", "admin", "employee", "investor"]).default("employee"),
          department: z.string().default("Engineering"),
          title: z.string().default("Team Member"),
        })
        .parse(request.body);

      const role = await prisma.role.upsert({
        where: { name: body.roleName },
        update: {},
        create: { name: body.roleName },
      });

      let user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
      if (!user) {
        const tempPassHash = await hashPassword(generateOpaqueToken().slice(0, 16));
        user = await prisma.user.create({
          data: {
            email: body.email.toLowerCase(),
            fullName: body.fullName,
            passwordHash: tempPassHash,
          },
        });
      }

      const membership = await prisma.organizationMembership.upsert({
        where: { organizationId_userId: { organizationId: orgId, userId: user.id } },
        update: { roleId: role.id, department: body.department, title: body.title, status: "active" },
        create: {
          organizationId: orgId,
          userId: user.id,
          roleId: role.id,
          department: body.department,
          title: body.title,
          status: "active",
        },
        include: {
          user: { select: { id: true, email: true, fullName: true } },
          role: { select: { id: true, name: true } },
        },
      });

      await recordAuditEvent({
        organizationId: orgId,
        actorUserId: request.authUser!.id,
        action: "member.invited",
        resourceType: "organization_membership",
        resourceId: membership.id,
      });

      return reply.status(201).send({ data: membership, error: null });
    },
  );

  app.patch(
    "/:orgId/members/:memberId/role",
    { preHandler: [requirePermission("teams:write")] },
    async (request) => {
      const { orgId, memberId } = request.params as { orgId: string; memberId: string };
      if (orgId !== request.tenant!.organizationId) {
        throw new AppError(403, "FORBIDDEN", "Cross-tenant access denied");
      }
      const { roleName, department, title } = z
        .object({
          roleName: z.enum(["founder", "co_founder", "admin", "employee", "investor"]).optional(),
          department: z.string().optional(),
          title: z.string().optional(),
        })
        .parse(request.body);

      const updateData: Record<string, unknown> = {};
      if (roleName) {
        const role = await prisma.role.upsert({
          where: { name: roleName },
          update: {},
          create: { name: roleName },
        });
        updateData.roleId = role.id;
      }
      if (department) updateData.department = department;
      if (title) updateData.title = title;

      const updated = await prisma.organizationMembership.update({
        where: { id: memberId, organizationId: orgId },
        data: updateData,
        include: { role: true, user: { select: { id: true, email: true, fullName: true } } },
      });

      await recordAuditEvent({
        organizationId: orgId,
        actorUserId: request.authUser!.id,
        action: "member.role_updated",
        resourceType: "organization_membership",
        resourceId: memberId,
      });

      return { data: updated, error: null };
    },
  );

  app.delete(
    "/:orgId/members/:memberId",
    { preHandler: [requirePermission("teams:write")] },
    async (request) => {
      const { orgId, memberId } = request.params as { orgId: string; memberId: string };
      if (orgId !== request.tenant!.organizationId) {
        throw new AppError(403, "FORBIDDEN", "Cross-tenant access denied");
      }
      await prisma.organizationMembership.delete({
        where: { id: memberId, organizationId: orgId },
      });
      return { data: { deleted: true }, error: null };
    },
  );

  app.get("/:orgId/roles", { preHandler: [requireTenant] }, async () => {
    const roles = await prisma.role.findMany({
      include: { permissions: { include: { permission: true } } },
    });
    return { data: roles, error: null };
  });
}
