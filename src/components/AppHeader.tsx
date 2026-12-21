import { useState, useEffect } from "react";
import {
  Bell,
  ChevronDown,
  LogOut,
  Search,
  Building2,
  Sun,
  Moon,
  Menu,
  Check,
  Plus,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./ui/command";
import { useApp, type FundingRoundStage } from "../context/AppContext";
import { SIDEBAR_MENU_ITEMS } from "./AppSidebar";
import { toggleThemeWithShutter } from "../lib/themeTransition";

interface AppHeaderProps {
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onOpenMobileMenu?: () => void;
}

export function AppHeader({ onNavigate, onLogout, onOpenMobileMenu }: AppHeaderProps) {
  const {
    user,
    organizations,
    activeOrg,
    selectedRound,
    setSelectedRound,
    switchOrganization,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useApp();

  const { theme, resolvedTheme, setTheme } = useTheme();
  const isDark = (resolvedTheme ?? theme) !== "light";
  const [searchOpen, setSearchOpen] = useState(false);

  // Keyboard shortcut Cmd/Ctrl + K for Global Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const getInitials = (name: string) =>
    name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .substring(0, 2);

  return (
    <>
      <header className="h-14 border-b border-border bg-background flex items-center justify-between px-4 md:px-6 sticky top-0 z-10 gap-3 flex-shrink-0">
        {/* Left side — Mobile menu, Workspace Switcher & Stage Selector */}
        <div className="flex items-center gap-2 md:gap-3 min-w-0">
          {onOpenMobileMenu && (
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden flex-shrink-0 h-8 w-8"
              onClick={onOpenMobileMenu}
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" strokeWidth={1.6} />
            </Button>
          )}

          {/* Workspace Switcher */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-2 h-8 px-2 rounded-[8px] border border-transparent hover:border-border hover:bg-secondary/60 transition-colors duration-150 text-left min-w-0">
                <Building2 className="w-4 h-4 text-muted-foreground flex-shrink-0" strokeWidth={1.6} />
                <span className="text-[14px] font-medium truncate max-w-[140px] sm:max-w-[180px]">
                  {activeOrg.name}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                Workspaces
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {organizations.map((org) => (
                <DropdownMenuItem
                  key={org.id}
                  onClick={() => switchOrganization(org.id)}
                  className="flex items-center justify-between"
                >
                  <div className="truncate">
                    <p className="text-sm font-medium truncate">{org.name}</p>
                    <p className="text-xs text-muted-foreground capitalize">{org.stage}</p>
                  </div>
                  {org.id === activeOrg.id && <Check className="w-4 h-4 text-foreground" />}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => onNavigate("/command-center")}
                className="gap-2 font-medium"
              >
                <Plus className="w-4 h-4" />
                Manage workspaces
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <span className="hidden sm:inline-block h-4 w-px bg-border" aria-hidden="true" />

          {/* Company Stage Selector (updates org stage & peer benchmarks) */}
          <Select
            value={selectedRound}
            onValueChange={(val) => setSelectedRound(val as FundingRoundStage)}
          >
            <SelectTrigger
              className="h-8 w-[140px] sm:w-[164px] bg-secondary/50 border-border text-[13px] rounded-[8px]"
              title="Updates your company stage for SaaS benchmarks, validation scoring, and CFO risk thresholds"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pre-seed">Stage: Pre-seed</SelectItem>
              <SelectItem value="seed">Stage: Seed</SelectItem>
              <SelectItem value="series-a">Stage: Series A</SelectItem>
              <SelectItem value="growth">Stage: Growth</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Right side — Search keycap, Theme toggle, Notifications, Profile */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Open global search"
            className="h-8 flex items-center gap-2 px-2.5 rounded-[8px] border border-border bg-secondary/40 hover:bg-secondary/80 text-muted-foreground hover:text-foreground transition-colors duration-150"
          >
            <Search className="w-3.5 h-3.5" strokeWidth={1.6} />
            <span className="hidden sm:inline text-[13px] pr-3">Search</span>
            <span className="hidden lg:inline-flex items-center gap-1">
              <kbd className="keycap">⌘</kbd>
              <kbd className="keycap">K</kbd>
            </span>
          </button>

          {/* Theme Toggle */}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-[8px] text-muted-foreground hover:text-foreground"
            onClick={() => toggleThemeWithShutter(isDark ? "light" : "dark", setTheme)}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          >
            {isDark ? (
              <Sun className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
            )}
          </Button>

          {/* Notifications Popover */}
          <Popover>
            <PopoverTrigger asChild>
              <button
                aria-label="Notifications"
                className="relative h-8 w-8 flex items-center justify-center rounded-[8px] text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors duration-150"
              >
                <Bell className="w-4 h-4" strokeWidth={1.6} />
                {unreadCount > 0 && (
                  <span
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-warning"
                    aria-label={`${unreadCount} unread notifications`}
                  />
                )}
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 p-0">
              <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                <span className="text-[13px] font-medium">
                  Notifications{" "}
                  {unreadCount > 0 && (
                    <span className="font-mono text-xs text-muted-foreground ml-1">{unreadCount}</span>
                  )}
                </span>
                {unreadCount > 0 && (
                  <button
                    onClick={markAllNotificationsRead}
                    className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="divide-y divide-border max-h-72 overflow-y-auto">
                {notifications.length === 0 ? (
                  <p className="px-4 py-6 text-xs text-muted-foreground text-center">
                    No notifications
                  </p>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      onClick={() => {
                        markNotificationRead(n.id);
                        onNavigate(n.route);
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-secondary/50 transition-colors ${
                        n.read ? "opacity-60" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium flex items-center gap-1.5">
                          {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-warning" />}
                          {n.title}
                        </p>
                        <span className="font-mono text-[11px] text-muted-foreground">{n.time}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">{n.description}</p>
                    </button>
                  ))
                )}
              </div>
            </PopoverContent>
          </Popover>

          {/* Profile Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-2 h-8 px-1.5 rounded-[8px] hover:bg-secondary/60 transition-colors duration-150">
                <div className="w-7 h-7 rounded-md bg-secondary border border-border text-foreground flex items-center justify-center font-mono text-[11px] font-medium">
                  {user ? getInitials(user.name) : "FD"}
                </div>
                <span className="hidden md:inline text-[13px] font-medium max-w-[120px] truncate">
                  {user?.name || "Founder"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="font-normal">
                <p className="text-sm font-medium">{user?.name || "Founder"}</p>
                <p className="text-xs text-muted-foreground capitalize">{user?.role || "founder"}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => onNavigate("/settings")}>Settings</DropdownMenuItem>
              <DropdownMenuItem onClick={() => onNavigate("/settings?tab=billing")}>
                Billing &amp; plans
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onLogout} className="text-destructive">
                <LogOut className="w-4 h-4 mr-2" />
                Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Global Search Palette (cmdk) */}
      <CommandDialog open={searchOpen} onOpenChange={setSearchOpen}>
        <CommandInput placeholder="Jump to page" />
        <CommandList>
          <CommandEmpty>No matching page</CommandEmpty>
          <CommandGroup heading="Pages">
            {SIDEBAR_MENU_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={item.id}
                  onSelect={() => {
                    onNavigate(item.path);
                    setSearchOpen(false);
                  }}
                  className="gap-2"
                >
                  <Icon className="w-4 h-4 text-muted-foreground" strokeWidth={1.6} />
                  <span>{item.label}</span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
