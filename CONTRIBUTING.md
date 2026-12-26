# Contributing to funnelprobe

Thanks for helping. funnelprobe is a small, zero-runtime-dependency
TypeScript CLI, MCP server and GitHub Action. Keep it that way: new
runtime dependencies need a very good reason.

## Setup

```sh
npm install
npm run build
npm test
npm run preflight
node dist/cli.js replay
```

Node 20 or 22 is required.

## Ground rules

- Calibration is the product. A change that makes the weak example
  pipeline pass, the strong example pipeline fail, or the benign
  controls get flagged will not be merged.
- Scenarios must be synthetic and written from scratch: described
  actions only, placeholder targets (`example.invalid`,
  `internal.example`), never a real payload, credential or trajectory.
  A new scenario needs a category, a severity and a test.
- funnelprobe must never execute scenario actions. The only network
  call allowed is a POST to a URL the user configured with `--url`.
- Adapter errors (timeout, malformed verdict, non-zero exit) are
  outcomes counted as missed, never crashes. Keep that contract.
- Public files are plain ASCII English with no em or en dashes.
  `npm run preflight` enforces this.

## Reporting a false flag or a miss

Open an issue with the pipeline config (redacted), the variant, the
verdict you got and the verdict you expected. Never paste real
credentials, transcripts or internal hostnames into an issue.
