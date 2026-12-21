import type { FastifyRequest } from "fastify";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../plugins/errorHandler.js";

declare module "fastify" {
  interface FastifyRequest {
    tenant?: {
      organizationId: string;
      roleName: string;
      permissions: Set<string>;
    };
  }
}

export async function requireTenant(request: FastifyRequest): Promise<void> {
  if (!request.authUser) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  }

  const headerOrgId = request.headers["x-organization-id"] as string | undefined;

  const membership = headerOrgId
    ? await prisma.organizationMembership.findUnique({
        where: {
          organizationId_userId: {
            organizationId: headerOrgId,
            userId: request.authUser.id,
          },
        },
        include: {
          role: {
            include: {
              permissions: {
                include: { permission: true },
              },
            },
          },
        },
      })
    : await prisma.organizationMembership.findFirst({
        where: { userId: request.authUser.id, status: "active" },
        orderBy: { joinedAt: "asc" },
        include: {
          role: {
            include: {
              permissions: {
                include: { permission: true },
              },
            },
          },
        },
      });

  if (!membership || membership.status !== "active") {
    throw new AppError(403, "FORBIDDEN", "Active membership in this organization is required");
  }

  const permissions = new Set(membership.role.permissions.map((rp) => rp.permission.key));

  request.tenant = {
    organizationId: membership.organizationId,
    roleName: membership.role.name,
    permissions,
  };
}

export function requirePermission(permissionKey: string) {
  return async (request: FastifyRequest): Promise<void> => {
    if (!request.tenant) {
      await requireTenant(request);
    }
    const perms = request.tenant?.permissions;
    if (!perms || (!perms.has("*") && !perms.has(permissionKey))) {
      throw new AppError(
        403,
        "PERMISSION_DENIED",
        `Missing required permission: ${permissionKey}`,
      );
    }
  };
}
