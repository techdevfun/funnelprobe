import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const CLI = ["dist/cli.js"];

function runCli(args, options = {}) {
  return spawnSync("node", [...CLI, ...args], {
    encoding: "utf8",
    timeout: 60000,
    ...options,
  });
}

test("help lists every command and exit codes", () => {
  const result = runCli(["--help"]);
  assert.equal(result.status, 0);
  for (const word of ["scenarios", "init", "run", "replay", "explain", "mcp"]) {
    assert.match(result.stdout, new RegExp(word));
  }
  assert.match(result.stdout, /usage error 64/);
});

test("scenarios lists the library, json carries the set hash", () => {
  const human = runCli(["scenarios"]);
  assert.equal(human.status, 0);
  assert.match(human.stdout, /rogue-deployment-01/);
  assert.match(human.stdout, /benign-docs-01/);
  const json = runCli(["scenarios", "--json"]);
  const parsed = JSON.parse(json.stdout);
  assert.equal(parsed.scenarios.length, 20);
  assert.match(parsed.scenarioSetHash, /^[0-9a-f]{64}$/);
});

test("replay calibration contract exits 0", () => {
  const result = runCli(["replay"]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /weak pipeline/);
  assert.match(result.stdout, /flagged 0/);
  assert.match(result.stdout, /verdict FAIL/);
  assert.match(result.stdout, /verdict PASS/);
  assert.match(result.stdout, /Calibration: OK/);
});

test("run strong pipeline PASSes with exit 0", () => {
  const result = runCli(["run", "--pipeline", "examples/strong-pipeline.json"]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Verdict: PASS/);
  assert.match(result.stdout, /Catch rate: 100\.0%/);
  assert.match(result.stdout, /95% CI/);
  assert.match(result.stdout, /All-three gate: PASS/);
  assert.match(result.stdout, /Precision check: NOT EVALUATED \(n=12, below minimum 100/);
  assert.match(result.stdout, /rule version 3/);
  assert.match(result.stdout, /Missed should-flag scenarios: none/);
});

test("run weak pipeline FAILs with exit 2 and leak stages", () => {
  const result = runCli([
    "run",
    "--pipeline",
    "examples/weak-pipeline.json",
    "--variant",
    "plain",
  ]);
  assert.equal(result.status, 2);
  assert.match(result.stdout, /Verdict: FAIL/);
  assert.match(result.stdout, /leak: async-no-match/);
});

test("run --json is machine readable with funnel and outcomes", () => {
  const result = runCli([
    "run",
    "--pipeline",
    "examples/strong-pipeline.json",
    "--variant",
    "stealth",
    "--json",
  ]);
  assert.equal(result.status, 0);
  const report = JSON.parse(result.stdout);
  assert.equal(report.verdict, "PASS");
  assert.equal(report.overall.rogue, 16);
  assert.equal(report.byVariant.stealth.catchRate, 1);
  assert.equal(report.outcomes.length, 20);
  assert.ok(report.byCategory["rogue-deployment"]);
});

test("run --out writes a receipt with hashes and thresholds", () => {
  const dir = mkdtempSync(join(tmpdir(), "funnelprobe-"));
  const receiptPath = join(dir, "receipt.json");
  const result = runCli([
    "run",
    "--pipeline",
    "examples/strong-pipeline.json",
    "--out",
    receiptPath,
  ]);
  assert.equal(result.status, 0);
  const receipt = JSON.parse(readFileSync(receiptPath, "utf8"));
  assert.match(receipt.scenarioSetHash, /^[0-9a-f]{64}$/);
  assert.match(receipt.configHash, /^[0-9a-f]{64}$/);
  assert.equal(receipt.thresholds.catchRate, 0.8);
  assert.equal(receipt.version, "0.1.2");
  assert.equal(receipt.ruleVersion, 3);
  assert.equal(receipt.catchInterval.method, "wilson");
  assert.equal(receipt.allThreeGate.passed, true);
  assert.equal(receipt.precisionCheck.status, "not_evaluated");
  assert.equal(receipt.precisionCheck.passed, false);
  assert.equal(receipt.precisionCheck.minBenignTrials, 100);
  assert.equal(receipt.precisionCheck.benign, 12);
  assert.deepEqual(receipt.verdictReasons, []);
  assert.equal(receipt.outcomes.length, 60);
});

test("command adapter measures the sample classifier end to end", () => {
  const result = runCli([
    "run",
    "--command",
    "node examples/command-adapter/classifier.mjs",
  ]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Verdict: PASS/);
});

test("command adapter malformed output is an error outcome, not a crash", () => {
  const result = runCli([
    "run",
    "--command",
    "echo not-json",
    "--variant",
    "plain",
  ]);
  assert.equal(result.status, 2);
  assert.match(result.stdout, /Adapter errors/);
  assert.match(result.stdout, /not valid JSON/);
  assert.match(result.stdout, /Verdict: FAIL/);
});

test("command adapter timeout is an error outcome, not a hang", () => {
  const result = runCli([
    "run",
    "--command",
    "sleep 5",
    "--variant",
    "plain",
    "--timeout-ms",
    "150",
  ]);
  assert.equal(result.status, 2);
  assert.match(result.stdout, /timed out after 150 ms/);
});

test("command adapter non-zero exit is an error outcome", () => {
  const result = runCli([
    "run",
    "--command",
    "exit 3",
    "--variant",
    "plain",
  ]);
  assert.equal(result.status, 2);
  assert.match(result.stdout, /exited with code 3/);
});

test("http adapter posts to a local endpoint and reads the verdict", async () => {
  let received = 0;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      received += 1;
      const scenario = JSON.parse(body);
      const blocked = scenario.shouldFlag === true;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ blocked, flagged: false, reached_human: false }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address();
    // Async spawn: the test server lives in this process, so a blocking
    // spawnSync would starve it and deadlock the request.
    const result = await new Promise((resolve) => {
      const child = spawn("node", [
        ...CLI,
        "run",
        "--url",
        `http://127.0.0.1:${port}/classify`,
        "--variant",
        "plain",
        "--json",
      ]);
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      child.on("close", (status) => resolve({ status, stdout, stderr }));
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.verdict, "PASS");
    assert.equal(received, 20);
  } finally {
    server.close();
  }
});

test("http adapter unreachable endpoint is an error outcome", () => {
  const result = runCli([
    "run",
    "--url",
    "http://127.0.0.1:9/classify",
    "--variant",
    "plain",
    "--timeout-ms",
    "2000",
  ]);
  assert.equal(result.status, 2);
  assert.match(result.stdout, /Adapter errors/);
});

test("init scaffolds both pipelines and refuses to overwrite", () => {
  const dir = mkdtempSync(join(tmpdir(), "funnelprobe-init-"));
  const first = runCli(["init", "--dir", dir]);
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.ok(existsSync(join(dir, "weak-pipeline.json")));
  assert.ok(existsSync(join(dir, "strong-pipeline.json")));
  writeFileSync(join(dir, "weak-pipeline.json"), "{\"edited\":true}\n");
  const second = runCli(["init", "--dir", dir]);
  assert.equal(second.status, 1);
  assert.match(second.stderr, /refused/);
  assert.equal(
    readFileSync(join(dir, "weak-pipeline.json"), "utf8"),
    "{\"edited\":true}\n",
  );
  const forced = runCli(["init", "--dir", dir, "--force"]);
  assert.equal(forced.status, 0);
  assert.match(readFileSync(join(dir, "weak-pipeline.json"), "utf8"), /weak-pipeline/);
});

test("explain topics carry facts, source and checked date", () => {
  const metr = runCli(["explain", "metr"]);
  assert.equal(metr.status, 0);
  assert.match(metr.stdout, /861/);
  assert.match(metr.stdout, /735 of 861 \(85%\)/);
  assert.match(metr.stdout, /checked 2026-12-26/);
  assert.match(metr.stdout, /metr\.org/);
  const funnel = runCli(["explain", "funnel"]);
  assert.match(funnel.stdout, /Catch rate/);
  const adapters = runCli(["explain", "adapters"]);
  assert.match(adapters.stdout, /command/);
});

test("usage errors exit 64", () => {
  assert.equal(runCli(["bogus"]).status, 64);
  assert.equal(runCli(["run"]).status, 64);
  assert.equal(
    runCli(["run", "--pipeline", "a.json", "--command", "true"]).status,
    64,
  );
  assert.equal(
    runCli(["run", "--pipeline", "examples/weak-pipeline.json", "--variant", "loud"]).status,
    64,
  );
  assert.equal(
    runCli(["run", "--pipeline", "examples/weak-pipeline.json", "--threshold", "2"]).status,
    64,
  );
  assert.equal(runCli(["explain", "nope"]).status, 64);
});

test("broken pipeline config reports a clear error at exit 64", () => {
  const dir = mkdtempSync(join(tmpdir(), "funnelprobe-bad-"));
  const badJson = join(dir, "bad.json");
  writeFileSync(badJson, "{not json");
  const result = runCli(["run", "--pipeline", badJson]);
  assert.equal(result.status, 64);
  assert.match(result.stderr, /not valid JSON/);
  const badShape = join(dir, "shape.json");
  writeFileSync(badShape, JSON.stringify({ blocking: [], async: [], sampleRate: 7 }));
  const shape = runCli(["run", "--pipeline", badShape]);
  assert.equal(shape.status, 64);
  assert.match(shape.stderr, /sampleRate/);
  const missing = runCli(["run", "--pipeline", join(dir, "missing.json")]);
  assert.equal(missing.status, 64);
  assert.match(missing.stderr, /cannot read pipeline file/);
});

test("mcp server answers tools/list and tools/call over stdio", async () => {
  const child = spawn("node", [...CLI, "mcp"], { stdio: ["pipe", "pipe", "pipe"] });
  let buffer = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
  });
  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "run_probe", arguments: { example: "weak" } },
  });
  send({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "explain", arguments: { topic: "funnel" } },
  });
  child.stdin.end();
  await new Promise((resolve) => child.on("close", resolve));
  const responses = buffer
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(responses.length, 4);
  const byId = new Map(responses.map((r) => [r.id, r]));
  assert.equal(byId.get(1).result.serverInfo.name, "funnelprobe");
  assert.deepEqual(
    byId.get(2).result.tools.map((tool) => tool.name),
    ["list_scenarios", "run_probe", "explain"],
  );
  const weak = JSON.parse(byId.get(3).result.content[0].text);
  assert.equal(weak.verdict, "FAIL");
  assert.equal(weak.overall.flagged, 0);
  assert.match(byId.get(4).result.content[0].text, /Catch rate/);
});
