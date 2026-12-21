import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FlaskConical,
  MessageSquareText,
  Radar,
  RefreshCw,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { EmptyState } from "./common/StateViews";
import { toast } from "sonner";

interface AskResponse {
  question: string;
  answer: string;
  citations: Array<{ sourceType: string; title: string; snippet: string; refId: string }>;
  provider: string;
  modelId: string;
  rbacScope: { finance: boolean; funding: boolean; startup: boolean };
}

interface ScenarioRecord {
  id: string;
  name: string;
  outputsJson: {
    effectiveMonthlyGrowthPct: number;
    endArr: number;
    endCash: number;
    endRunwayMonths: number;
    breakEvenMonth: number | null;
    cashOutMonth: number | null;
    impliedValuation: number;
    arrMultipleUsed: number;
  };
  recommendation: string | null;
  createdAt: string;
}

interface RadarAlertRecord {
  id: string;
  severity: "high" | "medium" | "low";
  category: string;
  metricRef: string;
  title: string;
  description: string;
  recommendation: string;
  resolvedAt: string | null;
  createdAt: string;
}

interface RadarResponse {
  openCount: number;
  alerts: RadarAlertRecord[];
}

interface MemoResponse {
  topic: string;
  options: string[];
  memo: string;
  provider: string;
  modelId: string;
}

interface FeedbackSummary {
  total: number;
  avgRating: number;
  helpfulPct: number;
}

function fmtUsd(val: number): string {
  if (Math.abs(val) >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

export function IntelligenceHub() {
  const { activeOrg, hasPermission } = useApp();
  const queryClient = useQueryClient();
  const canSaveDecision = hasPermission("org:write");

  // Ask state
  const [question, setQuestion] = useState("");
  const [askResult, setAskResult] = useState<AskResponse | null>(null);

  // Scenario Lab state
  const [scName, setScName] = useState("Q1 Growth + Raise Plan");
  const [scGrowth, setScGrowth] = useState("12");
  const [scPricing, setScPricing] = useState("10");
  const [scChurn, setScChurn] = useState("2");
  const [scHiring, setScHiring] = useState("2");
  const [scCostCut, setScCostCut] = useState("5");
  const [scRaise, setScRaise] = useState("500000");

  // Decision Memo state
  const [memoTopic, setMemoTopic] = useState("");
  const [memoOptions, setMemoOptions] = useState("");
  const [memoResult, setMemoResult] = useState<MemoResponse | null>(null);

  const { data: scenarios = [] } = useQuery({
    queryKey: ["intelligence", "scenarios", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<ScenarioRecord[]>("/api/v2/intelligence/scenarios"),
  });

  const { data: radar } = useQuery({
    queryKey: ["intelligence", "radar", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<RadarResponse>("/api/v2/intelligence/radar"),
  });

  const { data: feedback } = useQuery({
    queryKey: ["intelligence", "feedback", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<FeedbackSummary>("/api/v2/intelligence/feedback"),
  });

  const invalidateIntel = () => {
    void queryClient.invalidateQueries({ queryKey: ["intelligence"] });
  };

  const askMutation = useMutation({
    mutationFn: () =>
      apiRequest<AskResponse>("/api/v2/intelligence/ask", {
        method: "POST",
        body: { question: question.trim() },
      }),
    onSuccess: (res) => {
      setAskResult(res);
      toast.success(`Answer ready with ${res.citations.length} sources`);
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const simulateMutation = useMutation({
    mutationFn: () =>
      apiRequest<ScenarioRecord>("/api/v2/intelligence/scenarios/simulate", {
        method: "POST",
        body: {
          name: scName.trim() || "Strategic What-If",
          monthlyGrowthPct: Number(scGrowth) || 12,
          pricingDeltaPct: Number(scPricing) || 0,
          churnDeltaPct: Number(scChurn) || 0,
          hiringDelta: Number(scHiring) || 0,
          costCutPct: Number(scCostCut) || 0,
          fundraiseAmount: Number(scRaise) || 0,
          horizonMonths: 12,
        },
      }),
    onSuccess: () => {
      invalidateIntel();
      toast.success("Strategic scenario simulated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const deleteScenario = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v2/intelligence/scenarios/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidateIntel();
      toast.success("Simulation removed");
    },
  });

  const scanRadar = useMutation({
    mutationFn: () => apiRequest<{ newAlerts: number }>("/api/v2/intelligence/radar/scan", { method: "POST" }),
    onSuccess: (res) => {
      invalidateIntel();
      toast.success(res.newAlerts > 0 ? `${res.newAlerts} new alert(s) detected` : "Scan complete — no new risks");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const resolveAlert = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v2/intelligence/radar/${id}/resolve`, { method: "PATCH" }),
    onSuccess: () => invalidateIntel(),
  });

  const memoMutation = useMutation({
    mutationFn: () =>
      apiRequest<MemoResponse>("/api/v2/intelligence/decision-memo", {
        method: "POST",
        body: {
          topic: memoTopic.trim(),
          options: memoOptions
            .split("\n")
            .map((o) => o.trim())
            .filter(Boolean),
        },
      }),
    onSuccess: (res) => {
      setMemoResult(res);
      toast.success("AI Decision Memo generated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const saveMemoToLog = useMutation({
    mutationFn: () => {
      if (!memoResult) throw new Error("No memo to save");
      return apiRequest("/api/v2/strategy/decision-logs", {
        method: "POST",
        body: {
          title: memoResult.topic,
          context: memoResult.memo.slice(0, 500),
          optionsConsidered: memoResult.options,
          finalChoice: memoResult.options[0] ?? "See AI Decision Memo",
          rationale: memoResult.memo,
          impactLevel: "high",
        },
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["strategy"] });
      toast.success("Saved to Strategic Decision Logs");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const sendFeedback = useMutation({
    mutationFn: (params: { featureKey: "ask" | "scenario" | "decision_memo" | "radar"; helpful: boolean }) =>
      apiRequest("/api/v2/intelligence/feedback", {
        method: "POST",
        body: { featureKey: params.featureKey, helpful: params.helpful, rating: params.helpful ? 5 : 2 },
      }),
    onSuccess: () => {
      invalidateIntel();
      toast.success("Feedback logged for continuous learning");
    },
  });

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <Sparkles className="w-3 h-3 text-primary" />
              Next-Gen AI Layer
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">AI Intelligence Lab</h1>
          <p className="text-sm text-muted-foreground">
            Ask Your Company Anything (with citations), Strategic Scenario Lab, Predictive Startup Radar &amp; Decision Memos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs py-1 px-2.5">
            Open Radar Alerts: {radar?.openCount ?? 0}
          </Badge>
          <Badge variant="secondary" className="text-xs py-1 px-2.5">
            AI Helpful: {feedback?.helpfulPct ?? 0}% ({feedback?.total ?? 0})
          </Badge>
        </div>
      </div>

      <Tabs defaultValue="ask" className="space-y-5">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full sm:w-auto sm:inline-flex">
          <TabsTrigger value="ask" className="gap-1.5"><MessageSquareText className="w-4 h-4" />Ask Company</TabsTrigger>
          <TabsTrigger value="lab" className="gap-1.5"><FlaskConical className="w-4 h-4" />Scenario Lab</TabsTrigger>
          <TabsTrigger value="radar" className="gap-1.5"><Radar className="w-4 h-4" />Radar ({radar?.openCount ?? 0})</TabsTrigger>
          <TabsTrigger value="memo" className="gap-1.5"><FileText className="w-4 h-4" />Decision Memo</TabsTrigger>
        </TabsList>

        {/* TAB 1: ASK YOUR COMPANY ANYTHING */}
        <TabsContent value="ask" className="space-y-4">
          <Card className="p-5 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (question.trim().length < 3) return toast.error("Enter a question");
                askMutation.mutate();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <Input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask anything: What is our runway? Which OKRs are behind? How much have we raised?"
              />
              <Button type="submit" disabled={askMutation.isPending} className="gap-1.5 shrink-0">
                <Send className="w-4 h-4" />
                {askMutation.isPending ? "Analyzing..." : "Ask"}
              </Button>
            </form>

            {askResult && (
              <div className="space-y-4 border-t pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <Badge variant="secondary">
                      Sources: {Object.entries(askResult.rbacScope).filter(([, v]) => v).map(([k]) => k).join(", ")}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => sendFeedback.mutate({ featureKey: "ask", helpful: true })}>
                      <ThumbsUp className="w-3.5 h-3.5 text-success" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => sendFeedback.mutate({ featureKey: "ask", helpful: false })}>
                      <ThumbsDown className="w-3.5 h-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>

                <p className="text-sm whitespace-pre-line leading-relaxed">{askResult.answer}</p>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Verified Source Citations ({askResult.citations.length})</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {askResult.citations.map((c, idx) => (
                      <div key={idx} className="p-2.5 rounded-lg bg-muted/40 border border-border/50 text-xs">
                        <p className="font-semibold">{c.title}</p>
                        <p className="text-muted-foreground">{c.snippet}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 2: STRATEGIC SCENARIO LAB */}
        <TabsContent value="lab" className="space-y-4">
          <Card className="p-5 space-y-4">
            <h2 className="font-semibold">Multi-Lever Strategic Simulation</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 items-end">
              <div className="col-span-2 sm:col-span-2 lg:col-span-2 space-y-1"><Label className="text-xs">Scenario Name</Label><Input value={scName} onChange={(e) => setScName(e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs">Growth %</Label><Input type="number" value={scGrowth} onChange={(e) => setScGrowth(e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs">Pricing %</Label><Input type="number" value={scPricing} onChange={(e) => setScPricing(e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs">Churn %</Label><Input type="number" value={scChurn} onChange={(e) => setScChurn(e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs">Hiring Δ</Label><Input type="number" value={scHiring} onChange={(e) => setScHiring(e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs">Raise ($)</Label><Input type="number" value={scRaise} onChange={(e) => setScRaise(e.target.value)} /></div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-32 space-y-1"><Label className="text-xs">Cost Cut %</Label><Input type="number" value={scCostCut} onChange={(e) => setScCostCut(e.target.value)} /></div>
              <Button className="mt-5 gap-1.5" disabled={simulateMutation.isPending} onClick={() => simulateMutation.mutate()}>
                <FlaskConical className="w-4 h-4" />
                Run Simulation
              </Button>
            </div>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {scenarios.map((sc) => (
              <Card key={sc.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{sc.name}</h3>
                  <Button size="icon" variant="ghost" aria-label="Delete simulation" onClick={() => deleteScenario.mutate(sc.id)}>
                    <Trash2 className="w-4 h-4 text-destructive" />
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div><p className="text-muted-foreground">End ARR</p><p className="font-semibold text-sm">{fmtUsd(sc.outputsJson.endArr)}</p></div>
                  <div><p className="text-muted-foreground">Implied Val</p><p className="font-semibold text-sm">{fmtUsd(sc.outputsJson.impliedValuation)}</p></div>
                  <div><p className="text-muted-foreground">Runway</p><p className="font-semibold text-sm">{sc.outputsJson.endRunwayMonths} mo</p></div>
                </div>
                {sc.recommendation && <p className="text-xs text-primary">{sc.recommendation}</p>}
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* TAB 3: PREDICTIVE STARTUP RADAR */}
        <TabsContent value="radar" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Predictive Startup Radar</h2>
            <Button size="sm" onClick={() => scanRadar.mutate()} disabled={scanRadar.isPending} className="gap-1.5">
              <RefreshCw className={`w-3.5 h-3.5 ${scanRadar.isPending ? "animate-spin" : ""}`} />
              Scan Workspace Risks
            </Button>
          </div>

          {(radar?.alerts.length ?? 0) === 0 ? (
            <EmptyState
              title="No radar alerts yet"
              description="Run a live scan to detect burn spikes, runway risks, delayed OKRs, overdue tasks, and stale investor outreach."
              actionLabel="Run Radar Scan"
              onAction={() => scanRadar.mutate()}
            />
          ) : (
            <div className="space-y-3">
              {radar?.alerts.map((a) => (
                <Card key={a.id} className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${a.resolvedAt ? "opacity-60" : ""}`}>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {a.resolvedAt ? <CheckCircle2 className="w-4 h-4 text-success" /> : <AlertTriangle className="w-4 h-4 text-warning" />}
                      <p className="font-semibold text-sm">{a.title}</p>
                      <Badge variant={a.severity === "high" ? "destructive" : "secondary"} className="uppercase text-[10px]">
                        {a.severity}
                      </Badge>
                      <Badge variant="outline" className="capitalize text-[10px]">{a.category}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{a.description}</p>
                    <p className="text-xs text-primary">{a.recommendation}</p>
                  </div>
                  <Button size="sm" variant="outline" className="shrink-0" onClick={() => resolveAlert.mutate(a.id)}>
                    {a.resolvedAt ? "Reopen" : "Resolve"}
                  </Button>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 4: AI DECISION INTELLIGENCE MEMO */}
        <TabsContent value="memo" className="space-y-4">
          <Card className="p-5 space-y-4">
            <h2 className="font-semibold">AI Decision Memo Generator</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (memoTopic.trim().length < 4) return toast.error("Enter a decision topic");
                memoMutation.mutate();
              }}
              className="space-y-3"
            >
              <div className="space-y-1.5">
                <Label>Decision Topic</Label>
                <Input
                  value={memoTopic}
                  onChange={(e) => setMemoTopic(e.target.value)}
                  placeholder="Should we expand to US enterprise sales in Q1?"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Options (one per line, optional)</Label>
                <Textarea
                  rows={3}
                  value={memoOptions}
                  onChange={(e) => setMemoOptions(e.target.value)}
                  placeholder={"Hire 2 US AEs\nPartner-led channel first\nStay focused on India SMB"}
                />
              </div>
              <Button type="submit" disabled={memoMutation.isPending} className="gap-1.5">
                <Sparkles className="w-4 h-4" />
                {memoMutation.isPending ? "Generating Memo..." : "Generate Decision Memo"}
              </Button>
            </form>

            {memoResult && (
              <div className="border-t pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="ghost" onClick={() => sendFeedback.mutate({ featureKey: "decision_memo", helpful: true })}>
                      <ThumbsUp className="w-3.5 h-3.5 text-success" />
                    </Button>
                    {canSaveDecision && (
                      <Button size="sm" variant="outline" onClick={() => saveMemoToLog.mutate()}>
                        Save to Decision Log
                      </Button>
                    )}
                  </div>
                </div>
                <p className="text-sm whitespace-pre-line">{memoResult.memo}</p>
              </div>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
