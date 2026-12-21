import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";

interface OrbitService {
  id: string;
  label: string;
  darkColor: string;
  lightColor: string;
  headline: string;
  description: string;
  outputs: string[];
}

const ORBIT_SERVICES: OrbitService[] = [
  {
    id: "command",
    label: "Command Center",
    darkColor: "#f5b942",
    lightColor: "#d97706",
    headline: "Company strategy in one live rhythm",
    description:
      "Connect quarterly OKRs, five operational health pillars, decision logs, and auto-compiled board packs without chasing status updates.",
    outputs: ["OKR tracking", "Board packs", "Decision logs"],
  },
  {
    id: "cfo",
    label: "AI CFO",
    darkColor: "#4cc38a",
    lightColor: "#059669",
    headline: "Forecasts that react to every decision",
    description:
      "Run base, upside, and downside scenarios across revenue, hiring, and burn while keeping P&L, cash flow, and runway alerts up to date.",
    outputs: ["3-statement model", "What-if scenarios", "Burn alerts"],
  },
  {
    id: "fundraising",
    label: "Fundraising OS",
    darkColor: "#56b4e9",
    lightColor: "#0284c7",
    headline: "Equity, diligence, and investor outreach",
    description:
      "Model SAFEs and priced-round dilution, share expiring watermarked data rooms, and track every partner conversation from intro to close.",
    outputs: ["Cap table", "Dilution simulator", "Data rooms"],
  },
  {
    id: "pitch",
    label: "Pitch Practice",
    darkColor: "#ec6fa6",
    lightColor: "#db2777",
    headline: "Partner-level rehearsal before the room",
    description:
      "Practice multi-turn Q&A calibrated to Pre-seed, Seed, Series A, or Growth with weak-point rubrics and targeted follow-up grilling.",
    outputs: ["Stage question banks", "Rubric verdicts", "Voice & text Q&A"],
  },
  {
    id: "dna",
    label: "Company DNA",
    darkColor: "#9b87f5",
    lightColor: "#7c3aed",
    headline: "Grounded against real SaaS benchmarks",
    description:
      "Evaluate gross margin, NRR, burn multiple, and CAC payback alongside curated stage-wise market operating ranges.",
    outputs: ["Readiness score", "Unit economics", "Market benchmarks"],
  },
  {
    id: "portal",
    label: "Investor Portal",
    darkColor: "#d4d4d8",
    lightColor: "#44403c",
    headline: "Transparent updates without deck busywork",
    description:
      "Share a clean read-only metrics view with angels and institutional partners while keeping sensitive workspace controls private.",
    outputs: ["Shareable links", "Live KPI feed", "Pitch desk"],
  },
];

interface Pulse {
  nodeIdx: number;
  t: number;
  speed: number;
  dir: 1 | -1;
}

/**
 * Theme-aware 60fps Canvas orbital hub linking all six FoundersIntel services to one shared brain.
 */
export function IntelligenceOrbit({ forceDark = false }: { forceDark?: boolean }) {
  const { resolvedTheme } = useTheme();
  const isDark = forceDark ? true : resolvedTheme !== "light";
  const isDarkRef = useRef(isDark);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [activeId, setActiveId] = useState<string>(ORBIT_SERVICES[0].id);
  const [isPaused, setIsPaused] = useState(false);
  const activeIdRef = useRef(activeId);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    isDarkRef.current = isDark;
  }, [isDark]);

  // Smoothly auto-cycle through all 6 services (pauses on hover/interaction & reduced motion)
  useEffect(() => {
    if (isPaused) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveId((prev) => {
        const idx = ORBIT_SERVICES.findIndex((s) => s.id === prev);
        return ORBIT_SERVICES[(idx + 1) % ORBIT_SERVICES.length].id;
      });
    }, 3200);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const activeService = ORBIT_SERVICES.find((s) => s.id === activeId) ?? ORBIT_SERVICES[0];
  const colorOf = (svc: OrbitService) => (isDark ? svc.darkColor : svc.lightColor);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let raf = 0;
    let angleOffset = 0;

    const pulses: Pulse[] = ORBIT_SERVICES.flatMap((_, idx) => [
      { nodeIdx: idx, t: (idx * 0.19) % 1, speed: 0.0042 + (idx % 3) * 0.0007, dir: 1 },
      { nodeIdx: idx, t: (idx * 0.31 + 0.5) % 1, speed: 0.0031 + (idx % 2) * 0.0008, dir: -1 },
    ]);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const draw = () => {
      const dark = isDarkRef.current;
      const width = canvas.getBoundingClientRect().width;
      const height = canvas.getBoundingClientRect().height;
      const cx = width / 2;
      const cy = height / 2;
      const rx = Math.min(width * 0.37, 360);
      const ry = Math.min(height * 0.34, 140);

      ctx.clearRect(0, 0, width, height);

      const ringOuter = dark ? "rgba(237, 237, 237, 0.09)" : "rgba(28, 25, 23, 0.13)";
      const ringInner = dark ? "rgba(237, 237, 237, 0.045)" : "rgba(28, 25, 23, 0.07)";
      const tickMajor = dark ? "rgba(237, 237, 237, 0.18)" : "rgba(28, 25, 23, 0.22)";
      const tickMinor = dark ? "rgba(237, 237, 237, 0.06)" : "rgba(28, 25, 23, 0.08)";
      const splineIdle = dark ? "rgba(237, 237, 237, 0.1)" : "rgba(28, 25, 23, 0.14)";
      const pulseIdle = dark ? "rgba(237, 237, 237, 0.45)" : "rgba(28, 25, 23, 0.35)";
      const nodeBgIdle = dark ? "#141415" : "#ffffff";
      const nodeBgActive = dark ? "#19191b" : "#ffffff";
      const nodeStrokeIdle = dark ? "rgba(237, 237, 237, 0.22)" : "rgba(28, 25, 23, 0.22)";
      const labelIdle = dark ? "#85858b" : "#666057";
      const labelActive = dark ? "#ededed" : "#1c1917";
      const coreBg = dark ? "#19191b" : "#ffffff";
      const coreBorder = dark ? "rgba(237, 237, 237, 0.22)" : "rgba(28, 25, 23, 0.16)";
      const coreHalo = dark ? "rgba(237, 237, 237, 0.08)" : "rgba(217, 119, 6, 0.18)";
      const glyphColor = dark ? "#ededed" : "#1c1917";

      // Soft warm sunlit center disc in light mode for cheerfulness
      if (!dark) {
        const glow = ctx.createRadialGradient(cx, cy, 18, cx, cy, Math.max(rx, 240));
        glow.addColorStop(0, "rgba(251, 191, 36, 0.12)");
        glow.addColorStop(0.55, "rgba(16, 185, 129, 0.04)");
        glow.addColorStop(1, "rgba(252, 251, 248, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * 1.15, ry * 1.35, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Concentric drafting rings
      for (const scale of [0.42, 0.72, 1.0]) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * scale, ry * scale, 0, 0, Math.PI * 2);
        ctx.strokeStyle = scale === 1.0 ? ringOuter : ringInner;
        ctx.lineWidth = 1;
        ctx.setLineDash(scale === 0.72 ? [3, 6] : []);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Radial ticks on outer ring
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2 + angleOffset * 0.25;
        const inner = i % 8 === 0 ? 0.96 : 0.985;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rx * inner, cy + Math.sin(a) * ry * inner);
        ctx.lineTo(cx + Math.cos(a) * rx * 1.015, cy + Math.sin(a) * ry * 1.015);
        ctx.strokeStyle = i % 8 === 0 ? tickMajor : tickMinor;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      const nodes = ORBIT_SERVICES.map((svc, idx) => {
        const a = (idx / ORBIT_SERVICES.length) * Math.PI * 2 - Math.PI / 2 + angleOffset;
        return {
          svc,
          color: dark ? svc.darkColor : svc.lightColor,
          x: cx + Math.cos(a) * rx,
          y: cy + Math.sin(a) * ry,
        };
      });

      const currentActive = activeIdRef.current;

      // Curved connecting splines
      nodes.forEach(({ svc, color, x, y }, idx) => {
        const isActive = svc.id === currentActive;
        const ctrlX = (cx + x) / 2 + (idx % 2 === 0 ? 18 : -18);
        const ctrlY = (cy + y) / 2 - 14;

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.quadraticCurveTo(ctrlX, ctrlY, x, y);
        ctx.strokeStyle = isActive ? color : splineIdle;
        ctx.globalAlpha = isActive ? (dark ? 0.72 : 0.85) : 1;
        ctx.lineWidth = isActive ? 2 : 1;
        ctx.stroke();
        ctx.globalAlpha = 1;
      });

      // Flowing signal pulses along splines
      pulses.forEach((p) => {
        if (!reduceMotion) {
          p.t += p.speed;
          if (p.t >= 1) p.t -= 1;
        }
        const { svc, color, x, y } = nodes[p.nodeIdx];
        const isActive = svc.id === currentActive;
        const ctrlX = (cx + x) / 2 + (p.nodeIdx % 2 === 0 ? 18 : -18);
        const ctrlY = (cy + y) / 2 - 14;
        const u = p.dir === 1 ? p.t : 1 - p.t;
        const px = (1 - u) * (1 - u) * cx + 2 * (1 - u) * u * ctrlX + u * u * x;
        const py = (1 - u) * (1 - u) * cy + 2 * (1 - u) * u * ctrlY + u * u * y;

        ctx.beginPath();
        ctx.arc(px, py, isActive ? 3.5 : 2.1, 0, Math.PI * 2);
        ctx.fillStyle = isActive ? color : dark ? pulseIdle : color;
        ctx.globalAlpha = isActive ? 0.95 : dark ? 0.45 : 0.5;
        ctx.fill();
        ctx.globalAlpha = 1;
      });

      // Outer service nodes
      nodes.forEach(({ svc, color, x, y }) => {
        const isActive = svc.id === currentActive;

        if (isActive) {
          ctx.beginPath();
          ctx.arc(x, y, 22, 0, Math.PI * 2);
          ctx.strokeStyle = color;
          ctx.globalAlpha = dark ? 0.28 : 0.35;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        ctx.beginPath();
        ctx.arc(x, y, isActive ? 11 : 7.5, 0, Math.PI * 2);
        ctx.fillStyle = isActive ? nodeBgActive : nodeBgIdle;
        ctx.fill();
        ctx.strokeStyle = isActive ? color : dark ? nodeStrokeIdle : color;
        ctx.lineWidth = isActive ? 2.2 : 1.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x, y, isActive ? 4.2 : 2.8, 0, Math.PI * 2);
        ctx.fillStyle = isActive ? color : dark ? "rgba(237,237,237,0.55)" : color;
        ctx.fill();

        ctx.font = isActive
          ? '500 12.5px "IBM Plex Sans", sans-serif'
          : '400 12px "IBM Plex Sans", sans-serif';
        ctx.textAlign = "center";
        ctx.fillStyle = isActive ? labelActive : labelIdle;
        const labelY = y < cy ? y - 22 : y + 26;
        ctx.fillText(svc.label, x, labelY);
      });

      // Central FoundersIntel core node
      const coreR = 34;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR + 10, 0, Math.PI * 2);
      ctx.strokeStyle = coreHalo;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.save();
      if (!dark) {
        ctx.shadowColor = "rgba(28, 25, 23, 0.12)";
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 6;
      }
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fillStyle = coreBg;
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.strokeStyle = coreBorder;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Drawn geometric "F." brand glyph inside core
      ctx.save();
      ctx.translate(cx - 11, cy - 11);
      ctx.fillStyle = glyphColor;
      ctx.beginPath();
      ctx.moveTo(1, 1);
      ctx.lineTo(20, 1);
      ctx.lineTo(16.8, 6.2);
      ctx.lineTo(1, 6.2);
      ctx.closePath();
      ctx.fill();

      ctx.fillRect(1, 8.8, 5.4, 12.4);

      ctx.beginPath();
      ctx.moveTo(8.2, 8.8);
      ctx.lineTo(16.2, 8.8);
      ctx.lineTo(13.2, 13.8);
      ctx.lineTo(8.2, 13.8);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.arc(14.5, 18.2, 2.7, 0, Math.PI * 2);
      ctx.fillStyle = dark ? "#ededed" : "#d97706";
      ctx.fill();
      ctx.restore();

      if (!reduceMotion) {
        angleOffset += 0.00085;
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div
      className="w-full max-w-[1040px] mx-auto space-y-5"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="relative h-[300px] sm:h-[340px] w-full">
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          style={{
            maskImage:
              "radial-gradient(ellipse 78% 78% at 50% 50%, #000 72%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 78% 78% at 50% 50%, #000 72%, transparent 100%)",
          }}
          aria-label="Interactive orbital diagram showing six FoundersIntel services linked to one shared company brain"
        />
      </div>

      {/* Interactive service pill tabs */}
      <div
        className="flex flex-wrap items-center justify-center gap-2"
        role="tablist"
        aria-label="FoundersIntel connected services"
      >
        {ORBIT_SERVICES.map((svc) => {
          const isActive = svc.id === activeId;
          const swatch = colorOf(svc);
          return (
            <button
              key={svc.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveId(svc.id)}
              onMouseEnter={() => setActiveId(svc.id)}
              className={`h-9 px-3.5 rounded-full text-xs border transition-colors duration-200 flex items-center gap-2 ${
                isActive
                  ? "nav-row-active font-medium text-foreground"
                  : "border-border bg-card/80 text-muted-foreground hover:text-foreground hover:bg-card"
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: swatch }}
                aria-hidden="true"
              />
              <span>{svc.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active service card */}
      <div
        key={activeService.id}
        className="max-w-[780px] mx-auto p-6 rounded-2xl border border-border bg-card shadow-[0_12px_36px_-22px_rgba(28,25,23,0.16)] dark:shadow-none text-left flex flex-col sm:flex-row sm:items-center justify-between gap-5 landing-card-pop"
      >
        <div className="space-y-1.5 max-w-[490px]">
          <p className="text-xs font-mono text-muted-foreground flex items-center gap-2">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: colorOf(activeService) }}
              aria-hidden="true"
            />
            {activeService.label}
          </p>
          <h3 className="text-lg font-medium tracking-[-0.015em] text-foreground">
            {activeService.headline}
          </h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {activeService.description}
          </p>
        </div>

        <div className="flex sm:flex-col flex-wrap gap-2 shrink-0">
          {activeService.outputs.map((item) => (
            <span
              key={item}
              className="font-mono text-[11px] px-2.5 py-1 rounded-md border border-border bg-secondary/70 text-foreground/80 whitespace-nowrap"
            >
              {item}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
