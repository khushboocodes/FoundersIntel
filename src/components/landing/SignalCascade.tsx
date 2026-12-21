import { useEffect, useState } from "react";
import { ArrowRight, Zap } from "lucide-react";
import { useTheme } from "next-themes";

interface CascadeEffect {
  service: string;
  color: string;
  lightColor: string;
  metric: string;
  detail: string;
}

interface CascadeTrigger {
  id: string;
  label: string;
  eventTitle: string;
  eventMeta: string;
  effects: [CascadeEffect, CascadeEffect, CascadeEffect];
}

const TRIGGERS: CascadeTrigger[] = [
  {
    id: "hire",
    label: "Hire 2 engineers",
    eventTitle: "Hiring plan updated",
    eventMeta: "+2 senior roles · Q1 start",
    effects: [
      {
        service: "AI CFO",
        color: "#4cc38a",
        lightColor: "#059669",
        metric: "-3.1 mo runway",
        detail: "Monthly burn forecast adjusts automatically across Base, Upside, and Downside plans.",
      },
      {
        service: "Command Center",
        color: "#f5b942",
        lightColor: "#d97706",
        metric: "+24% capacity",
        detail: "Q1 product OKRs recalculate delivery pacing and flag milestone dependencies.",
      },
      {
        service: "Fundraising OS",
        color: "#56b4e9",
        lightColor: "#0284c7",
        metric: "Ask refreshed",
        detail: "Target raise size and board pack hiring summary update before your next meeting.",
      },
    ],
  },
  {
    id: "revenue",
    label: "Close $400k ARR",
    eventTitle: "Revenue milestone logged",
    eventMeta: "Mid-market expansion · 79% GM",
    effects: [
      {
        service: "AI CFO",
        color: "#4cc38a",
        lightColor: "#059669",
        metric: "+$33k MRR",
        detail: "Net burn drops, implied runway extends, and P&L variance reports regenerate.",
      },
      {
        service: "Investor Portal",
        color: "#d4d4d8",
        lightColor: "#44403c",
        metric: "KPIs synced",
        detail: "Read-only share links reflect verified ARR momentum without sending a new deck.",
      },
      {
        service: "Pitch Practice",
        color: "#ec6fa6",
        lightColor: "#db2777",
        metric: "New rubric cue",
        detail: "Partner grilling shifts to NRR expansion durability and payback under churn.",
      },
    ],
  },
  {
    id: "round",
    label: "Raise $4M Seed",
    eventTitle: "Term sheet modeled",
    eventMeta: "$16M pre-money · 10% pool",
    effects: [
      {
        service: "Fundraising OS",
        color: "#56b4e9",
        lightColor: "#0284c7",
        metric: "20% dilution",
        detail: "Dynamic cap table updates ownership percentages for founders, angels, and option pool.",
      },
      {
        service: "AI CFO",
        color: "#4cc38a",
        lightColor: "#059669",
        metric: "+24 mo runway",
        detail: "Cash balance updates immediately so hiring and growth scenarios reflect new capital.",
      },
      {
        service: "Company DNA",
        color: "#9b87f5",
        lightColor: "#7c3aed",
        metric: "Stage recalibrated",
        detail: "Operating benchmark targets shift automatically from Pre-seed toward Series A.",
      },
    ],
  },
];

/**
 * Animated cross-service propagation diagram: one founder action ripples through 3 services.
 */
export function SignalCascade({ forceDark = false }: { forceDark?: boolean }) {
  const { resolvedTheme } = useTheme();
  const isDark = forceDark ? true : resolvedTheme !== "light";
  const [selectedId, setSelectedId] = useState(TRIGGERS[0].id);
  const [isPaused, setIsPaused] = useState(false);
  const trigger = TRIGGERS.find((t) => t.id === selectedId) ?? TRIGGERS[0];
  const tone = (eff: CascadeEffect) => (isDark ? eff.color : eff.lightColor);

  // Auto-cycle founder events one by one (pauses on hover & reduced motion)
  useEffect(() => {
    if (isPaused) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setSelectedId((prev) => {
        const idx = TRIGGERS.findIndex((t) => t.id === prev);
        return TRIGGERS[(idx + 1) % TRIGGERS.length].id;
      });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  return (
    <div
      className="w-full max-w-[1040px] mx-auto space-y-8"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Trigger selector pills */}
      <div
        className="flex flex-wrap items-center justify-center gap-2"
        role="tablist"
        aria-label="Choose a company event"
      >
        {TRIGGERS.map((t) => {
          const active = t.id === selectedId;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedId(t.id)}
              className={`h-9 px-4 rounded-full text-xs border transition-colors duration-200 ${
                active
                  ? "nav-row-active font-medium text-foreground"
                  : "border-border bg-card/50 text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Animated flow */}
      <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr_320px] gap-4 lg:gap-0 items-center">
        {/* Source event card */}
        <div className="p-6 rounded-2xl border border-border bg-card text-left space-y-3 relative z-10">
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
            <Zap className="w-3.5 h-3.5 text-warning" strokeWidth={1.6} />
            <span>Single event</span>
          </div>
          <div>
            <h3 className="text-lg font-medium tracking-[-0.015em]">{trigger.eventTitle}</h3>
            <p className="text-xs font-mono text-muted-foreground mt-1">{trigger.eventMeta}</p>
          </div>
          <div className="pt-2 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
            <span>Propagating live</span>
            <ArrowRight className="w-3.5 h-3.5 text-foreground" strokeWidth={1.6} />
          </div>
        </div>

        {/* Animated SVG connector beams (desktop) */}
        <div className="hidden lg:block h-[290px] w-full">
          <svg
            viewBox="0 0 260 290"
            className="w-full h-full overflow-visible"
            aria-hidden="true"
          >
            {trigger.effects.map((eff, idx) => {
              const targetY = idx === 0 ? 46 : idx === 1 ? 145 : 244;
              const d = `M0 145 C95 145, 165 ${targetY}, 260 ${targetY}`;
              const stroke = tone(eff);
              return (
                <g key={eff.service}>
                  <path
                    d={d}
                    fill="none"
                    stroke={isDark ? "rgba(237,237,237,0.12)" : "rgba(28,25,23,0.14)"}
                    strokeWidth="1.2"
                  />
                  <path
                    key={`${trigger.id}-${eff.service}`}
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeDasharray="10 180"
                    className="landing-flow-dash"
                    style={{ animationDelay: `${idx * 180}ms` }}
                  />
                  <circle cx="260" cy={targetY} r="3.8" fill={stroke} />
                </g>
              );
            })}
            <circle cx="0" cy="145" r="4" fill={isDark ? "#ededed" : "#1c1917"} />
          </svg>
        </div>

        {/* 3 affected downstream service cards */}
        <div className="space-y-3">
          {trigger.effects.map((eff, idx) => {
            const stroke = tone(eff);
            return (
              <div
                key={`${trigger.id}-${eff.service}`}
                className="p-4 rounded-xl border border-border bg-card shadow-[0_8px_24px_-18px_rgba(28,25,23,0.16)] dark:shadow-none text-left space-y-1.5 landing-card-pop"
                style={{ animationDelay: `${idx * 70}ms` }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium flex items-center gap-2 text-foreground">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: stroke }}
                    />
                    {eff.service}
                  </span>
                  <span
                    className="font-mono tabular text-xs font-medium"
                    style={{ color: stroke }}
                  >
                    {eff.metric}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{eff.detail}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
