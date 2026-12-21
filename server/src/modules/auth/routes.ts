import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import { generateOpaqueToken, hashToken, signAccessToken } from "../../lib/jwt.js";
import { sendEmail } from "../../lib/email.js";
import { recordAuditEvent } from "../../lib/audit.js";
import { AppError } from "../../plugins/errorHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { env } from "../../config/env.js";

const signupSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  organizationName: z.string().min(2).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const forgotSchema = z.object({ email: z.string().email() });
const resetSchema = z.object({ token: z.string().min(4), newPassword: z.string().min(6) });
const verifySchema = z.object({ token: z.string().min(4) });

function setRefreshCookie(reply: { setCookie: (n: string, v: string, o: object) => void }, token: string) {
  const isProd = env.NODE_ENV === "production";
  reply.setCookie("refresh_token", token, {
    httpOnly: true,
    sameSite: isProd ? "none" : "lax",
    secure: isProd,
    path: "/api/v1/auth",
    maxAge: env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60,
  });
}

export async function authRoutes(app: FastifyInstance) {
  app.post("/signup", async (request, reply) => {
    const body = signupSchema.parse(request.body);
    const email = body.email.toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists");
    }

    const passwordHash = await hashPassword(body.password);
    const verifyToken = generateOpaqueToken().slice(0, 8);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: body.fullName,
          emailVerifyToken: verifyToken,
        },
      });

      let organization = null;
      if (body.organizationName) {
        const founderRole = await tx.role.upsert({
          where: { name: "founder" },
          update: {},
          create: { name: "founder", description: "Startup Founder & Owner" },
        });
        const slugBase = body.organizationName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/(^-|-$)/g, "");
        organization = await tx.organization.create({
          data: {
            name: body.organizationName,
            slug: `${slugBase || "startup"}-${Date.now().toString(36)}`,
          },
        });
        await tx.organizationMembership.create({
          data: {
            organizationId: organization.id,
            userId: user.id,
            roleId: founderRole.id,
            department: "Executive",
            title: "Founder & CEO",
            status: "active",
          },
        });
        await tx.startupProfile.create({ data: { organizationId: organization.id } });
      }

      return { user, organization };
    });

    await sendEmail({
      to: email,
      subject: "Verify your FoundersIntel email",
      html: `<p>Welcome ${body.fullName}! Your verification code is: <strong>${verifyToken}</strong></p>`,
    });

    const accessToken = signAccessToken({
      sub: result.user.id,
      email: result.user.email,
      fullName: result.user.fullName,
    });

    const rawRefresh = generateOpaqueToken();
    await prisma.refreshToken.create({
      data: {
        userId: result.user.id,
        tokenHash: hashToken(rawRefresh),
        expiresAt: new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 86400_000),
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
    });
    setRefreshCookie(reply, rawRefresh);

    await recordAuditEvent({
      organizationId: result.organization?.id,
      actorUserId: result.user.id,
      action: "auth.signup",
      resourceType: "user",
      resourceId: result.user.id,
      ipAddress: request.ip,
    });

    return reply.status(201).send({
      data: {
        accessToken,
        user: {
          id: result.user.id,
          email: result.user.email,
          fullName: result.user.fullName,
          emailVerified: !!result.user.emailVerifiedAt,
        },
        organization: result.organization,
      },
      error: null,
    });
  });

  app.post("/login", async (request, reply) => {
    const body = loginSchema.parse(request.body);
    const email = body.email.toLowerCase();

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await verifyPassword(user.passwordHash, body.password))) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
    }

    if (user.status !== "active") {
      throw new AppError(403, "ACCOUNT_DISABLED", "Account is suspended");
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
    });

    const rawRefresh = generateOpaqueToken();
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawRefresh),
        expiresAt: new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 86400_000),
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
    });
    setRefreshCookie(reply, rawRefresh);

    await recordAuditEvent({
      actorUserId: user.id,
      action: "auth.login",
      resourceType: "user",
      resourceId: user.id,
      ipAddress: request.ip,
    });

    return {
      data: {
        accessToken,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          emailVerified: !!user.emailVerifiedAt,
        },
      },
      error: null,
    };
  });

  app.post("/refresh", async (request, reply) => {
    const rawCookie = (request.cookies as Record<string, string | undefined>)?.refresh_token;
    if (!rawCookie) {
      throw new AppError(401, "NO_REFRESH_TOKEN", "Refresh token missing");
    }

    const tokenRecord = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(rawCookie) },
      include: { user: true },
    });

    if (!tokenRecord || tokenRecord.revokedAt || tokenRecord.expiresAt < new Date()) {
      throw new AppError(401, "INVALID_REFRESH_TOKEN", "Refresh token expired or revoked");
    }

    const nextRefresh = generateOpaqueToken();
    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: tokenRecord.id },
        data: { revokedAt: new Date() },
      }),
      prisma.refreshToken.create({
        data: {
          userId: tokenRecord.userId,
          tokenHash: hashToken(nextRefresh),
          expiresAt: new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 86400_000),
          ipAddress: request.ip,
          userAgent: request.headers["user-agent"],
        },
      }),
    ]);

    setRefreshCookie(reply, nextRefresh);
    const accessToken = signAccessToken({
      sub: tokenRecord.user.id,
      email: tokenRecord.user.email,
      fullName: tokenRecord.user.fullName,
    });

    return { data: { accessToken }, error: null };
  });

  app.post("/logout", async (request, reply) => {
    const rawCookie = (request.cookies as Record<string, string | undefined>)?.refresh_token;
    if (rawCookie) {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(rawCookie), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    reply.clearCookie("refresh_token", { path: "/api/v1/auth" });
    return { data: { loggedOut: true }, error: null };
  });

  app.post("/forgot-password", async (request) => {
    const { email } = forgotSchema.parse(request.body);
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (user) {
      const code = generateOpaqueToken().slice(0, 6).toUpperCase();
      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetToken: hashToken(code),
          passwordResetExpiresAt: new Date(Date.now() + 30 * 60_000),
        },
      });
      await sendEmail({
        to: user.email,
        subject: "FoundersIntel Password Reset Code",
        html: `<p>Your password reset code is: <strong>${code}</strong> (expires in 30 minutes)</p>`,
      });
    }
    return {
      data: { message: "If an account exists, a reset code has been sent." },
      error: null,
    };
  });

  app.post("/reset-password", async (request) => {
    const body = resetSchema.parse(request.body);
    const user = await prisma.user.findFirst({
      where: {
        passwordResetToken: hashToken(body.token),
        passwordResetExpiresAt: { gt: new Date() },
      },
    });
    if (!user) {
      throw new AppError(400, "INVALID_RESET_TOKEN", "Invalid or expired reset code");
    }

    const passwordHash = await hashPassword(body.newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        passwordResetToken: null,
        passwordResetExpiresAt: null,
      },
    });

    return { data: { reset: true }, error: null };
  });

  app.post("/verify-email", async (request) => {
    const { token } = verifySchema.parse(request.body);
    const user = await prisma.user.findFirst({ where: { emailVerifyToken: token } });
    if (!user) {
      throw new AppError(400, "INVALID_VERIFY_TOKEN", "Invalid verification token");
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: new Date(), emailVerifyToken: null },
    });

    return { data: { verified: true }, error: null };
  });

  app.get("/me", { preHandler: [requireAuth] }, async (request) => {
    const user = await prisma.user.findUnique({
      where: { id: request.authUser!.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        avatarUrl: true,
        emailVerifiedAt: true,
        memberships: {
          where: { status: "active" },
          include: {
            organization: {
              include: { startupProfile: true },
            },
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });

    if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found");

    return {
      data: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl,
        emailVerified: !!user.emailVerifiedAt,
        organizations: user.memberships.map((m) => ({
          id: m.organization.id,
          name: m.organization.name,
          slug: m.organization.slug,
          stage: m.organization.stage,
          industry: m.organization.industry,
          teamSize: m.organization.startupProfile?.teamSize ?? 1,
          role: m.role.name,
          department: m.department,
          title: m.title,
          permissions: m.role.permissions.map((p) => p.permission.key),
        })),
      },
      error: null,
    };
  });

  app.patch("/me", { preHandler: [requireAuth] }, async (request) => {
    const body = z
      .object({
        fullName: z.string().min(2).optional(),
        avatarUrl: z.string().url().optional(),
      })
      .parse(request.body);

    const updated = await prisma.user.update({
      where: { id: request.authUser!.id },
      data: body,
      select: { id: true, email: true, fullName: true, avatarUrl: true },
    });

    return { data: updated, error: null };
  });
}
