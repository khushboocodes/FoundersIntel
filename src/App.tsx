import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { AppSidebar } from "./components/AppSidebar";
import { AppHeader } from "./components/AppHeader";
import { Login } from "./components/Login";
import { LandingPage } from "./components/LandingPage";
import { Onboarding } from "./components/Onboarding";
import { FloatingChatbot } from "./components/FloatingChatbot";
import { Toaster } from "./components/ui/sonner";
import { AppProvider, useApp } from "./context/AppContext";
import { ErrorBoundary, PageLoader } from "./components/common/StateViews";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// Route-level code splitting to keep initial bundle lean
const Dashboard = lazy(() =>
  import("./components/Dashboard").then((m) => ({ default: m.Dashboard })),
);
const CommandCenter = lazy(() =>
  import("./components/CommandCenter").then((m) => ({ default: m.CommandCenter })),
);
const CompanyDnaHub = lazy(() =>
  import("./components/CompanyDnaHub").then((m) => ({ default: m.CompanyDnaHub })),
);
const PitchDesk = lazy(() =>
  import("./components/PitchDesk").then((m) => ({ default: m.PitchDesk })),
);
const FundraisingHub = lazy(() =>
  import("./components/FundraisingHub").then((m) => ({ default: m.FundraisingHub })),
);
const Teams = lazy(() => import("./components/Teams").then((m) => ({ default: m.Teams })));
const Tasks = lazy(() => import("./components/Tasks").then((m) => ({ default: m.Tasks })));
const InvestorView = lazy(() =>
  import("./components/InvestorView").then((m) => ({ default: m.InvestorView })),
);
const FinanceHub = lazy(() =>
  import("./components/FinanceHub").then((m) => ({ default: m.FinanceHub })),
);
const SettingsHub = lazy(() =>
  import("./components/SettingsHub").then((m) => ({ default: m.SettingsHub })),
);
const PitchSimulator = lazy(() =>
  import("./components/PitchSimulator").then((m) => ({ default: m.PitchSimulator })),
);
const AiLabHub = lazy(() =>
  import("./components/AiLabHub").then((m) => ({ default: m.AiLabHub })),
);

function AuthenticatedShell() {
  const {
    isBootstrapping,
    isAuthenticated,
    isEmailVerified,
    needsOnboarding,
    user,
    login,
    signup,
    verifyEmail,
    completeOnboarding,
    logout,
  } = useApp();

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    document.title = "FoundersIntel - Founder Intelligence Platform";
  }, []);

  // Warm up main route chunks during browser idle time so every page switch feels instant
  useEffect(() => {
    if (!isAuthenticated) return;
    const warm = () => {
      void import("./components/Dashboard");
      void import("./components/CommandCenter");
      void import("./components/FinanceHub");
      void import("./components/FundraisingHub");
      void import("./components/PitchSimulator");
      void import("./components/AiLabHub");
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(warm);
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warm, 900);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated]);

  // Public shareable Investor View link works without login
  if (location.pathname.startsWith("/investor/")) {
    return (
      <ErrorBoundary key={location.pathname}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/investor/:shareToken" element={<InvestorView />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    );
  }

  const isPublicEntry =
    location.pathname === "/" ||
    location.pathname === "/login" ||
    location.pathname === "/signup";

  // Show loader only on protected routes while verifying an active session
  if (isBootstrapping && !isPublicEntry) {
    return <PageLoader />;
  }

  if (!isAuthenticated) {
    const searchParams = new URLSearchParams(location.search);
    const prefillEmail = searchParams.get("email") ?? "";

    if (location.pathname === "/login" || location.pathname === "/signup") {
      return (
        <Login
          key={location.pathname}
          initialMode={location.pathname === "/signup" ? "signup" : "login"}
          pendingEmail={prefillEmail}
          onBackHome={() => navigate("/")}
          onLogin={async (email, password) => {
            await login(email, password);
            navigate("/dashboard", { replace: true });
          }}
          onSignup={async (name, email, password) => {
            await signup(name, email, password);
          }}
        />
      );
    }

    return <LandingPage />;
  }

  if (!isEmailVerified) {
    return (
      <Login
        onLogin={login}
        onVerifyEmail={verifyEmail}
        initialMode="verify"
        pendingEmail={user?.email ?? ""}
      />
    );
  }

  if (needsOnboarding) {
    return (
      <Onboarding
        userName={user?.name ?? "Founder"}
        onComplete={async (orgData) => {
          await completeOnboarding(orgData);
          navigate("/dashboard", { replace: true });
        }}
        onSkipWithSample={async () => {
          await completeOnboarding({
            name: "TechVenture Inc.",
            industry: "SaaS / B2B Software",
            stage: "seed",
            teamSize: 24,
            cashBalance: 3800000,
            monthlyBurn: 165000,
          });
          navigate("/dashboard", { replace: true });
        }}
      />
    );
  }

  const handleLogout = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <AppSidebar
        isCollapsed={isSidebarCollapsed}
        onToggle={() => setIsSidebarCollapsed((prev) => !prev)}
        currentPath={location.pathname}
        onNavigate={(path) => navigate(path)}
        mobileOpen={mobileMenuOpen}
        onMobileOpenChange={setMobileMenuOpen}
      />

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <AppHeader
          onNavigate={(path) => navigate(path)}
          onLogout={handleLogout}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 overflow-y-auto">
          <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/command-center" element={<CommandCenter />} />
                <Route path="/tasks" element={<Tasks />} />
                <Route path="/teams" element={<Teams />} />
                <Route path="/cfo" element={<FinanceHub />} />
                <Route path="/analytics" element={<Navigate to="/cfo?tab=overview" replace />} />
                <Route path="/budget-optimizer" element={<Navigate to="/cfo?tab=budget" replace />} />
                <Route path="/funding" element={<FundraisingHub />} />
                <Route path="/fundraising-os" element={<Navigate to="/funding?tab=captable" replace />} />
                <Route path="/pitch-desk" element={<PitchDesk />} />
                <Route path="/pitch-simulator" element={<PitchSimulator />} />
                <Route path="/investor-view" element={<InvestorView />} />
                <Route path="/startup-dna" element={<CompanyDnaHub />} />
                <Route path="/validation" element={<Navigate to="/startup-dna?tab=validation" replace />} />
                <Route path="/ai-assistant" element={<AiLabHub />} />
                <Route path="/ai-chatbot" element={<Navigate to="/ai-assistant" replace />} />
                <Route path="/intelligence" element={<Navigate to="/ai-assistant?tab=intel" replace />} />
                <Route path="/chatbot" element={<Navigate to="/ai-assistant" replace />} />
                <Route path="/settings" element={<SettingsHub />} />
                <Route path="/payment-simulator" element={<Navigate to="/settings?tab=billing" replace />} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <FloatingChatbot />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AppProvider>
            <AuthenticatedShell />
            <Toaster />
          </AppProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
