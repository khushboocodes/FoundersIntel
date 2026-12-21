import { lazy } from "react";
import { HubShell } from "./common/HubShell";

const Funding = lazy(() => import("./Funding").then((m) => ({ default: m.Funding })));
const FundraisingOS = lazy(() =>
  import("./FundraisingOS").then((m) => ({ default: m.FundraisingOS })),
);

export function FundraisingHub() {
  return (
    <HubShell
      defaultTab="rounds"
      tabs={[
        { id: "rounds", label: "Rounds & directory", content: <Funding /> },
        { id: "captable", label: "Cap table & data rooms", content: <FundraisingOS /> },
      ]}
    />
  );
}
