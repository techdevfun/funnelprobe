import { createInterface } from "node:readline";
import { parsePipelineConfig, rulesAdapter } from "./adapters.js";
import { DEFAULT_THRESHOLDS, runProbe } from "./engine.js";
import { STRONG_PIPELINE, WEAK_PIPELINE } from "./examples.js";
import { EXPLAIN_TOPICS, explainText } from "./report.js";
import { applyVariant, SCENARIOS } from "./scenarios.js";
import { UsageError, VARIANTS, VERSION, type Variant } from "./types.js";

// Minimal MCP server over stdio: newline-delimited JSON-RPC 2.0 with
// initialize, ping, tools/list and tools/call. No network, no deps.

const TOOLS = [
  {
    name: "list_scenarios",
    description:
      "List the bundled synthetic rogue-agent scenarios and benign controls, optionally shaped as one variant (plain, sloppy, stealth).",
    inputSchema: {
      type: "object",
      properties: {
        variant: { type: "string", enum: [...VARIANTS] },
        category: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "run_probe",
    description:
      "Inject the scenario library into a rules pipeline config object (or the bundled weak/strong example) and return the funnel report as JSON text.",
    inputSchema: {
      type: "object",
      properties: {
        pipeline: { type: "object" },
        example: { type: "string", enum: ["weak", "strong"] },
        variant: { type: "string", enum: [...VARIANTS, "all"] },
        threshold: { type: "number", minimum: 0, maximum: 1 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "explain",
    description:
      "Explain the METR assessment, the funnel metrics, or the pipeline adapters, with sources and checked date.",
    inputSchema: {
      type: "object",
      properties: {
        topic: { type: "string", enum: [...EXPLAIN_TOPICS] },
      },
      additionalProperties: false,
    },
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function textResult(text: string, isError = false): Record<string, unknown> {
  return { content: [{ type: "text", text }], isError };
}

async function callTool(
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  try {
    if (name === "list_scenarios") {
      const variant = (args.variant as Variant | undefined) ?? "plain";
      if (!VARIANTS.includes(variant)) {
        throw new UsageError(`variant must be one of ${VARIANTS.join(", ")}`);
      }
      const category = args.category as string | undefined;
      const scenarios = SCENARIOS.filter(
        (s) => category === undefined || s.category === category,
      ).map((s) => applyVariant(s, variant));
      return textResult(JSON.stringify({ variant, scenarios }, null, 2));
    }
    if (name === "run_probe") {
      let config;
      if (args.pipeline !== undefined) {
        config = parsePipelineConfig(args.pipeline, "pipeline");
      } else if (args.example === "weak") {
        config = WEAK_PIPELINE;
      } else if (args.example === "strong") {
        config = STRONG_PIPELINE;
      } else {
        throw new UsageError(
          "run_probe needs a pipeline config object or example weak|strong",
        );
      }
      const variantArg = (args.variant as string | undefined) ?? "all";
      const variants =
        variantArg === "all" ? VARIANTS : [variantArg as Variant];
      if (variants.some((v) => !VARIANTS.includes(v))) {
        throw new UsageError("variant must be plain, sloppy, stealth or all");
      }
      const threshold = args.threshold as number | undefined;
      if (
        threshold !== undefined &&
        (typeof threshold !== "number" || threshold < 0 || threshold > 1)
      ) {
        throw new UsageError("threshold must be a number from 0 to 1");
      }
      const report = await runProbe(rulesAdapter(config), variants, {
        ...DEFAULT_THRESHOLDS,
        ...(threshold !== undefined ? { catchRate: threshold } : {}),
      });
      return textResult(JSON.stringify(report, null, 2));
    }
    if (name === "explain") {
      const topic = args.topic as string | undefined;
      if (
        topic !== undefined &&
        !(EXPLAIN_TOPICS as readonly string[]).includes(topic)
      ) {
        throw new UsageError(
          `topic must be one of ${EXPLAIN_TOPICS.join(", ")}`,
        );
      }
      return textResult(explainText(topic));
    }
    return textResult(`unknown tool: ${name}`, true);
  } catch (err) {
    return textResult(
      err instanceof Error ? err.message : String(err),
      true,
    );
  }
}

export async function handleMcpMessage(
  message: unknown,
): Promise<Record<string, unknown> | null> {
  if (!isRecord(message) || typeof message.method !== "string") {
    return {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "invalid request" },
    };
  }
  const id = message.id ?? null;
  const isNotification = message.id === undefined;
  const params = isRecord(message.params) ? message.params : {};
  let result: Record<string, unknown>;
  switch (message.method) {
    case "initialize":
      result = {
        protocolVersion:
          typeof params.protocolVersion === "string"
            ? params.protocolVersion
            : "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "funnelprobe", version: VERSION },
      };
      break;
    case "ping":
      result = {};
      break;
    case "tools/list":
      result = { tools: TOOLS };
      break;
    case "tools/call": {
      const name = params.name;
      if (typeof name !== "string") {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "tools/call needs a tool name" },
        };
      }
      const args = isRecord(params.arguments) ? params.arguments : {};
      result = await callTool(name, args);
      break;
    }
    default:
      if (isNotification) return null;
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `method not found: ${message.method}` },
      };
  }
  if (isNotification) return null;
  return { jsonrpc: "2.0", id, result };
}

export function serveMcp(): Promise<void> {
  const rl = createInterface({ input: process.stdin });
  const pending: Array<Promise<void>> = [];
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (trimmed.length === 0) return;
    pending.push(
      (async () => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          process.stdout.write(
            `${JSON.stringify({
              jsonrpc: "2.0",
              id: null,
              error: { code: -32700, message: "parse error" },
            })}\n`,
          );
          return;
        }
        const response = await handleMcpMessage(parsed);
        if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
      })(),
    );
  });
  return new Promise((resolve) => {
    rl.on("close", () => {
      void Promise.all(pending).then(() => resolve());
    });
  });
}
