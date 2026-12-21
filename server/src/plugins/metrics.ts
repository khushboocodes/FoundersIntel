import type { FastifyInstance } from "fastify";

interface MetricsSnapshot {
  startedAt: string;
  totalRequests: number;
  errorResponses: number;
  avgLatencyMs: number;
  byStatus: Record<string, number>;
}

export function registerMetricsPlugin(app: FastifyInstance) {
  const startedAt = new Date().toISOString();
  let totalRequests = 0;
  let errorResponses = 0;
  let totalDurationMs = 0;
  const byStatus: Record<string, number> = {};

  app.addHook("onRequest", async (request) => {
    (request as unknown as { _startAt?: number })._startAt = performance.now();
  });

  app.addHook("onResponse", async (request, reply) => {
    const startAt = (request as unknown as { _startAt?: number })._startAt ?? performance.now();
    const duration = performance.now() - startAt;
    totalRequests += 1;
    totalDurationMs += duration;
    const status = String(reply.statusCode);
    byStatus[status] = (byStatus[status] ?? 0) + 1;
    if (reply.statusCode >= 500) errorResponses += 1;
  });

  app.get("/api/metrics", async (): Promise<{ data: MetricsSnapshot; error: null }> => ({
    data: {
      startedAt,
      totalRequests,
      errorResponses,
      avgLatencyMs: totalRequests > 0 ? Number((totalDurationMs / totalRequests).toFixed(2)) : 0,
      byStatus,
    },
    error: null,
  }));
}
