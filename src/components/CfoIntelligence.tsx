import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  Brain,
  Calculator,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Progress } from "./ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { EmptyState, ErrorState, PageLoader } from "./common/StateViews";
import { generateAndDownloadPDF } from "../utils/pdfGenerator";
import { toast } from "sonner";

interface ForecastRow {
  id: string;
  periodMonth: string;
  scenarioType: "base" | "upside" | "downside";
  projectedRevenue: number;
  projectedCost: number;
  projectedNetBurn: number;
  projectedCash: number;
  projectedRunwayMonths: number;
}

interface ForecastsResponse {
  baseline: {
    periodMonth: string;
    revenue: number;
    cashBalance: number;
    burnRate: number;
    runwayMonths: number;
  } | null;
  historyMonths: number;
  forecasts: ForecastRow[];
}

interface ScenarioRecord {
  id: string;
  name: string;
  description: string | null;
  monthlyGrowthRatePct: number;
  hiringDeltaCount: number;
  avgHireMonthlyCost: number;
  pricingDeltaPct: number;
  costReductionPct: number;
  horizonMonths: number;
  summaryJson: {
    endCash: number;
    endRevenue: number;
    endArr: number;
    endRunwayMonths: number;
    baselineRunwayMonths: number;
    runwayDeltaMonths: number;
    peakBurn: number;
    breakEvenMonth: string | null;
    cashOutMonth: string | null;
  };
}

interface StatementsResponse {
  period: string | null;
  availablePeriods: string[];
  pnl: {
    periodMonth: string;
    revenue: number;
    cogs: number;
    grossProfit: number;
    grossMarginPct: number;
    operatingExpenses: number;
    departmentBreakdown: Array<{ department: string; amount: number }>;
    ebitda: number;
    netIncome: number;
    netMarginPct: number;
  } | null;
  cashFlow: {
    periodMonth: string;
    openingCash: number;
    cashInflows: number;
    cashOutflows: number;
    operatingCashFlow: number;
    financingCashFlow: number;
    netCashChange: number;
    closingCash: number;
    runwayMonths: number;
  } | null;
  balanceSheet: {
    periodMonth: string;
    assets: { cashAndEquivalents: number; accountsReceivable: number; totalAssets: number };
    liabilities: { accountsPayable: number; totalLiabilities: number };
    equity: { paidInCapital: number; retainedEarnings: number; totalEquity: number };
  } | null;
}

interface RiskResponse {
  stage: string;
  profitability: {
    revenue: number;
    arr: number;
    netBurn: number;
    cashBalance: number;
    runwayMonths: number;
    grossMarginPct: number;
    benchmarkGrossMarginPct: number;
    benchmarkRunwayMonths: number;
    burnMultiple: number | null;
    netMarginPct: number;
  };
  alerts: Array<{
    id: string;
    severity: "high" | "medium" | "low";
    category: string;
    title: string;
    detail: string;
    recommendation: string;
  }>;
  allocation: Array<{
    department: string;
    allocated: number;
    spent: number;
    utilizationPct: number;
    sharePct: number;
    status: "optimal" | "watch" | "over_budget";
  }>;
}

interface BriefResponse {
  brief: string;
  provider: string;
  modelId: string;
  generatedAt: string;
}

function fmtUsd(val: number): string {
  const sign = val < 0 ? "-" : "";
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function CfoIntelligence() {
  const { activeOrg, hasPermission } = useApp();
  const queryClient = useQueryClient();
  const canWrite = hasPermission("finance:write");

  const [horizonMonths, setHorizonMonths] = useState("12");
  const [growthOverride, setGrowthOverride] = useState("");
  const [selectedPeriod, setSelectedPeriod] = useState<string>("");
  const [brief, setBrief] = useState<BriefResponse | null>(null);

  // Scenario Lab dialog state
  const [scOpen, setScOpen] = useState(false);
  const [scName, setScName] = useState("");
  const [scGrowth, setScGrowth] = useState("12");
  const [scHiring, setScHiring] = useState("2");
  const [scHireCost, setScHireCost] = useState("8500");
  const [scPricing, setScPricing] = useState("10");
  const [scCostCut, setScCostCut] = useState("5");
  const [scHorizon, setScHorizon] = useState("12");

  const {
    data: riskData,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["cfo", "risk-alerts", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<RiskResponse>("/api/v2/cfo/risk-alerts"),
  });

  const { data: forecastData } = useQuery({
    queryKey: ["cfo", "forecasts", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<ForecastsResponse>("/api/v2/cfo/forecasts"),
  });

  const { data: scenarios = [] } = useQuery({
    queryKey: ["cfo", "scenarios", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<ScenarioRecord[]>("/api/v2/cfo/scenarios"),
  });

  const { data: statements } = useQuery({
    queryKey: ["cfo", "statements", activeOrg.id, selectedPeriod],
    enabled: !!activeOrg.id,
    queryFn: () =>
      apiRequest<StatementsResponse>(
        selectedPeriod
          ? `/api/v2/cfo/statements?period=${encodeURIComponent(selectedPeriod)}`
          : "/api/v2/cfo/statements",
      ),
  });

  const invalidateCfo = () => {
    void queryClient.invalidateQueries({ queryKey: ["cfo"] });
    void queryClient.invalidateQueries({ queryKey: ["finance"] });
  };

  const generateForecast = useMutation({
    mutationFn: () =>
      apiRequest("/api/v2/cfo/forecasts/generate", {
        method: "POST",
        body: {
          horizonMonths: Number(horizonMonths) || 12,
          ...(growthOverride.trim() !== "" ? { baseGrowthRatePct: Number(growthOverride) } : {}),
        },
      }),
    onSuccess: () => {
      invalidateCfo();
      toast.success("12-month Base / Upside / Downside forecasts generated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const createScenario = useMutation({
    mutationFn: () =>
      apiRequest("/api/v2/cfo/scenarios", {
        method: "POST",
        body: {
          name: scName.trim(),
          monthlyGrowthRatePct: Number(scGrowth) || 10,
          hiringDeltaCount: Number(scHiring) || 0,
          avgHireMonthlyCost: Number(scHireCost) || 8000,
          pricingDeltaPct: Number(scPricing) || 0,
          costReductionPct: Number(scCostCut) || 0,
          horizonMonths: Number(scHorizon) || 12,
        },
      }),
    onSuccess: () => {
      invalidateCfo();
      setScOpen(false);
      setScName("");
      toast.success("Financial scenario simulated & saved");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const deleteScenario = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v2/cfo/scenarios/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidateCfo();
      toast.success("Scenario deleted");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const generateBrief = useMutation({
    mutationFn: () => apiRequest<BriefResponse>("/api/v2/cfo/brief", { method: "POST" }),
    onSuccess: (res) => {
      setBrief(res);
      toast.success("Executive brief ready");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const handleExportStatements = () => {
    if (!statements?.pnl || !statements.cashFlow || !statements.balanceSheet) return;
    generateAndDownloadPDF(
      {
        title: `${activeOrg.name} — Financial Statements (${statements.period})`,
        subtitle: "Auto-generated P&L, Cash Flow & Balance Sheet Summary",
        date: new Date().toLocaleDateString(),
        sections: [
          {
            heading: "Profit & Loss (P&L)",
            content: `Revenue: ${fmtUsd(statements.pnl.revenue)} | COGS: ${fmtUsd(statements.pnl.cogs)} | Gross Profit: ${fmtUsd(statements.pnl.grossProfit)} (${statements.pnl.grossMarginPct}%) | OpEx: ${fmtUsd(statements.pnl.operatingExpenses)} | EBITDA / Net Income: ${fmtUsd(statements.pnl.netIncome)}`,
          },
          {
            heading: "Cash Flow Statement",
            content: `Opening Cash: ${fmtUsd(statements.cashFlow.openingCash)} | Operating CF: ${fmtUsd(statements.cashFlow.operatingCashFlow)} | Financing CF: ${fmtUsd(statements.cashFlow.financingCashFlow)} | Closing Cash: ${fmtUsd(statements.cashFlow.closingCash)} | Runway: ${statements.cashFlow.runwayMonths} mo`,
          },
          {
            heading: "Balance Sheet Summary",
            content: `Assets: ${fmtUsd(statements.balanceSheet.assets.totalAssets)} (Cash: ${fmtUsd(statements.balanceSheet.assets.cashAndEquivalents)}, AR: ${fmtUsd(statements.balanceSheet.assets.accountsReceivable)}) | Liabilities: ${fmtUsd(statements.balanceSheet.liabilities.totalLiabilities)} | Equity: ${fmtUsd(statements.balanceSheet.equity.totalEquity)}`,
          },
        ],
      },
      `${activeOrg.slug}-financial-statements-${statements.period}.html`,
    );
    toast.success("Financial statements exported");
  };

  if (isLoading) return <PageLoader />;
  if (error) {
    return (
      <div className="p-4 md:p-8 max-w-[1600px] mx-auto">
        <ErrorState description={(error as Error).message} onRetry={() => void refetch()} />
      </div>
    );
  }

  // Merge Base/Upside/Downside rows by periodMonth for Recharts
  const chartMap = new Map<
    string,
    { period: string; baseCash?: number; upsideCash?: number; downsideCash?: number; baseRevenue?: number }
  >();
  for (const row of forecastData?.forecasts ?? []) {
    const entry = chartMap.get(row.periodMonth) ?? { period: row.periodMonth };
    if (row.scenarioType === "base") {
      entry.baseCash = row.projectedCash;
      entry.baseRevenue = row.projectedRevenue;
    } else if (row.scenarioType === "upside") {
      entry.upsideCash = row.projectedCash;
    } else {
      entry.downsideCash = row.projectedCash;
    }
    chartMap.set(row.periodMonth, entry);
  }
  const chartData = Array.from(chartMap.values()).sort((a, b) => a.period.localeCompare(b.period));

  const prof = riskData?.profitability;

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <Brain className="w-3 h-3 text-primary" />
              AI CFO Intelligence
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">Advanced Finance &amp; AI CFO</h1>
          <p className="text-sm text-muted-foreground">
            Automated P&amp;L / Cash Flow / Balance Sheet, cash &amp; runway forecasting, what-if scenarios, and risk alerts.
          </p>
        </div>

        <Button
          onClick={() => generateBrief.mutate()}
          disabled={generateBrief.isPending}
          className="gap-2 self-start"
        >
          <Brain className="w-4 h-4" strokeWidth={1.6} />
          {generateBrief.isPending ? "Generating brief..." : "AI CFO brief"}
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Current ARR</p>
          <p className="text-2xl font-semibold">{fmtUsd(prof?.arr ?? 0)}</p>
          <p className="text-xs text-muted-foreground mt-1">MRR: {fmtUsd(prof?.revenue ?? 0)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Cash &amp; Runway</p>
          <p className="text-2xl font-semibold">{fmtUsd(prof?.cashBalance ?? 0)}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {prof?.runwayMonths ?? 0} mo (peer median: {prof?.benchmarkRunwayMonths ?? 18} mo)
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Net Monthly Burn</p>
          <p className="text-2xl font-semibold">{fmtUsd(prof?.netBurn ?? 0)}</p>
          <p className="text-xs text-muted-foreground mt-1">
            Burn Multiple: {prof?.burnMultiple !== null && prof?.burnMultiple !== undefined ? `${prof.burnMultiple}x` : "N/A"}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Gross Margin</p>
          <p className="text-2xl font-semibold">{prof?.grossMarginPct ?? 0}%</p>
          <p className="text-xs text-muted-foreground mt-1">
            Peer median: {prof?.benchmarkGrossMarginPct ?? 75}%
          </p>
        </Card>
      </div>

      {brief && (
        <Card className="p-5 bg-primary/5 border-primary/20 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold flex items-center gap-2">
              <Brain className="w-4 h-4 text-primary" />
              AI CFO Executive Brief
            </p>
            <Badge variant="outline" className="text-[10px]">
              Live data
            </Badge>
          </div>
          <p className="text-sm whitespace-pre-line text-foreground/90">{brief.brief}</p>
        </Card>
      )}

      <Tabs defaultValue="forecast" className="space-y-5">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full sm:w-auto sm:inline-flex">
          <TabsTrigger value="forecast" className="gap-1.5">
            <TrendingUp className="w-4 h-4" />
            Forecasting
          </TabsTrigger>
          <TabsTrigger value="statements" className="gap-1.5">
            <FileSpreadsheet className="w-4 h-4" />
            Statements
          </TabsTrigger>
          <TabsTrigger value="scenarios" className="gap-1.5">
            <Calculator className="w-4 h-4" />
            Scenario Lab
          </TabsTrigger>
          <TabsTrigger value="risks" className="gap-1.5">
            <ShieldAlert className="w-4 h-4" />
            Risks ({riskData?.alerts.length ?? 0})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: FORECASTING */}
        <TabsContent value="forecast" className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h2 className="font-semibold flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-primary" />
                  Cash Flow &amp; Runway Projections (Base / Upside / Downside)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Computed from your latest financial record ({forecastData?.baseline?.periodMonth ?? "N/A"}).
                </p>
              </div>
              {canWrite && (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Horizon (mo)</Label>
                    <Select value={horizonMonths} onValueChange={setHorizonMonths}>
                      <SelectTrigger className="w-24 h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="6">6 mo</SelectItem>
                        <SelectItem value="12">12 mo</SelectItem>
                        <SelectItem value="18">18 mo</SelectItem>
                        <SelectItem value="24">24 mo</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">MoM Growth % (opt)</Label>
                    <Input
                      type="number"
                      placeholder="Auto"
                      value={growthOverride}
                      onChange={(e) => setGrowthOverride(e.target.value)}
                      className="w-24 h-8 text-xs"
                    />
                  </div>
                  <Button
                    size="sm"
                    onClick={() => generateForecast.mutate()}
                    disabled={generateForecast.isPending}
                    className="gap-1.5 h-8"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${generateForecast.isPending ? "animate-spin" : ""}`} />
                    Generate Forecast
                  </Button>
                </div>
              )}
            </div>

            {chartData.length === 0 ? (
              <EmptyState
                title="No forecasts generated yet"
                description="Click Generate Forecast to project Base, Upside, and Downside cash & revenue curves."
                actionLabel={canWrite ? "Generate Forecast" : undefined}
                onAction={canWrite ? () => generateForecast.mutate() : undefined}
              />
            ) : (
              <div className="h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(133,133,139,0.16)" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: "#85858b", fontFamily: "IBM Plex Mono, monospace" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: "#85858b", fontFamily: "IBM Plex Mono, monospace" }} axisLine={false} tickLine={false} tickFormatter={(v) => fmtUsd(Number(v))} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--popover)",
                        borderColor: "var(--border)",
                        borderRadius: "8px",
                        fontSize: "12px",
                        fontFamily: "IBM Plex Mono, monospace",
                      }}
                      formatter={(value) => fmtUsd(Number(value))}
                    />
                    <Legend />
                    <Area type="monotone" dataKey="upsideCash" name="Upside Cash" stroke="#4cc38a" fill="#4cc38a" fillOpacity={0.12} strokeWidth={1.75} />
                    <Area type="monotone" dataKey="baseCash" name="Base Cash" stroke="#f5b942" fill="#f5b942" fillOpacity={0.16} strokeWidth={2} />
                    <Area type="monotone" dataKey="downsideCash" name="Downside Cash" stroke="#ec6fa6" fill="#ec6fa6" fillOpacity={0.1} strokeWidth={1.5} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 2: STATEMENTS */}
        <TabsContent value="statements" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="font-semibold text-lg">Automated Financial Statements</h2>
              {statements?.availablePeriods && statements.availablePeriods.length > 0 && (
                <Select
                  value={selectedPeriod || statements.period || ""}
                  onValueChange={setSelectedPeriod}
                >
                  <SelectTrigger className="w-36 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {statements.availablePeriods.map((p) => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            {statements?.pnl && (
              <Button size="sm" variant="outline" onClick={handleExportStatements} className="gap-1.5">
                <Download className="w-3.5 h-3.5" />
                Export Statements
              </Button>
            )}
          </div>

          {!statements?.pnl || !statements.cashFlow || !statements.balanceSheet ? (
            <EmptyState
              title="No financial records found"
              description="Add monthly revenue, operating costs, and cash balance in Analytics / Finance to generate automated statements."
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Card className="p-5 space-y-3">
                <h3 className="font-semibold text-sm border-b pb-2">Profit &amp; Loss ({statements.pnl.periodMonth})</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Revenue</span><span className="font-medium">{fmtUsd(statements.pnl.revenue)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">COGS</span><span>{fmtUsd(statements.pnl.cogs)}</span></div>
                  <div className="flex justify-between border-t pt-1.5 font-medium"><span>Gross Profit ({statements.pnl.grossMarginPct}%)</span><span>{fmtUsd(statements.pnl.grossProfit)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Operating Expenses</span><span>{fmtUsd(statements.pnl.operatingExpenses)}</span></div>
                  <div className="flex justify-between border-t pt-1.5 font-semibold">
                    <span>Net Income / EBITDA</span>
                    <span className={statements.pnl.netIncome >= 0 ? "text-success" : "text-destructive"}>
                      {fmtUsd(statements.pnl.netIncome)}
                    </span>
                  </div>
                </div>
              </Card>

              <Card className="p-5 space-y-3">
                <h3 className="font-semibold text-sm border-b pb-2">Cash Flow ({statements.cashFlow.periodMonth})</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Opening Cash</span><span>{fmtUsd(statements.cashFlow.openingCash)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Cash Inflows</span><span className="text-success">+{fmtUsd(statements.cashFlow.cashInflows)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Cash Outflows</span><span className="text-destructive">-{fmtUsd(statements.cashFlow.cashOutflows)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Operating CF</span><span>{fmtUsd(statements.cashFlow.operatingCashFlow)}</span></div>
                  <div className="flex justify-between border-t pt-1.5 font-semibold"><span>Closing Cash</span><span>{fmtUsd(statements.cashFlow.closingCash)}</span></div>
                </div>
              </Card>

              <Card className="p-5 space-y-3">
                <h3 className="font-semibold text-sm border-b pb-2">Balance Sheet ({statements.balanceSheet.periodMonth})</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Cash &amp; Equivalents</span><span>{fmtUsd(statements.balanceSheet.assets.cashAndEquivalents)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Accounts Receivable</span><span>{fmtUsd(statements.balanceSheet.assets.accountsReceivable)}</span></div>
                  <div className="flex justify-between font-medium border-t pt-1"><span>Total Assets</span><span>{fmtUsd(statements.balanceSheet.assets.totalAssets)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Total Liabilities (AP)</span><span>{fmtUsd(statements.balanceSheet.liabilities.totalLiabilities)}</span></div>
                  <div className="flex justify-between border-t pt-1.5 font-semibold"><span>Total Equity</span><span>{fmtUsd(statements.balanceSheet.equity.totalEquity)}</span></div>
                </div>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* TAB 3: SCENARIO LAB */}
        <TabsContent value="scenarios" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Financial Scenario Planning</h2>
            {canWrite && (
              <Dialog open={scOpen} onOpenChange={setScOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" className="gap-1.5">
                    <Plus className="w-4 h-4" />
                    New Scenario
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Simulate Financial Scenario</DialogTitle>
                  </DialogHeader>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (scName.trim().length < 2) return toast.error("Scenario name is required");
                      createScenario.mutate();
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5">
                      <Label>Scenario Name</Label>
                      <Input value={scName} onChange={(e) => setScName(e.target.value)} placeholder="Aggressive Enterprise Hiring" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>Monthly Growth (%)</Label>
                        <Input type="number" value={scGrowth} onChange={(e) => setScGrowth(e.target.value)} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Pricing Delta (%)</Label>
                        <Input type="number" value={scPricing} onChange={(e) => setScPricing(e.target.value)} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Hiring Delta (heads)</Label>
                        <Input type="number" value={scHiring} onChange={(e) => setScHiring(e.target.value)} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Cost / Hire ($/mo)</Label>
                        <Input type="number" value={scHireCost} onChange={(e) => setScHireCost(e.target.value)} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Cost Reduction (%)</Label>
                        <Input type="number" value={scCostCut} onChange={(e) => setScCostCut(e.target.value)} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Horizon (months)</Label>
                        <Input type="number" value={scHorizon} onChange={(e) => setScHorizon(e.target.value)} />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button type="submit" disabled={createScenario.isPending}>Run &amp; Save</Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            )}
          </div>

          {scenarios.length === 0 ? (
            <EmptyState
              title="No scenarios saved"
              description="Model hiring plans, pricing changes, and cost cuts to compare runway and break-even timelines."
              actionLabel={canWrite ? "Create Scenario" : undefined}
              onAction={canWrite ? () => setScOpen(true) : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {scenarios.map((sc) => (
                <Card key={sc.id} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{sc.name}</h3>
                      <p className="text-xs text-muted-foreground">
                        {sc.horizonMonths} mo • Growth {sc.monthlyGrowthRatePct}%/mo • Hiring {sc.hiringDeltaCount >= 0 ? "+" : ""}{sc.hiringDeltaCount} • Pricing {sc.pricingDeltaPct >= 0 ? "+" : ""}{sc.pricingDeltaPct}%
                      </p>
                    </div>
                    {canWrite && (
                      <Button size="icon" variant="ghost" aria-label="Delete scenario" onClick={() => deleteScenario.mutate(sc.id)}>
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div>
                      <p className="text-muted-foreground">End Cash</p>
                      <p className="text-sm font-semibold">{fmtUsd(sc.summaryJson.endCash)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">End ARR</p>
                      <p className="text-sm font-semibold">{fmtUsd(sc.summaryJson.endArr)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Runway Delta</p>
                      <p className={`text-sm font-semibold ${sc.summaryJson.runwayDeltaMonths >= 0 ? "text-success" : "text-destructive"}`}>
                        {sc.summaryJson.runwayDeltaMonths >= 0 ? "+" : ""}{sc.summaryJson.runwayDeltaMonths} mo
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Break-even: <strong>{sc.summaryJson.breakEvenMonth ?? "Not reached in horizon"}</strong>
                    {sc.summaryJson.cashOutMonth ? ` • Cash-out risk: ${sc.summaryJson.cashOutMonth}` : ""}
                  </p>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 4: RISK ALERTS & FUND ALLOCATION */}
        <TabsContent value="risks" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-5 space-y-3">
              <h2 className="font-semibold flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-primary" />
                Financial Risk Detection
              </h2>
              {riskData?.alerts && riskData.alerts.length > 0 ? (
                <div className="space-y-2.5">
                  {riskData.alerts.map((a) => (
                    <div key={a.id} className="p-3 rounded-lg border border-border/60 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-warning" />
                          {a.title}
                        </p>
                        <Badge variant={a.severity === "high" ? "destructive" : "secondary"} className="uppercase text-[10px]">
                          {a.severity}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{a.detail}</p>
                      <p className="text-xs text-primary">{a.recommendation}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-success/10 border border-success/20 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-success" />
                  No critical financial risks detected against {riskData?.stage.toUpperCase()} benchmarks.
                </div>
              )}
            </Card>

            <Card className="p-5 space-y-3">
              <h2 className="font-semibold">Fund Allocation &amp; Utilization</h2>
              {riskData?.allocation && riskData.allocation.length > 0 ? (
                <div className="space-y-3">
                  {riskData.allocation.map((d) => (
                    <div key={d.department} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">
                          {d.department}{" "}
                          <span className="text-muted-foreground font-normal">({d.sharePct}% share)</span>
                        </span>
                        <span>
                          {fmtUsd(d.spent)} / {fmtUsd(d.allocated)} ({d.utilizationPct}%)
                        </span>
                      </div>
                      <Progress value={Math.min(100, d.utilizationPct)} className="h-2" />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Add department budget lines in Budget AI to analyze capital allocation efficiency.
                </p>
              )}
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
