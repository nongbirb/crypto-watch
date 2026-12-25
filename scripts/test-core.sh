#!/usr/bin/env bash
# Run the browser-free test suite (no network, no Chrome). Used by `npm test` and the "tests" GitHub Action.
set -uo pipefail
cd "$(dirname "$0")/.."
export NET=0
fail=0; n=0
for t in bigpicture bigpicture-gov bridges-core defimap delta events-gate events-lock events flow-core funding-merge health-core heartbeat-rounds \
         hlh-core hlliq-hot liq-cov-cap leverage-p4 liqheat-core narrative-freshness patterns-sane patterns-sources proof-layer \
         pulse-p5 rotation setup-card-p3 smart-v2 v85 verdict weekly xcheck options-core check-ai xnow; do
  n=$((n + 1))
  if out=$(node "tests/$t.mjs" 2>&1); then echo "ok   $t"; else echo "FAIL $t"; echo "$out" | tail -25; fail=$((fail + 1)); fi
done
echo "$((n - fail))/$n test files passed"
exit $((fail > 0))
