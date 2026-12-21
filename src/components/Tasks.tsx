import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckSquare,
  Plus,
  Search,
  Trash2,
  Circle,
  Clock,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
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

type TaskStatus = "todo" | "in_progress" | "done";
type TaskPriority = "low" | "medium" | "high" | "urgent";

interface TaskItem {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  tags: string[];
  dueDate: string | null;
  assignee: { id: string; fullName: string; email: string } | null;
}

export function Tasks() {
  const { activeOrg } = useApp();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newPriority, setNewPriority] = useState<TaskPriority>("medium");
  const [newTags, setNewTags] = useState("product");

  const { data: tasks = [], isLoading, error, refetch } = useQuery({
    queryKey: ["tasks", activeOrg.id, search, priorityFilter],
    enabled: !!activeOrg.id,
    queryFn: () => {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (priorityFilter !== "all") params.set("priority", priorityFilter);
      return apiRequest<TaskItem[]>(`/api/v1/tasks?${params.toString()}`);
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: {
      title: string;
      description?: string;
      priority: TaskPriority;
      tags: string[];
    }) => apiRequest<TaskItem>("/api/v1/tasks", { method: "POST", body: payload }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setCreateOpen(false);
      setNewTitle("");
      setNewDesc("");
      toast.success("Task created & synced");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const moveMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) =>
      apiRequest<TaskItem>(`/api/v1/tasks/${id}`, { method: "PATCH", body: { status } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v1/tasks/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Task deleted");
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

  const columns: Array<{ key: TaskStatus; label: string; icon: typeof Circle }> = [
    { key: "todo", label: "To Do", icon: Circle },
    { key: "in_progress", label: "In Progress", icon: Clock },
    { key: "done", label: "Done", icon: CheckCircle2 },
  ];

  const priorityColor: Record<TaskPriority, string> = {
    low: "bg-muted text-muted-foreground",
    medium: "bg-primary/10 text-primary border-primary/20",
    high: "bg-warning/10 text-warning border-warning/20",
    urgent: "bg-destructive/10 text-destructive border-destructive/20",
  };

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <CheckSquare className="w-3 h-3 text-primary" />
              Live Kanban
            </Badge>
            <Badge variant="secondary">{activeOrg.name}</Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold">Tasks & Execution</h1>
          <p className="text-sm text-muted-foreground">
            Real-time multi-user Kanban synced across your workspace and Dashboard KPIs.
          </p>
        </div>

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2 self-start">
              <Plus className="w-4 h-4" />
              New Task
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Task</DialogTitle>
              <DialogDescription>Add a task to your workspace board.</DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTitle.trim()) return toast.error("Task title is required");
                createMutation.mutate({
                  title: newTitle.trim(),
                  description: newDesc.trim() || undefined,
                  priority: newPriority,
                  tags: newTags
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean),
                });
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="task-title">Title</Label>
                <Input
                  id="task-title"
                  placeholder="Ship Q1 enterprise analytics..."
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="task-desc">Description</Label>
                <Textarea
                  id="task-desc"
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Priority</Label>
                  <Select value={newPriority} onValueChange={(v) => setNewPriority(v as TaskPriority)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="task-tags">Tags (comma separated)</Label>
                  <Input id="task-tags" value={newTags} onChange={(e) => setNewTags(e.target.value)} />
                </div>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "Saving..." : "Create Task"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search tasks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Filter priority" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Priorities</SelectItem>
            <SelectItem value="urgent">Urgent</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="low">Low</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {tasks.length === 0 ? (
        <EmptyState
          title="No tasks match your filters"
          description="Create your first task or clear active search filters to get started."
          actionLabel="Create Task"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {columns.map((col) => {
            const Icon = col.icon;
            const colTasks = tasks.filter((t) => t.status === col.key);
            return (
              <div key={col.key} className="space-y-3 bg-muted/30 p-4 rounded-xl border border-border/50">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 text-primary" />
                    <h3 className="text-sm font-semibold">{col.label}</h3>
                    <Badge variant="outline" className="text-xs">
                      {colTasks.length}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-3">
                  {colTasks.map((task) => (
                    <Card key={task.id} className="p-4 space-y-3 hover:shadow-md transition-shadow">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium">{task.title}</p>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() => deleteMutation.mutate(task.id)}
                          aria-label="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>

                      {task.description && (
                        <p className="text-xs text-muted-foreground line-clamp-2">{task.description}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className={`text-[11px] ${priorityColor[task.priority]}`}>
                          {task.priority}
                        </Badge>
                        {task.tags.map((tag) => (
                          <Badge key={tag} variant="secondary" className="text-[11px]">
                            {tag}
                          </Badge>
                        ))}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-border/50">
                        <span className="text-[11px] text-muted-foreground">
                          {task.assignee?.fullName ?? "Unassigned"}
                        </span>
                        <div className="flex items-center gap-1">
                          {col.key !== "todo" && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() =>
                                moveMutation.mutate({
                                  id: task.id,
                                  status: col.key === "done" ? "in_progress" : "todo",
                                })
                              }
                            >
                              <ArrowLeft className="w-3 h-3 mr-1" />
                              Back
                            </Button>
                          )}
                          {col.key !== "done" && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() =>
                                moveMutation.mutate({
                                  id: task.id,
                                  status: col.key === "todo" ? "in_progress" : "done",
                                })
                              }
                            >
                              Move
                              <ArrowRight className="w-3 h-3 ml-1" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
