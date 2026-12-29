#!/bin/sh
# The PreToolUse hook before a Bash call with `sleep` in it, which Claude Code starts for no other
# call. A message of the person waits until a call in the foreground ends, so a long wait there is
# sent to the background. Where no person writes (a specialist, a run of the SDK) it may wait.
case ${CLAUDE_CODE_ENTRYPOINT-} in sdk-*) exit 0 ;; esac
case ${T3CODE_THREAD_ID-} in {{CHILD_THREAD}}*) exit 0 ;; esac
call=$(cat)
case $call in *'"agent_id":"'* | *'"run_in_background":true'*) exit 0 ;; esac
# Ten seconds or more at once, or two or more in a loop. A line of the command ends in \n here.
long='sleep +([0-9]{2,}|[0-9.]+[mhd])'
some='sleep +([2-9]|[0-9]{2,}|[0-9.]+[mhd])'
printf '%s' "$call" | sed 's/\\[nt]/ /g' |
  grep -Eq "(^|[^[:alnum:]_./-])($long|(for|while|until) .*[^[:alnum:]_./-]$some)" || exit 0
printf '%s\n' '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"While this waits in the foreground, no message of the user reaches you. Run it with run_in_background: true, which wakes you when it ends, and go on with other work or end the turn. For the checks of a pull request, watch the pull request where the host can."}}'
