import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Briefcase,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FolderLock,
  PieChart,
  Plus,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";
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
import { toast } from "sonner";

interface CapTableResponse {
  totals: {
    totalShares: number;
    shareholderCount: number;
    grantCount: number;
    outstandingSafeAmount: number;
  };
  shareholders: Array<{
    id: string;
    name: string;
    holderType: string;
    shareClass: string;
    shares: number;
    vestedPercent: number;
    ownershipPct: number;
  }>;
  grants: Array<{
    id: string;
    grantType: string;
    sharesGranted: number;
    strikePrice: number;
    vestingMonths: number;
    status: string;
    shareholder: { id: string; name: string };
  }>;
  convertibles: Array<{
    id: string;
    investorName: string;
    instrumentType: string;
    principalAmount: number;
    valuationCap: number | null;
    discountPct: number;
    status: string;
  }>;
  simulations: Array<{
    id: string;
    name: string;
    preMoneyValuation: number;
    newInvestmentAmount: number;
    optionPoolPct: number;
    resultJson: {
      postMoneyValuation: number;
      existingRetentionPct: number;
      newInvestorPct: number;
      safeTotalPct: number;
      sharePriceEstimate: number;
      breakdown: Array<{ label: string; group: string; prePct: number; postPct: number; dilutionPct: number }>;
    };
  }>;
}

interface DataRoomRecord {
  id: string;
  name: string;
  description: string | null;
  shareToken: string;
  isActive: boolean;
  watermarkEnabled: boolean;
  expiresAt: string | null;
  folders: Array<{ id: string; name: string; documentIds: string[] }>;
  accessLogs: Array<{ id: string; viewerEmail: string | null; ipAddress: string | null; action: string; accessedAt: string }>;
}

interface DueDiligenceResponse {
  completionPct: number;
  total: number;
  ready: number;
  items: Array<{
    id: string;
    category: string;
    title: string;
    status: "pending" | "in_progress" | "ready" | "not_applicable";
    ownerName: string | null;
  }>;
}

interface PipelineIntelResponse {
  funnel: Array<{ stage: string; count: number; amount: number }>;
  totalTarget: number;
  totalRaised: number;
  committedFromPipeline: number;
  fundingGap: number;
  conversionRatePct: number;
  staleRelationships: Array<{ id: string; investorName: string; stage: string; daysSinceContact: number }>;
  marketContext: { sampleRounds: number; avgRoundAmountUsd: number };
}

interface StrategyResponse {
  strategy: string;
  recommendedInvestors: Array<{ id: string; name: string; region: string; investments: number }>;
  provider: string;
  modelId: string;
}

function fmtUsd(val: number): string {
  if (Math.abs(val) >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

export function FundraisingOS() {
  const { activeOrg, hasPermission } = useApp();
  const queryClient = useQueryClient();
  const canWrite = hasPermission("funding:write");

  // Shareholder dialog
  const [shOpen, setShOpen] = useState(false);
  const [shName, setShName] = useState("");
  const [shType, setShType] = useState<"founder" | "investor" | "employee" | "advisor" | "pool">("founder");
  const [shClass, setShClass] = useState<"common" | "preferred_seed" | "preferred_a" | "options">("common");
  const [shShares, setShShares] = useState("4000000");

  // SAFE dialog
  const [safeOpen, setSafeOpen] = useState(false);
  const [safeInvestor, setSafeInvestor] = useState("");
  const [safeAmount, setSafeAmount] = useState("250000");
  const [safeCap, setSafeCap] = useState("8000000");
  const [safeDiscount, setSafeDiscount] = useState("20");

  // Dilution simulator inputs
  const [simName, setSimName] = useState("Series A Term Sheet");
  const [simPreMoney, setSimPreMoney] = useState("16000000");
  const [simRaise, setSimRaise] = useState("4000000");
  const [simPool, setSimPool] = useState("10");

  // Data room dialog
  const [drOpen, setDrOpen] = useState(false);
  const [drName, setDrName] = useState("");
  const [drExpiryDays, setDrExpiryDays] = useState("30");

  // DD item dialog
  const [ddOpen, setDdOpen] = useState(false);
  const [ddCategory, setDdCategory] = useState<"Corporate" | "Financial" | "Legal" | "Product" | "IP" | "HR">("Corporate");
  const [ddTitle, setDdTitle] = useState("");

  // AI Strategy state
  const [strategy, setStrategy] = useState<StrategyResponse | null>(null);

  const {
    data: capTable,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["fundraising", "cap-table", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<CapTableResponse>("/api/v2/fundraising/cap-table"),
  });

  const { data: dataRooms = [] } = useQuery({
    queryKey: ["fundraising", "data-rooms", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<DataRoomRecord[]>("/api/v2/fundraising/data-rooms"),
  });

  const { data: ddData } = useQuery({
    queryKey: ["fundraising", "due-diligence", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<DueDiligenceResponse>("/api/v2/fundraising/due-diligence"),
  });

  const { data: pipelineIntel } = useQuery({
    queryKey: ["fundraising", "pipeline-intel", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<PipelineIntelResponse>("/api/v2/fundraising/pipeline-intelligence"),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["fundraising"] });
    void queryClient.invalidateQueries({ queryKey: ["funding"] });
  };

  const addShareholder = useMutation({
    mutationFn: () =>
      apiRequest("/api/v2/fundraising/cap-table/shareholders", {
        method: "POST",
        body: { name: shName.trim(), holderType: shType, shareClass: shClass, shares: Number(shShares) || 0 },
      }),
    onSuccess: () => {
      invalidateAll();
      setShOpen(false);
      setShName("");
      toast.success("Shareholder added to cap table");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const deleteShareholder = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v2/fundraising/cap-table/shareholders/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidateAll();
      toast.success("Shareholder removed");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const addSafe = useMutation({
    mutationFn: () =>
      apiRequest("/api/v2/fundraising/cap-table/convertibles", {
        method: "POST",
        body: {
          investorName: safeInvestor.trim(),
          instrumentType: "safe_post_money",
          principalAmount: Number(safeAmount) || 0,
          valuationCap: safeCap ? Number(safeCap) : undefined,
          discountPct: Number(safeDiscount) || 20,
          issuedDate: new Date().toISOString().slice(0, 10),
        },
      }),
    onSuccess: () => {
      invalidateAll();
      setSafeOpen(false);
      setSafeInvestor("");
      toast.success("SAFE / convertible instrument added");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const deleteSafe = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v2/fundraising/cap-table/convertibles/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidateAll();
      toast.success("Convertible removed");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const runDilution = useMutation({
    mutationFn: () =>
      apiRequest("/api/v2/fundraising/cap-table/dilution-simulate", {
        method: "POST",
        body: {
          name: simName.trim() || "Term Sheet Simulation",
          preMoneyValuation: Number(simPreMoney) || 10_000_000,
          newInvestmentAmount: Number(simRaise) || 2_000_000,
          optionPoolPct: Number(simPool) || 0,
          save: true,
        },
      }),
    onSuccess: () => {
      invalidateAll();
      toast.success("Dilution simulation calculated & saved");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const createDataRoom = useMutation({
    mutationFn: () =>
      apiRequest("/api/v2/fundraising/data-rooms", {
        method: "POST",
        body: { name: drName.trim(), watermarkEnabled: true, expiresInDays: Number(drExpiryDays) || 30 },
      }),
    onSuccess: () => {
      invalidateAll();
      setDrOpen(false);
      setDrName("");
      toast.success("Secure Data Room created");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const deleteDataRoom = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v2/fundraising/data-rooms/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidateAll();
      toast.success("Data room removed");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const seedDefaults = useMutation({
    mutationFn: () => apiRequest("/api/v2/fundraising/due-diligence/seed-defaults", { method: "POST" }),
    onSuccess: () => {
      invalidateAll();
      toast.success("Standard 10-item Due Diligence checklist loaded");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const addDdItem = useMutation({
    mutationFn: () =>
      apiRequest("/api/v2/fundraising/due-diligence", {
        method: "POST",
        body: { category: ddCategory, title: ddTitle.trim(), status: "pending" },
      }),
    onSuccess: () => {
      invalidateAll();
      setDdOpen(false);
      setDdTitle("");
      toast.success("Due diligence item added");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const updateDdStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/api/v2/fundraising/due-diligence/${id}`, { method: "PATCH", body: { status } }),
    onSuccess: () => invalidateAll(),
    onError: (err) => toast.error((err as Error).message),
  });

  const generateStrategy = useMutation({
    mutationFn: () => apiRequest<StrategyResponse>("/api/v2/fundraising/strategy/generate", { method: "POST" }),
    onSuccess: (res) => {
      setStrategy(res);
      toast.success("Fundraising strategy ready");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const copyShareUrl = (token: string) => {
    const url = `${window.location.origin}/api/v2/fundraising/data-rooms/share/${token}`;
    void navigator.clipboard.writeText(url);
    toast.success("Data Room share link copied");
  };

  if (isLoading) return <PageLoader />;
  if (error) {
    return (
      <div className="p-4 md:p-8 max-w-[1600px] mx-auto">
        <ErrorState description={(error as Error).message} onRetry={() => void refetch()} />
      </div>
    );
  }

  const latestSim = capTable?.simulations[0];

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <Briefcase className="w-3 h-3 text-primary" />
              Fundraising &amp; Investor OS
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">Cap Table, Dilution &amp; Data Rooms</h1>
          <p className="text-sm text-muted-foreground">
            Dynamic equity ledger, SAFE &amp; priced-round dilution simulator, secure data rooms, and due diligence.
          </p>
        </div>

        <Button
          onClick={() => generateStrategy.mutate()}
          disabled={generateStrategy.isPending}
          className="gap-2 self-start"
        >
          <Sparkles className="w-4 h-4" />
          {generateStrategy.isPending ? "Generating..." : "AI Raise Strategy"}
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Total Issued Shares</p>
          <p className="text-2xl font-semibold">{(capTable?.totals.totalShares ?? 0).toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-1">{capTable?.totals.shareholderCount ?? 0} stakeholder(s)</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Outstanding SAFEs / Notes</p>
          <p className="text-2xl font-semibold">{fmtUsd(capTable?.totals.outstandingSafeAmount ?? 0)}</p>
          <p className="text-xs text-muted-foreground mt-1">{capTable?.convertibles.length ?? 0} instrument(s)</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Active Data Rooms</p>
          <p className="text-2xl font-semibold">{dataRooms.length}</p>
          <p className="text-xs text-muted-foreground mt-1">Expiring watermarked links</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Due Diligence Readiness</p>
          <p className="text-2xl font-semibold">{ddData?.completionPct ?? 0}%</p>
          <p className="text-xs text-muted-foreground mt-1">
            {ddData?.ready ?? 0} / {ddData?.total ?? 0} items ready
          </p>
        </Card>
      </div>

      {strategy && (
        <Card className="p-5 bg-primary/5 border-primary/20 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              AI Fundraising Strategy
            </p>
          </div>
          <p className="text-sm whitespace-pre-line">{strategy.strategy}</p>
        </Card>
      )}

      <Tabs defaultValue="captable" className="space-y-5">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full sm:w-auto sm:inline-flex">
          <TabsTrigger value="captable" className="gap-1.5"><PieChart className="w-4 h-4" />Cap Table</TabsTrigger>
          <TabsTrigger value="dilution" className="gap-1.5"><Calculator className="w-4 h-4" />Dilution Sim</TabsTrigger>
          <TabsTrigger value="rooms" className="gap-1.5"><FolderLock className="w-4 h-4" />Data Rooms</TabsTrigger>
          <TabsTrigger value="dd" className="gap-1.5"><ClipboardCheck className="w-4 h-4" />DD &amp; Pipeline</TabsTrigger>
        </TabsList>

        {/* TAB 1: CAP TABLE */}
        <TabsContent value="captable" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-lg">Dynamic Cap Table &amp; Convertibles</h2>
            {canWrite && (
              <div className="flex gap-2">
                <Dialog open={safeOpen} onOpenChange={setSafeOpen}>
                  <DialogTrigger asChild>
                    <Button size="sm" variant="outline" className="gap-1"><Plus className="w-3.5 h-3.5" />Add SAFE</Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader><DialogTitle>Add SAFE / Convertible Note</DialogTitle></DialogHeader>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!safeInvestor.trim()) return toast.error("Investor name required");
                        addSafe.mutate();
                      }}
                      className="space-y-4"
                    >
                      <div className="space-y-1.5"><Label>Investor Name</Label><Input value={safeInvestor} onChange={(e) => setSafeInvestor(e.target.value)} placeholder="YC / Angel Syndicate" /></div>
                      <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-1.5"><Label>Amount ($)</Label><Input type="number" value={safeAmount} onChange={(e) => setSafeAmount(e.target.value)} /></div>
                        <div className="space-y-1.5"><Label>Val Cap ($)</Label><Input type="number" value={safeCap} onChange={(e) => setSafeCap(e.target.value)} /></div>
                        <div className="space-y-1.5"><Label>Discount (%)</Label><Input type="number" value={safeDiscount} onChange={(e) => setSafeDiscount(e.target.value)} /></div>
                      </div>
                      <DialogFooter><Button type="submit" disabled={addSafe.isPending}>Save Instrument</Button></DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>

                <Dialog open={shOpen} onOpenChange={setShOpen}>
                  <DialogTrigger asChild>
                    <Button size="sm" className="gap-1"><Plus className="w-3.5 h-3.5" />Add Stakeholder</Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader><DialogTitle>Add Cap Table Stakeholder</DialogTitle></DialogHeader>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!shName.trim()) return toast.error("Name required");
                        addShareholder.mutate();
                      }}
                      className="space-y-4"
                    >
                      <div className="space-y-1.5"><Label>Name</Label><Input value={shName} onChange={(e) => setShName(e.target.value)} placeholder="Founder / Investor / Option Pool" /></div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label>Type</Label>
                          <Select value={shType} onValueChange={(v) => setShType(v as typeof shType)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="founder">Founder</SelectItem>
                              <SelectItem value="investor">Investor</SelectItem>
                              <SelectItem value="employee">Employee</SelectItem>
                              <SelectItem value="advisor">Advisor</SelectItem>
                              <SelectItem value="pool">Option Pool</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label>Share Class</Label>
                          <Select value={shClass} onValueChange={(v) => setShClass(v as typeof shClass)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="common">Common</SelectItem>
                              <SelectItem value="preferred_seed">Preferred Seed</SelectItem>
                              <SelectItem value="preferred_a">Preferred A</SelectItem>
                              <SelectItem value="options">Options</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="space-y-1.5"><Label>Shares</Label><Input type="number" value={shShares} onChange={(e) => setShShares(e.target.value)} /></div>
                      <DialogFooter><Button type="submit" disabled={addShareholder.isPending}>Add Stakeholder</Button></DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>
            )}
          </div>

          {(capTable?.shareholders.length ?? 0) === 0 ? (
            <EmptyState
              title="No cap table stakeholders yet"
              description="Add founders, investors, and option pool entries to compute live ownership percentages."
              actionLabel={canWrite ? "Add Stakeholder" : undefined}
              onAction={canWrite ? () => setShOpen(true) : undefined}
            />
          ) : (
            <Card className="p-5 space-y-2">
              {capTable?.shareholders.map((sh) => (
                <div key={sh.id} className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border/50">
                  <div>
                    <p className="text-sm font-medium">{sh.name}</p>
                    <p className="text-xs text-muted-foreground capitalize">
                      {sh.holderType} • {sh.shareClass.replace("_", " ")} • {sh.shares.toLocaleString()} shares
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant="secondary">{sh.ownershipPct}%</Badge>
                    {canWrite && (
                      <Button size="icon" variant="ghost" aria-label="Delete shareholder" onClick={() => deleteShareholder.mutate(sh.id)}>
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </Card>
          )}

          {(capTable?.convertibles.length ?? 0) > 0 && (
            <Card className="p-5 space-y-2">
              <h3 className="font-semibold text-sm">SAFEs &amp; Convertible Notes</h3>
              {capTable?.convertibles.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border/50">
                  <div>
                    <p className="text-sm font-medium">{c.investorName}</p>
                    <p className="text-xs text-muted-foreground">
                      {fmtUsd(c.principalAmount)} • Cap: {c.valuationCap ? fmtUsd(c.valuationCap) : "Uncapped"} • {c.discountPct}% discount
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="capitalize">{c.status}</Badge>
                    {canWrite && (
                      <Button size="icon" variant="ghost" aria-label="Delete convertible" onClick={() => deleteSafe.mutate(c.id)}>
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </Card>
          )}
        </TabsContent>

        {/* TAB 2: DILUTION SIMULATOR */}
        <TabsContent value="dilution" className="space-y-4">
          <Card className="p-5 space-y-4">
            <h2 className="font-semibold">Equity Dilution Simulator (SAFE + Priced Round)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div className="space-y-1"><Label className="text-xs">Round Label</Label><Input value={simName} onChange={(e) => setSimName(e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs">Pre-Money ($)</Label><Input type="number" value={simPreMoney} onChange={(e) => setSimPreMoney(e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs">New Raise ($)</Label><Input type="number" value={simRaise} onChange={(e) => setSimRaise(e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs">Option Pool Top-Up (%)</Label><Input type="number" value={simPool} onChange={(e) => setSimPool(e.target.value)} /></div>
              <Button disabled={!canWrite || runDilution.isPending} onClick={() => runDilution.mutate()}>
                {runDilution.isPending ? "Simulating..." : "Run Simulation"}
              </Button>
            </div>
          </Card>

          {latestSim && (
            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{latestSim.name}</h3>
                  <p className="text-xs text-muted-foreground">
                    Post-Money: {fmtUsd(latestSim.resultJson.postMoneyValuation)} • Share Price Est.: ${latestSim.resultJson.sharePriceEstimate}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Badge variant="outline">Existing Retained: {latestSim.resultJson.existingRetentionPct}%</Badge>
                  <Badge>New Investor: {latestSim.resultJson.newInvestorPct}%</Badge>
                </div>
              </div>
              <div className="space-y-2">
                {latestSim.resultJson.breakdown.map((row, idx) => (
                  <div key={idx} className="flex items-center justify-between text-sm p-2.5 rounded-lg bg-muted/30">
                    <span className="font-medium">{row.label}</span>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="text-muted-foreground">Pre: {row.prePct}%</span>
                      <span className="font-semibold text-foreground">Post: {row.postPct}%</span>
                      {row.dilutionPct > 0 && <span className="text-destructive">-{row.dilutionPct}%</span>}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </TabsContent>

        {/* TAB 3: SECURE DATA ROOMS */}
        <TabsContent value="rooms" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Secure Data Rooms</h2>
            {canWrite && (
              <Dialog open={drOpen} onOpenChange={setDrOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" className="gap-1"><Plus className="w-3.5 h-3.5" />Create Data Room</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>Create Investor Data Room</DialogTitle></DialogHeader>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!drName.trim()) return toast.error("Room name required");
                      createDataRoom.mutate();
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5"><Label>Room Name</Label><Input value={drName} onChange={(e) => setDrName(e.target.value)} placeholder="Series A Due Diligence Room" /></div>
                    <div className="space-y-1.5"><Label>Link Expiry (days)</Label><Input type="number" value={drExpiryDays} onChange={(e) => setDrExpiryDays(e.target.value)} /></div>
                    <DialogFooter><Button type="submit" disabled={createDataRoom.isPending}>Create Room</Button></DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            )}
          </div>

          {dataRooms.length === 0 ? (
            <EmptyState
              title="No data rooms created"
              description="Spin up a watermarked, expiring investor data room with tracked access logs."
              actionLabel={canWrite ? "Create Data Room" : undefined}
              onAction={canWrite ? () => setDrOpen(true) : undefined}
            />
          ) : (
            <div className="space-y-4">
              {dataRooms.map((room) => (
                <Card key={room.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold">{room.name}</h3>
                        {room.watermarkEnabled && <Badge variant="outline" className="text-[10px]">Watermarked</Badge>}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {room.folders.length} folders • {room.accessLogs.length} view(s) • Expires{" "}
                        {room.expiresAt ? new Date(room.expiresAt).toLocaleDateString() : "Never"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => copyShareUrl(room.shareToken)}>
                        <Copy className="w-3.5 h-3.5" />Copy Link
                      </Button>
                      {canWrite && (
                        <Button size="icon" variant="ghost" aria-label="Delete room" onClick={() => deleteDataRoom.mutate(room.id)}>
                          <Trash2 className="w-4 h-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {room.folders.map((f) => (
                      <Badge key={f.id} variant="secondary" className="text-xs font-normal">
                        {f.name} ({f.documentIds.length})
                      </Badge>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 4: DUE DILIGENCE & PIPELINE INTELLIGENCE */}
        <TabsContent value="dd" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="p-5 lg:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold">Due Diligence Checklist</h2>
                  <p className="text-xs text-muted-foreground">{ddData?.ready ?? 0} of {ddData?.total ?? 0} complete</p>
                </div>
                {canWrite && (
                  <div className="flex gap-2">
                    {(ddData?.total ?? 0) === 0 && (
                      <Button size="sm" variant="outline" onClick={() => seedDefaults.mutate()}>
                        Load 10-Item Checklist
                      </Button>
                    )}
                    <Dialog open={ddOpen} onOpenChange={setDdOpen}>
                      <DialogTrigger asChild><Button size="sm" className="gap-1"><Plus className="w-3.5 h-3.5" />Add Item</Button></DialogTrigger>
                      <DialogContent>
                        <DialogHeader><DialogTitle>Add Due Diligence Item</DialogTitle></DialogHeader>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!ddTitle.trim()) return toast.error("Title required");
                            addDdItem.mutate();
                          }}
                          className="space-y-4"
                        >
                          <div className="space-y-1.5">
                            <Label>Category</Label>
                            <Select value={ddCategory} onValueChange={(v) => setDdCategory(v as typeof ddCategory)}>
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Corporate">Corporate</SelectItem>
                                <SelectItem value="Financial">Financial</SelectItem>
                                <SelectItem value="Legal">Legal</SelectItem>
                                <SelectItem value="Product">Product</SelectItem>
                                <SelectItem value="IP">IP</SelectItem>
                                <SelectItem value="HR">HR</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1.5"><Label>Item Title</Label><Input value={ddTitle} onChange={(e) => setDdTitle(e.target.value)} /></div>
                          <DialogFooter><Button type="submit" disabled={addDdItem.isPending}>Add</Button></DialogFooter>
                        </form>
                      </DialogContent>
                    </Dialog>
                  </div>
                )}
              </div>

              <Progress value={ddData?.completionPct ?? 0} className="h-2" />

              <div className="space-y-2">
                {(ddData?.items ?? []).map((item) => (
                  <div key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border border-border/50">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className={`w-4 h-4 ${item.status === "ready" ? "text-success" : "text-muted-foreground"}`} />
                      <div>
                        <p className="text-sm font-medium">{item.title}</p>
                        <p className="text-xs text-muted-foreground">{item.category}</p>
                      </div>
                    </div>
                    {canWrite ? (
                      <Select value={item.status} onValueChange={(status) => updateDdStatus.mutate({ id: item.id, status })}>
                        <SelectTrigger className="w-36 h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pending">Pending</SelectItem>
                          <SelectItem value="in_progress">In Progress</SelectItem>
                          <SelectItem value="ready">Ready</SelectItem>
                          <SelectItem value="not_applicable">N/A</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <Badge variant="outline" className="capitalize">{item.status.replace("_", " ")}</Badge>
                    )}
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5 space-y-3">
              <h2 className="font-semibold flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" />
                Deal Pipeline Intelligence
              </h2>
              <div className="text-xs space-y-1 text-muted-foreground">
                <p>Conversion Rate: <strong className="text-foreground">{pipelineIntel?.conversionRatePct ?? 0}%</strong></p>
                <p>Funding Gap: <strong className="text-foreground">{fmtUsd(pipelineIntel?.fundingGap ?? 0)}</strong></p>
                <p>Market Avg Round: <strong className="text-foreground">{fmtUsd(pipelineIntel?.marketContext.avgRoundAmountUsd ?? 0)}</strong> ({pipelineIntel?.marketContext.sampleRounds ?? 0} sample rounds)</p>
              </div>
              <div className="space-y-1.5 border-t pt-3">
                {(pipelineIntel?.funnel ?? []).map((f) => (
                  <div key={f.stage} className="flex justify-between text-xs">
                    <span className="capitalize text-muted-foreground">{f.stage.replace("_", " ")}</span>
                    <span className="font-medium">{f.count} ({fmtUsd(f.amount)})</span>
                  </div>
                ))}
              </div>
              {(pipelineIntel?.staleRelationships.length ?? 0) > 0 && (
                <div className="border-t pt-3 space-y-1">
                  <p className="text-xs font-medium text-warning">Stale Follow-Ups (&gt;14 days)</p>
                  {pipelineIntel?.staleRelationships.map((s) => (
                    <p key={s.id} className="text-xs text-muted-foreground">
                      • {s.investorName} ({s.daysSinceContact}d)
                    </p>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
