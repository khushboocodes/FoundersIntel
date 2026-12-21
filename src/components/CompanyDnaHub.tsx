import { lazy } from "react";
import { HubShell } from "./common/HubShell";

const StartupDNA = lazy(() => import("./StartupDNA").then((m) => ({ default: m.StartupDNA })));
const ValidationReadiness = lazy(() =>
  import("./ValidationReadiness").then((m) => ({ default: m.ValidationReadiness })),
);

export function CompanyDnaHub() {
  return (
    <HubShell
      defaultTab="profile"
      tabs={[
        { id: "profile", label: "Profile & unit economics", content: <StartupDNA /> },
        { id: "validation", label: "Readiness & benchmarks", content: <ValidationReadiness /> },
      ]}
    />
  );
}
