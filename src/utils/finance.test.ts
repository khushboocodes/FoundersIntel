import { describe, it, expect } from "vitest";
import {
  calculateLtvCacRatio,
  calculateNetBurn,
  calculateRunwayMonths,
} from "./finance";

describe("Financial Calculation Utilities", () => {
  it("computes net burn and clamps profitable months to zero", () => {
    expect(calculateNetBurn(165000, 124000)).toBe(41000);
    expect(calculateNetBurn(100000, 150000)).toBe(0);
  });

  it("computes runway months accurately", () => {
    expect(calculateRunwayMonths(3800000, 41000)).toBe(92.7);
    expect(calculateRunwayMonths(500000, 0)).toBe(24);
    expect(calculateRunwayMonths(0, 40000)).toBe(0);
  });

  it("computes LTV/CAC ratio safely", () => {
    expect(calculateLtvCacRatio(2400, 320)).toBe(7.5);
    expect(calculateLtvCacRatio(2400, 0)).toBe(0);
  });
});
