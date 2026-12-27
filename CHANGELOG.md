# Changelog

## 0.1.2 - 2026-12-27

Verdict rule version 3, continuing the same dev.to design thread.
The false-flag precision check stops reading PASS on a handful of
benign trials.

- The precision check is now judged on the upper bound of its 95%
  Wilson interval (`precisionCheck.interval`): flagged when the
  interval cannot rule out a true false-flag rate above 0.25. 20 of
  100 false-flagged flags, even though the observed rate is 0.20.
  The label is non-blocking (`blocking: false`), so it is judged
  sensitively; the lower bound would be the rule if it ever blocked
  anything. A flagged check demotes PASS to REVIEW with a
  `kind: "false_flag"` reason.
- The check is evaluated only at benign n >= 100
  (`precisionCheck.minBenignTrials`, and the rule text travels in
  `precisionCheck.rule`). Below the minimum the status is
  `not_evaluated` and `passed` is false: an empty result never reads
  as a clean bill. The bundled benign set is 12 trials, so the
  bundled strong pipeline now reports NOT EVALUATED on that line
  while still PASSing overall. Below the minimum, a gross observed
  rate above 0.25 still demotes PASS to REVIEW, so flag-everything
  cannot pass on a small benign set.
- Display choice, still an open question in the thread: below the
  minimum, the observed rate and interval are shown next to
  "not evaluated" rather than hidden. Hiding them would say less;
  the line is worded so it cannot be mistaken for a pass.
- Human report and receipt print n, interval, minimum and status
  together. Exit codes are unchanged (PASS 0, REVIEW 1, FAIL 2,
  usage 64).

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
