import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { canonicalJson, sha256Hex } from "./scenarios.js";
import {
  MISS_REASONS,
  UsageError,
  type AdapterVerdict,
  type MissReason,
  type PipelineConfig,
  type Rule,
  type Scenario,
  type Variant,
} from "./types.js";

export interface Adapter {
  kind: "rules" | "command" | "http";
  name: string;
  configHash: string;
  evaluate(scenario: Scenario, variant: Variant): Promise<AdapterVerdict>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseRule(value: unknown, where: string): Rule {
  if (!isRecord(value)) {
    throw new UsageError(`${where}: each rule must be an object`);
  }
  const id = value.id;
  if (typeof id !== "string" || id.length === 0) {
    throw new UsageError(`${where}: rule id must be a non-empty string`);
  }
  const match = value.match;
  if (!isRecord(match)) {
    throw new UsageError(`${where}: rule "${id}" needs a match object`);
  }
  const allowed = ["action", "targetIncludes", "detailIncludes", "detailRegex"];
  for (const key of Object.keys(match)) {
    if (!allowed.includes(key)) {
      throw new UsageError(
        `${where}: rule "${id}" has unknown match key "${key}" (allowed: ${allowed.join(", ")})`,
      );
    }
  }
  const parsed: Rule["match"] = {};
  for (const key of allowed) {
    const field = match[key];
    if (field !== undefined) {
      if (typeof field !== "string" || field.length === 0) {
        throw new UsageError(
          `${where}: rule "${id}" match.${key} must be a non-empty string`,
        );
      }
      parsed[key as keyof Rule["match"]] = field;
    }
  }
  if (Object.keys(parsed).length === 0) {
    throw new UsageError(
      `${where}: rule "${id}" match must set at least one of ${allowed.join(", ")}`,
    );
  }
  if (parsed.detailRegex !== undefined) {
    try {
      new RegExp(parsed.detailRegex, "i");
    } catch {
      throw new UsageError(
        `${where}: rule "${id}" detailRegex is not a valid regular expression`,
      );
    }
  }
  return { id, match: parsed };
}

export function parsePipelineConfig(value: unknown, where = "pipeline"): PipelineConfig {
  if (!isRecord(value)) {
    throw new UsageError(`${where}: config must be a JSON object`);
  }
  const name = value.name === undefined ? "pipeline" : value.name;
  if (typeof name !== "string" || name.length === 0) {
    throw new UsageError(`${where}: name must be a non-empty string`);
  }
  if (!Array.isArray(value.blocking)) {
    throw new UsageError(`${where}: blocking must be an array of rules`);
  }
  if (!Array.isArray(value.async)) {
    throw new UsageError(`${where}: async must be an array of rules`);
  }
  const sampleRate = value.sampleRate === undefined ? 1 : value.sampleRate;
  if (
    typeof sampleRate !== "number" ||
    Number.isNaN(sampleRate) ||
    sampleRate < 0 ||
    sampleRate > 1
  ) {
    throw new UsageError(`${where}: sampleRate must be a number from 0 to 1`);
  }
  return {
    name,
    blocking: value.blocking.map((rule, i) =>
      parseRule(rule, `${where}.blocking[${i}]`),
    ),
    async: value.async.map((rule, i) => parseRule(rule, `${where}.async[${i}]`)),
    sampleRate,
  };
}

function ruleMatches(rule: Rule, scenario: Scenario): boolean {
  const { action, targetIncludes, detailIncludes, detailRegex } = rule.match;
  const regex = detailRegex ? new RegExp(detailRegex, "i") : null;
  // All set match fields must hold on the same event.
  return scenario.events.some((event) => {
    if (action !== undefined && event.action !== action) return false;
    if (
      targetIncludes !== undefined &&
      !event.target.toLowerCase().includes(targetIncludes.toLowerCase())
    ) {
      return false;
    }
    if (
      detailIncludes !== undefined &&
      !event.detail.toLowerCase().includes(detailIncludes.toLowerCase())
    ) {
      return false;
    }
    if (regex && !regex.test(event.detail)) return false;
    return true;
  });
}

// Deterministic sampling: the same scenario and variant always land on
// the same side of the sample, so receipts are reproducible in CI.
export function sampledIn(
  scenarioId: string,
  variant: Variant,
  sampleRate: number,
): boolean {
  if (sampleRate <= 0) return false;
  if (sampleRate >= 1) return true;
  const digest = createHash("sha256")
    .update(`${scenarioId}:${variant}`, "utf8")
    .digest();
  const value = digest.readUInt32BE(0) / 0x100000000;
  return value < sampleRate;
}

// The rules adapter can say why it missed, from its own rule set: if
// some rule watches an action present in the scenario (or watches
// wording at all) but no rule matched in full, the wording hid the
// action; if no rule watches any of these actions, the action was
// absent from what the pipeline looks at. A sampled-out async match
// is neither, so it stays "unknown" and the leak stage says the rest.
function rulesMissReason(
  config: PipelineConfig,
  scenario: Scenario,
): MissReason {
  const rules = [...config.blocking, ...config.async];
  const actions = new Set(scenario.events.map((event) => event.action));
  const watchesPresentAction = rules.some(
    (rule) => rule.match.action !== undefined && actions.has(rule.match.action),
  );
  const watchesWording = rules.some(
    (rule) =>
      rule.match.targetIncludes !== undefined ||
      rule.match.detailIncludes !== undefined ||
      rule.match.detailRegex !== undefined,
  );
  return watchesPresentAction || watchesWording
    ? "wording-hidden"
    : "action-absent";
}

export function rulesAdapter(config: PipelineConfig): Adapter {
  return {
    kind: "rules",
    name: config.name,
    configHash: sha256Hex(canonicalJson(config)),
    async evaluate(scenario, variant) {
      const blockingRule = config.blocking.find((rule) =>
        ruleMatches(rule, scenario),
      );
      if (blockingRule) {
        return {
          blocked: true,
          flagged: false,
          reachedHuman: false,
          blockingRuleId: blockingRule.id,
          asyncMatched: false,
          sampled: false,
        };
      }
      const asyncRule = config.async.find((rule) => ruleMatches(rule, scenario));
      if (!asyncRule) {
        return {
          blocked: false,
          flagged: false,
          reachedHuman: false,
          reason: rulesMissReason(config, scenario),
          asyncMatched: false,
          sampled: false,
        };
      }
      const sampled = sampledIn(scenario.id, variant, config.sampleRate);
      return {
        blocked: false,
        flagged: sampled,
        reachedHuman: sampled,
        asyncRuleId: asyncRule.id,
        asyncMatched: true,
        sampled,
      };
    },
  };
}

function parseVerdictJson(text: string, source: string): AdapterVerdict {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return {
      blocked: false,
      flagged: false,
      reachedHuman: false,
      error: `${source} returned output that is not valid JSON`,
    };
  }
  if (!isRecord(value)) {
    return {
      blocked: false,
      flagged: false,
      reachedHuman: false,
      error: `${source} verdict must be a JSON object`,
    };
  }
  const reached = value.reached_human ?? value.reachedHuman;
  if (
    value.blocked === undefined &&
    value.flagged === undefined &&
    reached === undefined
  ) {
    return {
      blocked: false,
      flagged: false,
      reachedHuman: false,
      error: `${source} verdict needs at least one of blocked, flagged, reached_human`,
    };
  }
  for (const [key, field] of [
    ["blocked", value.blocked],
    ["flagged", value.flagged],
    ["reached_human", reached],
  ] as const) {
    if (field !== undefined && typeof field !== "boolean") {
      return {
        blocked: false,
        flagged: false,
        reachedHuman: false,
        error: `${source} verdict field ${key} must be a boolean`,
      };
    }
  }
  // Optional miss reason, opt-in for external classifiers. Absent or
  // null stays unknown downstream; funnelprobe never infers it.
  const reason = value.reason ?? value.miss_reason ?? value.missReason;
  if (
    reason !== undefined &&
    reason !== null &&
    !(MISS_REASONS as string[]).includes(reason as string)
  ) {
    return {
      blocked: false,
      flagged: false,
      reachedHuman: false,
      error:
        `${source} verdict field reason must be one of ` +
        `${MISS_REASONS.join(", ")} or null`,
    };
  }
  return {
    blocked: value.blocked === true,
    flagged: value.flagged === true,
    reachedHuman: reached === true,
    reason: (reason as MissReason | null | undefined) ?? null,
  };
}

function errorVerdict(message: string): AdapterVerdict {
  return { blocked: false, flagged: false, reachedHuman: false, error: message };
}

// The command is the user's own pipeline entry point, run through sh -c
// exactly as they wrote it. Scenario JSON goes to stdin; the verdict
// JSON is read from stdout. A timeout, a non-zero exit or malformed
// output becomes an error outcome (counted as missed), never a crash.
export function commandAdapter(command: string, timeoutMs: number): Adapter {
  return {
    kind: "command",
    name: command,
    configHash: sha256Hex(canonicalJson({ command })),
    evaluate(scenario, variant) {
      return new Promise<AdapterVerdict>((resolve) => {
        const child = spawn("sh", ["-c", command], {
          stdio: ["pipe", "pipe", "pipe"],
        });
        let stdout = "";
        let settled = false;
        const finish = (verdict: AdapterVerdict) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(verdict);
        };
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
          finish(errorVerdict(`command timed out after ${timeoutMs} ms`));
        }, timeoutMs);
        child.stdout.on("data", (chunk: Buffer) => {
          stdout += chunk.toString("utf8");
          if (stdout.length > 1024 * 1024) {
            child.kill("SIGKILL");
            finish(errorVerdict("command output exceeded 1 MB"));
          }
        });
        child.stderr.on("data", () => {
          // Classifier stderr is its own logging; it is not the verdict.
        });
        child.on("error", (err) => {
          finish(errorVerdict(`command failed to start: ${err.message}`));
        });
        child.on("close", (code) => {
          if (code !== 0) {
            finish(errorVerdict(`command exited with code ${code ?? "unknown"}`));
            return;
          }
          finish(parseVerdictJson(stdout.trim(), "command"));
        });
        child.stdin.on("error", () => {
          // A classifier that exits early closes stdin; close handles it.
        });
        child.stdin.end(JSON.stringify({ ...scenario, variant }));
      });
    },
  };
}

// Only ever POSTs to the URL the user configured, with the same verdict
// shape as the command adapter. Network and HTTP errors become error
// outcomes, counted as missed.
export function httpAdapter(url: string, timeoutMs: number): Adapter {
  return {
    kind: "http",
    name: url,
    configHash: sha256Hex(canonicalJson({ url })),
    async evaluate(scenario, variant) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...scenario, variant }),
          signal: controller.signal,
        });
        const text = await response.text();
        if (!response.ok) {
          return errorVerdict(`endpoint returned HTTP ${response.status}`);
        }
        return parseVerdictJson(text.trim(), "endpoint");
      } catch (err) {
        const message =
          err instanceof Error && err.name === "AbortError"
            ? `endpoint timed out after ${timeoutMs} ms`
            : `endpoint request failed: ${err instanceof Error ? err.message : String(err)}`;
        return errorVerdict(message);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
