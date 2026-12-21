import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { env } from "./config/env.js";
import { errorHandler } from "./plugins/errorHandler.js";
import { registerMetricsPlugin } from "./plugins/metrics.js";
import { authRoutes } from "./modules/auth/routes.js";
import { orgRoutes } from "./modules/orgs/routes.js";
import { startupRoutes } from "./modules/startup/routes.js";
import { taskRoutes } from "./modules/tasks/routes.js";
import { fundingRoutes } from "./modules/funding/routes.js";
import { financeRoutes } from "./modules/finance/routes.js";
import { pitchRoutes } from "./modules/pitches/routes.js";
import { analyticsRoutes } from "./modules/analytics/routes.js";
import { fileRoutes } from "./modules/files/routes.js";
import { notificationRoutes } from "./modules/notifications/routes.js";
import { searchRoutes } from "./modules/search/routes.js";
import { billingRoutes } from "./modules/billing/routes.js";
import { auditRoutes } from "./modules/audit/routes.js";
import { aiRoutes } from "./modules/ai/routes.js";
import { benchmarkRoutes } from "./modules/benchmarks/routes.js";
import { strategyRoutes } from "./modules/strategy/routes.js";
import { cfoRoutes } from "./modules/cfo/routes.js";
import { fundraisingRoutes } from "./modules/fundraising/routes.js";
import { intelligenceRoutes } from "./modules/intelligence/routes.js";

export async function buildApp() {
  const app = Fastify({
    logger: env.NODE_ENV === "development",
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: env.CORS_ORIGIN.split(","),
    credentials: true,
  });
  await app.register(cookie);
  await app.register(multipart, { limits: { fileSize: 15 * 1024 * 1024 } });
  await app.register(rateLimit, {
    max: 200,
    timeWindow: "1 minute",
  });

  await app.register(swagger, {
    openapi: {
      info: {
        title: "FoundersIntel API",
        description: "Founder & Investor Intelligence Platform REST API",
        version: "1.0.0",
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT",
          },
        },
      },
    },
  });
  await app.register(swaggerUi, { routePrefix: "/api/docs" });

  app.setErrorHandler(errorHandler);
  registerMetricsPlugin(app);

  app.get("/api/health", async () => ({
    data: { status: "ok", service: "foundersintel-server", timestamp: new Date().toISOString() },
    error: null,
  }));

  await app.register(authRoutes, { prefix: "/api/v1/auth" });
  await app.register(orgRoutes, { prefix: "/api/v1/orgs" });
  await app.register(startupRoutes, { prefix: "/api/v1/startup" });
  await app.register(taskRoutes, { prefix: "/api/v1" });
  await app.register(fundingRoutes, { prefix: "/api/v1/funding" });
  await app.register(financeRoutes, { prefix: "/api/v1/finance" });
  await app.register(pitchRoutes, { prefix: "/api/v1" });
  await app.register(analyticsRoutes, { prefix: "/api/v1/analytics" });
  await app.register(fileRoutes, { prefix: "/api/v1/files" });
  await app.register(notificationRoutes, { prefix: "/api/v1/notifications" });
  await app.register(searchRoutes, { prefix: "/api/v1/search" });
  await app.register(billingRoutes, { prefix: "/api/v1/billing" });
  await app.register(auditRoutes, { prefix: "/api/v1/audit-logs" });
  await app.register(aiRoutes, { prefix: "/api/v1/ai" });
  await app.register(benchmarkRoutes, { prefix: "/api/v1/benchmarks" });
  await app.register(strategyRoutes, { prefix: "/api/v2/strategy" });
  await app.register(cfoRoutes, { prefix: "/api/v2/cfo" });
  await app.register(fundraisingRoutes, { prefix: "/api/v2/fundraising" });
  await app.register(intelligenceRoutes, { prefix: "/api/v2/intelligence" });

  return app;
}
