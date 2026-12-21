import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { generateCompletion, generateCompletionStream } from "../../lib/aiGateway.js";
import { reindexOrganizationKnowledge, retrieveOrganizationContext } from "../../lib/rag.js";
import {
  STAGE_PITCH_QUESTIONS,
  buildSmartPitchFallback,
  extractJsonObject,
  normalizePitchStage,
} from "./pitchQuestions.js";
import { AppError } from "../../plugins/errorHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";
import { emitOrgEvent } from "../../plugins/socket.js";
import { recordAuditEvent } from "../../lib/audit.js";

export async function aiRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  // Conversations
  app.get("/conversations", { preHandler: [requirePermission("ai:use")] }, async (request) => {
    const query = z
      .object({ assistantType: z.enum(["cofounder", "support", "budget", "pitch"]).optional() })
      .parse(request.query);

    const conversations = await prisma.aiConversation.findMany({
      where: {
        organizationId: request.tenant!.organizationId,
        userId: request.authUser!.id,
        ...(query.assistantType ? { assistantType: query.assistantType } : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: 25,
    });
    return { data: conversations, error: null };
  });

  app.post("/conversations", { preHandler: [requirePermission("ai:use")] }, async (request, reply) => {
    const body = z
      .object({
        assistantType: z.enum(["cofounder", "support", "budget", "pitch"]).default("cofounder"),
        title: z.string().min(1).default("New Conversation"),
      })
      .parse(request.body ?? {});

    const conv = await prisma.aiConversation.create({
      data: {
        organizationId: request.tenant!.organizationId,
        userId: request.authUser!.id,
        assistantType: body.assistantType,
        title: body.title,
      },
      include: { messages: true },
    });
    return reply.status(201).send({ data: conv, error: null });
  });

  app.get("/conversations/:id", { preHandler: [requirePermission("ai:use")] }, async (request) => {
    const { id } = request.params as { id: string };
    const conv = await prisma.aiConversation.findFirst({
      where: {
        id,
        organizationId: request.tenant!.organizationId,
        userId: request.authUser!.id,
      },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
    if (!conv) throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");
    return { data: conv, error: null };
  });

  app.post("/conversations/:id/messages", { preHandler: [requirePermission("ai:use")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const { content } = z.object({ content: z.string().min(1) }).parse(request.body);

    const conv = await prisma.aiConversation.findFirst({
      where: { id, organizationId: orgId, userId: request.authUser!.id },
      include: { messages: { orderBy: { createdAt: "desc" }, take: 8 } },
    });
    if (!conv) throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");

    const userMsg = await prisma.aiMessage.create({
      data: { conversationId: conv.id, role: "user", content },
    });

    const contextChunks =
      conv.assistantType === "support"
        ? ["FoundersIntel provides Dashboard, Startup DNA, Validation, Pitch Desk, Pitch Practice, Funding, Budget AI, Teams, Tasks, Analytics, Investor View, and Billing."]
        : await retrieveOrganizationContext(orgId, content);

    const systemPrompt =
      conv.assistantType === "support"
        ? `You are FoundersIntel Support Assistant. Help the user navigate and use FoundersIntel features accurately and concisely.`
        : `You are FoundersIntel AI Co-Founder for this organization. Base every insight strictly on the verified startup context below. Be concise, concrete, and actionable.\n\nVERIFIED STARTUP CONTEXT:\n${contextChunks.join("\n")}`;

    const history = [...conv.messages].reverse().map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

    const fallback = `Based on your current workspace telemetry:\n${contextChunks.slice(0, 3).map((c) => `• ${c}`).join("\n")}\n\nRecommended next action: Prioritize high-impact execution tasks and maintain >=12 months runway.`;

    const completion = await generateCompletion({
      messages: [
        { role: "system", content: systemPrompt },
        ...history,
        { role: "user", content },
      ],
      role: "chat",
      fallbackContent: fallback,
    });

    const assistantMsg = await prisma.aiMessage.create({
      data: {
        conversationId: conv.id,
        role: "assistant",
        content: completion.content,
        modelId: completion.modelId,
        tokenUsage: completion.tokenUsage,
        metadata: { provider: completion.provider, promptVersion: completion.promptVersion },
      },
    });

    await prisma.aiConversation.update({
      where: { id: conv.id },
      data: { updatedAt: new Date() },
    });

    return reply.status(201).send({
      data: { userMessage: userMsg, assistantMessage: assistantMsg },
      error: null,
    });
  });

  // Real-time SSE Streaming Chat
  app.post("/conversations/:id/stream", { preHandler: [requirePermission("ai:use")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const orgId = request.tenant!.organizationId;
    const { content } = z.object({ content: z.string().min(1) }).parse(request.body);

    const conv = await prisma.aiConversation.findFirst({
      where: { id, organizationId: orgId, userId: request.authUser!.id },
      include: { messages: { orderBy: { createdAt: "desc" }, take: 8 } },
    });
    if (!conv) throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");

    const userMsg = await prisma.aiMessage.create({
      data: { conversationId: conv.id, role: "user", content },
    });

    const contextChunks =
      conv.assistantType === "support"
        ? ["FoundersIntel provides Dashboard, Command Center, Tasks, Teams, Finance, Fundraising, Pitch Desk, Pitch Practice, Investor View, Company DNA, AI Lab, and Settings."]
        : await retrieveOrganizationContext(orgId, content);

    const systemPrompt =
      conv.assistantType === "support"
        ? "You are FoundersIntel Support Assistant. Help the user navigate and use FoundersIntel features accurately and concisely."
        : `You are FoundersIntel AI Co-Founder for this organization. Base every insight strictly on the verified startup context below. Be concise, concrete, and actionable.\n\nVERIFIED STARTUP CONTEXT:\n${contextChunks.join("\n")}`;

    const history = [...conv.messages].reverse().map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

    const fallback = `Based on your current workspace telemetry:\n${contextChunks
      .slice(0, 3)
      .map((c) => `• ${c}`)
      .join("\n")}\n\nRecommended next action: Prioritize high-impact execution tasks and maintain >=12 months runway.`;

    reply.hijack();
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });

    const writeEvent = (event: string, data: unknown) => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      writeEvent("user", userMsg);

      const completion = await generateCompletionStream({
        messages: [
          { role: "system", content: systemPrompt },
          ...history,
          { role: "user", content },
        ],
        role: "chat",
        fallbackContent: fallback,
        onToken: (token) => {
          writeEvent("token", { token });
        },
      });

      const assistantMsg = await prisma.aiMessage.create({
        data: {
          conversationId: conv.id,
          role: "assistant",
          content: completion.content,
          modelId: completion.modelId,
          tokenUsage: completion.tokenUsage,
          metadata: { provider: completion.provider, promptVersion: completion.promptVersion, streamed: true },
        },
      });

      await prisma.aiConversation.update({
        where: { id: conv.id },
        data: { updatedAt: new Date() },
      });

      writeEvent("done", { userMessage: userMsg, assistantMessage: assistantMsg });
    } catch (err) {
      writeEvent("error", { message: (err as Error).message || "Streaming error" });
    } finally {
      if (!reply.raw.writableEnded) {
        reply.raw.end();
      }
    }
    return reply;
  });

  // RAG Reindex
  app.post("/rag/reindex", { preHandler: [requirePermission("ai:use")] }, async (request) => {
    const indexed = await reindexOrganizationKnowledge(request.tenant!.organizationId);
    return { data: { chunksIndexed: indexed }, error: null };
  });

  // Stage-specific VC Question Bank
  app.get("/pitch-simulator/questions", { preHandler: [requirePermission("ai:use")] }, async (request) => {
    const query = z.object({ stage: z.string().optional() }).parse(request.query);
    const org = await prisma.organization.findUnique({
      where: { id: request.tenant!.organizationId },
      select: { stage: true },
    });
    const stage = normalizePitchStage(query.stage ?? org?.stage);
    return {
      data: {
        stage,
        questions: STAGE_PITCH_QUESTIONS[stage],
      },
      error: null,
    };
  });

  // Pitch Simulator Evaluation (Multi-turn VC Memory + Weak-Point Rubric)
  app.post("/pitch-simulator/evaluate", { preHandler: [requirePermission("ai:use")] }, async (request) => {
    const body = z
      .object({
        question: z.string().min(3),
        answer: z.string().min(3),
        stage: z.string().optional(),
        sessionHistory: z
          .array(
            z.object({
              question: z.string(),
              answer: z.string(),
              verdict: z.string().optional(),
            }),
          )
          .max(6)
          .default([]),
      })
      .parse(request.body);

    const orgId = request.tenant!.organizationId;
    const [org, context] = await Promise.all([
      prisma.organization.findUnique({ where: { id: orgId }, select: { stage: true } }),
      retrieveOrganizationContext(orgId, `${body.question} ${body.answer}`, 4),
    ]);
    const stage = normalizePitchStage(body.stage ?? org?.stage);
    const recentTurns = body.sessionHistory.slice(-4);

    const fallbackObj = buildSmartPitchFallback({
      question: body.question,
      answer: body.answer,
      stage,
      sessionHistory: recentTurns,
    });

    const historyText =
      recentTurns.length > 0
        ? recentTurns
            .map((t, i) => `Turn ${i + 1} VC: ${t.question}\nTurn ${i + 1} Founder: ${t.answer}`)
            .join("\n\n")
        : "None (first turn of this session).";

    const completion = await generateCompletion({
      role: "reasoning",
      jsonMode: true,
      messages: [
        {
          role: "system",
          content: `You are a sharp, skeptical ${stage.toUpperCase()} VC partner grilling a founder in a live partner meeting.
Rules:
- Read prior turns carefully; if the founder dodged a number or contradicted an earlier answer, call it out directly in feedback and followUpQuestion.
- Return STRICT JSON with exact keys:
  confidence (0-100 int), clarity (0-100 int), traction (0-100 int), risk (0-100 int),
  strongPoints (string[] max 3), missedPoints (string[] max 3),
  verdict ("Pass" | "Dig deeper" | "Strong interest"),
  feedback (string, 2-3 sharp sentences),
  followUpQuestion (string, aimed directly at the single weakest missing point; never repeat a question already asked).

Startup context:
${context.join("\n")}`,
        },
        {
          role: "user",
          content: `Prior Session Turns:\n${historyText}\n\nCurrent VC Question: ${body.question}\nFounder Answer: ${body.answer}`,
        },
      ],
      fallbackContent: JSON.stringify(fallbackObj),
    });

    const rawParsed = extractJsonObject(completion.content);
    const numInRange = (val: unknown, fallbackVal: number) =>
      typeof val === "number" && Number.isFinite(val)
        ? Math.min(100, Math.max(0, Math.round(val)))
        : fallbackVal;
    const strArray = (val: unknown, fallbackArr: string[]) =>
      Array.isArray(val) && val.length > 0
        ? val.filter((v): v is string => typeof v === "string" && v.trim().length > 0).slice(0, 3)
        : fallbackArr;
    const verdictRaw = rawParsed?.verdict;
    const verdict: "Pass" | "Dig deeper" | "Strong interest" =
      verdictRaw === "Pass" || verdictRaw === "Dig deeper" || verdictRaw === "Strong interest"
        ? verdictRaw
        : fallbackObj.verdict;

    const parsed = {
      confidence: numInRange(rawParsed?.confidence, fallbackObj.confidence),
      clarity: numInRange(rawParsed?.clarity, fallbackObj.clarity),
      traction: numInRange(rawParsed?.traction, fallbackObj.traction),
      risk: numInRange(rawParsed?.risk, fallbackObj.risk),
      strongPoints: strArray(rawParsed?.strongPoints, fallbackObj.strongPoints),
      missedPoints: strArray(rawParsed?.missedPoints, fallbackObj.missedPoints),
      verdict,
      feedback:
        typeof rawParsed?.feedback === "string" && rawParsed.feedback.trim().length > 5
          ? rawParsed.feedback.trim()
          : fallbackObj.feedback,
      followUpQuestion:
        typeof rawParsed?.followUpQuestion === "string" && rawParsed.followUpQuestion.trim().length > 5
          ? rawParsed.followUpQuestion.trim()
          : fallbackObj.followUpQuestion,
    };

    const overall = Math.round(
      (parsed.confidence + parsed.clarity + parsed.traction + parsed.risk) / 4,
    );

    const evaluation = await prisma.aiEvaluation.create({
      data: {
        organizationId: orgId,
        userId: request.authUser!.id,
        feature: "pitch_simulator",
        inputRef: body.question,
        scores: { ...parsed, overall, stage, turnNumber: recentTurns.length + 1 },
        feedback: parsed.feedback,
        modelId: completion.modelId,
        promptVersion: "v2",
      },
    });

    return {
      data: {
        evaluation,
        scores: {
          overall,
          confidence: parsed.confidence,
          clarity: parsed.clarity,
          traction: parsed.traction,
          risk: parsed.risk,
        },
        strongPoints: parsed.strongPoints,
        missedPoints: parsed.missedPoints,
        verdict: parsed.verdict,
        feedback: parsed.feedback,
        followUpQuestion: parsed.followUpQuestion,
        stage,
        turnNumber: recentTurns.length + 1,
      },
      error: null,
    };
  });

  app.get("/pitch-simulator/history", { preHandler: [requirePermission("ai:use")] }, async (request) => {
    const history = await prisma.aiEvaluation.findMany({
      where: { organizationId: request.tenant!.organizationId, feature: "pitch_simulator" },
      orderBy: { createdAt: "desc" },
      take: 15,
    });
    return { data: history, error: null };
  });

  // AI Budget Optimizer Suggestions + Human-Approved Apply
  app.post("/budget-optimizer/suggest", { preHandler: [requirePermission("finance:read")] }, async (request) => {
    const orgId = request.tenant!.organizationId;
    const [budgets, latestFinance] = await Promise.all([
      prisma.budgetAndExpense.findMany({ where: { organizationId: orgId } }),
      prisma.financialRecord.findFirst({ where: { organizationId: orgId }, orderBy: { periodMonth: "desc" } }),
    ]);

    const suggestions = budgets.map((b) => {
      const lower = b.department.toLowerCase();
      let factor = 0.92;
      let rationale = "Consolidate underutilized tools and vendor spend";
      if (lower.includes("sales") || lower.includes("growth")) {
        factor = 1.1;
        rationale = "Reallocate savings into high-converting organic/sales pipeline";
      } else if (lower.includes("marketing")) {
        factor = 0.82;
        rationale = "Trim diminishing-return paid ads; shift to organic channels";
      }
      const recommended = Math.round(b.allocatedAmount * factor);
      return {
        budgetId: b.id,
        department: b.department,
        category: b.category,
        currentAllocated: b.allocatedAmount,
        recommendedAllocated: recommended,
        delta: recommended - b.allocatedAmount,
        rationale,
      };
    });

    const currentTotal = budgets.reduce((s, b) => s + b.allocatedAmount, 0);
    const recommendedTotal = suggestions.reduce((s, x) => s + x.recommendedAllocated, 0);
    const monthlySavings = Math.max(0, currentTotal - recommendedTotal);

    return {
      data: {
        currentTotal,
        recommendedTotal,
        monthlySavings,
        currentRunwayMonths: latestFinance?.runwayMonths ?? 18,
        suggestions,
      },
      error: null,
    };
  });

  app.post("/budget-optimizer/apply", { preHandler: [requirePermission("finance:write")] }, async (request) => {
    const body = z
      .object({
        approvedByHuman: z.literal(true),
        updates: z.array(
          z.object({
            budgetId: z.string().uuid(),
            recommendedAllocated: z.number().min(0),
          }),
        ),
      })
      .parse(request.body);

    const orgId = request.tenant!.organizationId;
    await prisma.$transaction(
      body.updates.map((u) =>
        prisma.budgetAndExpense.update({
          where: { id: u.budgetId, organizationId: orgId },
          data: { allocatedAmount: u.recommendedAllocated, isAiOptimized: true },
        }),
      ),
    );

    await recordAuditEvent({
      organizationId: orgId,
      actorUserId: request.authUser!.id,
      action: "budget.ai_applied",
      resourceType: "budget_and_expense",
    });

    emitOrgEvent(orgId, "finance:changed", { action: "ai_budget_applied" });
    emitOrgEvent(orgId, "dashboard:refresh", { reason: "ai_budget_applied" });
    return { data: { applied: body.updates.length }, error: null };
  });
}
