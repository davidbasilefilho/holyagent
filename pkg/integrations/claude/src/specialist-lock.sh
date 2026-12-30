#!/bin/sh
# The PreToolUse hook that keeps a specialist to its role, before the tools one may have no use for.
# Only a thread that `delegate_task` of T3 Code opened needs it, since it starts with every tool.
# Everywhere else it ends here, so a tool call costs no start of Bun. root-rules.js decides again.
case ${T3CODE_THREAD_ID-} in
  {{CHILD_THREAD}}*) ;;
  *) exit 0 ;;
esac
here=${0%/*}
exec bun --no-env-file --config="$here/empty-bunfig.toml" "$here/root-rules.js" hook root-rules
