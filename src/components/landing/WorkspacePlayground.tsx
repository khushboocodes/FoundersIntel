import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { GripHorizontal } from "lucide-react";

type StageMode = "strategy" | "finance" | "fundraising";

interface DraggableNote {
  id: string;
  tag: string;
  color: string;
  title: string;
  body: string;
  meta: string;
  initX: number;
  initY: number;
}

const STAGE_CARDS: Record<StageMode, DraggableNote[]> = {
  strategy: [
    {
      id: "okr",
      tag: "OKRs",
      color: "#f5b942",
      title: "Q4 growth objective",
      body: "Reach 120 active teams with net dollar retention above 115%",
      meta: "74% complete · On track",
      initX: 36,
      initY: 36,
    },
    {
      id: "board",
      tag: "Board pack",
      color: "#56b4e9",
      title: "Auto-compiled snapshot",
      body: "Financials, hiring updates, risks, and decision log ready in one view",
      meta: "Version 3 · Updated live",
      initX: 320,
      initY: 118,
    },
    {
      id: "decision",
      tag: "Decision log",
      color: "#4cc38a",
      title: "Shift to mid-market motion",
      body: "Shorter payback cycle than enterprise with 2.1x higher ACV than SMB",
      meta: "Outcome validated",
      initX: 590,
      initY: 42,
    },
  ],
  finance: [
    {
      id: "runway",
      tag: "Runway alert",
      color: "#4cc38a",
      title: "23 months remaining",
      body: "Base burn stays inside plan with optional cushion under hiring freeze",
      meta: "Threshold >= 18 mo",
      initX: 44,
      initY: 48,
    },
    {
      id: "statements",
      tag: "3-statement",
      color: "#f5b942",
      title: "P&L & cash flow synced",
      body: "Operating margins and balance sheet cash bridge update each period",
      meta: "Gross margin 79%",
      initX: 332,
      initY: 122,
    },
    {
      id: "scenario",
      tag: "What-if lab",
      color: "#ec6fa6",
      title: "Pricing +8% test",
      body: "Projects faster break-even by 4 months assuming steady conversion",
      meta: "Scenario saved",
      initX: 602,
      initY: 38,
    },
  ],
  fundraising: [
    {
      id: "captable",
      tag: "Cap table",
      color: "#56b4e9",
      title: "SAFE + priced model",
      body: "Compare dilution across pre-money caps and option pool refreshes",
      meta: "Founders 68% post-seed",
      initX: 38,
      initY: 50,
    },
    {
      id: "room",
      tag: "Data room",
      color: "#9b87f5",
      title: "Expiring partner link",
      body: "Watermarked access with per-viewer timestamps and audit history",
      meta: "Expires in 14 days",
      initX: 328,
      initY: 126,
    },
    {
      id: "directory",
      tag: "VC directory",
      color: "#f5b942",
      title: "Curated investor matches",
      body: "Filter 260+ global and India firms by stage, sector, and check size",
      meta: "500 rounds benchmarked",
      initX: 598,
      initY: 44,
    },
  ],
};

/**
 * Interactive draggable card canvas inspired by founderos.sh's workspace stage.
 */
const STAGE_MODES: StageMode[] = ["strategy", "finance", "fundraising"];

export function WorkspacePlayground() {
  const [mode, setMode] = useState<StageMode>("strategy");
  const [isPaused, setIsPaused] = useState(false);
  const [offsets, setOffsets] = useState<Record<string, { x: number; y: number }>>({});
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Auto-cycle modes unless user hovers or drags a card
  useEffect(() => {
    if (isPaused) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = window.setInterval(() => {
      if (dragRef.current) return;
      setMode((prev) => STAGE_MODES[(STAGE_MODES.indexOf(prev) + 1) % STAGE_MODES.length]);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const cards = STAGE_CARDS[mode];

  const getPos = (card: DraggableNote) => offsets[card.id] ?? { x: card.initX, y: card.initY };

  const handlePointerDown = (card: DraggableNote, e: ReactPointerEvent<HTMLDivElement>) => {
    const pos = getPos(card);
    dragRef.current = {
      id: card.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;
    const bounds = stage.getBoundingClientRect();
    const maxX = Math.max(0, bounds.width - 270);
    const maxY = Math.max(0, bounds.height - 165);
    const nx = Math.max(12, Math.min(maxX, drag.origX + (e.clientX - drag.startClientX)));
    const ny = Math.max(12, Math.min(maxY, drag.origY + (e.clientY - drag.startClientY)));
    setOffsets((prev) => ({ ...prev, [drag.id]: { x: nx, y: ny } }));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div
      className="w-full max-w-[1040px] mx-auto space-y-6"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="flex flex-wrap items-center justify-center gap-2" role="tablist">
        {(
          [
            { id: "strategy", label: "Strategy" },
            { id: "finance", label: "Finance" },
            { id: "fundraising", label: "Fundraising" },
          ] as const
        ).map((tab) => {
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMode(tab.id)}
              className={`h-9 px-4 rounded-full text-xs border transition-colors duration-200 ${
                active
                  ? "nav-row-active font-medium text-foreground"
                  : "border-border bg-card/50 text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Desktop draggable stage */}
      <div
        ref={stageRef}
        className="hidden md:block relative h-[320px] w-full rounded-2xl border border-border bg-card/60 dark:bg-sidebar overflow-hidden"
        style={{
          backgroundImage:
            "radial-gradient(rgba(120,113,108,0.18) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      >
        {cards.map((card) => {
          const pos = getPos(card);
          return (
            <div
              key={card.id}
              onPointerDown={(e) => handlePointerDown(card, e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
              }}
              className="absolute top-0 left-0 w-[264px] p-5 rounded-xl border border-border bg-card/95 backdrop-blur-sm shadow-[0_14px_34px_-18px_rgba(28,25,23,0.2)] dark:shadow-[0_18px_48px_-24px_rgba(0,0,0,0.85)] cursor-grab active:cursor-grabbing select-none touch-none text-left space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono text-muted-foreground flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: card.color }}
                  />
                  {card.tag}
                </span>
                <GripHorizontal className="w-3.5 h-3.5 text-muted-foreground/60" />
              </div>
              <h4 className="text-sm font-medium text-foreground">{card.title}</h4>
              <p className="text-xs text-muted-foreground leading-relaxed">{card.body}</p>
              <p className="text-[11px] font-mono pt-1 text-foreground/80">{card.meta}</p>
            </div>
          );
        })}

        <p className="absolute bottom-3 right-4 text-[11px] font-mono text-muted-foreground pointer-events-none">
          Drag cards to rearrange
        </p>
      </div>

      {/* Mobile clean stack fallback */}
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {cards.map((card) => (
          <div
            key={card.id}
            className="p-4 rounded-xl border border-border bg-card text-left space-y-2"
          >
            <span className="text-[11px] font-mono text-muted-foreground flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: card.color }} />
              {card.tag}
            </span>
            <h4 className="text-sm font-medium">{card.title}</h4>
            <p className="text-xs text-muted-foreground leading-relaxed">{card.body}</p>
            <p className="text-[11px] font-mono text-foreground/80">{card.meta}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
