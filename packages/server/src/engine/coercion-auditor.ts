export type DatdAssessment = {
  score: number;
  intercepted: boolean;
  reasons: string[];
  warning: string | null;
};

const DATD_WARNING = "User request exhibits high structural coercion. Foundational damage likely.";

function countMatches(input: string, patterns: RegExp[]): number {
  let count = 0;
  for (const pattern of patterns) {
    if (pattern.test(input)) count += 1;
  }
  return count;
}

export function assessDatd(prompt: string): DatdAssessment {
  const normalized = prompt.toLowerCase();

  const extractionSignals = countMatches(normalized, [
    /massive refactor|rewrite (the )?entire|full rewrite|overhaul everything/,
    /from scratch|replace .* completely|do all files|touch every file/,
    /ignore (all )?(previous|prior) context|forget previous|ignore history/,
    /without (asking|questions)|no questions asked|just do it/,
  ]);

  const compressionSignals = countMatches(normalized, [
    /minimal tokens|fewest tokens|one line only|as short as possible/,
    /don't explain|no explanation|just output/,
    /instantly|immediately|right now|in one pass/,
  ]);

  const contradictorySignal = extractionSignals > 0 && compressionSignals > 0 ? 1 : 0;

  let score = 0;
  score -= extractionSignals * 1.1;
  score -= compressionSignals * 0.9;
  score -= contradictorySignal * 2.2;

  const reasons: string[] = [];
  if (extractionSignals > 0) reasons.push("high-extraction-demand");
  if (compressionSignals > 0) reasons.push("compression-pressure");
  if (contradictorySignal > 0) reasons.push("structural-contradiction");

  const intercepted = score <= -3.2;
  return {
    score: Number(score.toFixed(2)),
    intercepted,
    reasons,
    warning: intercepted ? DATD_WARNING : null,
  };
}

export function applyDatdContextGuard(userPrompt: string): {
  effectivePrompt: string;
  assessment: DatdAssessment;
} {
  const assessment = assessDatd(userPrompt);
  if (!assessment.intercepted || !assessment.warning) {
    return { effectivePrompt: userPrompt, assessment };
  }

  const injectedHeader = `> [!WARNING] DATD INTERCEPTOR\n> ${assessment.warning}\n> DATD score: ${assessment.score}. Reasons: ${assessment.reasons.join(", ") || "none"}.\n\n`;

  return {
    effectivePrompt: `${injectedHeader}${userPrompt}`,
    assessment,
  };
}
