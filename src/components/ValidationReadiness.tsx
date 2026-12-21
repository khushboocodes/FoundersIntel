import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, CheckCircle2, AlertCircle, Download, RefreshCw, BarChart3 } from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Progress } from "./ui/progress";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { EmptyState, ErrorState, PageLoader } from "./common/StateViews";
import { generateAndDownloadPDF } from "../utils/pdfGenerator";
import { toast } from "sonner";

interface ValidationRecord {
  id: string;
  assessmentType: string;
  score: number;
  criteriaBreakdown: Array<{ category: string; score: number; status: string }>;
  recommendations: string[];
  assessedAt: string;
}

interface BenchmarkMetric {
  id: string;
  stage: string;
  metricName: string;
  p25: number;
  median: number;
  p75: number;
  unit: string;
  sourceName: string;
}

interface BenchmarksResponse {
  stage: string;
  benchmarks: BenchmarkMetric[];
  fundingMarketSummary: {
    sampleRounds: number;
    avgRoundAmountUsd: number;
  };
}

const METRIC_LABELS: Record<string, string> = {
  mrr_growth_mom: "MRR Growth (MoM)",
  gross_margin: "Gross Margin",
  net_revenue_retention: "Net Revenue Retention",
  monthly_churn: "Monthly Churn",
  cac_payback_months: "CAC Payback",
  runway_months: "Runway",
  nps: "Net Promoter Score (NPS)",
};

function formatBenchmarkValue(value: number, unit: string): string {
  if (unit === "%" || unit === "percent") return `${value}%`;
  if (unit === "months") return `${value} mo`;
  if (unit === "score") return `${value}`;
  return `${value} ${unit}`;
}

export function ValidationReadiness() {
  const { activeOrg } = useApp();
  const queryClient = useQueryClient();

  const benchmarkStage =
    activeOrg.stage === "pre-seed" || activeOrg.stage === "seed" || activeOrg.stage === "series-a"
      ? activeOrg.stage
      : "series-a";

  const { data: assessments = [], isLoading, error, refetch } = useQuery({
    queryKey: ["startup", "validations", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<ValidationRecord[]>("/api/v1/startup/validations"),
  });

  const { data: benchmarkData } = useQuery({
    queryKey: ["benchmarks", benchmarkStage],
    queryFn: () => apiRequest<BenchmarksResponse>(`/api/v1/benchmarks?stage=${benchmarkStage}`),
  });

  const runMutation = useMutation({
    mutationFn: () =>
      apiRequest<ValidationRecord>("/api/v1/startup/validations/run", {
        method: "POST",
        body: { assessmentType: "series_a_readiness" },
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["startup", "validations"] });
      toast.success(`Readiness assessment saved: ${created.score}/100`);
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

  const latest = assessments[0];

  const handleExport = () => {
    if (!latest) return;
    generateAndDownloadPDF(
      {
        title: `${activeOrg.name} — Validation & Readiness Report`,
        subtitle: `Score: ${latest.score}/100 (${latest.assessmentType})`,
        date: new Date(latest.assessedAt).toLocaleDateString(),
        sections: latest.criteriaBreakdown.map((c) => ({
          heading: `${c.category} (${c.score}/100)`,
          content: `Status: ${c.status}`,
        })),
      },
      `${activeOrg.slug}-readiness.html`,
    );
    toast.success("Readiness report exported");
  };

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <ShieldCheck className="w-3 h-3 text-primary" />
              Validation &amp; Readiness
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">Startup Validation &amp; Readiness</h1>
          <p className="text-sm text-muted-foreground">
            Live readiness scoring computed from your business model, financials, tasks, and funding rounds.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {latest && (
            <Button variant="outline" onClick={handleExport} className="gap-2">
              <Download className="w-4 h-4" />
              Export Report
            </Button>
          )}
          <Button onClick={() => runMutation.mutate()} disabled={runMutation.isPending} className="gap-2">
            <RefreshCw className={`w-4 h-4 ${runMutation.isPending ? "animate-spin" : ""}`} />
            {runMutation.isPending ? "Evaluating..." : "Run Live Assessment"}
          </Button>
        </div>
      </div>

      {!latest ? (
        <EmptyState
          title="No readiness assessment run yet"
          description="Run your first live readiness assessment to evaluate PMF, efficiency, execution, and fundraising."
          actionLabel="Run Live Assessment"
          onAction={() => runMutation.mutate()}
        />
      ) : (
        <>
          <Card className="p-6 space-y-4 bg-card border-border">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Latest readiness score</p>
                <p className="font-mono text-4xl font-medium tabular mt-1">
                  {latest.score}
                  <span className="text-lg text-muted-foreground font-normal"> / 100</span>
                </p>
              </div>
              <Badge>{latest.score >= 80 ? "Investor Ready" : "Building Readiness"}</Badge>
            </div>
            <Progress value={latest.score} className="h-3" />
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {latest.criteriaBreakdown.map((c, idx) => (
              <Card key={idx} className="p-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {c.score >= 80 ? (
                    <CheckCircle2 className="w-5 h-5 text-success" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-warning" />
                  )}
                  <div>
                    <p className="font-medium text-sm">{c.category}</p>
                    <p className="text-xs text-muted-foreground capitalize">{c.status}</p>
                  </div>
                </div>
                <Badge variant={c.score >= 80 ? "default" : "outline"}>{c.score}%</Badge>
              </Card>
            ))}
          </div>
        </>
      )}

      {benchmarkData && benchmarkData.benchmarks.length > 0 && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-primary" />
                <h2 className="font-semibold">Industry SaaS Benchmarks</h2>
                <Badge variant="outline" className="uppercase text-xs">
                  {benchmarkData.stage}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Real-world stage quartiles used automatically in live readiness scoring and AI insights.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span>
                Market Sample: <strong className="text-foreground">{benchmarkData.fundingMarketSummary.sampleRounds}</strong> rounds
              </span>
              {benchmarkData.fundingMarketSummary.avgRoundAmountUsd > 0 && (
                <span>
                  Avg Round:{" "}
                  <strong className="text-foreground">
                    ${(benchmarkData.fundingMarketSummary.avgRoundAmountUsd / 1_000_000).toFixed(2)}M
                  </strong>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {benchmarkData.benchmarks.map((b) => (
              <div key={b.id} className="p-4 rounded-lg border border-border/60 space-y-2 bg-muted/20">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-medium text-foreground">
                    {METRIC_LABELS[b.metricName] ?? b.metricName.replaceAll("_", " ")}
                  </p>
                </div>
                <p className="text-xl font-semibold text-primary">
                  {formatBenchmarkValue(b.median, b.unit)}
                  <span className="text-[11px] font-normal text-muted-foreground ml-1">median</span>
                </p>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>P25: {formatBenchmarkValue(b.p25, b.unit)}</span>
                  <span>P75: {formatBenchmarkValue(b.p75, b.unit)}</span>
                </div>
                <p className="text-[10px] text-muted-foreground/80 truncate" title={b.sourceName}>
                  Source: {b.sourceName}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
