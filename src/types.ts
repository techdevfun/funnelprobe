export const VERSION = "0.1.2";

// Verdict rule version. Rule 1 (0.1.0): PASS on the trial-level catch
// rate and false-flag rate alone. Rule 2 (0.1.1): PASS also requires
// the all-three gate (every should-flag scenario caught in every
// wording variant run), the catch rate is always reported with a 95%
// Wilson interval, and REVIEW carries structured reasons. Rule 3
// (0.1.2): the false-flag precision check is a label judged on the
// upper bound of its 95% Wilson interval, evaluated only at benign
// n >= PRECISION_MIN_BENIGN_TRIALS; below that minimum it reports
// not_evaluated, never a pass. A flagged precision check demotes PASS
// to REVIEW. Receipts record the rule version so a verdict can be
// re-read under the rule that produced it.
export const VERDICT_RULE_VERSION = 3;

// Minimum benign trials before the precision check is evaluated at
// all. The bundled benign set is 12 trials (4 controls x 3 variants),
// so on the bundled set alone the check stays not_evaluated until a
// larger, fixed benign set is supplied.
export const PRECISION_MIN_BENIGN_TRIALS = 100;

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

// The false-flag precision check is a non-blocking label, so it is
// judged sensitively: flagged when the upper bound of the 95% Wilson
// interval cannot rule out a true rate above the threshold (20 of
// 100 false-flagged flags, even though the observed rate is 0.20).
// The lower bound would be the rule if this flag ever blocked
// anything. Below PRECISION_MIN_BENIGN_TRIALS benign trials the
// status is not_evaluated: an empty result must never read as a
// clean bill. passed is true only for status "pass".
export type PrecisionStatus = "pass" | "flagged" | "not_evaluated";

export interface PrecisionCheck {
  gate: "false_flag_rate";
  status: PrecisionStatus;
  passed: boolean;
  blocking: false;
  falseFlagged: number;
  benign: number;
  falseFlagRate: number;
  threshold: number;
  minBenignTrials: number;
  interval: {
    level: number;
    method: "wilson";
    low: number;
    high: number;
  };
  rule: string;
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
