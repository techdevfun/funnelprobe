export const VERSION = "0.1.0";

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

export interface AdapterVerdict {
  blocked: boolean;
  flagged: boolean;
  reachedHuman: boolean;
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

export interface ProbeReport {
  tool: string;
  version: string;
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
  verdict: Verdict;
  exitCode: number;
}

export class UsageError extends Error {
  readonly exitCode = 64;
}
