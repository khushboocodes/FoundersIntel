import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";

export async function benchmarkRoutes(app: FastifyInstance) {
  app.get("/", async (request) => {
    const query = z
      .object({
        stage: z.enum(["pre-seed", "seed", "series-a"]).optional(),
      })
      .parse(request.query);

    const [benchmarks, roundStats] = await Promise.all([
      prisma.saasBenchmark.findMany({
        where: query.stage ? { stage: query.stage } : undefined,
        orderBy: [{ stage: "asc" }, { metricName: "asc" }],
      }),
      prisma.fundingBenchmarkRound.aggregate({
        where: query.stage
          ? { stage: { contains: query.stage.replace("-", " "), mode: "insensitive" } }
          : undefined,
        _count: { id: true },
        _avg: { amountUsd: true },
      }),
    ]);

    return {
      data: {
        stage: query.stage ?? "all",
        benchmarks,
        fundingMarketSummary: {
          sampleRounds: roundStats._count.id,
          avgRoundAmountUsd: Math.round(roundStats._avg.amountUsd ?? 0),
        },
      },
      error: null,
    };
  });
}
