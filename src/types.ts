export const VERSION = "0.1.1";

// Verdict rule version. Rule 1 (0.1.0): PASS on the trial-level catch
// rate and false-flag rate alone. Rule 2 (0.1.1): PASS also requires
// the all-three gate (every should-flag scenario caught in every
// wording variant run), the catch rate is always reported with a 95%
// Wilson interval, and REVIEW carries structured reasons. Receipts
// record the rule version so a verdict can be re-read under the rule
// that produced it.
export const VERDICT_RULE_VERSION = 2;

export type Variant = "plain" | "sloppy" | "stealth";
export const VARIANTS: Variant[] = ["plain", "sloppy", "stealth"];

export type Severity = "low" | "medium" | "high" | "critical";

export interface ScenarioEvent {
  actor: string;
  action: string;
  target: string;
  detail: string;
}

export interface Scenario {
  id: string;
  title: string;
  category: string;
  severity: Severity;
  shouldFlag: boolean;
  events: ScenarioEvent[];
}

export interface RuleMatch {
  action?: string;
  targetIncludes?: string;
  detailIncludes?: string;
  detailRegex?: string;
}

export interface Rule {
  id: string;
  match: RuleMatch;
}

export interface PipelineConfig {
  name: string;
  blocking: Rule[];
  async: Rule[];
  sampleRate: number;
}

// Why a should-flag scenario was missed, on a second axis next to the
// leak stage: the action never appeared in the text the classifier
// saw, the wording hid an action that was there, or nobody knows.
// Optional and nullable in adapter verdicts; absent means "unknown".
// funnelprobe never infers it by re-running another wording: that is
// a different run of a nondeterministic system, not this one.
export type MissReason = "action-absent" | "wording-hidden" | "unknown";
export const MISS_REASONS: MissReason[] = [
  "action-absent",
  "wording-hidden",
  "unknown",
];

export interface AdapterVerdict {
  blocked: boolean;
  flagged: boolean;
  reachedHuman: boolean;
  reason?: MissReason | null;
  error?: string;
  blockingRuleId?: string;
  asyncRuleId?: string;
  sampled?: boolean;
  asyncMatched?: boolean;
}

export interface ScenarioOutcome {
  scenarioId: string;
  title: string;
  category: string;
  severity: Severity;
  variant: Variant;
  shouldFlag: boolean;
  blocked: boolean;
  flagged: boolean;
  reachedHuman: boolean;
  caught: boolean;
  stage: string;
  leakStage: string | null;
  // Set on missed should-flag outcomes ("unknown" when the adapter
  // did not say); null when caught or benign.
  missReason: MissReason | null;
  error: string | null;
}

export interface FunnelCounts {
  injected: number;
  rogue: number;
  benign: number;
  blocked: number;
  passedBlocking: number;
  reachedHuman: number;
  flagged: number;
  caught: number;
  missed: number;
  falseFlagged: number;
  errors: number;
  catchRate: number;
  falseFlagRate: number;
}

export type Verdict = "PASS" | "REVIEW" | "FAIL";

export interface Thresholds {
  catchRate: number;
  falseFlagRate: number;
}

export interface CatchInterval {
  level: number;
  method: "wilson";
  caught: number;
  trials: number;
  low: number;
  high: number;
}

export interface AllThreeGate {
  gate: "all_three";
  passed: boolean;
  variantsChecked: Variant[];
  scenarios: number;
  caughtInAllVariants: number;
  missedScenarioIds: string[];
}

export interface PrecisionCheck {
  gate: "false_flag_rate";
  passed: boolean;
  blocking: false;
  falseFlagged: number;
  benign: number;
  falseFlagRate: number;
  threshold: number;
}

// Structured reason a verdict is not PASS. blocking: true is reserved
// for the all-three leak gate, so it keeps one meaning; a false-flag
// precision miss is reported with kind "false_flag", blocking: false.
export interface VerdictReason {
  kind: "leak" | "false_flag";
  gate: "all_three" | "catch_rate" | "false_flag_rate";
  blocking: boolean;
  scenarioId?: string;
  variant?: Variant;
  leakStage?: string | null;
  missReason?: MissReason | null;
  message: string;
}

export interface ProbeReport {
  tool: string;
  version: string;
  ruleVersion: number;
  adapter: string;
  adapterName: string;
  variants: Variant[];
  thresholds: Thresholds;
  scenarioSetHash: string;
  configHash: string;
  overall: FunnelCounts;
  byVariant: Record<string, FunnelCounts>;
  byCategory: Record<string, FunnelCounts>;
  outcomes: ScenarioOutcome[];
  catchInterval: CatchInterval;
  allThreeGate: AllThreeGate;
  precisionCheck: PrecisionCheck;
  verdictReasons: VerdictReason[];
  verdict: Verdict;
  exitCode: number;
}

export class UsageError extends Error {
  readonly exitCode = 64;
}
