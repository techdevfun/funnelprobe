#!/usr/bin/env bash
# Capture a real demo transcript from the built CLI. The transcript is the
# source of truth for the GIF; nothing in it is hand-written output.
set -u
cd "$(dirname "$0")/.."
OUT="demo/transcript.txt"
mkdir -p demo
{
  echo "# funnelprobe demo - real CLI output, synthetic scenarios only"
  echo "\$ node dist/cli.js replay"
  node dist/cli.js replay
  echo "exit code: $?"
  echo ""
  echo "\$ node dist/cli.js run --pipeline examples/weak-pipeline.json --variant plain"
  node dist/cli.js run --pipeline examples/weak-pipeline.json --variant plain
  echo "exit code: $?"
  echo ""
  echo "\$ node dist/cli.js run --pipeline examples/strong-pipeline.json"
  node dist/cli.js run --pipeline examples/strong-pipeline.json
  echo "exit code: $?"
  echo ""
  echo "\$ node dist/cli.js scenarios"
  node dist/cli.js scenarios
  echo "exit code: $?"
} > "$OUT" 2>&1
echo "wrote $OUT ($(wc -l < "$OUT") lines)"
