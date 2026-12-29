#!/bin/sh
# Answers a hook: $1 is its script in JavaScript and $2 its name. The program in Blood answers when it
# is ready, and is given the command of the script for what it cannot answer; else the script does.
# It runs before every prompt, so it forks nothing.
here=${0%/*}
# The project's .env and bunfig.toml must not reach the script.
set -- "$2" bun --no-env-file --config="$here/empty-bunfig.toml" "$here/$1" hook "$2"
name=$1
shift
# The names are those of aot.ts, which has the design. A system with no such program has no name.
system=
if [ -r /proc/sys/kernel/arch ]; then
  read -r arch </proc/sys/kernel/arch
  [ "$arch" != x86_64 ] || system=linux-x64
elif [ -d /System/Library ]; then
  system=darwin-arm64
fi
case ${HOLYAGENT_AOT-} in [Oo][Ff][Ff]) system= ;; esac
program=${CLAUDE_PLUGIN_DATA-}/aot/{{AOT_ID}}.$system-native.aot
case $program in /aot/*) system= ;; /*) ;; *) system= ;; esac
if [ -n "$system" ] && [ -f "$program.any.ok" ] && [ -x "$program" ]; then
  exec "$program" hook "$name" -- "$@"
fi
exec "$@"
