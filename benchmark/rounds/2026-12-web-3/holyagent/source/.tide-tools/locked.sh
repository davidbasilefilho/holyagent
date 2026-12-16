#!/usr/bin/env bash
# Builds the static export and then runs a command against it, holding a lock so that parallel
# agents never build over each other's out/ folder.
#
#   bash .tide-tools/locked.sh node .tide-tools/shoot.mjs /vision/1/ .tide-tools/captures/v1 light reduced zoom
#   bash .tide-tools/locked.sh node .tide-tools/captures/v1/interact.mjs
#
# The build log goes to .tide-tools/build.log. A build failure prints the log's error lines and
# exits 2; when the error is in another vision's folder, wait a minute and try again.
set -uo pipefail
cd /root/holyagent-benchmark/2026-12-web-3/holyagent-web-r1/workspace
exec 9>.tide-tools/build.lock
flock 9
if ! bun run build >.tide-tools/build.log 2>&1; then
  grep -nE "error|Error|⨯" .tide-tools/build.log | head -40
  exit 2
fi
"$@"
