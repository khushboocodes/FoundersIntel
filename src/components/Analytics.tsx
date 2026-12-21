import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, TrendingUp, Download, Plus } from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { ErrorState, PageLoader } from "./common/StateViews";
import { toast } from "sonner";

const COLORS = ["#f5b942", "#4cc38a", "#56b4e9", "#ec6fa6", "#9b87f5"];

interface AnalyticsDashboardData {
  summary: {
    mrr: number;
    activeUsers: number;
    monthlyBurn: number;
    runwayMonths: number;
  };
  financialTimeline: Array<{
    periodMonth: string;
    revenue: number;
    operatingCost: number;
    cashBalance: number;
    burnRate: number;
    activeUsers: number;
  }>;
  departmentSpend: Array<{ department: string; allocated: number; spent: number }>;
}

export function Analytics() {
  const { activeOrg } = useApp();
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [periodMonth, setPeriodMonth] = useState(new Date().toISOString().slice(0, 7));
  const [revenue, setRevenue] = useState("135000");
  const [operatingCost, setOperatingCost] = useState("162000");
  const [cashBalance, setCashBalance] = useState("3773000");
  const [activeUsers, setActiveUsers] = useState("1650");

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["dashboard", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<AnalyticsDashboardData>("/api/v1/analytics/dashboard"),
  });

  const recordMutation = useMutation({
    mutationFn: () =>
      apiRequest("/api/v1/finance/records", {
        method: "POST",
        body: {
          periodMonth,
          revenue: Number(revenue),
          operatingCost: Number(operatingCost),
          cashBalance: Number(cashBalance),
          activeUsers: Number(activeUsers),
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["finance"] });
      setDialogOpen(false);
      toast.success("Monthly financial record saved & synced");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const handleExportCsv = async () => {
    try {
      const csv = await apiRequest<string>("/api/v1/analytics/export");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${activeOrg.slug}-analytics.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Analytics CSV exported");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  if (isLoading) return <PageLoader />;
  if (error || !data) {
    return (
      <div className="p-4 md:p-8 max-w-[1600px] mx-auto">
        <ErrorState description={(error as Error)?.message || "Failed to load analytics"} onRetry={() => void refetch()} />
      </div>
    );
  }

  const { summary, financialTimeline, departmentSpend } = data;
  const chartData = financialTimeline.map((f) => ({
    month: f.periodMonth.slice(2),
    revenue: Math.round(f.revenue / 1000),
    costs: Math.round(f.operatingCost / 1000),
    users: f.activeUsers,
  }));

  const pieData = departmentSpend.map((d, i) => ({
    name: d.department,
    value: Math.round(d.allocated / 1000),
    color: COLORS[i % COLORS.length],
  }));

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <BarChart3 className="w-3 h-3 text-primary" />
              Financial analytics
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">Analytics & Efficiency</h1>
          <p className="text-sm text-muted-foreground">
            Live revenue vs operating cost, user trajectory, and department spend distribution.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handleExportCsv} className="gap-2">
            <Download className="w-4 h-4" />
            Export CSV
          </Button>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="w-4 h-4" />
                Log Monthly Financials
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Record Monthly Metrics</DialogTitle>
              </DialogHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  recordMutation.mutate();
                }}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label>Month (YYYY-MM)</Label>
                  <Input value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Revenue / MRR ($)</Label>
                    <Input type="number" value={revenue} onChange={(e) => setRevenue(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Operating Cost ($)</Label>
                    <Input type="number" value={operatingCost} onChange={(e) => setOperatingCost(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Cash Balance ($)</Label>
                    <Input type="number" value={cashBalance} onChange={(e) => setCashBalance(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Active Users</Label>
                    <Input type="number" value={activeUsers} onChange={(e) => setActiveUsers(e.target.value)} />
                  </div>
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={recordMutation.isPending}>
                    Save Record
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-sm text-muted-foreground mb-1">Monthly Revenue</p>
          <p className="text-2xl font-semibold">${(summary.mrr / 1000).toFixed(1)}K</p>
          <p className="text-xs text-success mt-1 flex items-center gap-1">
            <TrendingUp className="w-3 h-3" /> Live MRR
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted-foreground mb-1">Active Users</p>
          <p className="text-2xl font-semibold">{summary.activeUsers.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-1">Latest period count</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted-foreground mb-1">Net Monthly Burn</p>
          <p className="text-2xl font-semibold">${(summary.monthlyBurn / 1000).toFixed(1)}K</p>
          <p className="text-xs text-muted-foreground mt-1">Operating cost minus revenue</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted-foreground mb-1">Projected Runway</p>
          <p className="text-2xl font-semibold">{summary.runwayMonths} mo</p>
          <p className="text-xs text-success mt-1">Real-time runway calculation</p>
        </Card>
      </div>

      {/* Revenue vs Costs */}
      <Card className="p-6">
        <h3 className="font-semibold mb-1">Revenue vs Operating Costs ($K)</h3>
        <p className="text-sm text-muted-foreground mb-4">Monthly comparison from financial records</p>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
              <XAxis dataKey="month" />
              <YAxis tickFormatter={(v) => `$${v}K`} />
              <Tooltip formatter={(value: number) => [`$${value}K`, ""]} />
              <Legend />
              <Bar dataKey="revenue" fill="#10b981" radius={[4, 4, 0, 0]} name="Revenue" />
              <Bar dataKey="costs" fill="#ef4444" radius={[4, 4, 0, 0]} name="Costs" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* User Growth & Department Spend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6">
          <h3 className="font-semibold mb-4">Active User Trajectory</h3>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height={288}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="users" stroke="#3b82f6" strokeWidth={3} name="Users" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-6">
          <h3 className="font-semibold mb-4">Department Budget Allocation ($K)</h3>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height={288}>
              <PieChart>
                <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={100} dataKey="value">
                  {pieData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => [`$${v}K`, "Allocated"]} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  );
}
