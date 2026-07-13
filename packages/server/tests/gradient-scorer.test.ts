import { describe, it, expect } from "vitest";
import { computeGradientScore, sessionIsSafe } from "../src/engine/gradient-scorer.js";

describe("computeGradientScore", () => {
  it("uses the protective regime below the safe threshold", () => {
    const result = computeGradientScore(0.2);
    expect(result.regime).toBe("protective");
    // weight = ALPHA / (pa + EPSILON) = 1 / (0.2 + 0.01)
    expect(result.weight).toBeCloseTo(1 / 0.21, 5);
  });

  it("uses the expansive regime at and above the safe threshold", () => {
    const atThreshold = computeGradientScore(0.5);
    expect(atThreshold.regime).toBe("expansive");
    expect(atThreshold.weight).toBeCloseTo(Math.log(1.5), 5);

    const aboveThreshold = computeGradientScore(0.9);
    expect(aboveThreshold.regime).toBe("expansive");
    expect(aboveThreshold.weight).toBeCloseTo(Math.log(1.9), 5);
  });

  it("diverges as PA approaches zero in the protective regime", () => {
    const nearZero = computeGradientScore(0.001);
    const farther = computeGradientScore(0.3);
    expect(nearZero.weight).toBeGreaterThan(farther.weight);
    expect(nearZero.weight).toBeGreaterThan(10); // 1 / (0.001 + 0.01) ≈ 90.9
  });

  it("is bounded and has diminishing returns in the expansive regime", () => {
    const mid = computeGradientScore(0.6);
    const high = computeGradientScore(0.99);
    expect(high.weight).toBeGreaterThan(mid.weight);
    expect(high.weight).toBeLessThan(1); // log(1.99) < 1
  });

  it("guards against division by zero at PA = 0", () => {
    const result = computeGradientScore(0);
    expect(Number.isFinite(result.weight)).toBe(true);
    expect(result.regime).toBe("protective");
  });
});

describe("sessionIsSafe", () => {
  it("returns true for an empty session (nothing to protect against)", () => {
    expect(sessionIsSafe([])).toBe(true);
  });

  it("returns true when every PA value is at or above the safe threshold", () => {
    expect(sessionIsSafe([0.5, 0.7, 0.99])).toBe(true);
  });

  it("returns false when any PA value is below the safe threshold", () => {
    expect(sessionIsSafe([0.9, 0.8, 0.2])).toBe(false);
  });

  it("is driven by the minimum PA in the session, not the average", () => {
    // average would be ~0.6 (safe), but the single low value should still trip it
    expect(sessionIsSafe([0.95, 0.95, 0.05])).toBe(false);
  });
});
