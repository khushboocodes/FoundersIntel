import { lazy } from "react";
import { HubShell } from "./common/HubShell";

const AIAssistant = lazy(() => import("./AIAssistant").then((m) => ({ default: m.AIAssistant })));
const IntelligenceHub = lazy(() =>
  import("./IntelligenceHub").then((m) => ({ default: m.IntelligenceHub })),
);

export function AiLabHub() {
  return (
    <HubShell
      defaultTab="cofounder"
      tabs={[
        { id: "cofounder", label: "Co-Founder chat", content: <AIAssistant /> },
        { id: "intel", label: "Intel Lab (Citations & radar)", content: <IntelligenceHub /> },
      ]}
    />
  );
}
