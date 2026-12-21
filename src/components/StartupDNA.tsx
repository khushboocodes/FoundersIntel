import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dna, Sparkles, TrendingUp, AlertTriangle, CheckCircle2, Save, RefreshCw } from "lucide-react";
import { z } from "zod";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { ErrorState, PageLoader } from "./common/StateViews";
import { toast } from "sonner";

const dnaSchema = z.object({
  tagline: z.string().min(5, "Tagline must be at least 5 characters"),
  problem: z.string().min(5, "Describe the core problem"),
  solution: z.string().min(5, "Describe your solution"),
  cac: z.coerce.number().min(0),
  ltv: z.coerce.number().min(0),
  nps: z.coerce.number().min(-100).max(100),
  grossMargin: z.coerce.number().min(0).max(100),
});

interface DnaResponse {
  dna: {
    founderArchetype: string;
    executionVelocityScore: number;
    strengths: string[];
    risks: string[];
  } | null;
  businessModel: {
    cac: number;
    ltv: number;
    nps: number;
    grossMargin: number;
  } | null;
  profile: {
    tagline: string;
    problem: string;
    solution: string;
  } | null;
}

interface BenchmarksResponse {
  stage: string;
  benchmarks: Array<{
    metricName: string;
    p25: number;
    median: number;
    p75: number;
    unit: string;
    sourceName: string;
  }>;
}

export function StartupDNA() {
  const { activeOrg } = useApp();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const benchmarkStage =
    activeOrg.stage === "pre-seed" || activeOrg.stage === "seed" || activeOrg.stage === "series-a"
      ? activeOrg.stage
      : "series-a";

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["startup", "dna", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<DnaResponse>("/api/v1/startup/dna"),
  });

  const { data: benchmarkData } = useQuery({
    queryKey: ["benchmarks", benchmarkStage],
    queryFn: () => apiRequest<BenchmarksResponse>(`/api/v1/benchmarks?stage=${benchmarkStage}`),
  });

  const findMedian = (metricName: string) =>
    benchmarkData?.benchmarks.find((b) => b.metricName === metricName);

  const [draft, setDraft] = useState<
    Partial<{
      tagline: string;
      problem: string;
      solution: string;
      cac: string;
      ltv: string;
      nps: string;
      grossMargin: string;
    }>
  >({});

  const form = {
    tagline: draft.tagline ?? data?.profile?.tagline ?? "",
    problem: draft.problem ?? data?.profile?.problem ?? "",
    solution: draft.solution ?? data?.profile?.solution ?? "",
    cac: draft.cac ?? String(data?.businessModel?.cac ?? 0),
    ltv: draft.ltv ?? String(data?.businessModel?.ltv ?? 0),
    nps: draft.nps ?? String(data?.businessModel?.nps ?? 0),
    grossMargin: draft.grossMargin ?? String(data?.businessModel?.grossMargin ?? 0),
  };

  const updateField = (key: keyof typeof form, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const saveMutation = useMutation({
    mutationFn: async (parsed: z.infer<typeof dnaSchema>) => {
      await apiRequest("/api/v1/startup/profile", {
        method: "PUT",
        body: { tagline: parsed.tagline, problem: parsed.problem, solution: parsed.solution },
      });
      await apiRequest("/api/v1/startup/business-model", {
        method: "PUT",
        body: {
          cac: parsed.cac,
          ltv: parsed.ltv,
          nps: parsed.nps,
          grossMargin: parsed.grossMargin,
        },
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["startup"] });
      toast.success(`Company profile saved for ${activeOrg.name}`);
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const recomputeMutation = useMutation({
    mutationFn: () => apiRequest("/api/v1/startup/dna/recompute", { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["startup"] });
      toast.success("Startup DNA™ recomputed from live tasks & financials");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  if (isLoading) return <PageLoader />;
  if (error) {
    return (
      <div className="p-4 md:p-8 max-w-[1600px] mx-auto">
        <ErrorState description={(error as Error).message} onRetry={() => void refetch()} />
      </div>
    );
  }

  const ltvCacRatio =
    Number(form.cac) > 0 ? (Number(form.ltv) / Number(form.cac)).toFixed(1) : "0.0";

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    const parsed = dnaSchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }
    saveMutation.mutate(parsed.data);
  };

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <Dna className="w-3 h-3 text-primary" />
              Startup DNA™
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">Startup DNA &amp; Business Model</h1>
          <p className="text-sm text-muted-foreground">
            Company identity, unit economics, and execution archetype analysis.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => recomputeMutation.mutate()}
          disabled={recomputeMutation.isPending}
          className="gap-2 self-start"
        >
          <RefreshCw className={`w-4 h-4 ${recomputeMutation.isPending ? "animate-spin" : ""}`} />
          {recomputeMutation.isPending ? "Recomputing..." : "Recompute DNA"}
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Founder Archetype</p>
          <p className="text-xl font-semibold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary" />
            {data?.dna?.founderArchetype ?? "Builder-Optimizer"}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">LTV / CAC Ratio</p>
          <p className="text-xl font-semibold text-success">{ltvCacRatio}x</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Net Promoter Score</p>
          <p className="text-xl font-semibold">{form.nps}</p>
          {findMedian("nps") && (
            <p className="text-[11px] text-muted-foreground mt-1">
              {benchmarkStage.toUpperCase()} median: {findMedian("nps")?.median}
            </p>
          )}
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Execution Velocity Score</p>
          <p className="text-xl font-semibold">{data?.dna?.executionVelocityScore ?? 85}/100</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-6 lg:col-span-2">
          <form onSubmit={handleSave} className="space-y-4" noValidate>
            <h2 className="text-lg font-semibold">Core Business Model &amp; Unit Economics</h2>

            <div className="space-y-1.5">
              <Label htmlFor="dna-tagline">One-line Tagline</Label>
              <Input
                id="dna-tagline"
                value={form.tagline}
                onChange={(e) => updateField("tagline", e.target.value)}
              />
              {errors.tagline && <p className="text-xs text-destructive">{errors.tagline}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dna-problem">Problem Statement</Label>
              <Textarea
                id="dna-problem"
                rows={2}
                value={form.problem}
                onChange={(e) => updateField("problem", e.target.value)}
              />
              {errors.problem && <p className="text-xs text-destructive">{errors.problem}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dna-solution">Solution &amp; Wedge</Label>
              <Textarea
                id="dna-solution"
                rows={2}
                value={form.solution}
                onChange={(e) => updateField("solution", e.target.value)}
              />
              {errors.solution && <p className="text-xs text-destructive">{errors.solution}</p>}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <Label>CAC ($)</Label>
                <Input type="number" value={form.cac} onChange={(e) => updateField("cac", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>LTV ($)</Label>
                <Input type="number" value={form.ltv} onChange={(e) => updateField("ltv", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>NPS</Label>
                <Input type="number" value={form.nps} onChange={(e) => updateField("nps", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Gross Margin (%)</Label>
                <Input type="number" value={form.grossMargin} onChange={(e) => updateField("grossMargin", e.target.value)} />
              </div>
            </div>

            <Button type="submit" disabled={saveMutation.isPending} className="gap-2">
              <Save className="w-4 h-4" />
              {saveMutation.isPending ? "Saving..." : "Save Startup DNA"}
            </Button>
          </form>
        </Card>

        <div className="space-y-4">
          <Card className="p-5 space-y-2 border-success/20 bg-success/5">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <CheckCircle2 className="w-4 h-4 text-success" />
              Verified DNA Strengths
            </div>
            <ul className="text-sm text-muted-foreground space-y-1.5">
              {(data?.dna?.strengths ?? ["Click Recompute DNA to analyze live workspace signals"]).map((s, i) => (
                <li key={i}>• {s}</li>
              ))}
            </ul>
          </Card>

          <Card className="p-5 space-y-2 border-warning/20 bg-warning/5">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <AlertTriangle className="w-4 h-4 text-warning" />
              Active DNA Risks
            </div>
            <ul className="text-sm text-muted-foreground space-y-1.5">
              {(data?.dna?.risks ?? ["No major risks flagged"]).map((r, i) => (
                <li key={i}>• {r}</li>
              ))}
            </ul>
          </Card>

          <Card className="p-5 space-y-1">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <TrendingUp className="w-4 h-4 text-primary" />
              Gross Margin
            </div>
            <p className="text-2xl font-semibold">{form.grossMargin}%</p>
            {findMedian("gross_margin") && (
              <p className="text-xs text-muted-foreground">
                {benchmarkStage.toUpperCase()} peer median: {findMedian("gross_margin")?.median}% (P75:{" "}
                {findMedian("gross_margin")?.p75}%)
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
