import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DollarSign, TrendingUp, Users, Plus, Download, Building2, Globe, Search, ExternalLink, Check } from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Progress } from "./ui/progress";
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
import { toast } from "sonner";

interface FundingRound {
  id: string;
  roundName: string;
  stage: string;
  targetAmount: number;
  raisedAmount: number;
  preMoneyValuation: number | null;
  status: string;
}

interface InvestorRelationship {
  id: string;
  stage: string;
  committedAmount: number;
  equityPercent: number;
  notes: string | null;
  investor: { id: string; name: string; firm: string | null; type: string };
  fundingRound: { id: string; roundName: string } | null;
}

interface DirectoryInvestor {
  id: string;
  name: string;
  region: "global" | "india";
  investorType: string;
  country: string | null;
  city: string | null;
  stages: string[];
  sectors: string[];
  website: string | null;
  investments: number;
  exits: number;
  sourceDataset: string;
}

function normalizeInvestorType(raw: string): "angel" | "vc" | "syndicate" | "institutional" {
  const lower = raw.toLowerCase();
  if (lower.includes("angel")) return "angel";
  if (lower.includes("syndicate")) return "syndicate";
  if (lower.includes("institution") || lower.includes("pe") || lower.includes("fund")) return "institutional";
  return "vc";
}

function toSafeWebsiteUrl(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) return trimmed;
  return `https://${trimmed}`;
}

export function Funding() {
  const { activeOrg } = useApp();
  const queryClient = useQueryClient();

  const [roundDialogOpen, setRoundDialogOpen] = useState(false);
  const [roundName, setRoundName] = useState("");
  const [stage, setStage] = useState("series-a");
  const [targetAmount, setTargetAmount] = useState("8000000");
  const [raisedAmount, setRaisedAmount] = useState("0");

  const [investorDialogOpen, setInvestorDialogOpen] = useState(false);
  const [invName, setInvName] = useState("");
  const [invFirm, setInvFirm] = useState("");
  const [invCommitted, setInvCommitted] = useState("500000");
  const [invEquity, setInvEquity] = useState("2.5");

  const [roundFilter, setRoundFilter] = useState<"all" | "pre-seed" | "seed" | "series-a">("all");
  const [dirRegion, setDirRegion] = useState<"all" | "global" | "india">("all");
  const [dirSearch, setDirSearch] = useState("");
  const [addingDirId, setAddingDirId] = useState<string | null>(null);

  const { data: rounds = [], isLoading, error, refetch } = useQuery({
    queryKey: ["funding", "rounds", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<FundingRound[]>("/api/v1/funding/rounds"),
  });

  const { data: relationships = [] } = useQuery({
    queryKey: ["funding", "relationships", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<InvestorRelationship[]>("/api/v1/funding/relationships"),
  });

  const { data: directoryInvestors = [], isFetching: dirLoading } = useQuery({
    queryKey: ["funding", "directory", dirRegion, dirSearch.trim()],
    queryFn: () => {
      const params = new URLSearchParams({ region: dirRegion, limit: "24" });
      if (dirSearch.trim()) params.set("q", dirSearch.trim());
      return apiRequest<DirectoryInvestor[]>(`/api/v1/funding/directory?${params.toString()}`);
    },
  });

  const createRound = useMutation({
    mutationFn: () =>
      apiRequest("/api/v1/funding/rounds", {
        method: "POST",
        body: {
          roundName: roundName.trim(),
          stage,
          targetAmount: Number(targetAmount),
          raisedAmount: Number(raisedAmount),
          status: "active",
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["funding"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setRoundDialogOpen(false);
      setRoundName("");
      toast.success("Funding round added");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const addInvestorPipeline = useMutation({
    mutationFn: async () => {
      const investor = await apiRequest<{ id: string }>("/api/v1/funding/investors", {
        method: "POST",
        body: { name: invName.trim(), firm: invFirm.trim() || undefined, type: "vc" },
      });
      return apiRequest("/api/v1/funding/relationships", {
        method: "POST",
        body: {
          investorId: investor.id,
          fundingRoundId: rounds[0]?.id,
          stage: "committed",
          committedAmount: Number(invCommitted),
          equityPercent: Number(invEquity),
        },
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["funding"] });
      setInvestorDialogOpen(false);
      setInvName("");
      setInvFirm("");
      toast.success("Investor added to pipeline");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const addFromDirectory = useMutation({
    mutationFn: async (dir: DirectoryInvestor) => {
      setAddingDirId(dir.id);
      const investor = await apiRequest<{ id: string }>("/api/v1/funding/investors", {
        method: "POST",
        body: {
          name: dir.name,
          firm: dir.name,
          type: normalizeInvestorType(dir.investorType),
        },
      });
      return apiRequest("/api/v1/funding/relationships", {
        method: "POST",
        body: {
          investorId: investor.id,
          fundingRoundId: rounds[0]?.id,
          stage: "prospect",
          committedAmount: 0,
          equityPercent: 0,
          notes: `Added from ${dir.region === "india" ? "India" : "Global"} Investor Directory (${dir.sourceDataset})`,
        },
      });
    },
    onSuccess: (_data, dir) => {
      void queryClient.invalidateQueries({ queryKey: ["funding"] });
      toast.success(`${dir.name} added to pipeline as prospect`);
    },
    onError: (err) => toast.error((err as Error).message),
    onSettled: () => setAddingDirId(null),
  });

  const handleExportCapTable = async () => {
    try {
      const csv = await apiRequest<string>("/api/v1/funding/cap-table/export");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${activeOrg.slug}-cap-table.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Cap table CSV exported");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  if (isLoading) return <PageLoader />;
  if (error) {
    return (
      <div className="p-4 md:p-8 max-w-[1600px] mx-auto">
        <ErrorState description={(error as Error).message} onRetry={() => void refetch()} />
      </div>
    );
  }

  const filteredRounds =
    roundFilter === "all" ? rounds : rounds.filter((r) => r.stage.toLowerCase() === roundFilter);
  const filteredRoundIds = new Set(filteredRounds.map((r) => r.id));
  const filteredRelationships =
    roundFilter === "all"
      ? relationships
      : relationships.filter((rel) => rel.fundingRound && filteredRoundIds.has(rel.fundingRound.id));

  const totalRaised = filteredRounds.reduce((s, r) => s + r.raisedAmount, 0);
  const totalTarget = filteredRounds.reduce((s, r) => s + r.targetAmount, 0);

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <DollarSign className="w-3 h-3 text-primary" />
              Capital Tracking
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">Funding Management</h1>
          <p className="text-sm text-muted-foreground">
            Manage funding rounds, investor commitments, and live cap-table exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={handleExportCapTable} className="gap-2">
            <Download className="w-4 h-4" />
            Export Cap Table
          </Button>

          <Dialog open={investorDialogOpen} onOpenChange={setInvestorDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" className="gap-2">
                <Users className="w-4 h-4" />
                Add Investor
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add Investor Commitment</DialogTitle>
              </DialogHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!invName.trim()) return toast.error("Investor name is required");
                  addInvestorPipeline.mutate();
                }}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label>Investor Name</Label>
                  <Input value={invName} onChange={(e) => setInvName(e.target.value)} placeholder="Sarah Partner" />
                </div>
                <div className="space-y-1.5">
                  <Label>Firm</Label>
                  <Input value={invFirm} onChange={(e) => setInvFirm(e.target.value)} placeholder="Apex Ventures" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Committed ($)</Label>
                    <Input type="number" value={invCommitted} onChange={(e) => setInvCommitted(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Equity (%)</Label>
                    <Input type="number" step="0.1" value={invEquity} onChange={(e) => setInvEquity(e.target.value)} />
                  </div>
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={addInvestorPipeline.isPending}>
                    Save Investor
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={roundDialogOpen} onOpenChange={setRoundDialogOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="w-4 h-4" />
                New Round
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Funding Round</DialogTitle>
              </DialogHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!roundName.trim()) return toast.error("Round name required");
                  createRound.mutate();
                }}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label>Round Name</Label>
                  <Input value={roundName} onChange={(e) => setRoundName(e.target.value)} placeholder="Series A" />
                </div>
                <div className="space-y-1.5">
                  <Label>Stage</Label>
                  <Select value={stage} onValueChange={setStage}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pre-seed">Pre-seed</SelectItem>
                      <SelectItem value="seed">Seed</SelectItem>
                      <SelectItem value="series-a">Series A</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Target ($)</Label>
                    <Input type="number" value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Raised ($)</Label>
                    <Input type="number" value={raisedAmount} onChange={(e) => setRaisedAmount(e.target.value)} />
                  </div>
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={createRound.isPending}>
                    Create Round
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Round Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center rounded-md border border-border p-0.5 bg-muted/30">
          {(
            [
              { id: "all", label: "All Rounds" },
              { id: "pre-seed", label: "Pre-seed" },
              { id: "seed", label: "Seed" },
              { id: "series-a", label: "Series A" },
            ] as const
          ).map((item) => (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant={roundFilter === item.id ? "default" : "ghost"}
              className="h-7 px-3 text-xs"
              onClick={() => setRoundFilter(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </div>
        <Badge variant="outline" className="text-xs">
          Showing {filteredRounds.length} round(s) • {filteredRelationships.length} linked investor(s)
        </Badge>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Total Capital Raised</p>
          <p className="text-2xl font-semibold">${(totalRaised / 1_000_000).toFixed(2)}M</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Total Target Across Rounds</p>
          <p className="text-2xl font-semibold">${(totalTarget / 1_000_000).toFixed(2)}M</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Funding Rounds</p>
          <p className="text-2xl font-semibold">{filteredRounds.length}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Active Investor Relationships</p>
          <p className="text-2xl font-semibold">{filteredRelationships.length}</p>
        </Card>
      </div>

      {/* Rounds List */}
      {filteredRounds.length === 0 ? (
        <EmptyState
          title="No funding rounds recorded for this stage"
          description="Switch filter or add your Pre-seed, Seed, or Series A round to track capital progress."
          actionLabel="Create Round"
          onAction={() => setRoundDialogOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredRounds.map((r) => {
            const pct = r.targetAmount > 0 ? Math.min(100, Math.round((r.raisedAmount / r.targetAmount) * 100)) : 0;
            return (
              <Card key={r.id} className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold">{r.roundName}</h3>
                    <p className="text-xs text-muted-foreground uppercase">{r.stage}</p>
                  </div>
                  <Badge variant={r.status === "closed" ? "default" : "outline"}>{r.status}</Badge>
                </div>
                <div className="flex justify-between text-sm">
                  <span>Raised: ${(r.raisedAmount / 1_000_000).toFixed(2)}M</span>
                  <span className="text-muted-foreground">Target: ${(r.targetAmount / 1_000_000).toFixed(2)}M</span>
                </div>
                <Progress value={pct} className="h-2" />
              </Card>
            );
          })}
        </div>
      )}

      {/* Investors Table */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-primary" />
          <h3 className="font-semibold">Investor Pipeline & Cap Table Commitments</h3>
        </div>
        {filteredRelationships.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No investors linked to this round filter yet. Switch filter to &quot;All Rounds&quot; or click &quot;Add Investor&quot;.
          </p>
        ) : (
          <div className="space-y-2">
            {filteredRelationships.map((rel) => (
              <div
                key={rel.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg border border-border/50 gap-2"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
                    <Building2 className="w-4 h-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">{rel.investor.name}</p>
                    <p className="text-xs text-muted-foreground">{rel.investor.firm || rel.investor.type}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant="outline">{rel.stage}</Badge>
                  <span className="text-sm font-semibold">${rel.committedAmount.toLocaleString()}</span>
                  <span className="text-xs text-muted-foreground">{rel.equityPercent}%</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Combined Real Investor Directory (Global + India) */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-primary" />
              <h3 className="font-semibold">Combined Investor Directory (Global + India)</h3>
              <Badge variant="secondary" className="text-xs">Verified directory</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Search verified Global VCs and active Indian investors, then add them to your pipeline in 1 click.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-md border border-border p-0.5 bg-muted/30">
              {(["all", "global", "india"] as const).map((region) => (
                <Button
                  key={region}
                  type="button"
                  size="sm"
                  variant={dirRegion === region ? "default" : "ghost"}
                  className="h-7 px-3 text-xs capitalize"
                  onClick={() => setDirRegion(region)}
                >
                  {region}
                </Button>
              ))}
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Search firm, city, country..."
                className="pl-8 h-8 text-sm"
              />
            </div>
          </div>
        </div>

        {dirLoading && directoryInvestors.length === 0 ? (
          <p className="text-sm text-muted-foreground">Loading investor directory...</p>
        ) : directoryInvestors.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No investors matched your search. Try clearing filters.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {directoryInvestors.map((dir) => {
              const inPipeline = relationships.some(
                (rel) =>
                  rel.investor.name.toLowerCase() === dir.name.toLowerCase() ||
                  rel.investor.firm?.toLowerCase() === dir.name.toLowerCase(),
              );
              const safeUrl = toSafeWebsiteUrl(dir.website);
              const location = [dir.city, dir.country].filter(Boolean).join(", ");
              return (
                <div
                  key={dir.id}
                  className="p-4 rounded-lg border border-border/60 flex flex-col justify-between gap-3 bg-card hover:border-primary/40 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium leading-snug">{dir.name}</p>
                      <Badge variant="outline" className="text-[10px] uppercase shrink-0">
                        {dir.region}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {location || dir.investorType} • {dir.investments} investments
                    </p>
                    {dir.stages.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {dir.stages.slice(0, 3).map((st) => (
                          <Badge key={st} variant="secondary" className="text-[10px]">
                            {st}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
                      >
                        Website
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span className="text-[11px] text-muted-foreground uppercase">{dir.investorType}</span>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant={inPipeline ? "secondary" : "outline"}
                      className="h-7 text-xs gap-1"
                      disabled={inPipeline || addingDirId === dir.id}
                      onClick={() => addFromDirectory.mutate(dir)}
                    >
                      {inPipeline ? (
                        <>
                          <Check className="w-3 h-3" />
                          In Pipeline
                        </>
                      ) : addingDirId === dir.id ? (
                        "Adding..."
                      ) : (
                        <>
                          <Plus className="w-3 h-3" />
                          Add to Pipeline
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
