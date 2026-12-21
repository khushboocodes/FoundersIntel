import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Compass,
  Download,
  FileStack,
  Plus,
  Sparkles,
  Target,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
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
import { useApp, type FundingRoundStage } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { EmptyState, ErrorState, PageLoader } from "./common/StateViews";
import { generateAndDownloadPDF } from "../utils/pdfGenerator";
import { toast } from "sonner";

interface PortfolioCompany {
  id: string;
  name: string;
  slug: string;
  stage: string;
  industry: string;
  role: string;
  teamSize: number;
  cashBalance: number;
  monthlyBurn: number;
  runwayMonths: number;
  okrCount: number;
  avgOkrProgress: number;
  openTasks: number;
  completedTasks: number;
  validationScore: number;
  activeDecisions: number;
  nextBoardMeeting: { id: string; title: string; meetingDate: string } | null;
  healthScore: number;
  healthStatus: "healthy" | "watch" | "critical";
}

interface PortfolioResponse {
  totalCompanies: number;
  totalCashBalance: number;
  avgHealthScore: number;
  companies: PortfolioCompany[];
}

interface HealthResponse {
  healthScore: number;
  healthStatus: "healthy" | "watch" | "critical";
  pillars: Array<{ key: string; label: string; score: number; weight: number }>;
  metrics: {
    cashBalance: number;
    monthlyBurn: number;
    runwayMonths: number;
    okrCount: number;
    avgOkrProgress: number;
    openTasks: number;
    completedTasks: number;
    validationScore: number;
    activeDecisions: number;
    highImpactDecisions: number;
  };
  signals: string[];
}

interface KeyResult {
  id: string;
  title: string;
  currentValue: number;
  targetValue: number;
  unit: string;
}

interface OkrCheckin {
  id: string;
  confidence: "high" | "medium" | "low";
  progressSnapshot: number;
  note: string;
  createdAt: string;
  author: { id: string; fullName: string } | null;
}

interface OkrRecord {
  id: string;
  title: string;
  description: string | null;
  period: string;
  department: string;
  progressPercent: number;
  status: string;
  keyResults: KeyResult[];
  checkins: OkrCheckin[];
}

interface BoardPackRecord {
  id: string;
  version: number;
  title: string;
  createdAt: string;
  generatedBy: { id: string; fullName: string } | null;
  snapshot: {
    generatedAt: string;
    teamMembers: number;
    financials: {
      periodMonth: string | null;
      revenue: number;
      cashBalance: number;
      burnRate: number;
      runwayMonths: number;
    };
    validationScore: number | null;
    okrs: Array<{ title: string; progressPercent: number; status: string }>;
    fundingRounds: Array<{ roundName: string; raisedAmount: number; targetAmount: number; status: string }>;
    recentDecisions: Array<{ title: string; finalChoice: string; impactLevel: string; status: string }>;
  };
}

interface BoardMeetingRecord {
  id: string;
  title: string;
  meetingDate: string;
  status: string;
  agenda: Array<{ topic: string; owner: string; durationMinutes: number }>;
  minutes: string | null;
  actionItems: Array<{ id: string; title: string; owner: string; dueDate?: string; done: boolean }>;
  packs: BoardPackRecord[];
}

interface DecisionLogRecord {
  id: string;
  title: string;
  context: string;
  optionsConsidered: string[];
  finalChoice: string;
  rationale: string | null;
  impactLevel: "high" | "medium" | "low";
  status: "active" | "validated" | "revisited" | "reversed";
  outcomeReview: string | null;
  reviewDueDate: string | null;
  createdAt: string;
  owner: { id: string; fullName: string; email: string } | null;
}

function statusBadgeVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "healthy" || status === "on_track" || status === "completed" || status === "validated") {
    return "default";
  }
  if (status === "critical" || status === "behind" || status === "reversed") {
    return "destructive";
  }
  if (status === "watch" || status === "at_risk" || status === "revisited") {
    return "secondary";
  }
  return "outline";
}

function formatMoneyCompact(val: number): string {
  if (Math.abs(val) >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

export function CommandCenter() {
  const { activeOrg, switchOrganization, completeOnboarding, hasPermission } = useApp();
  const queryClient = useQueryClient();

  const canWriteStartup = hasPermission("startup:write");
  const canWriteOrg = hasPermission("org:write");

  // Workspace creation state
  const [wsOpen, setWsOpen] = useState(false);
  const [wsName, setWsName] = useState("");
  const [wsIndustry, setWsIndustry] = useState("SaaS / B2B Software");
  const [wsStage, setWsStage] = useState<FundingRoundStage>("seed");
  const [wsCash, setWsCash] = useState("500000");
  const [wsBurn, setWsBurn] = useState("45000");

  // OKR dialog state
  const [okrOpen, setOkrOpen] = useState(false);
  const [okrTitle, setOkrTitle] = useState("");
  const [okrDesc, setOkrDesc] = useState("");
  const [okrPeriod, setOkrPeriod] = useState("2026-Q4");
  const [okrDept, setOkrDept] = useState<"Company" | "Product" | "Engineering" | "Growth" | "Finance">("Company");
  const [okrKrTitle, setOkrKrTitle] = useState("");
  const [okrKrTarget, setOkrKrTarget] = useState("100");
  const [okrKrUnit, setOkrKrUnit] = useState("%");

  // Check-in dialog state
  const [checkinOkrId, setCheckinOkrId] = useState<string | null>(null);
  const [checkinConfidence, setCheckinConfidence] = useState<"high" | "medium" | "low">("high");
  const [checkinNote, setCheckinNote] = useState("");

  // Add KR dialog state
  const [addKrOkrId, setAddKrOkrId] = useState<string | null>(null);
  const [newKrTitle, setNewKrTitle] = useState("");
  const [newKrCurrent, setNewKrCurrent] = useState("0");
  const [newKrTarget, setNewKrTarget] = useState("100");
  const [newKrUnit, setNewKrUnit] = useState("%");

  // Board Meeting dialog state
  const [boardOpen, setBoardOpen] = useState(false);
  const [boardTitle, setBoardTitle] = useState("");
  const [boardDate, setBoardDate] = useState(() => new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10));
  const [boardTopics, setBoardTopics] = useState("Financials & Runway\nOKR Progress Review\nProduct Roadmap\nHiring & Fundraising");
  const [minutesDrafts, setMinutesDrafts] = useState<Record<string, string>>({});

  // Decision Log dialog state
  const [decisionOpen, setDecisionOpen] = useState(false);
  const [decTitle, setDecTitle] = useState("");
  const [decContext, setDecContext] = useState("");
  const [decOptions, setDecOptions] = useState("");
  const [decChoice, setDecChoice] = useState("");
  const [decRationale, setDecRationale] = useState("");
  const [decImpact, setDecImpact] = useState<"high" | "medium" | "low">("high");
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, string>>({});

  const {
    data: portfolio,
    isLoading: portfolioLoading,
    error: portfolioError,
    refetch: refetchPortfolio,
  } = useQuery({
    queryKey: ["strategy", "portfolio"],
    queryFn: () => apiRequest<PortfolioResponse>("/api/v2/strategy/portfolio"),
  });

  const { data: health } = useQuery({
    queryKey: ["strategy", "health", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<HealthResponse>("/api/v2/strategy/health"),
  });

  const { data: okrs = [] } = useQuery({
    queryKey: ["strategy", "okrs", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<OkrRecord[]>("/api/v2/strategy/okrs"),
  });

  const { data: meetings = [] } = useQuery({
    queryKey: ["strategy", "board-meetings", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<BoardMeetingRecord[]>("/api/v2/strategy/board-meetings"),
  });

  const { data: decisions = [] } = useQuery({
    queryKey: ["strategy", "decision-logs", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<DecisionLogRecord[]>("/api/v2/strategy/decision-logs"),
  });

  const invalidateStrategy = () => {
    void queryClient.invalidateQueries({ queryKey: ["strategy"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const createWorkspace = useMutation({
    mutationFn: () =>
      completeOnboarding({
        name: wsName.trim(),
        industry: wsIndustry.trim() || "SaaS / B2B Software",
        stage: wsStage,
        teamSize: 1,
        cashBalance: Number(wsCash) || 0,
        monthlyBurn: Number(wsBurn) || 0,
      }),
    onSuccess: () => {
      setWsOpen(false);
      setWsName("");
      invalidateStrategy();
      toast.success("New startup workspace created & activated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const createOkr = useMutation({
    mutationFn: () =>
      apiRequest("/api/v2/strategy/okrs", {
        method: "POST",
        body: {
          title: okrTitle.trim(),
          description: okrDesc.trim() || undefined,
          period: okrPeriod.trim() || "2026-Q4",
          department: okrDept,
          keyResults: okrKrTitle.trim()
            ? [
                {
                  title: okrKrTitle.trim(),
                  currentValue: 0,
                  targetValue: Number(okrKrTarget) || 100,
                  unit: okrKrUnit,
                },
              ]
            : [],
        },
      }),
    onSuccess: () => {
      invalidateStrategy();
      setOkrOpen(false);
      setOkrTitle("");
      setOkrDesc("");
      setOkrKrTitle("");
      toast.success("OKR created");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const deleteOkr = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v2/strategy/okrs/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidateStrategy();
      toast.success("OKR deleted");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const addKr = useMutation({
    mutationFn: () =>
      apiRequest(`/api/v2/strategy/okrs/${addKrOkrId}/key-results`, {
        method: "POST",
        body: {
          title: newKrTitle.trim(),
          currentValue: Number(newKrCurrent) || 0,
          targetValue: Number(newKrTarget) || 100,
          unit: newKrUnit,
        },
      }),
    onSuccess: () => {
      invalidateStrategy();
      setAddKrOkrId(null);
      setNewKrTitle("");
      setNewKrCurrent("0");
      toast.success("Key result added");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const updateKrProgress = useMutation({
    mutationFn: ({ krId, currentValue }: { krId: string; currentValue: number }) =>
      apiRequest(`/api/v2/strategy/key-results/${krId}`, {
        method: "PATCH",
        body: { currentValue },
      }),
    onSuccess: () => {
      invalidateStrategy();
      toast.success("Key result updated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const submitCheckin = useMutation({
    mutationFn: () =>
      apiRequest(`/api/v2/strategy/okrs/${checkinOkrId}/checkins`, {
        method: "POST",
        body: { confidence: checkinConfidence, note: checkinNote.trim() },
      }),
    onSuccess: () => {
      invalidateStrategy();
      setCheckinOkrId(null);
      setCheckinNote("");
      toast.success("Weekly OKR check-in recorded");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const createMeeting = useMutation({
    mutationFn: () => {
      const topics = boardTopics
        .split("\n")
        .map((t) => t.trim())
        .filter(Boolean);
      return apiRequest("/api/v2/strategy/board-meetings", {
        method: "POST",
        body: {
          title: boardTitle.trim(),
          meetingDate: boardDate,
          agenda: topics.map((topic) => ({ topic, owner: "Founder", durationMinutes: 15 })),
          actionItems: [],
        },
      });
    },
    onSuccess: () => {
      invalidateStrategy();
      setBoardOpen(false);
      setBoardTitle("");
      toast.success("Board meeting scheduled");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const updateMeeting = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiRequest(`/api/v2/strategy/board-meetings/${id}`, {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: () => {
      invalidateStrategy();
      toast.success("Board meeting updated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const generatePack = useMutation({
    mutationFn: (id: string) =>
      apiRequest<BoardPackRecord>(`/api/v2/strategy/board-meetings/${id}/generate-pack`, {
        method: "POST",
      }),
    onSuccess: (pack) => {
      invalidateStrategy();
      toast.success(`${pack.title} generated from live workspace data`);
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const createDecision = useMutation({
    mutationFn: () =>
      apiRequest("/api/v2/strategy/decision-logs", {
        method: "POST",
        body: {
          title: decTitle.trim(),
          context: decContext.trim(),
          optionsConsidered: decOptions
            .split("\n")
            .map((o) => o.trim())
            .filter(Boolean),
          finalChoice: decChoice.trim(),
          rationale: decRationale.trim() || undefined,
          impactLevel: decImpact,
        },
      }),
    onSuccess: () => {
      invalidateStrategy();
      setDecisionOpen(false);
      setDecTitle("");
      setDecContext("");
      setDecOptions("");
      setDecChoice("");
      setDecRationale("");
      toast.success("Strategic decision logged");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const updateDecision = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiRequest(`/api/v2/strategy/decision-logs/${id}`, {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: () => {
      invalidateStrategy();
      toast.success("Decision log updated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const exportBoardPack = (pack: BoardPackRecord) => {
    const { financials, okrs: packOkrs, fundingRounds, recentDecisions } = pack.snapshot;
    generateAndDownloadPDF(
      {
        title: pack.title,
        subtitle: `${activeOrg.name} • Generated ${new Date(pack.createdAt).toLocaleString()}`,
        date: new Date(pack.createdAt).toLocaleDateString(),
        sections: [
          {
            heading: "Financial Summary",
            content: `Cash Balance: ${formatMoneyCompact(financials.cashBalance)} | Monthly Burn: ${formatMoneyCompact(financials.burnRate)} | Revenue: ${formatMoneyCompact(financials.revenue)} | Runway: ${financials.runwayMonths} months`,
          },
          {
            heading: "OKR Progress",
            content:
              packOkrs.length > 0
                ? packOkrs.map((o) => `• ${o.title}: ${o.progressPercent}% (${o.status})`).join("\n")
                : "No OKRs recorded yet.",
          },
          {
            heading: "Funding Rounds",
            content:
              fundingRounds.length > 0
                ? fundingRounds
                    .map(
                      (r) =>
                        `• ${r.roundName}: Raised ${formatMoneyCompact(r.raisedAmount)} / ${formatMoneyCompact(r.targetAmount)} (${r.status})`,
                    )
                    .join("\n")
                : "No funding rounds recorded.",
          },
          {
            heading: "Recent Strategic Decisions",
            content:
              recentDecisions.length > 0
                ? recentDecisions
                    .map((d) => `• [${d.impactLevel.toUpperCase()}] ${d.title} → ${d.finalChoice}`)
                    .join("\n")
                : "No strategic decisions logged.",
          },
        ],
      },
      `${activeOrg.slug}-board-pack-v${pack.version}.html`,
    );
    toast.success("Board pack exported");
  };

  if (portfolioLoading) return <PageLoader />;
  if (portfolioError) {
    return (
      <div className="p-4 md:p-8 max-w-[1600px] mx-auto">
        <ErrorState description={(portfolioError as Error).message} onRetry={() => void refetchPortfolio()} />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <Compass className="w-3 h-3 text-primary" />
              Founder Intelligence
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">Founder Command Center</h1>
          <p className="text-sm text-muted-foreground">
            Multi-company portfolio health, company OKRs, board governance, and strategic decision logs.
          </p>
        </div>

        <Dialog open={wsOpen} onOpenChange={setWsOpen}>
          <DialogTrigger asChild>
            <Button variant="outline" className="gap-2 self-start">
              <Plus className="w-4 h-4" />
              New Workspace
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Startup Workspace</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (wsName.trim().length < 2) return toast.error("Workspace name is required");
                createWorkspace.mutate();
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label>Startup Name</Label>
                <Input value={wsName} onChange={(e) => setWsName(e.target.value)} placeholder="Acme AI Labs" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Industry</Label>
                  <Input value={wsIndustry} onChange={(e) => setWsIndustry(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Stage</Label>
                  <Select value={wsStage} onValueChange={(v) => setWsStage(v as FundingRoundStage)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pre-seed">Pre-seed</SelectItem>
                      <SelectItem value="seed">Seed</SelectItem>
                      <SelectItem value="series-a">Series A</SelectItem>
                      <SelectItem value="growth">Growth</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Initial Cash ($)</Label>
                  <Input type="number" value={wsCash} onChange={(e) => setWsCash(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Monthly Burn ($)</Label>
                  <Input type="number" value={wsBurn} onChange={(e) => setWsBurn(e.target.value)} />
                </div>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={createWorkspace.isPending}>
                  {createWorkspace.isPending ? "Creating..." : "Create & Switch"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Active Workspaces</p>
          <p className="text-2xl font-semibold">{portfolio?.totalCompanies ?? 0}</p>
          <p className="text-xs text-muted-foreground mt-1">
            Total Cash: {formatMoneyCompact(portfolio?.totalCashBalance ?? 0)}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Company Health Score</p>
          <div className="flex items-center gap-2">
            <p className="text-2xl font-semibold">{health?.healthScore ?? 0}/100</p>
            {health && (
              <Badge variant={statusBadgeVariant(health.healthStatus)} className="capitalize">
                {health.healthStatus}
              </Badge>
            )}
          </div>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Average OKR Progress</p>
          <p className="text-2xl font-semibold">{health?.metrics.avgOkrProgress ?? 0}%</p>
          <p className="text-xs text-muted-foreground mt-1">{okrs.length} tracked objective(s)</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Governance Snapshot</p>
          <p className="text-2xl font-semibold">{decisions.length}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {meetings.length} board meeting(s) • {health?.metrics.highImpactDecisions ?? 0} high-impact
          </p>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="overview" className="space-y-5">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full sm:w-auto sm:inline-flex">
          <TabsTrigger value="overview" className="gap-1.5">
            <Activity className="w-4 h-4" />
            Health &amp; Portfolio
          </TabsTrigger>
          <TabsTrigger value="okrs" className="gap-1.5">
            <Target className="w-4 h-4" />
            OKRs ({okrs.length})
          </TabsTrigger>
          <TabsTrigger value="boards" className="gap-1.5">
            <CalendarDays className="w-4 h-4" />
            Boards ({meetings.length})
          </TabsTrigger>
          <TabsTrigger value="decisions" className="gap-1.5">
            <ClipboardList className="w-4 h-4" />
            Decisions ({decisions.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: PORTFOLIO & HEALTH */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="p-6 lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  Company Health Monitor — {activeOrg.name}
                </h2>
                {health && (
                  <Badge variant={statusBadgeVariant(health.healthStatus)} className="capitalize">
                    {health.healthStatus}
                  </Badge>
                )}
              </div>

              <div className="space-y-3">
                {(health?.pillars ?? []).map((p) => (
                  <div key={p.key} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">
                        {p.label}{" "}
                        <span className="text-xs text-muted-foreground font-normal">
                          ({Math.round(p.weight * 100)}% weight)
                        </span>
                      </span>
                      <span className="font-semibold">{p.score}/100</span>
                    </div>
                    <Progress value={p.score} className="h-2" />
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-6 space-y-3">
              <h2 className="font-semibold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" />
                Live Executive Signals
              </h2>
              {health?.signals && health.signals.length > 0 ? (
                <ul className="space-y-2.5 text-sm">
                  {health.signals.map((sig, i) => (
                    <li key={i} className="flex items-start gap-2 p-2.5 rounded-lg bg-warning/10 border border-warning/20">
                      <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                      <span className="text-muted-foreground">{sig}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-success/10 border border-success/20 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
                  <span>All core operational, financial, and governance signals look healthy.</span>
                </div>
              )}
            </Card>
          </div>

          <Card className="p-6 space-y-4">
            <h2 className="font-semibold flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary" />
              Multi-Company Founder Portfolio
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {(portfolio?.companies ?? []).map((c) => {
                const isActive = c.id === activeOrg.id;
                return (
                  <div
                    key={c.id}
                    className={`p-4 rounded-xl border space-y-3 ${
                      isActive ? "border-primary bg-primary/5" : "border-border/60 bg-card"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm">{c.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {c.stage.toUpperCase()} • {c.industry}
                        </p>
                      </div>
                      <Badge variant={statusBadgeVariant(c.healthStatus)} className="capitalize">
                        {c.healthScore}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <p className="text-muted-foreground">Cash</p>
                        <p className="font-semibold">{formatMoneyCompact(c.cashBalance)}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Runway</p>
                        <p className="font-semibold">{c.runwayMonths} mo</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">OKR Avg</p>
                        <p className="font-semibold">{c.avgOkrProgress}%</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-muted-foreground capitalize">
                        Role: {c.role} • {c.openTasks} open tasks
                      </span>
                      <Button
                        size="sm"
                        variant={isActive ? "secondary" : "outline"}
                        className="h-7 text-xs"
                        disabled={isActive}
                        onClick={() => switchOrganization(c.id)}
                      >
                        {isActive ? "Active" : "Switch"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </TabsContent>

        {/* TAB 2: OKRs */}
        <TabsContent value="okrs" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Company &amp; Department OKRs</h2>
            {canWriteStartup && (
              <Dialog open={okrOpen} onOpenChange={setOkrOpen}>
                <DialogTrigger asChild>
                  <Button className="gap-2" size="sm">
                    <Plus className="w-4 h-4" />
                    New OKR
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Create Objective &amp; Initial Key Result</DialogTitle>
                  </DialogHeader>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (okrTitle.trim().length < 3) return toast.error("Objective title is required");
                      createOkr.mutate();
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5">
                      <Label>Objective Title</Label>
                      <Input
                        value={okrTitle}
                        onChange={(e) => setOkrTitle(e.target.value)}
                        placeholder="Reach Series A product-market fit metrics"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Description</Label>
                      <Textarea
                        rows={2}
                        value={okrDesc}
                        onChange={(e) => setOkrDesc(e.target.value)}
                        placeholder="Why this objective matters this quarter..."
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>Period</Label>
                        <Input value={okrPeriod} onChange={(e) => setOkrPeriod(e.target.value)} placeholder="2026-Q4" />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Department</Label>
                        <Select
                          value={okrDept}
                          onValueChange={(v) => setOkrDept(v as typeof okrDept)}
                        >
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Company">Company</SelectItem>
                            <SelectItem value="Product">Product</SelectItem>
                            <SelectItem value="Engineering">Engineering</SelectItem>
                            <SelectItem value="Growth">Growth</SelectItem>
                            <SelectItem value="Finance">Finance</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="border-t pt-3 space-y-3">
                      <p className="text-xs font-medium text-muted-foreground">Optional First Key Result</p>
                      <Input
                        value={okrKrTitle}
                        onChange={(e) => setOkrKrTitle(e.target.value)}
                        placeholder="Grow MRR to $100K"
                      />
                      <div className="grid grid-cols-2 gap-3">
                        <Input
                          type="number"
                          value={okrKrTarget}
                          onChange={(e) => setOkrKrTarget(e.target.value)}
                          placeholder="Target value"
                        />
                        <Input
                          value={okrKrUnit}
                          onChange={(e) => setOkrKrUnit(e.target.value)}
                          placeholder="Unit (%, USD, count)"
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button type="submit" disabled={createOkr.isPending}>
                        Create OKR
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            )}
          </div>

          {okrs.length === 0 ? (
            <EmptyState
              title="No OKRs defined yet"
              description="Add quarterly company objectives and measurable key results to track execution."
              actionLabel={canWriteStartup ? "Create First OKR" : undefined}
              onAction={canWriteStartup ? () => setOkrOpen(true) : undefined}
            />
          ) : (
            <div className="space-y-4">
              {okrs.map((okr) => (
                <Card key={okr.id} className="p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{okr.title}</h3>
                        <Badge variant="outline" className="text-xs">{okr.period}</Badge>
                        <Badge variant="secondary" className="text-xs">{okr.department}</Badge>
                        <Badge variant={statusBadgeVariant(okr.status)} className="capitalize text-xs">
                          {okr.status.replace("_", " ")}
                        </Badge>
                      </div>
                      {okr.description && <p className="text-sm text-muted-foreground">{okr.description}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-semibold">{okr.progressPercent}%</span>
                      {canWriteStartup && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setAddKrOkrId(okr.id)}>
                            + KR
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setCheckinOkrId(okr.id)}>
                            Check-in
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Delete OKR"
                            onClick={() => deleteOkr.mutate(okr.id)}
                          >
                            <Trash2 className="w-4 h-4 text-destructive" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  <Progress value={okr.progressPercent} className="h-2" />

                  {okr.keyResults.length > 0 && (
                    <div className="space-y-2">
                      {okr.keyResults.map((kr) => {
                        const pct = kr.targetValue > 0 ? Math.min(100, Math.round((kr.currentValue / kr.targetValue) * 100)) : 0;
                        return (
                          <div
                            key={kr.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border border-border/50"
                          >
                            <div className="space-y-1 flex-1 min-w-0">
                              <p className="text-sm font-medium">{kr.title}</p>
                              <Progress value={pct} className="h-1.5" />
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs text-muted-foreground">
                                {kr.currentValue} / {kr.targetValue} {kr.unit} ({pct}%)
                              </span>
                              {canWriteStartup && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  className="h-7 text-xs"
                                  onClick={() => {
                                    const step = kr.targetValue >= 10 ? Math.round(kr.targetValue * 0.1) : 1;
                                    updateKrProgress.mutate({
                                      krId: kr.id,
                                      currentValue: Math.min(kr.targetValue, kr.currentValue + step),
                                    });
                                  }}
                                >
                                  +10%
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {okr.checkins.length > 0 && (
                    <div className="border-t pt-3 space-y-1.5">
                      <p className="text-xs font-medium text-muted-foreground">Latest Check-ins</p>
                      {okr.checkins.slice(0, 2).map((ci) => (
                        <div key={ci.id} className="text-xs flex items-center justify-between gap-2 text-muted-foreground">
                          <span className="truncate">
                            <strong className="text-foreground capitalize">[{ci.confidence}]</strong> {ci.note}
                          </span>
                          <span className="shrink-0">{new Date(ci.createdAt).toLocaleDateString()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 3: BOARD MEETINGS */}
        <TabsContent value="boards" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Board Meetings &amp; Auto-Generated Board Packs</h2>
            {canWriteOrg && (
              <Dialog open={boardOpen} onOpenChange={setBoardOpen}>
                <DialogTrigger asChild>
                  <Button className="gap-2" size="sm">
                    <Plus className="w-4 h-4" />
                    Schedule Meeting
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Schedule Board Meeting</DialogTitle>
                  </DialogHeader>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (boardTitle.trim().length < 3) return toast.error("Meeting title is required");
                      createMeeting.mutate();
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5">
                      <Label>Title</Label>
                      <Input
                        value={boardTitle}
                        onChange={(e) => setBoardTitle(e.target.value)}
                        placeholder="Q4 2026 Board Meeting"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Meeting Date</Label>
                      <Input type="date" value={boardDate} onChange={(e) => setBoardDate(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Agenda Topics (one per line)</Label>
                      <Textarea rows={4} value={boardTopics} onChange={(e) => setBoardTopics(e.target.value)} />
                    </div>
                    <DialogFooter>
                      <Button type="submit" disabled={createMeeting.isPending}>
                        Create Meeting
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            )}
          </div>

          {meetings.length === 0 ? (
            <EmptyState
              title="No board meetings scheduled"
              description="Schedule quarterly board meetings and generate live versioned board packs in one click."
              actionLabel={canWriteOrg ? "Schedule Board Meeting" : undefined}
              onAction={canWriteOrg ? () => setBoardOpen(true) : undefined}
            />
          ) : (
            <div className="space-y-4">
              {meetings.map((m) => (
                <Card key={m.id} className="p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold">{m.title}</h3>
                        <Badge variant={statusBadgeVariant(m.status)} className="capitalize">
                          {m.status.replace("_", " ")}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {new Date(m.meetingDate).toLocaleDateString()} • {m.agenda.length} agenda item(s) •{" "}
                        {m.packs.length} pack version(s)
                      </p>
                    </div>
                    {canWriteOrg && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          onClick={() => generatePack.mutate(m.id)}
                          disabled={generatePack.isPending}
                          className="gap-1.5"
                        >
                          <FileStack className="w-3.5 h-3.5" />
                          Generate Board Pack
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            updateMeeting.mutate({
                              id: m.id,
                              payload: { status: m.status === "completed" ? "scheduled" : "completed" },
                            })
                          }
                        >
                          {m.status === "completed" ? "Reopen" : "Mark Complete"}
                        </Button>
                      </div>
                    )}
                  </div>

                  {m.agenda.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {m.agenda.map((a, idx) => (
                        <div key={idx} className="text-xs p-2.5 rounded-lg bg-muted/40 flex justify-between gap-2">
                          <span className="font-medium">{a.topic}</span>
                          <span className="text-muted-foreground shrink-0">{a.durationMinutes} min</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {canWriteOrg && (
                    <div className="space-y-2 border-t pt-3">
                      <Label className="text-xs">Meeting Minutes</Label>
                      <Textarea
                        rows={2}
                        placeholder="Record key discussions, votes, and follow-ups..."
                        value={minutesDrafts[m.id] ?? m.minutes ?? ""}
                        onChange={(e) => setMinutesDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          updateMeeting.mutate({
                            id: m.id,
                            payload: { minutes: minutesDrafts[m.id] ?? m.minutes ?? "" },
                          })
                        }
                      >
                        Save Minutes
                      </Button>
                    </div>
                  )}

                  {m.packs.length > 0 && (
                    <div className="border-t pt-3 space-y-2">
                      <p className="text-xs font-medium text-muted-foreground">Generated Board Packs</p>
                      <div className="space-y-2">
                        {m.packs.map((pack) => (
                          <div
                            key={pack.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border border-border/60 bg-primary/5"
                          >
                            <div>
                              <p className="text-sm font-medium">{pack.title}</p>
                              <p className="text-xs text-muted-foreground">
                                Cash: {formatMoneyCompact(pack.snapshot.financials.cashBalance)} • Runway:{" "}
                                {pack.snapshot.financials.runwayMonths} mo • {pack.snapshot.okrs.length} OKRs
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              className="gap-1.5"
                              onClick={() => exportBoardPack(pack)}
                            >
                              <Download className="w-3.5 h-3.5" />
                              Export
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 4: DECISION LOGS */}
        <TabsContent value="decisions" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Strategic Decision Logs</h2>
            {canWriteOrg && (
              <Dialog open={decisionOpen} onOpenChange={setDecisionOpen}>
                <DialogTrigger asChild>
                  <Button className="gap-2" size="sm">
                    <Plus className="w-4 h-4" />
                    Log Decision
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Record Strategic Decision</DialogTitle>
                  </DialogHeader>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (decTitle.trim().length < 3 || !decContext.trim() || !decChoice.trim()) {
                        return toast.error("Title, context, and final choice are required");
                      }
                      createDecision.mutate();
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5">
                      <Label>Decision Title</Label>
                      <Input
                        value={decTitle}
                        onChange={(e) => setDecTitle(e.target.value)}
                        placeholder="Shift GTM to mid-market annual contracts"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Context / Problem</Label>
                      <Textarea
                        rows={2}
                        value={decContext}
                        onChange={(e) => setDecContext(e.target.value)}
                        placeholder="Why are we making this decision now?"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Options Considered (one per line)</Label>
                      <Textarea
                        rows={3}
                        value={decOptions}
                        onChange={(e) => setDecOptions(e.target.value)}
                        placeholder={"Keep SMB self-serve\nMove upmarket to mid-market\nHybrid pricing"}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>Final Choice</Label>
                        <Input value={decChoice} onChange={(e) => setDecChoice(e.target.value)} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Impact Level</Label>
                        <Select value={decImpact} onValueChange={(v) => setDecImpact(v as typeof decImpact)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="high">High</SelectItem>
                            <SelectItem value="medium">Medium</SelectItem>
                            <SelectItem value="low">Low</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Rationale (optional)</Label>
                      <Textarea rows={2} value={decRationale} onChange={(e) => setDecRationale(e.target.value)} />
                    </div>
                    <DialogFooter>
                      <Button type="submit" disabled={createDecision.isPending}>
                        Save Decision
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            )}
          </div>

          {decisions.length === 0 ? (
            <EmptyState
              title="No strategic decisions logged"
              description="Capture high-impact product, pricing, hiring, and fundraising decisions with outcome reviews."
              actionLabel={canWriteOrg ? "Log First Decision" : undefined}
              onAction={canWriteOrg ? () => setDecisionOpen(true) : undefined}
            />
          ) : (
            <div className="space-y-4">
              {decisions.map((d) => (
                <Card key={d.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{d.title}</h3>
                        <Badge variant={statusBadgeVariant(d.status)} className="capitalize text-xs">
                          {d.status}
                        </Badge>
                        <Badge variant="outline" className="uppercase text-[10px]">
                          {d.impactLevel} impact
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Logged {new Date(d.createdAt).toLocaleDateString()}
                        {d.owner ? ` by ${d.owner.fullName}` : ""}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground">{d.context}</p>
                  <div className="p-3 rounded-lg bg-muted/40 text-sm">
                    <span className="font-medium">Final Choice:</span> {d.finalChoice}
                    {d.rationale && <p className="text-xs text-muted-foreground mt-1">{d.rationale}</p>}
                  </div>
                  {d.optionsConsidered.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {d.optionsConsidered.map((opt, idx) => (
                        <Badge key={idx} variant="secondary" className="text-xs font-normal">
                          Option: {opt}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {canWriteOrg && (
                    <div className="border-t pt-3 space-y-2">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <Input
                          placeholder="Add outcome review..."
                          value={reviewDrafts[d.id] ?? d.outcomeReview ?? ""}
                          onChange={(e) => setReviewDrafts((prev) => ({ ...prev, [d.id]: e.target.value }))}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            updateDecision.mutate({
                              id: d.id,
                              payload: {
                                outcomeReview: reviewDrafts[d.id] ?? d.outcomeReview ?? "",
                                status: "validated",
                              },
                            })
                          }
                        >
                          Mark Validated
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Dialog: Add Key Result */}
      <Dialog open={!!addKrOkrId} onOpenChange={(open) => !open && setAddKrOkrId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Key Result</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newKrTitle.trim()) return toast.error("Key result title required");
              addKr.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>Key Result Title</Label>
              <Input value={newKrTitle} onChange={(e) => setNewKrTitle(e.target.value)} placeholder="Close 15 enterprise pilots" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Current</Label>
                <Input type="number" value={newKrCurrent} onChange={(e) => setNewKrCurrent(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Target</Label>
                <Input type="number" value={newKrTarget} onChange={(e) => setNewKrTarget(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Unit</Label>
                <Input value={newKrUnit} onChange={(e) => setNewKrUnit(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={addKr.isPending}>Add Key Result</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: OKR Check-in */}
      <Dialog open={!!checkinOkrId} onOpenChange={(open) => !open && setCheckinOkrId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Weekly OKR Check-in</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!checkinNote.trim()) return toast.error("Check-in note required");
              submitCheckin.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>Confidence</Label>
              <Select value={checkinConfidence} onValueChange={(v) => setCheckinConfidence(v as typeof checkinConfidence)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="high">High — On Track</SelectItem>
                  <SelectItem value="medium">Medium — Needs Attention</SelectItem>
                  <SelectItem value="low">Low — At Risk</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Progress Note</Label>
              <Textarea
                rows={3}
                value={checkinNote}
                onChange={(e) => setCheckinNote(e.target.value)}
                placeholder="What moved this week and what is blocking progress?"
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={submitCheckin.isPending}>Save Check-in</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
