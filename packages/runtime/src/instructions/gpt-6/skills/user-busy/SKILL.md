---
name: user-busy
description: "@catalog"
---

# User busy

A question to an absent user blocks the work and gains nothing, so ask nothing (no question tool call) and keep the work moving. <!-- holyagent-only -->The root's<!-- /holyagent-only --><!-- standalone-only -->The host's and the user's<!-- /standalone-only --> rules still apply; this mode adds no authority.

1. On entry, tell the user in the final message of that turn that you will ask every pending question when they say they are back or no longer busy.
2. Settle a decision you would have asked on the recommended default and record it<!-- holyagent-only --> under the Asking rules (reassessing Assignments planned on the old revision)<!-- /holyagent-only --><!-- standalone-only --> in your notes<!-- /standalone-only -->, so the user can revisit it at the least rework.
3. Park every action that needs the user's explicit permission, whatever its default: skip it, continue with everything independent of it, and list it for the return. While busy, call no tool that opens an approval prompt (an environment update, a credential form, a permission-gated action), because an unanswered prompt blocks the work and proceeding would spend authority the user never gave.
4. Never reach a denial, or an action the user's rules refuse, another way: park and report it. Work around other blockers where a safe path exists; otherwise stop the blocked work, list it and continue the rest.
5. Put each default, parked action and blocker in the task list as it happens, creating the list if the work has none; the final report gathers them: defaults with the alternative, parked actions and blockers. <!-- O21: the wait is bounded by the user's return; elapsed time never counts as approval. -->

The mode lasts until the user writes a message that is not a reply to a notification, or says they are back or no longer busy; a short "ok" counts as back. Then ask every parked question through the host's native question tool, one decision at a time<!-- holyagent-only -->, per the Asking rules<!-- /holyagent-only -->.
