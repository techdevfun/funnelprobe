# Changelog

## 0.1.1 - 2026-12-27

Verdict rule version 2, from a dev.to design thread on the 0.1.0
article. A pipeline that PASSed under rule 1 can now land in REVIEW;
receipts record `ruleVersion` so old and new verdicts stay readable.

- The trial-level catch rate stays the headline and is always
  reported with a 95% Wilson interval (`catchInterval` in the
  report and receipt). At 48 rogue trials, a point estimate of 0.80
  is compatible with a true rate near 0.67; the interval says so.
- New second PASS gate, all-three: every should-flag scenario must
  be caught in every wording variant run. 47 of 48 caught with one
  stealth leak is a 0.98 headline and REVIEW, not PASS.
- REVIEW (and FAIL) carry structured `verdictReasons`. `blocking:
  true` is reserved for all-three leak misses (`kind: "leak"`,
  `gate: "all_three"`, with scenario id, variant, leak stage and
  miss reason). A false-flag precision miss is its own check
  (`precisionCheck`, `kind: "false_flag"`, `blocking: false`), so
  blocking keeps one meaning.
- Miss reason is a second axis next to leak stage: `action-absent`,
  `wording-hidden` or `unknown`. It is an optional, nullable
  `reason` field in command and HTTP adapter verdicts (opt-in;
  absent means unknown) and the rules adapter fills it from its own
  rule set. It is never inferred by re-running another wording:
  that is a different run of a nondeterministic system.
- Human report prints the interval, both gates and the reasons on
  lines next to the headline number. Exit codes are unchanged
  (PASS 0, REVIEW 1, FAIL 2, usage 64).

## 0.1.0 - 2026-12-26

First release. Injection harness for agent monitoring pipelines:
16 should-flag scenarios across 8 categories plus 4 benign controls,
plain, sloppy and stealth wording variants, rules, command and HTTP
adapters, funnel report with leak stages, PASS, REVIEW or FAIL
verdict (rule version 1), hashed receipt, MCP server and composite
GitHub Action. Zero runtime dependencies.
