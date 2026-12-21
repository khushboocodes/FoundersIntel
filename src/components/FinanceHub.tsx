import { lazy } from "react";
import { HubShell } from "./common/HubShell";

const CfoIntelligence = lazy(() =>
  import("./CfoIntelligence").then((m) => ({ default: m.CfoIntelligence })),
);
const Analytics = lazy(() => import("./Analytics").then((m) => ({ default: m.Analytics })));
const BudgetOptimizer = lazy(() =>
  import("./BudgetOptimizer").then((m) => ({ default: m.BudgetOptimizer })),
);

export function FinanceHub() {
  return (
    <HubShell
      defaultTab="cfo"
      tabs={[
        { id: "cfo", label: "AI CFO", content: <CfoIntelligence /> },
        { id: "overview", label: "Analytics & records", content: <Analytics /> },
        { id: "budget", label: "Budget allocation", content: <BudgetOptimizer /> },
      ]}
    />
  );
}
