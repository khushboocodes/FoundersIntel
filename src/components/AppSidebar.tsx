import {
  LayoutDashboard,
  Presentation,
  DollarSign,
  Users,
  CheckSquare,
  Eye,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Brain,
  Dna,
  Mic,
  Compass,
  Landmark,
} from "lucide-react";
import { Logo } from "./Logo";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "./ui/sheet";
import { useApp } from "../context/AppContext";

export const SIDEBAR_MENU_ITEMS = [
  { id: "dashboard", path: "/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Core" },
  { id: "command-center", path: "/command-center", label: "Command Center", icon: Compass, group: "Core" },
  { id: "tasks", path: "/tasks", label: "Tasks", icon: CheckSquare, group: "Core" },
  { id: "teams", path: "/teams", label: "Teams", icon: Users, group: "Core" },
  { id: "cfo", path: "/cfo", label: "Finance", icon: Landmark, group: "Capital & Strategy" },
  { id: "funding", path: "/funding", label: "Fundraising", icon: DollarSign, group: "Capital & Strategy" },
  { id: "pitch-desk", path: "/pitch-desk", label: "Pitch Desk", icon: Presentation, group: "Capital & Strategy" },
  { id: "pitch-simulator", path: "/pitch-simulator", label: "Pitch Practice", icon: Mic, group: "Capital & Strategy" },
  { id: "investor-view", path: "/investor-view", label: "Investor View", icon: Eye, group: "Capital & Strategy" },
  { id: "startup-dna", path: "/startup-dna", label: "Company DNA", icon: Dna, group: "Capital & Strategy" },
  { id: "ai-assistant", path: "/ai-assistant", label: "AI Lab", icon: Brain, group: "Workspace" },
  { id: "settings", path: "/settings", label: "Settings", icon: Settings, group: "Workspace" },
] as const;

const GROUPS = ["Core", "Capital & Strategy", "Workspace"] as const;

const STAGE_DOTS = [
  { key: "series-a", label: "Series A", color: "#f5b942" },
  { key: "seed", label: "Seed", color: "#4cc38a" },
  { key: "pre-seed", label: "Pre-seed", color: "#56b4e9" },
  { key: "growth", label: "Growth", color: "#9b87f5" },
] as const;

interface AppSidebarProps {
  isCollapsed: boolean;
  onToggle: () => void;
  currentPath: string;
  onNavigate: (path: string) => void;
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
}

function SidebarNavList({
  isCollapsed,
  currentPath,
  onNavigate,
}: {
  isCollapsed: boolean;
  currentPath: string;
  onNavigate: (path: string) => void;
}) {
  const { activeOrg } = useApp();

  return (
    <div className="flex-1 flex flex-col overflow-y-auto px-3 py-3">
      <nav className="flex-1 space-y-5" aria-label="Main navigation">
        {GROUPS.map((group) => {
          const items = SIDEBAR_MENU_ITEMS.filter((item) => item.group === group);
          return (
            <div key={group}>
              {!isCollapsed && (
                <p className="px-2.5 mb-1.5 text-[12px] font-normal text-muted-foreground">
                  {group}
                </p>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentPath === item.path;
                  return (
                    <button
                      key={item.id}
                      onClick={() => onNavigate(item.path)}
                      aria-current={isActive ? "page" : undefined}
                      className={`w-full h-9 flex items-center gap-2.5 px-2.5 rounded-[8px] text-[14px] transition-colors duration-150 ${
                        isActive
                          ? "nav-row-active font-medium"
                          : "border border-transparent text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/50 font-normal"
                      } ${isCollapsed ? "justify-center px-0" : ""}`}
                      title={isCollapsed ? item.label : undefined}
                    >
                      <Icon
                        className={`w-4 h-4 flex-shrink-0 ${
                          isActive ? "text-foreground" : "text-muted-foreground"
                        }`}
                        strokeWidth={1.6}
                      />
                      {!isCollapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Quiet colored dot legend matching Ember aesthetic */}
      {!isCollapsed && (
        <div className="mt-6 pt-4 border-t border-sidebar-border">
          <p className="px-2.5 mb-2 text-[12px] font-normal text-muted-foreground">Stages</p>
          <div className="space-y-1">
            {STAGE_DOTS.map((st) => {
              const isCurrent = activeOrg.stage === st.key;
              return (
                <div
                  key={st.key}
                  className={`flex items-center justify-between px-2.5 py-1 rounded-md text-[13px] ${
                    isCurrent ? "text-foreground" : "text-muted-foreground"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ backgroundColor: st.color }}
                    />
                    <span>{st.label}</span>
                  </span>
                  {isCurrent && (
                    <span className="font-mono text-[11px] text-muted-foreground">Active</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function AppSidebar({
  isCollapsed,
  onToggle,
  currentPath,
  onNavigate,
  mobileOpen = false,
  onMobileOpenChange,
}: AppSidebarProps) {
  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex h-screen bg-sidebar border-r border-sidebar-border flex-col flex-shrink-0 transition-[width] duration-200 ${
          isCollapsed ? "w-16" : "w-60"
        }`}
      >
        <div className="h-14 flex items-center justify-between px-4 border-b border-sidebar-border flex-shrink-0">
          {!isCollapsed ? (
            <Logo size="md" showText={true} />
          ) : (
            <div className="mx-auto">
              <Logo size="sm" showText={false} />
            </div>
          )}
          <button
            onClick={onToggle}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/60 transition-colors duration-150 ${
              isCollapsed ? "hidden" : ""
            }`}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <PanelLeftClose className="w-4 h-4" strokeWidth={1.6} />
          </button>
        </div>

        {isCollapsed && (
          <button
            onClick={onToggle}
            aria-label="Expand sidebar"
            className="mx-auto mt-2 p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/60 transition-colors duration-150"
            title="Expand sidebar"
          >
            <PanelLeftOpen className="w-4 h-4" strokeWidth={1.6} />
          </button>
        )}

        <SidebarNavList
          isCollapsed={isCollapsed}
          currentPath={currentPath}
          onNavigate={onNavigate}
        />
      </aside>

      {/* Mobile Drawer */}
      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent side="left" className="w-64 p-0 flex flex-col bg-sidebar border-sidebar-border">
          <SheetHeader className="h-14 px-4 border-b border-sidebar-border flex justify-center">
            <SheetTitle className="text-left">
              <Logo size="md" showText={true} />
            </SheetTitle>
          </SheetHeader>
          <SidebarNavList
            isCollapsed={false}
            currentPath={currentPath}
            onNavigate={(path) => {
              onNavigate(path);
              onMobileOpenChange?.(false);
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
