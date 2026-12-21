import crypto from "node:crypto";
import { describe, it, expect, afterAll } from "vitest";
import { buildApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { env } from "./config/env.js";

describe("FoundersIntel Backend API — Full Integration Suite", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("returns ok on GET /api/health and exposes /api/metrics", async () => {
    const app = await buildApp();
    const health = await app.inject({ method: "GET", url: "/api/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json().data.status).toBe("ok");

    const metrics = await app.inject({ method: "GET", url: "/api/metrics" });
    expect(metrics.statusCode).toBe(200);
    expect(metrics.json().data.totalRequests).toBeGreaterThanOrEqual(1);
    await app.close();
  });

  it("blocks unauthenticated access to protected routes", async () => {
    const app = await buildApp();
    const res = await app.inject({ method: "GET", url: "/api/v1/tasks" });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe("UNAUTHORIZED");

    const fundingRes = await app.inject({ method: "GET", url: "/api/v1/funding/rounds" });
    expect(fundingRes.statusCode).toBe(401);
    expect(fundingRes.json().error.code).toBe("UNAUTHORIZED");

    const strategyRes = await app.inject({ method: "GET", url: "/api/v2/strategy/portfolio" });
    expect(strategyRes.statusCode).toBe(401);
    expect(strategyRes.json().error.code).toBe("UNAUTHORIZED");

    const cfoRes = await app.inject({ method: "GET", url: "/api/v2/cfo/forecasts" });
    expect(cfoRes.statusCode).toBe(401);
    expect(cfoRes.json().error.code).toBe("UNAUTHORIZED");

    const frRes = await app.inject({ method: "GET", url: "/api/v2/fundraising/cap-table" });
    expect(frRes.statusCode).toBe(401);
    expect(frRes.json().error.code).toBe("UNAUTHORIZED");

    const intelRes = await app.inject({ method: "GET", url: "/api/v2/intelligence/radar" });
    expect(intelRes.statusCode).toBe(401);
    expect(intelRes.json().error.code).toBe("UNAUTHORIZED");
    await app.close();
  });

  it("verifies full CRUD, billing webhooks, RBAC, and tenant isolation against PostgreSQL", async () => {
    const app = await buildApp();

    // 1. Founder Login
    const loginRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "demo@foundersintel.com", password: "demo123" },
    });
    expect(loginRes.statusCode).toBe(200);
    const accessToken = loginRes.json().data.accessToken as string;

    const meRes = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    const orgId = meRes.json().data.organizations[0].id as string;

    // 2. Tasks CRUD
    const createTask = await app.inject({
      method: "POST",
      url: "/api/v1/tasks",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { title: "Integration Test Task", priority: "high", tags: ["qa"] },
    });
    expect(createTask.statusCode).toBe(201);
    const taskId = createTask.json().data.id as string;

    const updateTask = await app.inject({
      method: "PATCH",
      url: `/api/v1/tasks/${taskId}`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { status: "done" },
    });
    expect(updateTask.statusCode).toBe(200);
    expect(updateTask.json().data.status).toBe("done");

    const delTask = await app.inject({
      method: "DELETE",
      url: `/api/v1/tasks/${taskId}`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(delTask.statusCode).toBe(200);

    // 3. Billing checkout + HMAC webhook verification
    const checkout = await app.inject({
      method: "POST",
      url: "/api/v1/billing/checkout",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { planCode: "growth", billingCycle: "monthly" },
    });
    expect(checkout.statusCode).toBe(201);
    const externalId = checkout.json().data.invoice.externalId as string;

    const badSig = await app.inject({
      method: "POST",
      url: "/api/v1/billing/webhooks",
      headers: { "x-billing-signature": "invalid" },
      payload: { externalId, status: "paid" },
    });
    expect(badSig.statusCode).toBe(401);

    const webhookBody = { externalId, status: "paid" };
    const validSig = crypto
      .createHmac("sha256", env.BILLING_WEBHOOK_SECRET)
      .update(JSON.stringify(webhookBody))
      .digest("hex");
    const goodSig = await app.inject({
      method: "POST",
      url: "/api/v1/billing/webhooks",
      headers: { "x-billing-signature": validSig },
      payload: webhookBody,
    });
    expect(goodSig.statusCode).toBe(200);

    // 4. Investor RBAC enforcement (read-only role cannot create tasks)
    const invLogin = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "investor@sequoiacap.example", password: "demo123" },
    });
    expect(invLogin.statusCode).toBe(200);
    const invToken = invLogin.json().data.accessToken as string;

    const invDenied = await app.inject({
      method: "POST",
      url: "/api/v1/tasks",
      headers: { authorization: `Bearer ${invToken}`, "x-organization-id": orgId },
      payload: { title: "Unauthorized mutation" },
    });
    expect(invDenied.statusCode).toBe(403);
    expect(invDenied.json().error.code).toBe("PERMISSION_DENIED");

    // 5. Cross-tenant isolation check
    const crossTenant = await app.inject({
      method: "GET",
      url: "/api/v1/tasks",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "x-organization-id": "00000000-0000-0000-0000-000000000000",
      },
    });
    expect(crossTenant.statusCode).toBe(403);

    // 6. Public investor view + AI budget suggest
    const investorRes = await app.inject({
      method: "GET",
      url: "/api/v1/investor-view/techventure-series-a-demo",
    });
    expect(investorRes.statusCode).toBe(200);

    const budgetSuggest = await app.inject({
      method: "POST",
      url: "/api/v1/ai/budget-optimizer/suggest",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(budgetSuggest.statusCode).toBe(200);

    // 7. Global read-only real datasets & SaaS benchmarks
    const benchmarksRes = await app.inject({
      method: "GET",
      url: "/api/v1/benchmarks?stage=seed",
    });
    expect(benchmarksRes.statusCode).toBe(200);
    expect(benchmarksRes.json().data.benchmarks.length).toBeGreaterThan(0);
    expect(benchmarksRes.json().data.fundingMarketSummary).toBeDefined();

    const globalDirRes = await app.inject({
      method: "GET",
      url: "/api/v1/funding/directory?region=global&limit=10",
    });
    expect(globalDirRes.statusCode).toBe(200);
    expect(globalDirRes.json().data.length).toBeGreaterThan(0);

    const indiaDirRes = await app.inject({
      method: "GET",
      url: "/api/v1/funding/directory?region=india&limit=10",
    });
    expect(indiaDirRes.statusCode).toBe(200);
    expect(indiaDirRes.json().data.length).toBeGreaterThan(0);

    const roundsRes = await app.inject({
      method: "GET",
      url: "/api/v1/funding/benchmark-rounds?limit=5",
    });
    expect(roundsRes.statusCode).toBe(200);
    expect(roundsRes.json().data.length).toBeGreaterThan(0);

    // 8. Phase 6.1 — Strategy, Portfolio Health, OKRs, Board Meetings & Decision Logs
    const portfolioRes = await app.inject({
      method: "GET",
      url: "/api/v2/strategy/portfolio",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(portfolioRes.statusCode).toBe(200);
    expect(portfolioRes.json().data.companies.length).toBeGreaterThanOrEqual(1);

    const healthRes = await app.inject({
      method: "GET",
      url: "/api/v2/strategy/health",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.json().data.pillars.length).toBe(5);

    // Investor cannot create OKRs (RBAC)
    const invOkrDenied = await app.inject({
      method: "POST",
      url: "/api/v2/strategy/okrs",
      headers: { authorization: `Bearer ${invToken}`, "x-organization-id": orgId },
      payload: { title: "Unauthorized OKR" },
    });
    expect(invOkrDenied.statusCode).toBe(403);

    // OKR + Key Result progress + Check-in + Cleanup
    const okrCreate = await app.inject({
      method: "POST",
      url: "/api/v2/strategy/okrs",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: {
        title: "Test Q4 Revenue Objective",
        period: "2026-Q4",
        department: "Growth",
        keyResults: [{ title: "Reach 100 paying teams", currentValue: 0, targetValue: 100, unit: "count" }],
      },
    });
    expect(okrCreate.statusCode).toBe(201);
    const okrId = okrCreate.json().data.id as string;
    const krId = okrCreate.json().data.keyResults[0].id as string;

    const krPatch = await app.inject({
      method: "PATCH",
      url: `/api/v2/strategy/key-results/${krId}`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { currentValue: 50 },
    });
    expect(krPatch.statusCode).toBe(200);
    expect(krPatch.json().data.progressPercent).toBe(50);

    const checkinRes = await app.inject({
      method: "POST",
      url: `/api/v2/strategy/okrs/${okrId}/checkins`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { confidence: "high", note: "Mid-quarter momentum strong" },
    });
    expect(checkinRes.statusCode).toBe(201);

    const okrDel = await app.inject({
      method: "DELETE",
      url: `/api/v2/strategy/okrs/${okrId}`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(okrDel.statusCode).toBe(200);

    // Board Meeting + Auto-generated Board Pack + Cleanup
    const meetingCreate = await app.inject({
      method: "POST",
      url: "/api/v2/strategy/board-meetings",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: {
        title: "Q4 Integration Board Meeting",
        meetingDate: "2026-12-28",
        agenda: [{ topic: "Runway & Hiring", owner: "Founder", durationMinutes: 20 }],
      },
    });
    expect(meetingCreate.statusCode).toBe(201);
    const meetingId = meetingCreate.json().data.id as string;

    const packRes = await app.inject({
      method: "POST",
      url: `/api/v2/strategy/board-meetings/${meetingId}/generate-pack`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(packRes.statusCode).toBe(201);
    expect(packRes.json().data.version).toBe(1);
    expect(packRes.json().data.snapshot.financials).toBeDefined();

    const meetingDel = await app.inject({
      method: "DELETE",
      url: `/api/v2/strategy/board-meetings/${meetingId}`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(meetingDel.statusCode).toBe(200);

    // Decision Log + Outcome review + Cleanup
    const decCreate = await app.inject({
      method: "POST",
      url: "/api/v2/strategy/decision-logs",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: {
        title: "Focus on Mid-Market SaaS",
        context: "Enterprise sales cycles exceed 6 months",
        optionsConsidered: ["SMB self-serve", "Mid-market sales-led"],
        finalChoice: "Mid-market sales-led",
        impactLevel: "high",
      },
    });
    expect(decCreate.statusCode).toBe(201);
    const decId = decCreate.json().data.id as string;

    const decPatch = await app.inject({
      method: "PATCH",
      url: `/api/v2/strategy/decision-logs/${decId}`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { status: "validated", outcomeReview: "ACV increased 2.1x" },
    });
    expect(decPatch.statusCode).toBe(200);
    expect(decPatch.json().data.status).toBe("validated");

    const decDel = await app.inject({
      method: "DELETE",
      url: `/api/v2/strategy/decision-logs/${decId}`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(decDel.statusCode).toBe(200);

    // 9. Phase 6.2 — AI CFO Forecasts, Statements, Scenarios & Risk Alerts
    const forecastGen = await app.inject({
      method: "POST",
      url: "/api/v2/cfo/forecasts/generate",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { horizonMonths: 6, baseGrowthRatePct: 10 },
    });
    expect(forecastGen.statusCode).toBe(201);
    expect(forecastGen.json().data.forecasts.length).toBe(18); // 6 months * 3 scenarios

    const statementsRes = await app.inject({
      method: "GET",
      url: "/api/v2/cfo/statements",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(statementsRes.statusCode).toBe(200);
    expect(statementsRes.json().data.pnl).toBeDefined();
    expect(statementsRes.json().data.cashFlow).toBeDefined();
    expect(statementsRes.json().data.balanceSheet).toBeDefined();

    const scenarioCreate = await app.inject({
      method: "POST",
      url: "/api/v2/cfo/scenarios",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { name: "Test Hiring Scenario", hiringDeltaCount: 2, monthlyGrowthRatePct: 12, horizonMonths: 6 },
    });
    expect(scenarioCreate.statusCode).toBe(201);
    const scId = scenarioCreate.json().data.id as string;
    expect(scenarioCreate.json().data.summaryJson.endArr).toBeGreaterThanOrEqual(0);

    const scenarioDel = await app.inject({
      method: "DELETE",
      url: `/api/v2/cfo/scenarios/${scId}`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(scenarioDel.statusCode).toBe(200);

    const riskRes = await app.inject({
      method: "GET",
      url: "/api/v2/cfo/risk-alerts",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(riskRes.statusCode).toBe(200);
    expect(riskRes.json().data.profitability).toBeDefined();

    // Investor RBAC check on CFO writes
    const invCfoDenied = await app.inject({
      method: "POST",
      url: "/api/v2/cfo/forecasts/generate",
      headers: { authorization: `Bearer ${invToken}`, "x-organization-id": orgId },
      payload: { horizonMonths: 6 },
    });
    expect(invCfoDenied.statusCode).toBe(403);

    // 10. Phase 6.3 — Fundraising OS (Cap Table, Dilution Sim, Data Rooms, DD & Pipeline Intel)
    const shRes = await app.inject({
      method: "POST",
      url: "/api/v2/fundraising/cap-table/shareholders",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { name: "Test Founder", holderType: "founder", shareClass: "common", shares: 8000000 },
    });
    expect(shRes.statusCode).toBe(201);
    const shId = shRes.json().data.id as string;

    const simRes = await app.inject({
      method: "POST",
      url: "/api/v2/fundraising/cap-table/dilution-simulate",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: {
        name: "Test Series A",
        preMoneyValuation: 16000000,
        newInvestmentAmount: 4000000,
        optionPoolPct: 10,
        save: false,
      },
    });
    expect(simRes.statusCode).toBe(201);
    expect(simRes.json().data.result.postMoneyValuation).toBe(20000000);
    expect(simRes.json().data.result.newInvestorPct).toBe(20);

    await app.inject({
      method: "DELETE",
      url: `/api/v2/fundraising/cap-table/shareholders/${shId}`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });

    const drCreate = await app.inject({
      method: "POST",
      url: "/api/v2/fundraising/data-rooms",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { name: "QA Data Room", expiresInDays: 7 },
    });
    expect(drCreate.statusCode).toBe(201);
    const drId = drCreate.json().data.id as string;
    const shareToken = drCreate.json().data.shareToken as string;

    // Public share link works without auth and logs view!
    const drShare = await app.inject({
      method: "GET",
      url: `/api/v2/fundraising/data-rooms/share/${shareToken}?email=partner@vc.example`,
    });
    expect(drShare.statusCode).toBe(200);
    expect(drShare.json().data.name).toBe("QA Data Room");

    const drLogs = await app.inject({
      method: "GET",
      url: `/api/v2/fundraising/data-rooms/${drId}/access-logs`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(drLogs.statusCode).toBe(200);
    expect(drLogs.json().data.length).toBeGreaterThanOrEqual(1);

    await app.inject({
      method: "DELETE",
      url: `/api/v2/fundraising/data-rooms/${drId}`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });

    const ddRes = await app.inject({
      method: "GET",
      url: "/api/v2/fundraising/due-diligence",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(ddRes.statusCode).toBe(200);

    const pipeRes = await app.inject({
      method: "GET",
      url: "/api/v2/fundraising/pipeline-intelligence",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(pipeRes.statusCode).toBe(200);
    expect(pipeRes.json().data.funnel.length).toBe(6);

    const invFrDenied = await app.inject({
      method: "POST",
      url: "/api/v2/fundraising/data-rooms",
      headers: { authorization: `Bearer ${invToken}`, "x-organization-id": orgId },
      payload: { name: "Blocked Room" },
    });
    expect(invFrDenied.statusCode).toBe(403);

    // 11. Phase 7 — Next-Gen AI Intelligence (Scenario Lab, Radar Scan, Feedback)
    const labRes = await app.inject({
      method: "POST",
      url: "/api/v2/intelligence/scenarios/simulate",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: {
        name: "QA Scenario Lab Run",
        monthlyGrowthPct: 12,
        pricingDeltaPct: 5,
        hiringDelta: 1,
        fundraiseAmount: 500000,
        horizonMonths: 12,
      },
    });
    expect(labRes.statusCode).toBe(201);
    const labId = labRes.json().data.id as string;
    expect(labRes.json().data.outputsJson.impliedValuation).toBeGreaterThan(0);

    await app.inject({
      method: "DELETE",
      url: `/api/v2/intelligence/scenarios/${labId}`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });

    const radarScan = await app.inject({
      method: "POST",
      url: "/api/v2/intelligence/radar/scan",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(radarScan.statusCode).toBe(201);
    expect(Array.isArray(radarScan.json().data.alerts)).toBe(true);

    const fbRes = await app.inject({
      method: "POST",
      url: "/api/v2/intelligence/feedback",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { featureKey: "scenario", rating: 5, helpful: true, comment: "Very accurate" },
    });
    expect(fbRes.statusCode).toBe(201);

    const fbList = await app.inject({
      method: "GET",
      url: "/api/v2/intelligence/feedback",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(fbList.statusCode).toBe(200);
    expect(fbList.json().data.total).toBeGreaterThanOrEqual(1);

    // 12. Pitch Practice Pro (Stage VC Banks + Multi-turn Memory + Weak-Point Rubric) & SSE Streaming Chat
    const pitchQsRes = await app.inject({
      method: "GET",
      url: "/api/v1/ai/pitch-simulator/questions?stage=series-a",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
    });
    expect(pitchQsRes.statusCode).toBe(200);
    expect(pitchQsRes.json().data.stage).toBe("series-a");
    expect(pitchQsRes.json().data.questions.length).toBe(6);

    const pitchEvalRes = await app.inject({
      method: "POST",
      url: "/api/v1/ai/pitch-simulator/evaluate",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: {
        question: "What drove your net dollar retention over the last 4 quarters?",
        answer: "We grew NRR to 118% driven by multi-seat expansion across mid-market teams with 8 month CAC payback.",
        stage: "series-a",
        sessionHistory: [
          {
            question: "Walk me through your ARR growth and gross margin.",
            answer: "We are at $1.8M ARR with 79% gross margin growing 12% MoM.",
            verdict: "Dig deeper",
          },
        ],
      },
    });
    expect(pitchEvalRes.statusCode).toBe(200);
    const evalData = pitchEvalRes.json().data;
    expect(Array.isArray(evalData.strongPoints)).toBe(true);
    expect(Array.isArray(evalData.missedPoints)).toBe(true);
    expect(["Pass", "Dig deeper", "Strong interest"]).toContain(evalData.verdict);
    expect(typeof evalData.followUpQuestion).toBe("string");
    expect(evalData.followUpQuestion.length).toBeGreaterThan(5);
    expect(evalData.turnNumber).toBe(2);

    const convCreate = await app.inject({
      method: "POST",
      url: "/api/v1/ai/conversations",
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { assistantType: "cofounder", title: "SSE QA Session" },
    });
    expect(convCreate.statusCode).toBe(201);
    const streamConvId = convCreate.json().data.id as string;

    const streamRes = await app.inject({
      method: "POST",
      url: `/api/v1/ai/conversations/${streamConvId}/stream`,
      headers: { authorization: `Bearer ${accessToken}`, "x-organization-id": orgId },
      payload: { content: "Give me a quick 2-bullet runway check." },
    });
    expect(streamRes.statusCode).toBe(200);
    expect(String(streamRes.headers["content-type"] ?? "")).toContain("text/event-stream");
    expect(streamRes.body).toContain("event: user");
    expect(streamRes.body).toContain("event: token");
    expect(streamRes.body).toContain("event: done");

    await prisma.aiConversation.delete({ where: { id: streamConvId } }).catch(() => {});

    await app.close();
  });
});
