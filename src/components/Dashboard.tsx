import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  CheckSquare,
  Download,
  FolderLock,
  Landmark,
  LayoutDashboard,
  Mic,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "./ui/button";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { ErrorState, PageLoader } from "./common/StateViews";
import { generateAndDownloadPDF } from "../utils/pdfGenerator";
import { toast } from "sonner";

interface DashboardResponse {
  summary: {
    goalCompletionRate: number;
    teamMembers: number;
    tasksCompleted: number;
    totalTasks: number;
    cashBalance: number;
    monthlyBurn: number;
    runwayMonths: number;
    mrr: number;
    arr: number;
    activeUsers: number;
    totalRaised: number;
  };
  financialTimeline: Array<{
    periodMonth: string;
    revenue: number;
    operatingCost: number;
    burnRate: number;
    cashBalance: number;
    activeUsers: number;
  }>;
  departmentSpend: Array<{ department: string; allocated: number; spent: number }>;
  milestones: Array<{ id: string; title: string; progressPercent: number; targetDate: string | null }>;
  recentActivity: Array<{ id: string; action: string; resourceType: string; createdAt: string }>;
}

const DEPT_COLORS = ["#f5b942", "#4cc38a", "#56b4e9", "#ec6fa6", "#9b87f5"];

function fmtCurrency(amount: number): string {
  return `$${Math.round(amount).toLocaleString()}`;
}

function fmtCompact(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${Math.round(amount / 1_000)}K`;
  return `$${Math.round(amount)}`;
}

function formatMonthLabel(periodMonth: string): string {
  const [y, m] = periodMonth.split("-");
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, 1));
  return date.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
}

export function Dashboard() {
  const { activeOrg } = useApp();
  const navigate = useNavigate();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["dashboard", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<DashboardResponse>("/api/v1/analytics/dashboard"),
  });

  if (isLoading) return <PageLoader />;
  if (error || !data) {
    return (
      <div className="p-6 md:p-8 max-w-[1480px] mx-auto">
        <ErrorState
          description={(error as Error)?.message || "Could not load dashboard data"}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const { summary, financialTimeline, departmentSpend, recentActivity } = data;

  const now = new Date();
  const currentMonthName = now.toLocaleString("en-US", { month: "long" });
  const currentYear = now.getFullYear();

  const chartData = financialTimeline.map((f) => ({
    month: formatMonthLabel(f.periodMonth),
    revenue: Math.round(f.revenue / 1000),
    cost: Math.round(f.operatingCost / 1000),
    netBurn: -Math.round(Math.max(0, f.burnRate) / 1000),
  }));

  const prevFin = financialTimeline.length >= 2 ? financialTimeline[financialTimeline.length - 2] : null;
  const lastFin = financialTimeline[financialTimeline.length - 1] ?? null;
  const mrrDeltaPct =
    prevFin && prevFin.revenue > 0 && lastFin
      ? (((lastFin.revenue - prevFin.revenue) / prevFin.revenue) * 100).toFixed(1)
      : null;

  const handleExportReport = () => {
    generateAndDownloadPDF(
      {
        title: `${activeOrg.name} — Executive Snapshot`,
        subtitle: `Stage: ${activeOrg.stage.toUpperCase()}`,
        date: now.toLocaleDateString(),
        sections: [
          {
            heading: "Key Metrics",
            content: [
              `Goal completion: ${summary.goalCompletionRate}% (${summary.tasksCompleted}/${summary.totalTasks} tasks)`,
              `Team members: ${summary.teamMembers}`,
              `MRR: ${fmtCurrency(summary.mrr)} | ARR: ${fmtCurrency(summary.arr)}`,
              `Cash balance: ${fmtCurrency(summary.cashBalance)} | Runway: ${summary.runwayMonths} mo`,
            ],
          },
        ],
        footer: "Generated from FoundersIntel",
      },
      `${activeOrg.slug}-dashboard-report.html`,
    );
    toast.success("Executive snapshot exported");
  };

  const quickActions = [
    { label: "AI CFO statements", path: "/cfo", icon: Landmark },
    { label: "Manage tasks board", path: "/tasks", icon: CheckSquare },
    { label: "Optimize department budget", path: "/cfo?tab=budget", icon: Zap },
    { label: "Cap table & data rooms", path: "/funding?tab=captable", icon: FolderLock },
    { label: "Practice investor pitch", path: "/pitch-simulator", icon: Mic },
  ];

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-[1480px] mx-auto animate-in">
      {/* Header — quiet context eyebrow + Ember month/year period title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <LayoutDashboard className="w-3.5 h-3.5" strokeWidth={1.6} />
            <span>Overview</span>
            <span className="opacity-40">/</span>
            <span className="capitalize">vs {activeOrg.stage} benchmarks</span>
          </div>
          <h1 className="text-[32px] font-normal tracking-[-0.025em] leading-[1.15]">
            <span className="text-foreground">{currentMonthName}</span>{" "}
            <span className="text-muted-foreground">{currentYear}</span>
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportReport}
            className="h-9 px-3.5 rounded-[8px] border-border bg-secondary/50 hover:bg-secondary gap-2 text-[13px]"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.6} />
            Export
          </Button>
          <Button
            size="sm"
            onClick={() => navigate("/ai-assistant")}
            className="h-9 px-4 rounded-[8px] bg-primary text-primary-foreground hover:opacity-90 gap-1.5 text-[13px] font-medium"
          >
            Ask Co-Founder
            <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.8} />
          </Button>
        </div>
      </div>

      {/* Stat Cards — numbers only, tabular mono, zero gradient icon tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl border border-border bg-card space-y-2">
          <p className="text-[13px] text-muted-foreground">Cash balance</p>
          <p className="font-mono text-[28px] font-medium leading-none tabular text-foreground">
            {fmtCurrency(summary.cashBalance)}
          </p>
          <p className="text-[12px] text-muted-foreground">
            <span className="text-success font-mono tabular">{summary.runwayMonths} mo</span> runway left
          </p>
        </div>

        <div className="p-5 rounded-xl border border-border bg-card space-y-2">
          <p className="text-[13px] text-muted-foreground">Monthly recurring revenue</p>
          <p className="font-mono text-[28px] font-medium leading-none tabular text-foreground">
            {fmtCurrency(summary.mrr)}
          </p>
          <p className="text-[12px] text-muted-foreground">
            {mrrDeltaPct !== null ? (
              <>
                <span
                  className={`font-mono tabular ${
                    Number(mrrDeltaPct) >= 0 ? "text-success" : "text-destructive"
                  }`}
                >
                  {Number(mrrDeltaPct) >= 0 ? "+" : ""}
                  {mrrDeltaPct}%
                </span>{" "}
                vs last month
              </>
            ) : (
              <span className="font-mono tabular">{fmtCompact(summary.arr)} ARR</span>
            )}
          </p>
        </div>

        <div className="p-5 rounded-xl border border-border bg-card space-y-2">
          <p className="text-[13px] text-muted-foreground">Goal completion</p>
          <p className="font-mono text-[28px] font-medium leading-none tabular text-foreground">
            {summary.goalCompletionRate}%
          </p>
          <p className="text-[12px] text-muted-foreground">
            <span className="font-mono tabular text-foreground/80">
              {summary.tasksCompleted}/{summary.totalTasks}
            </span>{" "}
            tasks done
          </p>
        </div>

        <div className="p-5 rounded-xl border border-border bg-card space-y-2">
          <p className="text-[13px] text-muted-foreground">Total raised</p>
          <p className="font-mono text-[28px] font-medium leading-none tabular text-foreground">
            {fmtCompact(summary.totalRaised)}
          </p>
          <p className="text-[12px] text-muted-foreground">
            <span className="font-mono tabular text-foreground/80">{summary.teamMembers}</span> team
            members
          </p>
        </div>
      </div>

      {/* Main Asymmetric Data Row — 2/3 primary chart + 1/3 ranked bar list */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Primary Hero Chart — carries the rich color on the screen */}
        <div className="lg:col-span-2 p-6 rounded-xl border border-border bg-card flex flex-col justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1.5">
              <p className="text-[13px] text-muted-foreground">Revenue vs operating burn</p>
              <div className="flex items-baseline gap-3">
                <p className="font-mono text-[30px] font-medium leading-none tabular text-foreground">
                  {fmtCurrency(summary.arr)}
                </p>
                <span className="text-[12px] text-muted-foreground">annualized ARR</span>
              </div>
            </div>

            <div className="flex items-center gap-4 text-[12px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "#f5b942" }} />
                Revenue
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "#56b4e9" }} />
                Cost
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "#ec6fa6" }} />
                Net burn
              </span>
            </div>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f5b942" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#f5b942" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="costFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#56b4e9" stopOpacity={0.14} />
                    <stop offset="100%" stopColor="#56b4e9" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(133,133,139,0.16)" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: "#85858b", fontFamily: "IBM Plex Mono, monospace" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#85858b", fontFamily: "IBM Plex Mono, monospace" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `$${v}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--popover)",
                    borderColor: "var(--border)",
                    borderRadius: "8px",
                    fontSize: "12px",
                    fontFamily: "IBM Plex Mono, monospace",
                    color: "var(--foreground)",
                  }}
                  formatter={(value: number, name: string) => [`$${Math.abs(value)}K`, name]}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue"
                  stroke="#f5b942"
                  strokeWidth={2}
                  fill="url(#revFill)"
                  dot={false}
                  activeDot={{ r: 4, fill: "#f5b942", stroke: "var(--card)", strokeWidth: 2 }}
                />
                <Area
                  type="monotone"
                  dataKey="cost"
                  name="Operating cost"
                  stroke="#56b4e9"
                  strokeWidth={1.75}
                  fill="url(#costFill)"
                  dot={false}
                  activeDot={{ r: 3.5, fill: "#56b4e9", stroke: "var(--card)", strokeWidth: 2 }}
                />
                <Area
                  type="monotone"
                  dataKey="netBurn"
                  name="Net burn"
                  stroke="#ec6fa6"
                  strokeWidth={1.5}
                  strokeOpacity={0.85}
                  fill="transparent"
                  dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Ranked List — Department Spend (different kind from the main chart) */}
        <div className="p-6 rounded-xl border border-border bg-card flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[13px] text-muted-foreground">Department spend</p>
            <p className="font-mono text-[22px] font-medium tabular text-foreground">
              {fmtCurrency(summary.monthlyBurn)}
              <span className="font-sans text-[12px] font-normal text-muted-foreground ml-1.5">
                / month burn
              </span>
            </p>
          </div>

          <div className="space-y-4 flex-1">
            {departmentSpend.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">No department budgets added yet</p>
            ) : (
              departmentSpend.map((d, idx) => {
                const pct = d.allocated > 0 ? Math.min(100, Math.round((d.spent / d.allocated) * 100)) : 0;
                const dotColor = DEPT_COLORS[idx % DEPT_COLORS.length];
                return (
                  <div key={d.department} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="flex items-center gap-2 text-foreground">
                        <span
                          className="w-2 h-2 rounded-full flex-shrink-0"
                          style={{ backgroundColor: dotColor }}
                        />
                        {d.department}
                      </span>
                      <span className="font-mono text-[12px] tabular text-muted-foreground">
                        {fmtCompact(d.spent)} / {fmtCompact(d.allocated)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{ width: `${pct}%`, backgroundColor: dotColor }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <button
            onClick={() => navigate("/cfo?tab=budget")}
            className="text-[12px] text-muted-foreground hover:text-foreground flex items-center justify-between pt-3 border-t border-border transition-colors"
          >
            <span>Open budget allocation</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom Row — Audit Ledger + Quick Navigation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 p-6 rounded-xl border border-border bg-card space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-medium text-foreground">Recent activity</h2>
            <span className="font-mono text-[11px] text-muted-foreground">
              {recentActivity.length} events
            </span>
          </div>

          {recentActivity.length === 0 ? (
            <p className="text-[13px] text-muted-foreground py-4">
              No recent events yet. Create a task or update budgets to populate the audit feed.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {recentActivity.slice(0, 6).map((item, idx) => (
                <div
                  key={item.id}
                  className="py-2.5 flex items-center justify-between gap-4 text-[13px]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: DEPT_COLORS[idx % DEPT_COLORS.length] }}
                    />
                    <div className="min-w-0 truncate">
                      <span className="font-medium text-foreground">{item.action}</span>
                      <span className="text-muted-foreground ml-2">{item.resourceType}</span>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] tabular text-muted-foreground flex-shrink-0">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-6 rounded-xl border border-border bg-card space-y-3">
          <h2 className="text-[14px] font-medium text-foreground">Quick actions</h2>
          <div className="divide-y divide-border">
            {quickActions.map((qa) => {
              const Icon = qa.icon;
              return (
                <button
                  key={qa.path}
                  onClick={() => navigate(qa.path)}
                  className="w-full py-2.5 flex items-center justify-between text-[13px] text-muted-foreground hover:text-foreground transition-colors group"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" strokeWidth={1.6} />
                    <span>{qa.label}</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
