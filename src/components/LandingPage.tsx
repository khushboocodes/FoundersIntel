import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Compass,
  FolderLock,
  Layers,
  MessageSquare,
  Mic,
  TrendingUp,
} from "lucide-react";
import { Logo } from "./Logo";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { IntelligenceOrbit } from "./landing/IntelligenceOrbit";
import { SignalCascade } from "./landing/SignalCascade";
import { WorkspacePlayground } from "./landing/WorkspacePlayground";
import { CountUpMetric, Reveal } from "./landing/Reveal";

const SERVICES = [
  {
    icon: Compass,
    title: "Command center & OKRs",
    accent: "#f5b942",
    description:
      "Quarterly goal tracking, five company health pillars, decision logs, and auto-compiled board packs.",
    deliverables: ["OKRs & check-ins", "Board pack builder", "Decision archive"],
  },
  {
    icon: BarChart3,
    title: "AI CFO & forecasting",
    accent: "#4cc38a",
    description:
      "Base, upside, and downside forecasts with automated P&L, cash flow, balance sheet, and risk alerts.",
    deliverables: ["3-statement view", "What-if hiring", "Runway protection"],
  },
  {
    icon: FolderLock,
    title: "Fundraising OS",
    accent: "#56b4e9",
    description:
      "Dynamic cap table, SAFE and priced-round dilution simulator, due diligence checklists, and tracked data rooms.",
    deliverables: ["Dilution modeling", "Watermarked links", "Investor pipeline"],
  },
  {
    icon: Mic,
    title: "Pitch practice",
    accent: "#ec6fa6",
    description:
      "Multi-turn partner grilling calibrated to Pre-seed, Seed, Series A, or Growth with weak-point rubrics.",
    deliverables: ["Stage Q&A banks", "Partner verdicts", "Voice & text mode"],
  },
  {
    icon: MessageSquare,
    title: "AI co-founder chat",
    accent: "#9b87f5",
    description:
      "Real-time streaming strategic guidance grounded directly in your live metrics, tasks, and burn rate.",
    deliverables: ["Live streaming", "Context citations", "Risk radar"],
  },
  {
    icon: Layers,
    title: "Investor portal & DNA",
    accent: "#d4d4d8",
    description:
      "Shareable read-only investor updates paired with readiness scoring against real SaaS operating ranges.",
    deliverables: ["Read-only links", "Unit economics", "Pitch desk"],
  },
];

const MARKET_COUNTS = [
  { target: 260, suffix: "+", label: "Global and India investor profiles" },
  { target: 500, suffix: "", label: "Historical funding rounds indexed" },
  { target: 21, suffix: "", label: "Stage-wise SaaS benchmark metrics" },
];

export function LandingPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");

  const handleGetStarted = (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = email.trim();
    if (trimmed) {
      navigate(`/signup?email=${encodeURIComponent(trimmed)}`);
    } else {
      navigate("/signup");
    }
  };

  return (
    <div className="dark min-h-screen bg-background text-foreground flex flex-col">
      {/* Minimal sticky header */}
      <header className="sticky top-0 z-30 h-16 border-b border-border bg-background/80 backdrop-blur-md">
        <div className="max-w-[1200px] mx-auto h-full px-5 md:px-8 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
            aria-label="FoundersIntel home"
          >
            <Logo size="md" />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm text-muted-foreground">
            <a href="#platform" className="hover:text-foreground transition-colors">
              Platform
            </a>
            <a href="#services" className="hover:text-foreground transition-colors">
              Services
            </a>
            <a href="#workflows" className="hover:text-foreground transition-colors">
              Workflows
            </a>
          </nav>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Sign in
            </button>
            <Button size="sm" onClick={() => navigate("/signup")} className="h-9 px-4 rounded-lg">
              Start free
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero permanently framed in Ember Graphite Dark */}
        <section id="platform" className="relative overflow-hidden px-5 md:px-8 pt-12 md:pt-16 pb-20 md:pb-24">
          <div
            aria-hidden="true"
            className="pointer-events-none select-none block absolute inset-x-0 top-0 h-[760px] z-0 overflow-hidden"
          >
            <img
              src="/hero-ambient.jpg"
              alt=""
              decoding="async"
              className="w-full h-full object-cover object-top opacity-95"
              style={{
                maskImage:
                  "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.88) 55%, rgba(0,0,0,0) 100%)",
                WebkitMaskImage:
                  "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.88) 55%, rgba(0,0,0,0) 100%)",
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(to bottom, rgba(20,20,21,0.18) 0%, rgba(20,20,21,0.06) 45%, rgba(20,20,21,1) 96%)",
              }}
            />
          </div>

          <div className="relative z-10 max-w-[1160px] mx-auto flex flex-col items-center text-center">
            <Reveal delay={0}>
              <div className="inline-flex items-center gap-2 h-8 px-3.5 rounded-full border border-border bg-card/80 text-xs text-muted-foreground mb-7">
                <span className="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
                <span>Operating intelligence for founders</span>
              </div>
            </Reveal>

            <Reveal delay={70}>
              <h1 className="text-[38px] sm:text-5xl md:text-[66px] font-medium leading-[1.03] tracking-[-0.032em] max-w-[860px] text-balance">
                Every core startup function, connected to one brain
              </h1>
            </Reveal>

            <Reveal delay={140}>
              <p className="mt-6 text-base md:text-[18px] leading-[1.6] text-muted-foreground max-w-[580px] text-balance">
                FoundersIntel links strategy, financial forecasting, fundraising, pitch rehearsal,
                and investor updates so every decision uses the same live numbers.
              </p>
            </Reveal>

            <Reveal delay={210} className="w-full flex flex-col items-center">
              <form
                onSubmit={handleGetStarted}
                className="mt-9 w-full max-w-[460px] flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-1.5 rounded-xl border border-border bg-card/95"
              >
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Work email"
                  aria-label="Work email"
                  className="border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 h-10 px-3 text-sm"
                />
                <Button type="submit" className="h-10 px-5 rounded-lg shrink-0 gap-2">
                  <span>Get started</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.6} />
                </Button>
              </form>
              <p className="mt-3 text-xs text-muted-foreground">
                Free workspace setup · No credit card required
              </p>
            </Reveal>

            {/* Animated 60fps Canvas Orbital Brain */}
            <Reveal delay={280} className="w-full mt-10 md:mt-12">
              <IntelligenceOrbit forceDark />
            </Reveal>
          </div>
        </section>

        {/* Cross-service live ripple diagram */}
        <section id="workflows" className="px-5 md:px-8 py-24 md:py-28 border-t border-border bg-sidebar">
          <div className="max-w-[1120px] mx-auto text-center space-y-12">
            <Reveal>
              <div className="max-w-[680px] mx-auto space-y-4">
                <h2 className="text-3xl sm:text-4xl md:text-[52px] font-normal leading-[1.06] tracking-[-0.028em]">
                  One decision ripples everywhere
                </h2>
                <p className="text-base text-muted-foreground">
                  Choose a real company event below and watch how finance, execution, and
                  fundraising adjust automatically.
                </p>
              </div>
            </Reveal>

            <Reveal delay={100}>
              <SignalCascade forceDark />
            </Reveal>
          </div>
        </section>

        {/* Full Services Catalog */}
        <section id="services" className="px-5 md:px-8 py-24 md:py-28 border-t border-border">
          <div className="max-w-[1120px] mx-auto space-y-14">
            <Reveal>
              <div className="text-center max-w-[680px] mx-auto space-y-4">
                <h2 className="text-3xl sm:text-4xl md:text-[52px] font-normal leading-[1.06] tracking-[-0.028em]">
                  Services built for founders
                </h2>
                <p className="text-base text-muted-foreground">
                  Six integrated capabilities designed to take your team from early validation to
                  board-ready fundraising.
                </p>
              </div>
            </Reveal>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 border-t border-l border-border">
              {SERVICES.map(({ icon: Icon, title, accent, description, deliverables }, idx) => (
                <Reveal key={title} delay={(idx % 3) * 70}>
                  <div className="h-full p-7 border-r border-b border-border bg-card/70 dark:bg-background hover:bg-card transition-colors duration-200 flex flex-col justify-between gap-6">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span
                          className="w-9 h-9 rounded-lg flex items-center justify-center border border-border/70 bg-background"
                          style={{ color: accent }}
                        >
                          <Icon className="w-4 h-4" strokeWidth={1.7} />
                        </span>
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: accent }}
                          aria-hidden="true"
                        />
                      </div>
                      <h3 className="text-base font-medium tracking-[-0.01em]">{title}</h3>
                      <p className="text-sm leading-[1.6] text-muted-foreground">{description}</p>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-border/70">
                      {deliverables.map((d) => (
                        <span
                          key={d}
                          className="font-mono text-[11px] text-muted-foreground px-2 py-0.5 rounded bg-card border border-border"
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Interactive draggable workspace playground */}
        <section className="px-5 md:px-8 py-24 md:py-28 border-t border-border bg-sidebar">
          <div className="max-w-[1120px] mx-auto text-center space-y-12">
            <Reveal>
              <div className="max-w-[680px] mx-auto space-y-4">
                <h2 className="text-3xl sm:text-4xl md:text-[52px] font-normal leading-[1.06] tracking-[-0.028em]">
                  Shape how you think
                </h2>
                <p className="text-base text-muted-foreground">
                  Switch across strategy, finance, and fundraising cards — drag any card on desktop
                  to organize your mental model.
                </p>
              </div>
            </Reveal>

            <Reveal delay={100}>
              <WorkspacePlayground />
            </Reveal>
          </div>
        </section>

        {/* Market datasets count-up band (exact real seeded counts) */}
        <section className="px-5 md:px-8 py-20 border-t border-border">
          <div className="max-w-[1000px] mx-auto text-center">
            <Reveal>
              <div className="inline-flex items-center gap-2 text-xs text-muted-foreground mb-4">
                <TrendingUp className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>Built-in reference data</span>
              </div>
              <h2 className="text-3xl md:text-[42px] font-normal tracking-[-0.025em]">
                Calibrated against real markets
              </h2>
            </Reveal>

            <div className="mt-12 grid grid-cols-1 sm:grid-cols-3 gap-8">
              {MARKET_COUNTS.map((item, idx) => (
                <Reveal key={item.label} delay={idx * 80}>
                  <div className="space-y-1.5">
                    <p className="text-4xl md:text-5xl font-normal tracking-[-0.03em]">
                      <CountUpMetric target={item.target} suffix={item.suffix} />
                    </p>
                    <p className="text-sm text-muted-foreground">{item.label}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="px-5 md:px-8 py-24 md:py-32 border-t border-border bg-sidebar">
          <Reveal>
            <div className="max-w-[680px] mx-auto text-center flex flex-col items-center">
              <Logo size="lg" showText={false} />
              <h2 className="mt-6 text-3xl sm:text-4xl md:text-[48px] font-normal leading-[1.06] tracking-[-0.025em] text-balance">
                Build with clearer signal every week
              </h2>
              <p className="mt-4 text-sm md:text-base text-muted-foreground max-w-[460px]">
                Open your free FoundersIntel workspace and bring strategy, finance, and fundraising
                into one rhythm.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Button
                  size="lg"
                  onClick={() => navigate("/signup")}
                  className="h-11 px-6 rounded-lg gap-2"
                >
                  <span>Create workspace</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.6} />
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => navigate("/login")}
                  className="h-11 px-6 rounded-lg"
                >
                  Sign in
                </Button>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      {/* Quiet single-row footer */}
      <footer className="border-t border-border bg-background">
        <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Logo size="sm" />
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <button
                type="button"
                onClick={() => navigate("/login")}
                className="hover:text-foreground transition-colors"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => navigate("/signup")}
                className="hover:text-foreground transition-colors"
              >
                Create account
              </button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Interactive previews use illustrative figures.
          </p>
        </div>
      </footer>
    </div>
  );
}
