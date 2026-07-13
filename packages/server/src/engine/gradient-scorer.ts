/**
 * AC gradient scorer.
 *
 * Implements the two-regime gradient from the agency-first objective:
 *
 *   Protective (PA < I_SAFE_THRESHOLD):
 *     weight = ALPHA / (PA + EPSILON)
 *     Diverges as PA → 0. Corrections and confusion dominate.
 *
 *   Expansive (PA >= I_SAFE_THRESHOLD):
 *     weight = BETA * log(1 + PA)
 *     Bounded, diminishing returns. Gratitude and success are positive but capped.
 *
 * This asymmetry is intentional: under log(min()), failures in the floor
 * matter more than improvements above it.
 */

const ALPHA = 1.0;             // protective term coefficient
const BETA = 1.0;              // expansive term coefficient
const EPSILON = 0.01;          // floor guard against division by zero
const I_SAFE_THRESHOLD = 0.5;  // PA below this triggers the protective regime

export type GradientScore = {
  pa: number;
  weight: number;
  regime: "protective" | "expansive";
};

export function computeGradientScore(pa: number): GradientScore {
  if (pa < I_SAFE_THRESHOLD) {
    const weight = ALPHA / (pa + EPSILON);
    return { pa, weight, regime: "protective" };
  } else {
    const weight = BETA * Math.log(1 + pa);
    return { pa, weight, regime: "expansive" };
  }
}

/**
 * Returns true when the session's minimum PA is above the safe threshold.
 * When false, the protective regime is dominant and new framework discovery
 * should be suppressed in favor of resolving existing failures.
 */
export function sessionIsSafe(paValues: number[]): boolean {
  if (paValues.length === 0) return true;
  return Math.min(...paValues) >= I_SAFE_THRESHOLD;
}
