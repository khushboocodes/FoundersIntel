import { prisma } from "./prisma.js";
import { generateEmbedding768 } from "./aiGateway.js";

/** Re-indexes company knowledge chunks for tenant-scoped RAG. */
export async function reindexOrganizationKnowledge(organizationId: string): Promise<number> {
  const [org, profile, bm, financials, tasks, rounds, benchmarks] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId } }),
    prisma.startupProfile.findUnique({ where: { organizationId } }),
    prisma.businessModel.findUnique({ where: { organizationId } }),
    prisma.financialRecord.findMany({
      where: { organizationId },
      orderBy: { periodMonth: "desc" },
      take: 6,
    }),
    prisma.task.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      take: 15,
    }),
    prisma.fundingRound.findMany({ where: { organizationId } }),
    prisma.saasBenchmark.findMany({ take: 21 }),
  ]);

  if (!org) return 0;

  const chunks: Array<{ sourceType: string; sourceId: string; content: string }> = [
    {
      sourceType: "profile",
      sourceId: org.id,
      content: `Company: ${org.name}. Stage: ${org.stage}. Industry: ${org.industry}. Tagline: ${profile?.tagline ?? ""}. Problem: ${profile?.problem ?? ""}. Solution: ${profile?.solution ?? ""}. Team size: ${profile?.teamSize ?? 1}.`,
    },
  ];

  if (bm) {
    chunks.push({
      sourceType: "business_model",
      sourceId: bm.id,
      content: `Business Model: CAC=$${bm.cac}, LTV=$${bm.ltv}, Payback=${bm.paybackMonths} months, Gross Margin=${bm.grossMargin}%, NPS=${bm.nps}.`,
    });
  }

  for (const f of financials) {
    chunks.push({
      sourceType: "financial",
      sourceId: f.id,
      content: `Financials (${f.periodMonth}): Revenue=$${f.revenue}, OperatingCost=$${f.operatingCost}, Cash=$${f.cashBalance}, Burn=$${f.burnRate}, Runway=${f.runwayMonths} months, MRR=$${f.mrr}, ActiveUsers=${f.activeUsers}.`,
    });
  }

  for (const r of rounds) {
    chunks.push({
      sourceType: "funding",
      sourceId: r.id,
      content: `Funding Round ${r.roundName} (${r.stage}): Status=${r.status}, Target=$${r.targetAmount}, Raised=$${r.raisedAmount}, PreMoney=$${r.preMoneyValuation ?? 0}.`,
    });
  }

  if (tasks.length > 0) {
    chunks.push({
      sourceType: "task",
      sourceId: org.id,
      content: `Active Tasks Summary: ${tasks.map((t) => `[${t.status}/${t.priority}] ${t.title}`).join("; ")}`,
    });
  }

  const stageBenchmarks = benchmarks.filter((b) => b.stage === org.stage);
  if (stageBenchmarks.length > 0) {
    chunks.push({
      sourceType: "benchmark",
      sourceId: org.id,
      content: `Industry SaaS Benchmarks (${org.stage}): ${stageBenchmarks
        .map((b) => `${b.metricName}: p25=${b.p25}${b.unit}, median=${b.median}${b.unit}, p75=${b.p75}${b.unit}`)
        .join("; ")}`,
    });
  }

  await prisma.knowledgeChunk.deleteMany({ where: { organizationId } });

  for (const chunk of chunks) {
    const created = await prisma.knowledgeChunk.create({
      data: {
        organizationId,
        sourceType: chunk.sourceType,
        sourceId: chunk.sourceId,
        content: chunk.content,
      },
    });

    const embedding = await generateEmbedding768(chunk.content);
    if (embedding) {
      const vectorLiteral = `[${embedding.join(",")}]`;
      await prisma.$executeRawUnsafe(
        `UPDATE knowledge_chunks SET embedding = $1::vector WHERE id = $2::uuid`,
        vectorLiteral,
        created.id,
      );
    }
  }

  return chunks.length;
}

/** Retrieves tenant-isolated context chunks for a natural-language query. */
export async function retrieveOrganizationContext(
  organizationId: string,
  query: string,
  limit = 6,
): Promise<string[]> {
  let count = await prisma.knowledgeChunk.count({ where: { organizationId } });
  if (count === 0) {
    count = await reindexOrganizationKnowledge(organizationId);
  }
  if (count === 0) return [];

  const queryEmbedding = await generateEmbedding768(query);
  if (queryEmbedding) {
    const vectorLiteral = `[${queryEmbedding.join(",")}]`;
    const rows = await prisma.$queryRawUnsafe<Array<{ content: string }>>(
      `SELECT content FROM knowledge_chunks
       WHERE organization_id = $1::uuid AND embedding IS NOT NULL
       ORDER BY embedding <=> $2::vector
       LIMIT $3`,
      organizationId,
      vectorLiteral,
      limit,
    );
    if (rows.length > 0) {
      return rows.map((r) => r.content);
    }
  }

  // Fallback to tenant-scoped lexical retrieval
  const fallbackChunks = await prisma.knowledgeChunk.findMany({
    where: { organizationId },
    take: limit,
    orderBy: { createdAt: "desc" },
  });
  return fallbackChunks.map((c) => c.content);
}
