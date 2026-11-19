#!/usr/bin/env bash
# Load test the Docker stack with the v2 mix and sample what it costs (2026-11-19).
#
#   scripts/loadtest/run.sh                      # 100 users, 30 s ramp, 240 s hold, against :8742
#   USERS=100 HOLD=240 TARGETS=http://127.0.0.1:8742 scripts/loadtest/run.sh
#
# It refuses to start when the Mac is short of memory (free < 30 % or swap free < 1500 MB): the machine's watchdog kills
# dev tools under pressure, and a load test measured while swapping measures the swap. Raw output (the run log, the
# result JSON, `docker stats` and Postgres samples every 5 s) goes to $TMPDIR, never into the repository; commit only the
# summary. docs/v2/LOAD-TEST-2026-11-19.md is what this produced.
set -euo pipefail
cd "$(dirname "$0")/../.."

USERS="${USERS:-100}"
RAMP="${RAMP:-30}"
HOLD="${HOLD:-240}"
SCREEN_S="${SCREEN_S:-20}"
TARGETS="${TARGETS:-http://127.0.0.1:8742}"
PROJECT="${COMPOSE_PROJECT:-xorr-local}"
SEED_DB="${SEED_DB:-postgres://xorr:${POSTGRES_PASSWORD:-xorr-local}@127.0.0.1:5433/xorr}"
OUT="${OUT:-${TMPDIR:-/tmp}/xorr-loadtest-$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$OUT"

if [[ "$(uname)" == Darwin ]]; then
  free_pct=$(memory_pressure | awk -F': ' '/free percentage/ {gsub("%","",$2); print $2}')
  swap_free=$(sysctl vm.swapusage | awk '{gsub("M","",$10); print int($10)}')
  if (( free_pct < 30 || swap_free < 1500 )); then
    echo "refusing: memory free ${free_pct}% (need 30), swap free ${swap_free} MB (need 1500). Wait and retry." >&2
    exit 2
  fi
  echo "memory free ${free_pct}%, swap free ${swap_free} MB"
fi

containers=$(docker compose -p "$PROJECT" ps -q)
[[ -n "$containers" ]] || { echo "no running containers in compose project $PROJECT" >&2; exit 2; }

# Samplers: container CPU and memory, and Postgres connections by state, every 5 s.
(
  while :; do
    ts=$(date -u +%s)
    docker stats --no-stream --format '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}' $containers 2>/dev/null | sed "s/^/$ts\t/" >> "$OUT/stats.tsv" || true
    docker compose -p "$PROJECT" exec -T postgres psql -U xorr -d xorr -tAF $'\t' -c \
      "SELECT coalesce(application_name,''), coalesce(state,''), count(*) FROM pg_stat_activity WHERE datname = 'xorr' GROUP BY 1, 2" 2>/dev/null \
      | sed "s/^/$ts\t/" >> "$OUT/pg.tsv" || true
    sleep 5
  done
) &
SAMPLER=$!
trap 'kill $SAMPLER 2>/dev/null || true' EXIT

set +e
node scripts/loadtest/mix.mjs --targets "$TARGETS" --users "$USERS" --ramp "$RAMP" --hold "$HOLD" --screen-s "$SCREEN_S" \
  --seed-db "$SEED_DB" --json "$OUT/result.json" 2>&1 | tee "$OUT/run.log"
status=${PIPESTATUS[0]}
set -e
kill $SAMPLER 2>/dev/null || true
wait $SAMPLER 2>/dev/null || true

node scripts/loadtest/summarize.mjs "$OUT" | tee "$OUT/summary.txt"
echo "raw output: $OUT"
exit "$status"
