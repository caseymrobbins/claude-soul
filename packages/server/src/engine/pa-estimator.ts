import type { SignalType } from "../types/learning-types.js";

/**
 * PA_BASE: per-signal-type base estimate of the user's Perceived Agency
 * in the interaction — i.e., how well the user's ability to get what
 * they came for is being served at the moment this signal fires.
 *
 * These are prior estimates, not measurements. The confidence score from
 * signal-extractor.ts modulates each value slightly (see estimatePA).
 *
 * Protective signals (PA < 0.5): the user is not being well-served.
 * Expansive signals (PA >= 0.5): the user is being well-served.
 *
 * depth_change is treated as neutral (0.5) because signal-extractor.ts
 * does not distinguish expansion from contraction in the signal type.
 * A future refinement could parse direction from the evidence string.
 */
const PA_BASE: Record<SignalType, number> = {
  confusion:     0.05,  // user is lost; near-zero agency to get what they need
  rephrasing:    0.15,  // had to rephrase = was misunderstood
  correction:    0.20,  // explicit correction = goal wasn't served
  disengagement: 0.25,  // short reply after long response = giving up
  depth_change:  0.50,  // direction unknown from type alone; treat as neutral
  topic_shift:   0.50,  // neutral; user redirected, not necessarily dissatisfied
  gratitude:     0.85,  // user happy with outcome
  success:       0.95,  // task completed and acknowledged
  tension_resolved:   0.80,  // a structural conflict between frameworks was worked through
  boundary_respected: 0.75,  // the agent held a boundary and the user was well-served by it
};

/**
 * Estimate PA_user for a single signal.
 *
 * Modulation rule:
 *   - Protective signals (PA < 0.5): high confidence lowers PA further
 *     (a high-confidence correction is worse than a marginal one).
 *   - Expansive signals (PA >= 0.5): high confidence raises PA further
 *     (a high-confidence success is better than a marginal one).
 *
 * The modulation is bounded and gentle: at most ±15% from base.
 */
export function estimatePA(signalType: SignalType, confidence: number): number {
  const base = PA_BASE[signalType] ?? 0.50;

  if (base < 0.5) {
    // Higher confidence in a bad signal = lower PA
    // At confidence 0.5: no change. At confidence 1.0: base * 0.85.
    const adjusted = base * (1 - 0.3 * (confidence - 0.5));
    return Math.max(0.01, adjusted);
  } else {
    // Higher confidence in a good signal = higher PA
    // At confidence 0.5: no change. At confidence 1.0: base + small upward nudge.
    const adjusted = base + 0.1 * (confidence - 0.5) * (1 - base);
    return Math.min(0.99, adjusted);
  }
}
