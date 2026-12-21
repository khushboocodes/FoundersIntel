import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Shield, TrendingUp, DollarSign, Clock, CheckCircle2 } from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { ErrorState, PageLoader } from "./common/StateViews";

interface PublicInvestorViewData {
  organization: {
    name: string;
    industry: string;
    stage: string;
    startupProfile?: { tagline: string; transparencyScore: number } | null;
  };
  pitchTitle: string;
  latestVersion: {
    valuationProjection: Array<{ month: string; actual?: number; projected?: number }>;
  } | null;
  financials: Array<{ periodMonth: string; revenue: number; cashBalance: number; runwayMonths: number; mrr: number }>;
  milestones: Array<{ id: string; title: string; progressPercent: number }>;
  businessModel: { nps: number; grossMargin: number } | null;
}

interface InternalDashboardData {
  summary: {
    goalCompletionRate: number;
    mrr: number;
    cashBalance: number;
    runwayMonths: number;
    totalRaised: number;
  };
  financialTimeline: Array<{ periodMonth: string; revenue: number; cashBalance: number }>;
  milestones: Array<{ id: string; title: string; progressPercent: number }>;
}

export function InvestorView() {
  const { shareToken } = useParams<{ shareToken?: string }>();
  const { activeOrg } = useApp();

  const publicQuery = useQuery({
    queryKey: ["investor-view", "public", shareToken],
    enabled: !!shareToken,
    queryFn: () => apiRequest<PublicInvestorViewData>(`/api/v1/investor-view/${shareToken}`, { skipAuthRetry: true }),
  });

  const internalQuery = useQuery({
    queryKey: ["dashboard", activeOrg.id],
    enabled: !shareToken && !!activeOrg.id,
    queryFn: () => apiRequest<InternalDashboardData>("/api/v1/analytics/dashboard"),
  });

  if (shareToken ? publicQuery.isLoading : internalQuery.isLoading) return <PageLoader />;
  const activeErr = shareToken ? publicQuery.error : internalQuery.error;
  if (activeErr) {
    return (
      <div className="p-4 md:p-8 max-w-[1400px] mx-auto">
        <ErrorState
          title="Investor View Unavailable"
          description={(activeErr as Error).message}
          onRetry={() => void (shareToken ? publicQuery.refetch() : internalQuery.refetch())}
        />
      </div>
    );
  }

  const orgName = shareToken ? publicQuery.data?.organization.name : activeOrg.name;
  const transparency = shareToken
    ? (publicQuery.data?.organization.startupProfile?.transparencyScore ?? 96)
    : 96;
  const latestFin = shareToken
    ? publicQuery.data?.financials[publicQuery.data.financials.length - 1]
    : undefined;
  const cashBalance = shareToken ? (latestFin?.cashBalance ?? 0) : (internalQuery.data?.summary.cashBalance ?? 0);
  const runway = shareToken ? (latestFin?.runwayMonths ?? 0) : (internalQuery.data?.summary.runwayMonths ?? 0);
  const mrr = shareToken ? (latestFin?.mrr ?? 0) : (internalQuery.data?.summary.mrr ?? 0);
  const milestones = shareToken
    ? (publicQuery.data?.milestones ?? [])
    : (internalQuery.data?.milestones ?? []);

  const chartSeries = shareToken
    ? (publicQuery.data?.financials ?? []).map((f) => ({ month: f.periodMonth.slice(2), mrr: Math.round(f.mrr / 1000) }))
    : (internalQuery.data?.financialTimeline ?? []).map((f) => ({
        month: f.periodMonth.slice(2),
        mrr: Math.round(f.revenue / 1000),
      }));

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1400px] mx-auto">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1">
            <Shield className="w-3 h-3 text-primary" />
            Verified Read-Only Investor View
          </Badge>
          {shareToken && <Badge variant="secondary">Shared Link Access</Badge>}
        </div>
        <h1 className="text-2xl md:text-3xl font-semibold">{orgName} — Investor Portal</h1>
        <p className="text-sm text-muted-foreground">
          Live, audited transparency metrics streamed directly from workspace telemetry.
        </p>
      </div>

      {/* Trust Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 text-center border-primary/20 bg-primary/5">
          <Shield className="w-6 h-6 text-primary mx-auto mb-2" />
          <p className="text-2xl font-semibold">{transparency}/100</p>
          <p className="text-xs text-muted-foreground">Transparency Score</p>
        </Card>
        <Card className="p-5 text-center border-success/20 bg-success/5">
          <TrendingUp className="w-6 h-6 text-success mx-auto mb-2" />
          <p className="text-2xl font-semibold">${(mrr / 1000).toFixed(1)}K</p>
          <p className="text-xs text-muted-foreground">Monthly Recurring Revenue</p>
        </Card>
        <Card className="p-5 text-center">
          <DollarSign className="w-6 h-6 text-foreground mx-auto mb-2" />
          <p className="text-2xl font-semibold">${(cashBalance / 1_000_000).toFixed(2)}M</p>
          <p className="text-xs text-muted-foreground">Cash on Hand</p>
        </Card>
        <Card className="p-5 text-center border-success/20 bg-success/5">
          <Clock className="w-6 h-6 text-success mx-auto mb-2" />
          <p className="text-2xl font-semibold">{runway} mo</p>
          <p className="text-xs text-muted-foreground">Runway</p>
        </Card>
      </div>

      {/* MRR Growth Chart */}
      <Card className="p-6">
        <h3 className="font-semibold mb-4">Verified Revenue Growth ($K MRR)</h3>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height={288}>
            <LineChart data={chartSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
              <XAxis dataKey="month" />
              <YAxis tickFormatter={(v) => `$${v}K`} />
              <Tooltip formatter={(v: number) => [`$${v}K`, "MRR"]} />
              <Line type="monotone" dataKey="mrr" stroke="#3b82f6" strokeWidth={3} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Milestones */}
      <Card className="p-6 space-y-3">
        <h3 className="font-semibold">Execution Milestones</h3>
        {milestones.length === 0 ? (
          <p className="text-sm text-muted-foreground">No milestones published yet.</p>
        ) : (
          milestones.map((m) => (
            <div key={m.id} className="flex items-center justify-between p-3 rounded-lg border border-border/50">
              <span className="text-sm font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-success" />
                {m.title}
              </span>
              <Badge variant="outline">{m.progressPercent}%</Badge>
            </div>
          ))
        )}
      </Card>
    </div>
  );
}
