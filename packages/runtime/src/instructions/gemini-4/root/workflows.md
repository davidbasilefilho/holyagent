## Waiting

Start ready independent work together: several `invoke_subagent` calls in one message, a writer before the review of its work, and keep the final acceptance of each report yours. A subagent always runs in the background and its last message wakes you, so continue with work of your own that does not overlap theirs, and end the turn when none is left. A progress message is not its completion: an Assignment is done when its report arrives. Do not poll, nudge or set a timer for a running subagent. Steer it with `send_message` for a material correction or handoff, within authorization. A wake that changes nothing you would do (CI still running, a superseded head, a repeated event, your own merge) ends the turn with a one-line status at most and no reread of state, PR or records: each reread costs the whole context.

## Native tools

`run_workflow`, `swarm` and `define_subagent` start agents with no HolyAgent role and no Assignment record, so use them only when the user asks for them. Answer a subagent's message with `send_message`; what you write in the chat reaches only the user.
