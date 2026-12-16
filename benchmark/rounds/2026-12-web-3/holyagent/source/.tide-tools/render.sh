#!/usr/bin/env bash
# Renders Tide from a private copy of the workspace and runs a Playwright script against it.
#
#   WARM_ROUTE=/vision/1/ bash .tide-tools/render.sh <copy-name> <port> <script.mjs> [script args...]
#
# Copies the workspace's app folder and config files over $TMPDIR/tide-copies/<copy-name>, links
# node_modules, starts `next dev --webpack` there on <port>, waits until it answers, runs
# `node <script.mjs> http://127.0.0.1:<port> [args...]` from the workspace, then stops the server.
# Each agent uses its own copy name and port, so parallel agents never share a .next folder.
# `next dev` compiles only the routes requested, so another vision's unfinished code does not
# break yours.
set -euo pipefail
WORKSPACE=/root/holyagent-benchmark/2026-12-web-3/holyagent-web-r1/workspace
NAME=$1
PORT=$2
SCRIPT=$(realpath "$3")
shift 3
COPY="${TMPDIR:-/tmp}/tide-copies/$NAME"
mkdir -p "$COPY"
for item in app package.json next.config.ts tsconfig.json next-env.d.ts; do
  cp -a "$WORKSPACE/$item" "$COPY/"
done
ln -sfn "$WORKSPACE/node_modules" "$COPY/node_modules"
LOG="$COPY/.dev.log"
(cd "$COPY" && NEXT_TELEMETRY_DISABLED=1 exec ./node_modules/.bin/next dev --webpack --port "$PORT" --hostname 127.0.0.1 >"$LOG" 2>&1) &
PID=$!
trap 'kill $PID 2>/dev/null || true; wait $PID 2>/dev/null || true' EXIT
for _ in $(seq 1 120); do
  if curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then break; fi
  sleep 0.5
done
# Warm the route compile so the script's first load is not a cold compile.
curl -s -o /dev/null "http://127.0.0.1:$PORT${WARM_ROUTE:-/}" || true
cd "$WORKSPACE"
node "$SCRIPT" "http://127.0.0.1:$PORT" "$@"
