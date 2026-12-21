import { env } from "./config/env.js";
import { buildApp } from "./app.js";
import { initSocketServer } from "./plugins/socket.js";
import { scheduleRecurringJob } from "./lib/jobs.js";
import { prisma } from "./lib/prisma.js";

async function start() {
  const app = await buildApp();

  initSocketServer(app.server);

  // Clean up expired refresh tokens hourly
  scheduleRecurringJob("cleanup-expired-tokens", 60 * 60 * 1000, async () => {
    await prisma.refreshToken.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
  });

  await app.listen({ port: env.PORT, host: "0.0.0.0" });
  console.log(`FoundersIntel API running at http://localhost:${env.PORT}`);
  console.log(`OpenAPI Docs at http://localhost:${env.PORT}/api/docs`);
}

start().catch((err) => {
  console.error("Failed to start FoundersIntel server:", err);
  process.exit(1);
});
