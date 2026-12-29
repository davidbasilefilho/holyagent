#!/usr/bin/env bash
# Runs the root eval suite against the Claude plugin built at
# packages/integrations/claude/dist/holyagent (run `mise run build` first).
#
#   evals/run.sh [<checkout>] [claude plugin eval options...]
#
# <checkout> is the folder that holds `evals/` and the built plugin, this repository by default;
# pass a copy of another build laid out the same way to run the same cases against it. The options
# go to `claude plugin eval` after the defaults below, so `--runs 1` or `--case <glob>` narrows a
# run. Results go to <checkout>/evals/results/ unless `--output-dir` says otherwise.
set -euo pipefail

repo="$(cd "$(dirname "$0")/.." && pwd)"
checkout="$repo"
if [ $# -gt 0 ] && [ "${1#-}" = "$1" ]; then
  checkout="$(cd "$1" && pwd)"
  shift
fi

# Each run's home and workspace go below the system temp folder, and the run's sandbox denies
# writes to /tmp, /var/tmp and /dev/shm, so a run there could not commit or push. The sandbox's
# sockets live below it too and a socket path has a length limit, so the folder is short.
export TMPDIR="${HOLYAGENT_EVAL_TMPDIR:-$repo/.e}"
mkdir -p "$TMPDIR"

# A version manager's shim of Bun needs the user's home folder, which the run's sandbox hides, so the
# folder of the real program goes first; the HolyAgent CLI and the fixtures' projects run on it.
PATH="$(dirname "$(bun -p process.execPath)"):$PATH"
export PATH

cd "$checkout"
claude plugin eval . \
  --eval-dir evals \
  --ablation none \
  --scaffold \
  --trust-plugin \
  --no-publish \
  --concurrency 2 \
  --allow-tools Bash Write Edit \
  "$@"
