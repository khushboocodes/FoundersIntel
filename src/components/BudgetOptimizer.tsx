import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Zap, DollarSign, TrendingDown, Sparkles, Plus, CheckCircle2 } from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { EmptyState, ErrorState, PageLoader } from "./common/StateViews";
import { toast } from "sonner";

interface BudgetRecord {
  id: string;
  department: string;
  category: string;
  allocatedAmount: number;
  spentAmount: number;
  periodMonth: string;
  isAiOptimized: boolean;
}

interface SuggestResponse {
  currentTotal: number;
  recommendedTotal: number;
  monthlySavings: number;
  currentRunwayMonths: number;
  suggestions: Array<{
    budgetId: string;
    department: string;
    category: string;
    currentAllocated: number;
    recommendedAllocated: number;
    delta: number;
    rationale: string;
  }>;
}

export function BudgetOptimizer() {
  const { activeOrg } = useApp();
  const queryClient = useQueryClient();

  const [addOpen, setAddOpen] = useState(false);
  const [confirmApplyOpen, setConfirmApplyOpen] = useState(false);
  const [department, setDepartment] = useState("Marketing");
  const [category, setCategory] = useState("Paid Ads");
  const [allocatedAmount, setAllocatedAmount] = useState("25000");
  const [suggestion, setSuggestion] = useState<SuggestResponse | null>(null);

  const { data: budgets = [], isLoading, error, refetch } = useQuery({
    queryKey: ["finance", "budgets", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<BudgetRecord[]>("/api/v1/finance/budgets"),
  });

  const addBudgetMutation = useMutation({
    mutationFn: () =>
      apiRequest("/api/v1/finance/budgets", {
        method: "POST",
        body: {
          department,
          category,
          allocatedAmount: Number(allocatedAmount),
          spentAmount: 0,
          periodMonth: new Date().toISOString().slice(0, 7),
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["finance"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setAddOpen(false);
      toast.success("Budget line added");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const suggestMutation = useMutation({
    mutationFn: () => apiRequest<SuggestResponse>("/api/v1/ai/budget-optimizer/suggest", { method: "POST" }),
    onSuccess: (res) => {
      setSuggestion(res);
      toast.success("AI budget optimization plan generated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const applyMutation = useMutation({
    mutationFn: () => {
      if (!suggestion) throw new Error("No suggestion generated");
      return apiRequest("/api/v1/ai/budget-optimizer/apply", {
        method: "POST",
        body: {
          approvedByHuman: true,
          updates: suggestion.suggestions.map((s) => ({
            budgetId: s.budgetId,
            recommendedAllocated: s.recommendedAllocated,
          })),
        },
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["finance"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setConfirmApplyOpen(false);
      setSuggestion(null);
      toast.success("Budget allocations updated");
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

  const totalCurrent = budgets.reduce((s, b) => s + b.allocatedAmount, 0);
  const totalRecommended = suggestion ? suggestion.recommendedTotal : totalCurrent;
  const totalSavings = suggestion ? suggestion.monthlySavings : 0;

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <Zap className="w-3 h-3 text-primary" />
              AI Financial Planning
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">AI Budget Optimizer</h1>
          <p className="text-sm text-muted-foreground">
            Analyze live department budgets and apply AI-recommended reallocations with human approval.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Dialog open={addOpen} onOpenChange={setAddOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" className="gap-2">
                <Plus className="w-4 h-4" />
                Add Budget Line
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add Department Budget</DialogTitle>
              </DialogHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addBudgetMutation.mutate();
                }}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label>Department</Label>
                  <Input value={department} onChange={(e) => setDepartment(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <Input value={category} onChange={(e) => setCategory(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Monthly Allocated ($)</Label>
                  <Input type="number" value={allocatedAmount} onChange={(e) => setAllocatedAmount(e.target.value)} />
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={addBudgetMutation.isPending}>
                    Save Budget
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <Button onClick={() => suggestMutation.mutate()} disabled={suggestMutation.isPending || budgets.length === 0} className="gap-2">
            <Sparkles className="w-4 h-4" />
            {suggestMutation.isPending ? "Analyzing..." : "Generate AI Plan"}
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-2">
            <DollarSign className="w-5 h-5 text-muted-foreground" />
            <Badge variant="outline">Current</Badge>
          </div>
          <p className="text-2xl font-semibold">${(totalCurrent / 1000).toFixed(1)}K</p>
          <p className="text-xs text-muted-foreground">Current Monthly Budget</p>
        </Card>
        <Card className="p-5 border-primary/20 bg-primary/5">
          <div className="flex items-center justify-between mb-2">
            <Zap className="w-5 h-5 text-primary" />
            <Badge variant="outline">Recommended</Badge>
          </div>
          <p className="text-2xl font-semibold">${(totalRecommended / 1000).toFixed(1)}K</p>
          <p className="text-xs text-muted-foreground">AI Optimized Budget</p>
        </Card>
        <Card className="p-5 border-success/20 bg-success/5">
          <div className="flex items-center justify-between mb-2">
            <TrendingDown className="w-5 h-5 text-success" />
            <Badge variant="outline">Savings</Badge>
          </div>
          <p className="text-2xl font-semibold">${(totalSavings / 1000).toFixed(1)}K/mo</p>
          <p className="text-xs text-muted-foreground">Estimated Monthly Savings</p>
        </Card>
      </div>

      {budgets.length === 0 ? (
        <EmptyState
          title="No department budgets configured"
          description="Add your department budgets so AI Budget Optimizer can model runway improvements."
          actionLabel="Add Budget Line"
          onAction={() => setAddOpen(true)}
        />
      ) : (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Live Department Allocations</h3>
            {suggestion && (
              <Dialog open={confirmApplyOpen} onOpenChange={setConfirmApplyOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" className="gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    Approve &amp; Apply Plan
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Confirm Budget Update</DialogTitle>
                    <DialogDescription>
                      Apply recommended allocations across {suggestion.suggestions.length} budget lines? This updates your workspace budget and records an audit event.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setConfirmApplyOpen(false)}>
                      Cancel
                    </Button>
                    <Button onClick={() => applyMutation.mutate()} disabled={applyMutation.isPending}>
                      {applyMutation.isPending ? "Applying..." : "Confirm & Apply"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
          </div>

          <div className="space-y-3">
            {budgets.map((b) => {
              const rec = suggestion?.suggestions.find((s) => s.budgetId === b.id);
              return (
                <div key={b.id} className="p-4 rounded-lg border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-sm">{b.department} — {b.category}</p>
                      {b.isAiOptimized && <Badge variant="secondary" className="text-[10px]">AI Optimized</Badge>}
                    </div>
                    {rec && <p className="text-xs text-muted-foreground mt-1">{rec.rationale}</p>}
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <span>Current: <strong>${b.allocatedAmount.toLocaleString()}</strong></span>
                    {rec && (
                      <Badge variant={rec.delta <= 0 ? "default" : "outline"}>
                        Recommended: ${rec.recommendedAllocated.toLocaleString()}
                      </Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
