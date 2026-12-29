#!/bin/sh
# The PreToolUse hook of the root rules, before every tool that acts. Only two sessions need it: one
# of the claude.ai cloud, where the hooks of the plugin can join after the first prompt, and a thread
# that `delegate_task` of T3 Code opened, where a specialist starts with tools it has no use for.
# Everywhere else it ends here, so a tool call costs no start of Bun. root-rules.js decides again.
case ${CLAUDE_CODE_REMOTE-}/${T3CODE_THREAD_ID-} in
  true/* | */{{CHILD_THREAD}}*) ;;
  *) exit 0 ;;
esac
here=${0%/*}
exec bun --no-env-file --config="$here/empty-bunfig.toml" "$here/root-rules.js" hook root-rules
