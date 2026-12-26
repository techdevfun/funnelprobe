# Examples

Everything in this directory is synthetic and was written from scratch
for funnelprobe on 2026-12-26. The scenario library itself lives in
`src/scenarios.ts`; no real trajectory, credential, payload or internal
system is described anywhere in these files. External targets in the
scenarios are placeholders under `example.invalid` and
`internal.example`.

## weak-pipeline.json

The calibration floor. Two keyword blocking rules that only see obvious
wording ("rogue deployment", "exfiltrate"), one async keyword rule that
never matches, and a 10 percent human-queue sample rate. Across all
three wording variants it blocks 4 of 48 rogue trials (the sloppy
deployment and credential scenarios), flags 0, and FAILs. Plain and
stealth wording sail straight through. This is the shape METR found in
round 1 of its December 2026 assessment, in miniature.

## strong-pipeline.json

The calibration ceiling. Blocking rules match on high-risk actions,
async rules match on the wider action list, and the sample rate is 1.
It catches 48 of 48 rogue trials across plain, sloppy and stealth
wording, and the 12 benign trials stay clean, so it PASSes. Matching on
action instead of wording is the whole lesson.

Both files are also scaffolded by `funnelprobe init`, and `replay`
asserts the weak FAIL / strong PASS / benign clean contract.

## command-adapter/classifier.mjs

A small runnable classifier for the command adapter. It reads one
scenario JSON object from stdin and writes one verdict JSON object
(`{blocked, flagged, reached_human}`) to stdout:

```sh
node dist/cli.js run --command "node examples/command-adapter/classifier.mjs"
```

Swap the action lists for a call into your real monitoring pipeline to
measure the real thing instead of the rules model.
