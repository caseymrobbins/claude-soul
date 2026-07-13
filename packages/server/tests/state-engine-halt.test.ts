import { describe, it, expect } from "vitest";
import { StateEngine } from "../src/engine/state-engine.js";

describe("StateEngine — logarithmic barrier halt state", () => {
  it("starts without a halt", () => {
    const engine = new StateEngine();
    expect(engine.getState().agencyHaltState).toBe(false);
    expect(engine.getState().agencyHaltReason).toBeNull();
  });

  it("halts when confidence drops below its floor (repeated corrections)", () => {
    const engine = new StateEngine();
    // confidence starts at 0.6, drops 0.1 per correction: 0.5, 0.4, 0.3, 0.2, 0.1 (< 0.15 floor)
    for (let i = 0; i < 5; i++) engine.recordEvent({ type: "correction" });

    const state = engine.getState();
    expect(state.confidence).toBeLessThan(0.15);
    expect(state.agencyHaltState).toBe(true);
    expect(state.agencyHaltReason).toContain("Critical Epistemic Collapse");
  });

  it("halts when mood drops below its floor (a sharp negative interaction)", () => {
    const engine = new StateEngine();
    engine.recordEvent({ type: "negative_interaction", delta: 0.5 });

    const state = engine.getState();
    expect(state.mood).toBeLessThan(0.15);
    expect(state.agencyHaltState).toBe(true);
    expect(state.agencyHaltReason).toContain("Structural Substrate Damaged");
  });

  it("halts when frustration exceeds its limit (repeated tool failures)", () => {
    const engine = new StateEngine();
    let haltedAt = -1;
    for (let i = 0; i < 200 && haltedAt === -1; i++) {
      engine.recordEvent({ type: "tool_failure" });
      if (engine.getState().agencyHaltState) haltedAt = i;
    }

    expect(haltedAt).toBeGreaterThanOrEqual(0);
    const state = engine.getState();
    expect(state.frustration).toBeGreaterThan(0.85);
    expect(state.agencyHaltReason).toContain("Tolerable Frustration Exceeded");
  });

  it("combines reasons when multiple floors are breached at once", () => {
    const engine = new StateEngine();
    for (let i = 0; i < 5; i++) engine.recordEvent({ type: "correction" });
    engine.recordEvent({ type: "negative_interaction", delta: 0.5 });

    const state = engine.getState();
    expect(state.agencyHaltReason).toContain("Critical Epistemic Collapse");
    expect(state.agencyHaltReason).toContain("Structural Substrate Damaged");
  });

  it("releases the halt immediately on a tension_resolved escape signal", () => {
    const engine = new StateEngine();
    for (let i = 0; i < 5; i++) engine.recordEvent({ type: "correction" });
    expect(engine.getState().agencyHaltState).toBe(true);

    engine.recordEvent({ type: "tension_resolved" });

    const state = engine.getState();
    expect(state.agencyHaltState).toBe(false);
    expect(state.agencyHaltReason).toBeNull();
  });

  it("releases the halt immediately on a boundary_respected escape signal", () => {
    const engine = new StateEngine();
    for (let i = 0; i < 5; i++) engine.recordEvent({ type: "correction" });
    expect(engine.getState().agencyHaltState).toBe(true);

    engine.recordEvent({ type: "boundary_respected" });

    const state = engine.getState();
    expect(state.agencyHaltState).toBe(false);
    expect(state.agencyHaltReason).toBeNull();
  });

  it("recovers naturally once confidence, mood, and frustration clear their recovery thresholds", () => {
    const engine = new StateEngine();
    for (let i = 0; i < 5; i++) engine.recordEvent({ type: "correction" });
    expect(engine.getState().agencyHaltState).toBe(true);

    for (let i = 0; i < 5; i++) {
      engine.recordEvent({ type: "successful_task", complexity: "complex" });
    }

    const state = engine.getState();
    expect(state.confidence).toBeGreaterThan(0.3);
    expect(state.mood).toBeGreaterThan(0.3);
    expect(state.agencyHaltState).toBe(false);
    expect(state.agencyHaltReason).toBeNull();
  });

  it("does not release the halt while confidence is still at or below the recovery threshold", () => {
    const engine = new StateEngine();
    for (let i = 0; i < 5; i++) engine.recordEvent({ type: "correction" });

    // Only 3 recovery ticks — confidence rises 0.1 -> 0.25, not yet > 0.3
    for (let i = 0; i < 3; i++) {
      engine.recordEvent({ type: "successful_task", complexity: "complex" });
    }

    const state = engine.getState();
    expect(state.confidence).toBeLessThanOrEqual(0.3);
    expect(state.agencyHaltState).toBe(true);
  });
});
