import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { env } from "../../config/env.js";
import { recordAuditEvent } from "../../lib/audit.js";
import { AppError } from "../../plugins/errorHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";

export async function billingRoutes(app: FastifyInstance) {
  app.get("/plans", async () => {
    const plans = await prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { priceMonthly: "asc" },
    });
    return { data: plans, error: null };
  });

  app.get("/subscription", { preHandler: [requireAuth, requirePermission("billing:read")] }, async (request) => {
    const sub = await prisma.subscription.findFirst({
      where: { organizationId: request.tenant!.organizationId },
      include: { plan: true },
      orderBy: { createdAt: "desc" },
    });
    return { data: sub, error: null };
  });

  app.post("/checkout", { preHandler: [requireAuth, requirePermission("billing:write")] }, async (request, reply) => {
    const body = z
      .object({
        planCode: z.string(),
        billingCycle: z.enum(["monthly", "yearly"]).default("monthly"),
      })
      .parse(request.body);

    const orgId = request.tenant!.organizationId;
    const plan = await prisma.subscriptionPlan.findUnique({ where: { code: body.planCode } });
    if (!plan) throw new AppError(404, "PLAN_NOT_FOUND", "Subscription plan not found");

    const amountCents = body.billingCycle === "yearly" ? plan.priceYearly : plan.priceMonthly;
    const periodMs = body.billingCycle === "yearly" ? 365 * 86400_000 : 30 * 86400_000;

    const result = await prisma.$transaction(async (tx) => {
      await tx.subscription.updateMany({
        where: { organizationId: orgId, status: "active" },
        data: { status: "canceled" },
      });

      const sub = await tx.subscription.create({
        data: {
          organizationId: orgId,
          planId: plan.id,
          provider: env.BILLING_PROVIDER,
          providerSubscriptionId: `sandbox_sub_${crypto.randomUUID().slice(0, 12)}`,
          status: "active",
          billingCycle: body.billingCycle,
          currentPeriodEnd: new Date(Date.now() + periodMs),
        },
        include: { plan: true },
      });

      const invoice = await tx.paymentAndInvoice.create({
        data: {
          organizationId: orgId,
          provider: env.BILLING_PROVIDER,
          externalId: `sandbox_pay_${crypto.randomUUID().slice(0, 12)}`,
          amountCents,
          currency: "USD",
          status: "paid",
          invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
          paidAt: new Date(),
        },
      });

      return { subscription: sub, invoice };
    });

    await recordAuditEvent({
      organizationId: orgId,
      actorUserId: request.authUser!.id,
      action: "billing.plan_subscribed",
      resourceType: "subscription",
      resourceId: result.subscription.id,
    });

    return reply.status(201).send({ data: result, error: null });
  });

  app.get("/invoices", { preHandler: [requireAuth, requirePermission("billing:read")] }, async (request) => {
    const invoices = await prisma.paymentAndInvoice.findMany({
      where: { organizationId: request.tenant!.organizationId },
      orderBy: { createdAt: "desc" },
    });
    return { data: invoices, error: null };
  });

  // Webhook endpoint (idempotent + HMAC-SHA256 verified)
  app.post("/webhooks", async (request) => {
    const signature = request.headers["x-billing-signature"] as string | undefined;
    const rawBody = JSON.stringify(request.body ?? {});
    const expected = crypto
      .createHmac("sha256", env.BILLING_WEBHOOK_SECRET)
      .update(rawBody)
      .digest("hex");

    if (!signature || signature !== expected) {
      throw new AppError(401, "INVALID_SIGNATURE", "Webhook signature verification failed");
    }

    const payload = z
      .object({
        externalId: z.string(),
        status: z.enum(["paid", "failed", "refunded"]),
      })
      .parse(request.body);

    const existing = await prisma.paymentAndInvoice.findUnique({
      where: { externalId: payload.externalId },
    });
    if (existing) {
      await prisma.paymentAndInvoice.update({
        where: { id: existing.id },
        data: { status: payload.status },
      });
    }

    return { data: { received: true }, error: null };
  });
}
