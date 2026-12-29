#!/bin/sh
# Runs the bundled CLI named as this file (holyagent or holyagent-cli) with Bun. Without Bun it prints an error and exits 127 for every
# caller, hooks included, so a missing runtime is never mistaken for a quiet success.
# The common path forks nothing: no command substitution, only parameter expansion and builtins.
# Only a symlinked wrapper forks, for readlink.
self=$0
while [ -L "$self" ]; do
  link=$(readlink "$self")
  case $link in
    /*) self=$link ;;
    *)
      case $self in
        */*) self=${self%/*}/$link ;;
        *) self=$link ;;
      esac
      ;;
  esac
done
# The directory stays relative to the working directory, which this script never changes. A name
# without a slash (found on PATH) would put the directory at the project's, whose files are not ours.
case $self in
  */*) here=${self%/*} ;;
  *)
    printf 'error: WrapperPath: the wrapper was started by a bare name.\nhint: Run it by its path, such as "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent".\n' >&2
    exit 127
    ;;
esac
# `exec` looks `bun` up on PATH itself, so the test below only checks that it is there.
bun=
if command -v bun >/dev/null 2>&1; then
  bun=bun
elif [ -x "${BUN_INSTALL:-$HOME/.bun}/bin/bun" ]; then
  bun=${BUN_INSTALL:-$HOME/.bun}/bin/bun
fi
if [ -z "$bun" ] || [ ! -f "$here/${self##*/}.js" ]; then
  printf 'error: BunMissing: Bun or %s.js was not found.\nhint: Install Bun from https://bun.sh, then run the command again.\n' "${self##*/}" >&2
  exit 127
fi
# The program in Blood answers these groups when it is ready, in a few milliseconds and with no Bun in
# memory, and is given the command of the script for what it cannot answer. That command is the one at
# the end of this file.
case ${self##*/}/${1-} in
  holyagent-cli/lease | holyagent-cli/status | holyagent-cli/reconcile | holyagent-cli/plan | holyagent-cli/intent | holyagent-cli/assignment | holyagent-cli/state | holyagent-cli/note | holyagent-cli/vcs | holyagent-cli/hillclimb | holyagent-cli/telemetry)
    ha_data=${CLAUDE_PLUGIN_DATA-}
    # The shell of a session has no such variable. The copy in Claude Code's cache is at
    # <claude>/plugins/cache/<marketplace>/<plugin>/<version>/scripts (plugin-data.ts).
    if [ -z "$ha_data" ]; then
      ha_plugin=${here%/*/scripts}
      ha_market=${ha_plugin%/*}
      ha_name=${ha_plugin##*/}-${ha_market##*/}
      # Claude Code writes other characters of a name in another way, which is left to the script.
      case $ha_name in *[!A-Za-z0-9_-]*) ha_market= ;; esac
      case ${ha_market%/*} in */plugins/cache) ha_data=${ha_market%/cache/*}/data/$ha_name ;; esac
    fi
    . "$here/native.sh"
    if [ -n "$ha_program" ]; then
      exec "$ha_program" cli "$ha_data" "$bun" --no-env-file --config="$here/empty-bunfig.toml" "$here/${self##*/}.js" -- "$@"
    fi
    ;;
esac
# Under the Claude hook the working directory is the project, and Bun would load its .env and
# bunfig.toml there: an .env could redirect the state folder and a bunfig preload would run code on
# every call. Under Pi, Bun starts in the package's folder and enters the project in-process through
# `--project`, after it has read its config. Neither may change this CLI, so Bun reads no env file
# and a config file that is empty.
exec "$bun" --no-env-file --config="$here/empty-bunfig.toml" "$here/${self##*/}.js" "$@"
