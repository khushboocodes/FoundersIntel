import { lazy } from "react";
import { HubShell } from "./common/HubShell";

const Settings = lazy(() => import("./Settings").then((m) => ({ default: m.Settings })));
const PaymentSimulator = lazy(() =>
  import("./PaymentSimulator").then((m) => ({ default: m.PaymentSimulator })),
);

export function SettingsHub() {
  return (
    <HubShell
      defaultTab="general"
      tabs={[
        { id: "general", label: "General & audit", content: <Settings /> },
        { id: "billing", label: "Billing & plans", content: <PaymentSimulator /> },
      ]}
    />
  );
}
