#!/bin/sh
# The PreToolUse hook that gives Claude Code's own agents pinned to Haiku the cheaper model HolyAgent
# uses, Sonnet, when the call names no model. A named one stays, since the person may have asked for
# it. An `if` rule with the agent's name matches no hook, so the name is read here, and only a call
# to one of these agents starts Bun.
call=$(cat)
case $call in
  *'"subagent_type":"web-fetch"'* | *'"subagent_type":"claude-code-guide"'*) ;;
  *) exit 0 ;;
esac
printf '%s' "$call" | exec bun --no-env-file --config="${0%/*}/empty-bunfig.toml" -e '
const { tool_input: input } = await Bun.stdin.json()
if (/^(?:web-fetch|claude-code-guide)$/.test(input.subagent_type) && input.model === undefined)
  console.log(JSON.stringify({
    hookSpecificOutput: { hookEventName: "PreToolUse", updatedInput: { ...input, model: "sonnet" } },
  }))
'
