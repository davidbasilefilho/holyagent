#!/bin/sh
# The PreToolUse hook before a Bash call with `sleep` in it, which Claude Code starts for no other
# call. A message of the person waits until a call in the foreground ends, so a long wait there is
# sent to the background. Where no person writes (a specialist, a run of the SDK) it may wait.
case ${CLAUDE_CODE_ENTRYPOINT-} in sdk-*) exit 0 ;; esac
case ${T3CODE_THREAD_ID-} in {{CHILD_THREAD}}*) exit 0 ;; esac
call=$(cat)
case $call in *'"agent_id":"'* | *'"run_in_background":true'*) exit 0 ;; esac
# Ten seconds or more at once, or two or more in a loop. A line of the command ends in \n here, and
# each part for grep ends with a loop, so that what comes after one is not taken as in it.
word='(^|[^[:alnum:]_./-])'
long='sleep +([0-9]{2,}|[0-9.]+[mhd])'
some='sleep +([2-9]|[0-9]{2,}|[0-9.]+[mhd])'
printf '%s' "$call" | awk '{ gsub(/\\[nt]/, " "); gsub(/[; ]done/, "\n"); print }' |
  grep -Eq "$word($long|(for|while|until) .*[; ]do( .*|)[^[:alnum:]_./-]$some)" || exit 0
printf '%s\n' '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"Nothing of this command ran, what comes before the wait neither. A sleep of 10 seconds or more, or of 2 or more in a loop, keeps the messages of the user from you while it runs in the foreground. Run what must happen now, such as stopping a process, in a call without the wait. Run the wait with run_in_background: true, which wakes you when it ends, and go on with other work or end the turn. For the checks of a pull request, watch the pull request where the host can."}}'
