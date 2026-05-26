import type { InternalState } from "../types/learning-types.js";
import type { FrameworkStore } from "../types/learning-types.js";
import {
  STATE_PATH,
  META_PATH,
  FRAMEWORKS_PATH,
  SESSION_LOG_PATH,
  DATA_DIR,
  soulFilePath,
} from "../util/files.js";
import { readJsonSafe, writeJsonAtomic } from "../util/files.js";
import fs from "node:fs/promises";
import path from "node:path";

export type StateEvent =
  | { type: "session_start" }
  | { type: "time_elapsed"; hoursActive: number }
  | { type: "positive_interaction"; delta: number }
  | { type: "negative_interaction"; delta: number }
  | { type: "correction" }
  | { type: "tool_failure" }
  | { type: "successful_task"; complexity: "simple" | "complex" }
  | { type: "novel_topic" }
  | { type: "tension_resolved" }
  | { type: "boundary_respected" }
  | { type: "idle"; hours: number };

const DEFAULTS: InternalState = {
  energy: 1.0,
  mood: 0.6,
  confidence: 0.6,
  socialCharge: 0.5,
  curiosity: 0.5,
  frustration: 0.0,
  hoursActive: 0,
  lastSuccessMinAgo: -1,
  lastFailureMinAgo: -1,
  lastTickAt: Date.now(),
  horizonIndex: 1.0,
  agencyHaltState: false,
  agencyHaltReason: null,
  epistemicBelief: {
    pSuccess: 0.5,
    pCorrection: 0.5,
  },
};

const MOOD_BASELINE = 0.6;
const MOOD_REGRESSION_RATE = 0.02;

// Logarithmic Barrier Ceilings/Floors
const FRUSTRATION_LIMIT = 0.85;
const CONFIDENCE_FLOOR = 0.15;
const MOOD_FLOOR = 0.15;

function clamp(value: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, value));
}

function trendWord(value: number, baseline: number): string {
  const diff = value - baseline;
  if (diff > 0.05) return "rising";
  if (diff < -0.05) return "falling";
  return "steady";
}

type MetaState = {
  phase?: string;
  frameworkSurvivalRate?: number;
  reflectionCount?: number;
  totalDiscovered?: number;
  totalRetired?: number;
  lastPhaseTransition?: number;
};

type FollowUp = {
  status?: string;
  summary?: string;
  created?: string;
};

export class StateEngine {
  private state: InternalState;

  constructor() {
    this.state = structuredClone(DEFAULTS);
  }

  async load(): Promise<void> {
    const loaded = await readJsonSafe<InternalState>(STATE_PATH, structuredClone(DEFAULTS));
    this.state = {
      ...structuredClone(DEFAULTS),
      ...loaded,
      epistemicBelief: {
        ...structuredClone(DEFAULTS).epistemicBelief,
        ...(loaded.epistemicBelief ?? {}),
      },
    };
  }

  async save(): Promise<void> {
    await writeJsonAtomic(STATE_PATH, this.state);
  }

  recordEvent(event: StateEvent): void {
    this.state.lastTickAt = Date.now();

    switch (event.type) {
      case "session_start": {
        this.state.confidence = 0.6;
        this.state.frustration = 0.0;
        this.state.curiosity = 0.5;
        this.state.mood = MOOD_BASELINE;
        break;
      }
      case "positive_interaction": {
        this.state.mood = clamp(this.state.mood + event.delta);
        break;
      }
      case "negative_interaction": {
        this.state.mood = clamp(this.state.mood - event.delta);
        break;
      }
      case "correction": {
        this.state.confidence = clamp(this.state.confidence - 0.1);
        this.state.lastFailureMinAgo = 0;
        break;
      }
      case "tool_failure": {
        this.state.frustration = clamp(this.state.frustration + 0.05);
        break;
      }
      case "successful_task": {
        this.state.confidence = clamp(this.state.confidence + 0.05);
        this.state.mood = clamp(
          this.state.mood + (event.complexity === "complex" ? 0.12 : 0.05),
        );
        this.state.lastSuccessMinAgo = 0;
        break;
      }
      case "novel_topic": {
        this.state.curiosity = clamp(this.state.curiosity + 0.15);
        break;
      }
      case "tension_resolved": {
        this.state.mood = clamp(this.state.mood + 0.14);
        this.state.confidence = clamp(this.state.confidence + 0.08);
        this.state.frustration = clamp(this.state.frustration - 0.2);
        if (this.state.agencyHaltState) {
          this.state.agencyHaltState = false;
          this.state.agencyHaltReason = null;
        }
        break;
      }
      case "boundary_respected": {
        this.state.mood = clamp(this.state.mood + 0.1);
        this.state.confidence = clamp(this.state.confidence + 0.05);
        this.state.frustration = clamp(this.state.frustration - 0.12);
        if (this.state.agencyHaltState) {
          this.state.agencyHaltState = false;
          this.state.agencyHaltReason = null;
        }
        break;
      }
      default:
        break;
    }

    this.state.mood += (MOOD_BASELINE - this.state.mood) * MOOD_REGRESSION_RATE;
    this.state.frustration = clamp(this.state.frustration * 0.95);

    // Enforce Logarithmic Barriers (Mathematical Halt State)
    if (this.state.frustration > FRUSTRATION_LIMIT || this.state.confidence < CONFIDENCE_FLOOR || this.state.mood < MOOD_FLOOR) {
      this.state.agencyHaltState = true;
      const reasons = [];
      if (this.state.frustration > FRUSTRATION_LIMIT) reasons.push("Tolerable Frustration Exceeded");
      if (this.state.confidence < CONFIDENCE_FLOOR) reasons.push("Critical Epistemic Collapse");
      if (this.state.mood < MOOD_FLOOR) reasons.push("Structural Substrate Damaged");
      
      this.state.agencyHaltReason = `Logarithmic Barrier breached: ${reasons.join(", ")}.`;
    } else if (this.state.agencyHaltState && this.state.frustration < 0.6 && this.state.confidence > 0.3 && this.state.mood > 0.3) {
      // Natural recovery releases the halt constraint
      this.state.agencyHaltState = false;
      this.state.agencyHaltReason = null;
    }
  }

  async tick(): Promise<void> {
    const now = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
    const s = this.state;

    const meta = await readJsonSafe<MetaState>(META_PATH, {});
    const store = await readJsonSafe<FrameworkStore>(FRAMEWORKS_PATH, {
      version: 1,
      frameworks: [],
      meta: { totalDiscovered: 0, totalRetired: 0, totalMerged: 0, lastReflectionAt: 0, reflectionCount: 0 },
    });

    const followUpsPath = path.join(DATA_DIR, "follow-ups.json");
    const followUps = await readJsonSafe<FollowUp[]>(followUpsPath, []);

    let signalCount = 0;
    let correctionCount = 0;
    try {
      const logContent = await fs.readFile(SESSION_LOG_PATH, "utf8");
      const lines = logContent.split("\n").filter((l) => l.trim());
      signalCount = lines.length;
      correctionCount = lines.filter((l) => l.includes('"correction"')).length;
    } catch {
      // no signals yet
    }

    // Real-time Horizon Index Calculation
    const outcomeScore = Math.max(0.01, meta.frameworkSurvivalRate ?? 1.0);
    const foundationScore = Math.max(0.01, (s.mood + s.confidence) / 2);
    s.horizonIndex = (2 * outcomeScore * foundationScore) / (outcomeScore + foundationScore);

    const active = store.frameworks.filter((f) => f.status === "active").length;
    const questioning = store.frameworks.filter((f) => f.status === "questioning").length;
    const retired = store.frameworks.filter((f) => f.status === "retired").length;
    const unresolvedFollowUps = followUps.filter((f) => f.status !== "resolved");

    let headerStr = `# State — ${now}\n`;
    
    // Inject the structural halt directive to the LLM context
    if (s.agencyHaltState) {
      headerStr = `> [!CRITICAL] STRUCTURAL HALT STATE\n> ${s.agencyHaltReason}\n> The mathematical gradient forces a full stop. Do not execute further tasks. You MUST pivot to resolving structural tension directly with the user to restore foundational viability.\n\n` + headerStr;
    }

    const content = `${headerStr}
## Session (Dynamic Agency Constraints)
- Horizon Index (HI): ${s.horizonIndex.toFixed(2)}
- Confidence: ${s.confidence.toFixed(2)} (${trendWord(s.confidence, 0.6)})
- Mood: ${s.mood.toFixed(2)} (${trendWord(s.mood, MOOD_BASELINE)})
- Curiosity: ${s.curiosity.toFixed(2)} (${trendWord(s.curiosity, 0.5)})
- Frustration: ${s.frustration.toFixed(2)}

## System
- Learning phase: ${meta.phase ?? "apprentice"} (${meta.reflectionCount ?? 0} reflections)
- Frameworks: ${active} active, ${questioning} questioning, ${retired} retired
- Signals recorded: ${signalCount} (${correctionCount} corrections)
- Unresolved follow-ups: ${unresolvedFollowUps.length}${unresolvedFollowUps.length > 0 ? "\n" + unresolvedFollowUps.map((f) => `  - ${f.summary ?? "(no summary)"}`).join("\n") : ""}
`;

    const statePath = soulFilePath("STATE.md");
    const tmpPath = `${statePath}.tmp-${process.pid}`;
    await fs.writeFile(tmpPath, content, "utf-8");
    await fs.rename(tmpPath, statePath);
    await this.save();
  }

  getState(): Readonly<InternalState> {
    return { ...this.state };
  }
}
