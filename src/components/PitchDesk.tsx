import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TrendingUp, Share2, Plus, Download, Upload, Copy, Trash2 } from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { EmptyState, ErrorState, PageLoader } from "./common/StateViews";
import { generateAndDownloadPDF } from "../utils/pdfGenerator";
import { toast } from "sonner";

interface PitchRecord {
  id: string;
  title: string;
  status: string;
  shareToken: string | null;
  isPublic: boolean;
  updatedAt: string;
  versions: Array<{
    id: string;
    versionNumber: number;
    slidesJson: Array<{ title: string; summary: string }>;
    valuationProjection: Array<{ month: string; actual?: number; projected?: number }>;
  }>;
}

export function PitchDesk() {
  const { activeOrg } = useApp();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [problem, setProblem] = useState("");
  const [solution, setSolution] = useState("");

  const { data: pitches = [], isLoading, error, refetch } = useQuery({
    queryKey: ["pitches", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<PitchRecord[]>("/api/v1/pitches"),
  });

  const createPitch = useMutation({
    mutationFn: () =>
      apiRequest("/api/v1/pitches", {
        method: "POST",
        body: {
          title: title.trim(),
          slidesJson: [
            { title: "Problem", summary: problem.trim() },
            { title: "Solution", summary: solution.trim() },
          ],
          valuationProjection: [
            { month: "Now", actual: 12.0 },
            { month: "+6m", projected: 22.0 },
            { month: "+12m", projected: 35.0 },
          ],
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["pitches"] });
      setCreateOpen(false);
      setTitle("");
      setProblem("");
      setSolution("");
      toast.success("Pitch deck created & saved");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const toggleShare = useMutation({
    mutationFn: ({ id, revoke }: { id: string; revoke: boolean }) =>
      apiRequest<{ shareToken: string | null; isPublic: boolean }>(`/api/v1/pitches/${id}/share-link`, {
        method: "POST",
        body: { revoke },
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["pitches"] });
      if (res.shareToken) {
        const shareUrl = `${window.location.origin}/investor/${res.shareToken}`;
        void navigator.clipboard?.writeText(shareUrl);
        toast.success(`Share link generated & copied: ${shareUrl}`);
      } else {
        toast.info("Investor share link revoked");
      }
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const deletePitch = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v1/pitches/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["pitches"] });
      toast.success("Pitch archived");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const handleUploadDeck = async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("category", "pitch_deck");
    try {
      await apiRequest("/api/v1/files/upload", { method: "POST", body: formData });
      toast.success(`Uploaded "${file.name}" to workspace documents`);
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

  const activePitch = pitches[0];
  const latestVersion = activePitch?.versions[0];
  const valuationData =
    latestVersion?.valuationProjection?.length
      ? latestVersion.valuationProjection
      : [
          { month: "Jul 26", actual: 7.2 },
          { month: "Dec 26", actual: 12.0 },
          { month: "Jun 27", projected: 24.0 },
          { month: "Dec 27", projected: 35.0 },
        ];

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <TrendingUp className="w-3 h-3 text-primary" />
              Investor Intelligence
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">Pitch Desk</h1>
          <p className="text-sm text-muted-foreground">
            Create versioned pitch decks, attach PDFs, and share live investor links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer">
            <input
              type="file"
              accept=".pdf,.pptx,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadDeck(file);
              }}
            />
            <span className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium border rounded-md hover:bg-muted transition-colors">
              <Upload className="w-4 h-4" />
              Upload Deck PDF
            </span>
          </label>

          {activePitch && (
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => {
                generateAndDownloadPDF(
                  {
                    title: activePitch.title,
                    subtitle: `${activeOrg.name} — Version v${latestVersion?.versionNumber ?? 1}`,
                    date: new Date().toLocaleDateString(),
                    sections: (latestVersion?.slidesJson ?? []).map((s) => ({
                      heading: s.title,
                      content: s.summary,
                    })),
                  },
                  `${activeOrg.slug}-pitch-deck.html`,
                );
                toast.success("Pitch deck exported");
              }}
            >
              <Download className="w-4 h-4" />
              Export
            </Button>
          )}

          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="w-4 h-4" />
                New Pitch Deck
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Pitch Deck</DialogTitle>
              </DialogHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!title.trim()) return toast.error("Title required");
                  createPitch.mutate();
                }}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label>Deck Title</Label>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Series A Master Deck" />
                </div>
                <div className="space-y-1.5">
                  <Label>Problem Slide Summary</Label>
                  <Textarea rows={2} value={problem} onChange={(e) => setProblem(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Solution Slide Summary</Label>
                  <Textarea rows={2} value={solution} onChange={(e) => setSolution(e.target.value)} />
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={createPitch.isPending}>
                    Save Pitch
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {pitches.length === 0 ? (
        <EmptyState
          title="No pitch decks yet"
          description="Create your first investor pitch deck or upload a PDF."
          actionLabel="Create Pitch Deck"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <>
          {/* Valuation Timeline */}
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-semibold">{activePitch.title}</h3>
                <p className="text-xs text-muted-foreground">
                  Version v{latestVersion?.versionNumber ?? 1} • Valuation Growth Trajectory ($M)
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => toggleShare.mutate({ id: activePitch.id, revoke: activePitch.isPublic })}
              >
                <Share2 className="w-4 h-4" />
                {activePitch.isPublic ? "Revoke Share Link" : "Generate Investor Link"}
              </Button>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height={288}>
                <AreaChart data={valuationData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                  <XAxis dataKey="month" />
                  <YAxis tickFormatter={(v) => `$${v}M`} />
                  <Tooltip formatter={(v: number) => [`$${v}M`, "Valuation"]} />
                  <Area type="monotone" dataKey="actual" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.2} name="Actual" />
                  <Area type="monotone" dataKey="projected" stroke="#10b981" fill="#10b981" fillOpacity={0.15} name="Projected" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* All Pitches & Share Links */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pitches.map((p) => (
              <Card key={p.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="font-semibold">{p.title}</h4>
                    <p className="text-xs text-muted-foreground">
                      {p.versions.length} version(s) • Updated {new Date(p.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    onClick={() => deletePitch.mutate(p.id)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>

                {p.shareToken && p.isPublic && (
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-primary/5 border border-primary/20 text-xs">
                    <span className="truncate">/investor/{p.shareToken}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2"
                      onClick={() => {
                        void navigator.clipboard?.writeText(`${window.location.origin}/investor/${p.shareToken}`);
                        toast.success("Share URL copied");
                      }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
