import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { PageLoader } from "./StateViews";

export interface HubTabItem {
  id: string;
  label: string;
  content: ReactNode;
}

/**
 * Clean Graphite top tab switcher that merges related screens into one cohesive workspace
 * while keeping URL query state (?tab=...) shareable and bookmarkable.
 */
export function HubShell({ tabs, defaultTab }: { tabs: HubTabItem[]; defaultTab?: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const fallback = defaultTab ?? tabs[0]?.id ?? "";
  const requested = searchParams.get("tab") ?? fallback;
  const activeTab = tabs.find((t) => t.id === requested) ?? tabs[0];

  const handleSelect = (id: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", id);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="flex flex-col min-h-full">
      <div className="border-b border-border bg-background/95 sticky top-0 z-10 px-6 md:px-8">
        <div
          className="flex items-center gap-1 overflow-x-auto max-w-[1480px] mx-auto"
          role="tablist"
        >
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab?.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelect(tab.id)}
                className={`relative h-11 px-3 text-[13px] whitespace-nowrap transition-colors duration-150 ${
                  isActive
                    ? "text-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground font-normal"
                }`}
              >
                {tab.label}
                {isActive && (
                  <span className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-foreground" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1">
        <Suspense fallback={<PageLoader />}>{activeTab?.content}</Suspense>
      </div>
    </div>
  );
}
