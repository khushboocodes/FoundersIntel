import React, { createContext, useContext, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  apiRequest,
  refreshAccessToken,
  resolveApiUrl,
  setApiAccessToken,
  setApiOrganizationId,
} from "../lib/api";
import { connectRealtimeSocket, disconnectRealtimeSocket } from "../lib/socket";

export type FundingRoundStage = "pre-seed" | "seed" | "series-a" | "growth";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  industry: string;
  stage: FundingRoundStage;
  teamSize: number;
  role?: string;
  permissions?: string[];
}

export interface AppNotification {
  id: string;
  title: string;
  description: string;
  time: string;
  read: boolean;
  route: string;
}

const ACTIVE_ORG_STORAGE_KEY = "foundersintel_active_org_id";

interface MeResponse {
  id: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  organizations: Array<{
    id: string;
    name: string;
    slug: string;
    stage: string;
    industry: string;
    teamSize: number;
    role: string;
    permissions: string[];
  }>;
}

interface AppContextValue {
  isBootstrapping: boolean;
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  needsOnboarding: boolean;
  user: AuthUser | null;
  organizations: Organization[];
  activeOrg: Organization;
  selectedRound: FundingRoundStage;
  notifications: AppNotification[];
  unreadCount: number;
  hasPermission: (key: string) => boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  verifyEmail: (token?: string) => Promise<void>;
  completeOnboarding: (orgData: {
    name: string;
    industry: string;
    stage: FundingRoundStage;
    teamSize: number;
    cashBalance: number;
    monthlyBurn: number;
  }) => Promise<void>;
  logout: () => Promise<void>;
  switchOrganization: (orgId: string) => void;
  setSelectedRound: (round: FundingRoundStage) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const FALLBACK_ORG: Organization = {
  id: "",
  name: "FoundersIntel Workspace",
  slug: "workspace",
  industry: "SaaS / B2B Software",
  stage: "seed",
  teamSize: 1,
};

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isEmailVerified, setIsEmailVerified] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return window.localStorage.getItem(ACTIVE_ORG_STORAGE_KEY) ?? "";
  });

  const activeOrg =
    organizations.find((o) => o.id === activeOrgId) ?? organizations[0] ?? FALLBACK_ORG;

  useEffect(() => {
    setApiOrganizationId(activeOrg.id || null);
    if (activeOrg.id && typeof window !== "undefined") {
      window.localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, activeOrg.id);
    }
  }, [activeOrg.id]);

  const loadMe = async () => {
    const me = await apiRequest<MeResponse>("/api/v1/auth/me");
    const mappedOrgs: Organization[] = me.organizations.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      industry: o.industry,
      stage: (o.stage as FundingRoundStage) || "seed",
      teamSize: o.teamSize,
      role: o.role,
      permissions: o.permissions,
    }));
    const selected = mappedOrgs.find((o) => o.id === activeOrgId) ?? mappedOrgs[0];
    setOrganizations(mappedOrgs);
    if (selected) {
      setActiveOrgId(selected.id);
      setApiOrganizationId(selected.id);
    }
    setUser({
      id: me.id,
      email: me.email,
      name: me.fullName,
      role: selected?.role ?? "Founder",
      permissions: selected?.permissions ?? ["*"],
    });
    setIsEmailVerified(me.emailVerified);
    setIsAuthenticated(true);
  };

  // Restore session on page refresh via httpOnly refresh cookie (and pre-warm sleeping free-tier API)
  useEffect(() => {
    let active = true;
    const isPublicPath =
      typeof window !== "undefined" &&
      (window.location.pathname === "/" ||
        window.location.pathname === "/login" ||
        window.location.pathname === "/signup" ||
        window.location.pathname.startsWith("/investor/"));
    const hasLocalOrgHint =
      typeof window !== "undefined" &&
      Boolean(window.localStorage.getItem(ACTIVE_ORG_STORAGE_KEY));

    // Gently wake up sleeping Render backend in the background without blocking UI
    void fetch(resolveApiUrl("/api/health")).catch(() => {});

    // On public routes with no previous session hint, unlock UI immediately (no 30-50s spinner!)
    if (isPublicPath && !hasLocalOrgHint) {
      setIsBootstrapping(false);
      return;
    }

    (async () => {
      try {
        const token = await refreshAccessToken();
        if (token && active) {
          await loadMe();
        }
      } catch {
        setApiAccessToken(null);
      } finally {
        if (active) setIsBootstrapping(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Connect Socket.IO whenever authenticated + activeOrg changes
  useEffect(() => {
    if (isAuthenticated && activeOrg.id) {
      connectRealtimeSocket(queryClient, activeOrg.id);
    }
  }, [isAuthenticated, activeOrg.id, queryClient]);

  const { data: rawNotifications = [] } = useQuery({
    queryKey: ["notifications", activeOrg.id],
    enabled: isAuthenticated && !!activeOrg.id,
    queryFn: () =>
      apiRequest<
        Array<{
          id: string;
          title: string;
          body: string;
          link: string | null;
          readAt: string | null;
          createdAt: string;
        }>
      >("/api/v1/notifications"),
  });

  const notifications: AppNotification[] = rawNotifications.map((n) => ({
    id: n.id,
    title: n.title,
    description: n.body,
    time: new Date(n.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    read: !!n.readAt,
    route: n.link ?? "/dashboard",
  }));

  const unreadCount = notifications.filter((n) => !n.read).length;

  const login = async (email: string, password: string) => {
    const res = await apiRequest<{ accessToken: string }>("/api/v1/auth/login", {
      method: "POST",
      body: { email, password },
      skipAuthRetry: true,
    });
    setApiAccessToken(res.accessToken);
    await loadMe();
  };

  const signup = async (name: string, email: string, password: string) => {
    const res = await apiRequest<{ accessToken: string }>("/api/v1/auth/signup", {
      method: "POST",
      body: { fullName: name, email, password },
      skipAuthRetry: true,
    });
    setApiAccessToken(res.accessToken);
    await loadMe();
  };

  const verifyEmail = async (token?: string) => {
    if (token) {
      await apiRequest("/api/v1/auth/verify-email", {
        method: "POST",
        body: { token },
      });
    }
    setIsEmailVerified(true);
  };

  const completeOnboarding = async (orgData: {
    name: string;
    industry: string;
    stage: FundingRoundStage;
    teamSize: number;
    cashBalance: number;
    monthlyBurn: number;
  }) => {
    const created = await apiRequest<{ id: string }>("/api/v1/orgs", {
      method: "POST",
      body: orgData,
    });
    setActiveOrgId(created.id);
    setApiOrganizationId(created.id);
    await loadMe();
    await queryClient.invalidateQueries();
  };

  const logout = async () => {
    try {
      await apiRequest("/api/v1/auth/logout", { method: "POST", skipAuthRetry: true });
    } catch {
      // Ignore network errors on logout
    }
    disconnectRealtimeSocket();
    setApiAccessToken(null);
    setApiOrganizationId(null);
    setIsAuthenticated(false);
    setUser(null);
    setOrganizations([]);
    queryClient.clear();
  };

  const switchOrganization = (orgId: string) => {
    setActiveOrgId(orgId);
    setApiOrganizationId(orgId);
    const org = organizations.find((o) => o.id === orgId);
    if (org && user) {
      setUser({
        ...user,
        role: org.role ?? user.role,
        permissions: org.permissions ?? user.permissions,
      });
    }
    void queryClient.invalidateQueries();
  };

  const setSelectedRound = async (round: FundingRoundStage) => {
    if (!activeOrg.id) return;
    await apiRequest(`/api/v1/orgs/${activeOrg.id}`, {
      method: "PATCH",
      body: { stage: round },
    });
    setOrganizations((prev) =>
      prev.map((o) => (o.id === activeOrg.id ? { ...o, stage: round } : o)),
    );
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["benchmarks"] }),
      queryClient.invalidateQueries({ queryKey: ["cfo"] }),
      queryClient.invalidateQueries({ queryKey: ["fundraising"] }),
      queryClient.invalidateQueries({ queryKey: ["startup"] }),
      queryClient.invalidateQueries({ queryKey: ["strategy"] }),
      queryClient.invalidateQueries({ queryKey: ["intelligence"] }),
    ]);
    toast.success(`Company stage updated to ${round.toUpperCase()} — benchmarks & risk thresholds refreshed`);
  };

  const markNotificationRead = async (id: string) => {
    await apiRequest(`/api/v1/notifications/${id}/read`, { method: "PATCH" });
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };

  const markAllNotificationsRead = async () => {
    await apiRequest("/api/v1/notifications/read-all", { method: "POST" });
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };

  const hasPermission = (key: string) => {
    const perms = activeOrg.permissions ?? user?.permissions ?? [];
    return perms.includes("*") || perms.includes(key);
  };

  const needsOnboarding = isAuthenticated && organizations.length === 0;

  return (
    <AppContext.Provider
      value={{
        isBootstrapping,
        isAuthenticated,
        isEmailVerified,
        needsOnboarding,
        user,
        organizations,
        activeOrg,
        selectedRound: activeOrg.stage,
        notifications,
        unreadCount,
        hasPermission,
        login,
        signup,
        verifyEmail,
        completeOnboarding,
        logout,
        switchOrganization,
        setSelectedRound,
        markNotificationRead,
        markAllNotificationsRead,
        refreshProfile: loadMe,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within an AppProvider");
  return ctx;
}
