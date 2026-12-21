export type PitchStage = "pre-seed" | "seed" | "series-a" | "growth";

export const STAGE_PITCH_QUESTIONS: Record<PitchStage, string[]> = {
  "pre-seed": [
    "What painful problem did you personally experience that led you to build this, and why is now the right moment?",
    "How many target customers have you interviewed, and what concrete behavior proves they will pay for a solution?",
    "Why is your team uniquely positioned to win this market compared to better-funded incumbents?",
    "Describe the smallest MVP wedge that gets users to an 'aha' moment within 10 minutes.",
    "If you had to sign your first 10 paying design partners in 30 days with zero ad budget, what is the exact playbook?",
    "What is the single riskiest assumption in your business model that could kill the startup this year?",
  ],
  seed: [
    "What evidence shows you have early product-market fit, and which user cohort retains best?",
    "Walk me through your MRR growth over the last 6 months and which single channel drove most of it.",
    "What are your current CAC, LTV, and payback period — and which number are you least confident in?",
    "When prospective customers say 'no' or churn, what is the top real reason they give you?",
    "What exact milestones must you hit over the next 18 months to earn a compelling Series A?",
    "How do you defend this product if a large incumbent copies your core feature next quarter?",
  ],
  "series-a": [
    "What are your Net Revenue Retention (NRR) and gross margin today, and how do they trend as you move upmarket?",
    "Break down your burn multiple and CAC payback period — why does adding sales headcount compound efficiently?",
    "Which GTM motion is repeatable without founder involvement, and what are your win rates and sales cycle length?",
    "Show me your biggest risk of plateauing at $5M ARR and the operational lever that unlocks $20M ARR.",
    "How specifically will this round be deployed across engineering, GTM, and runway buffer?",
    "Who is the sharpest competitor you meet in live deals, and why do buyers pick you anyway?",
  ],
  growth: [
    "How do unit economics change across enterprise versus mid-market cohorts over a 24-month window?",
    "What is your path to profitability without sacrificing top-line growth rate?",
    "Where is your strongest distribution moat, and how are you compounding switching costs?",
    "Which executive hire is your biggest bottleneck right now and how are you measuring their 90-day impact?",
    "What macro or regulatory sensitivity could compress your gross margin or lengthen procurement?",
    "If growth slowed by 30% next quarter, what pre-planned operational levers do you pull first?",
  ],
};

export function normalizePitchStage(raw?: string | null): PitchStage {
  const lower = (raw ?? "seed").toLowerCase();
  if (lower === "pre-seed" || lower === "preseed") return "pre-seed";
  if (lower === "series-a" || lower === "series_a") return "series-a";
  if (lower === "growth") return "growth";
  return "seed";
}

export interface PitchTurn {
  question: string;
  answer: string;
  verdict?: string;
}

export interface PitchEvaluationOutput {
  confidence: number;
  clarity: number;
  traction: number;
  risk: number;
  strongPoints: string[];
  missedPoints: string[];
  verdict: "Pass" | "Dig deeper" | "Strong interest";
  feedback: string;
  followUpQuestion: string;
}

/** Extracts a JSON object from LLM text even when wrapped in markdown code fences. */
export function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const candidates = [trimmed];

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) candidates.unshift(fenceMatch[1].trim());

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

/** Signal-aware fallback evaluator used when live LLM providers are unavailable. */
export function buildSmartPitchFallback(params: {
  question: string;
  answer: string;
  stage: PitchStage;
  sessionHistory: PitchTurn[];
}): PitchEvaluationOutput {
  const text = params.answer.toLowerCase();
  const hasNumbers = /\d+/.test(params.answer);
  const hasTraction = /(arr|mrr|revenue|paying|customers|users|growth|mom|yoy|\$|%)/i.test(text);
  const hasEconomics = /(cac|ltv|payback|margin|burn|runway|nrr|churn|retention)/i.test(text);
  const hasMoatOrRisk = /(competit|incumbent|moat|risk|challenge|switch|defens|mitigat|why us)/i.test(text);
  const hasChannel = /(channel|outbound|inbound|organic|seo|referral|partner|sales cycle|pilot|pipeline)/i.test(text);
  const isDetailed = params.answer.trim().length >= 90;

  const strongPoints: string[] = [];
  const missedPoints: string[] = [];

  if (isDetailed) strongPoints.push("Clear, structured explanation with substantive context");
  if (hasNumbers) strongPoints.push("Anchored claims with concrete figures");
  if (hasTraction) strongPoints.push("Referenced customer or revenue traction");
  if (hasEconomics) strongPoints.push("Addressed unit economics or retention metrics");
  if (hasMoatOrRisk) strongPoints.push("Acknowledged competitive risk or defensibility");

  if (!hasNumbers) missedPoints.push("Missing specific numbers ($, %, counts, or timeframes)");
  if (!hasEconomics) missedPoints.push("Did not mention unit economics (CAC, LTV, churn, or margin)");
  if (!hasMoatOrRisk) missedPoints.push("Did not explain competitive moat or key downside risk");
  if (!hasChannel && params.stage !== "pre-seed") missedPoints.push("Repeatable acquisition channel not specified");
  if (!isDetailed) missedPoints.push("Answer is brief — quantify the 'how' and 'why now'");

  if (strongPoints.length === 0) strongPoints.push("Direct answer to the investor question");

  const confidence = Math.min(92, (hasNumbers ? 76 : 58) + (isDetailed ? 10 : 0));
  const clarity = Math.min(92, (isDetailed ? 78 : 60) + (hasChannel || hasTraction ? 8 : 0));
  const traction = Math.min(94, (hasTraction ? 74 : 52) + (hasNumbers ? 12 : 0) + (hasEconomics ? 6 : 0));
  const risk = Math.min(92, (hasMoatOrRisk ? 78 : 54) + (hasEconomics ? 8 : 0));
  const overall = Math.round((confidence + clarity + traction + risk) / 4);

  const verdict: PitchEvaluationOutput["verdict"] =
    overall >= 80 ? "Strong interest" : overall >= 66 ? "Dig deeper" : "Pass";

  // Pick a non-repeating targeted follow-up aimed at the biggest gap
  const askedBefore = new Set(
    [params.question, ...params.sessionHistory.map((t) => t.question)].map((q) => q.toLowerCase()),
  );

  let followUpQuestion =
    "If you had to cut monthly burn by 25% tomorrow without stalling revenue, which exact line items move first?";
  if (!hasNumbers) {
    followUpQuestion =
      "Can you put hard numbers behind that — what exact MRR, user count, or conversion rate are you seeing today?";
  } else if (!hasEconomics) {
    followUpQuestion =
      "What is your current CAC payback period and monthly logo churn, and how do those change at 3x scale?";
  } else if (!hasMoatOrRisk) {
    followUpQuestion =
      "If a well-funded incumbent ships this exact workflow next quarter, why do your customers still choose you?";
  } else if (!hasChannel) {
    followUpQuestion =
      "Which single acquisition channel brings your highest-LTV customers repeatedly without founder-led hustling?";
  }

  if (askedBefore.has(followUpQuestion.toLowerCase())) {
    const bank = STAGE_PITCH_QUESTIONS[params.stage];
    followUpQuestion =
      bank.find((q) => !askedBefore.has(q.toLowerCase())) ??
      "What single metric will prove your thesis 6 months from today, and what happens if you miss it by 30%?";
  }

  const turnNote =
    params.sessionHistory.length > 0
      ? `Building on your earlier ${params.sessionHistory.length} response(s), `
      : "";

  const feedback =
    missedPoints.length > 0
      ? `${turnNote}solid framing, but tighten the pitch by addressing: ${missedPoints[0].toLowerCase()}. Partners expect measurable proof before moving to term-sheet diligence.`
      : `${turnNote}strong, investor-ready response covering numbers, economics, and risks clearly. Keep your follow-up answer just as crisp and quantified.`;

  return {
    confidence,
    clarity,
    traction,
    risk,
    strongPoints: strongPoints.slice(0, 3),
    missedPoints: missedPoints.slice(0, 3),
    verdict,
    feedback,
    followUpQuestion,
  };
}
