import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Users, UserPlus, Search, Trash2 } from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { EmptyState, ErrorState, PageLoader } from "./common/StateViews";
import { toast } from "sonner";

interface MemberRecord {
  id: string;
  department: string;
  title: string;
  status: string;
  user: { id: string; email: string; fullName: string };
  role: { id: string; name: string };
}

export function Teams() {
  const { activeOrg, user, hasPermission } = useApp();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [roleName, setRoleName] = useState("employee");
  const [department, setDepartment] = useState("Engineering");
  const [title, setTitle] = useState("Software Engineer");

  const { data: members = [], isLoading, error, refetch } = useQuery({
    queryKey: ["teams", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<MemberRecord[]>(`/api/v1/orgs/${activeOrg.id}/members`),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/v1/orgs/${activeOrg.id}/members/invite`, {
        method: "POST",
        body: { fullName, email, roleName, department, title },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["teams"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setInviteOpen(false);
      setFullName("");
      setEmail("");
      toast.success("Team member added to workspace");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const roleMutation = useMutation({
    mutationFn: ({ memberId, nextRole }: { memberId: string; nextRole: string }) =>
      apiRequest(`/api/v1/orgs/${activeOrg.id}/members/${memberId}/role`, {
        method: "PATCH",
        body: { roleName: nextRole },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["teams"] });
      toast.success("Role updated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) =>
      apiRequest(`/api/v1/orgs/${activeOrg.id}/members/${memberId}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["teams"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Member removed");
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

  const filtered = members.filter(
    (m) =>
      m.user.fullName.toLowerCase().includes(search.toLowerCase()) ||
      m.user.email.toLowerCase().includes(search.toLowerCase()) ||
      m.department.toLowerCase().includes(search.toLowerCase()),
  );

  // Group by department
  const deptCounts = members.reduce<Record<string, number>>((acc, m) => {
    acc[m.department] = (acc[m.department] ?? 0) + 1;
    return acc;
  }, {});

  const canManage = hasPermission("teams:write");

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <Users className="w-3 h-3 text-primary" />
              Team &amp; permissions
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">Teams & Hierarchy</h1>
          <p className="text-sm text-muted-foreground">
            Manage startup members, departments, and enforced role-based access permissions.
          </p>
        </div>

        {canManage && (
          <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2 self-start">
                <UserPlus className="w-4 h-4" />
                Invite Member
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Invite Team Member</DialogTitle>
              </DialogHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!fullName.trim() || !email.trim()) return toast.error("Name & email required");
                  inviteMutation.mutate();
                }}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label>Full Name</Label>
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Alex Rivera" />
                </div>
                <div className="space-y-1.5">
                  <Label>Email</Label>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alex@startup.com" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Department</Label>
                    <Input value={department} onChange={(e) => setDepartment(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Title</Label>
                    <Input value={title} onChange={(e) => setTitle(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>Role</Label>
                  <Select value={roleName} onValueChange={setRoleName}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="founder">Founder</SelectItem>
                      <SelectItem value="co_founder">Co-Founder</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="employee">Employee</SelectItem>
                      <SelectItem value="investor">Investor (Read-Only)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={inviteMutation.isPending}>
                    {inviteMutation.isPending ? "Adding..." : "Add Member"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Department Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Object.entries(deptCounts).map(([dept, count]) => (
          <Card key={dept} className="p-5">
            <p className="text-xs text-muted-foreground mb-1">Department</p>
            <h3 className="font-semibold text-lg">{dept}</h3>
            <p className="text-sm text-muted-foreground mt-1">{count} member(s)</p>
          </Card>
        ))}
      </div>

      {/* Directory */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-semibold">All Members ({filtered.length})</h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search members..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="No members found"
            description="Adjust your search query or invite a new teammate."
          />
        ) : (
          <div className="space-y-2">
            {filtered.map((m) => (
              <div
                key={m.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between p-4 border border-border rounded-lg gap-3"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-semibold">
                    {m.user.fullName
                      .split(" ")
                      .map((p) => p[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                  <div>
                    <p className="font-medium text-sm">{m.user.fullName}</p>
                    <p className="text-xs text-muted-foreground">
                      {m.title} • {m.user.email}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{m.department}</Badge>
                  {canManage && m.user.id !== user?.id ? (
                    <>
                      <Select
                        value={m.role.name}
                        onValueChange={(nextRole) => roleMutation.mutate({ memberId: m.id, nextRole })}
                      >
                        <SelectTrigger className="w-[130px] h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="founder">founder</SelectItem>
                          <SelectItem value="co_founder">co_founder</SelectItem>
                          <SelectItem value="admin">admin</SelectItem>
                          <SelectItem value="employee">employee</SelectItem>
                          <SelectItem value="investor">investor</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => removeMutation.mutate(m.id)}
                        aria-label="Remove member"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </>
                  ) : (
                    <Badge>{m.role.name}</Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
