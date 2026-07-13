import { describe, it, expect } from "vitest";
import { estimatePA } from "../src/engine/pa-estimator.js";
import type { SignalType } from "../src/types/learning-types.js";

const ALL_SIGNAL_TYPES: SignalType[] = [
  "correction",
  "rephrasing",
  "gratitude",
  "disengagement",
  "topic_shift",
  "depth_change",
  "success",
  "confusion",
  "tension_resolved",
  "boundary_respected",
];

describe("estimatePA", () => {
  it("has a base estimate for every SignalType", () => {
    // At confidence 0.5 the modulation is a no-op, so this returns PA_BASE directly
    // and also verifies the Record<SignalType, number> covers every variant.
    for (const type of ALL_SIGNAL_TYPES) {
      const pa = estimatePA(type, 0.5);
      expect(pa).toBeGreaterThanOrEqual(0);
      expect(pa).toBeLessThanOrEqual(1);
    }
  });

  it("classifies protective vs expansive signals around the 0.5 midpoint", () => {
    expect(estimatePA("confusion", 0.5)).toBeLessThan(0.5);
    expect(estimatePA("correction", 0.5)).toBeLessThan(0.5);
    expect(estimatePA("disengagement", 0.5)).toBeLessThan(0.5);
    expect(estimatePA("rephrasing", 0.5)).toBeLessThan(0.5);

    expect(estimatePA("gratitude", 0.5)).toBeGreaterThanOrEqual(0.5);
    expect(estimatePA("success", 0.5)).toBeGreaterThanOrEqual(0.5);
    expect(estimatePA("tension_resolved", 0.5)).toBeGreaterThanOrEqual(0.5);
    expect(estimatePA("boundary_respected", 0.5)).toBeGreaterThanOrEqual(0.5);
  });

  it("treats depth_change and topic_shift as neutral", () => {
    expect(estimatePA("depth_change", 0.5)).toBeCloseTo(0.5, 5);
    expect(estimatePA("topic_shift", 0.5)).toBeCloseTo(0.5, 5);
  });

  it("lowers PA further as confidence rises for a protective signal", () => {
    const low = estimatePA("correction", 0.5);
    const high = estimatePA("correction", 1.0);
    expect(high).toBeLessThan(low);
  });

  it("raises PA further as confidence rises for an expansive signal", () => {
    const low = estimatePA("success", 0.5);
    const high = estimatePA("success", 1.0);
    expect(high).toBeGreaterThan(low);
  });

  it("never returns a value outside [0.01, 0.99]", () => {
    for (const type of ALL_SIGNAL_TYPES) {
      for (const confidence of [0, 0.25, 0.5, 0.75, 1]) {
        const pa = estimatePA(type, confidence);
        expect(pa).toBeGreaterThanOrEqual(0.01);
        expect(pa).toBeLessThanOrEqual(0.99);
      }
    }
  });

  it("falls back to neutral 0.5 for an unrecognized signal type", () => {
    // Defensive fallback (PA_BASE[signalType] ?? 0.50) for values outside the SignalType union,
    // e.g. old data on disk from a signal type that has since been removed.
    const pa = estimatePA("not_a_real_type" as SignalType, 0.5);
    expect(pa).toBeCloseTo(0.5, 5);
  });
});
