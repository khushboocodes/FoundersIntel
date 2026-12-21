import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Save, Shield } from "lucide-react";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Badge } from "./ui/badge";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { toast } from "sonner";

interface AuditLog {
  id: string;
  action: string;
  resourceType: string;
  createdAt: string;
  actorUser?: { fullName: string; email: string } | null;
}

export function Settings() {
  const { user, activeOrg, refreshProfile, hasPermission } = useApp();

  const [draftFullName, setDraftFullName] = useState<string | null>(null);
  const [draftCompanyName, setDraftCompanyName] = useState<string | null>(null);
  const [draftIndustry, setDraftIndustry] = useState<string | null>(null);

  const fullName = draftFullName ?? user?.name ?? "";
  const companyName = draftCompanyName ?? activeOrg.name;
  const industry = draftIndustry ?? activeOrg.industry;

  const profileMutation = useMutation({
    mutationFn: () =>
      apiRequest("/api/v1/auth/me", {
        method: "PATCH",
        body: { fullName },
      }),
    onSuccess: async () => {
      await refreshProfile();
      toast.success("Profile updated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const orgMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/v1/orgs/${activeOrg.id}`, {
        method: "PATCH",
        body: { name: companyName, industry },
      }),
    onSuccess: async () => {
      await refreshProfile();
      toast.success("Organization settings updated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const canReadAudit = hasPermission("audit:read");
  const { data: auditLogs = [] } = useQuery({
    queryKey: ["audit-logs", activeOrg.id],
    enabled: !!activeOrg.id && canReadAudit,
    queryFn: () => apiRequest<AuditLog[]>("/api/v1/audit-logs?limit=20"),
  });

  return (
    <div className="p-6 md:px-8 md:py-6 space-y-6 max-w-[1480px] mx-auto">
      <div className="space-y-1">
        <h1 className="text-2xl md:text-[28px] font-medium tracking-[-0.02em]">Settings</h1>
        <p className="text-[13px] text-muted-foreground">
          Manage your profile, workspace organization, and security audit trail.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        <Card className="p-6 flex flex-col justify-between gap-5 bg-card border-border">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-medium">Profile</h2>
              <Badge variant="outline" className="capitalize font-mono text-[11px]">
                {user?.role}
              </Badge>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Full name</Label>
              <Input value={fullName} onChange={(e) => setDraftFullName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Email</Label>
              <Input value={user?.email ?? ""} disabled />
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => profileMutation.mutate()}
            disabled={profileMutation.isPending}
            className="gap-2 self-start"
          >
            <Save className="w-3.5 h-3.5" strokeWidth={1.6} />
            Save profile
          </Button>
        </Card>

        <Card className="p-6 flex flex-col justify-between gap-5 bg-card border-border">
          <div className="space-y-4">
            <h2 className="text-[15px] font-medium">Organization</h2>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Workspace name</Label>
              <Input value={companyName} onChange={(e) => setDraftCompanyName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Industry</Label>
              <Input value={industry} onChange={(e) => setDraftIndustry(e.target.value)} />
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => orgMutation.mutate()}
            disabled={orgMutation.isPending || !hasPermission("org:write")}
            className="gap-2 self-start"
          >
            <Save className="w-3.5 h-3.5" strokeWidth={1.6} />
            Save organization
          </Button>
        </Card>
      </div>

      {canReadAudit && (
        <Card className="p-6 space-y-4 bg-card border-border">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-muted-foreground" strokeWidth={1.6} />
              <h2 className="text-[15px] font-medium">Audit log</h2>
            </div>
            <span className="font-mono text-[11px] text-muted-foreground">
              {auditLogs.length} events
            </span>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No audit events recorded yet.</p>
          ) : (
            <div className="divide-y divide-border max-h-80 overflow-y-auto pr-1">
              {auditLogs.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-4 py-2.5 text-[13px]">
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-foreground">{a.action}</span>
                    <span className="text-muted-foreground ml-2">
                      {a.actorUser?.fullName ?? "System"} · {a.resourceType}
                    </span>
                  </div>
                  <span className="font-mono tabular text-[11px] text-muted-foreground flex-shrink-0">
                    {new Date(a.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
