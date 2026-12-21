/** Shared financial & unit-economics calculations. */
export function calculateNetBurn(operatingCost: number, revenue: number): number {
  return Math.max(0, operatingCost - revenue);
}

export function calculateRunwayMonths(cashBalance: number, netBurn: number): number {
  if (cashBalance <= 0) return 0;
  if (netBurn <= 0) return 24;
  return Number((cashBalance / netBurn).toFixed(1));
}

export function calculateLtvCacRatio(ltv: number, cac: number): number {
  if (cac <= 0) return 0;
  return Number((ltv / cac).toFixed(1));
}
