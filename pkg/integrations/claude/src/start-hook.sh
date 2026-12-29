#!/bin/sh
# Answers a hook: $1 is its script in JavaScript and $2 its name. The program in Blood answers when it
# is ready, and is given the command of the script for what it cannot answer; else the script does.
# It runs before every prompt, so it forks nothing.
here=${0%/*}
# The project's .env and bunfig.toml must not reach the script.
set -- "$2" bun --no-env-file --config="$here/empty-bunfig.toml" "$here/$1" hook "$2"
name=$1
shift
ha_data=${CLAUDE_PLUGIN_DATA-}
. "$here/native.sh"
if [ -n "$ha_program" ]; then exec "$ha_program" hook "$name" -- "$@"; fi
exec "$@"
