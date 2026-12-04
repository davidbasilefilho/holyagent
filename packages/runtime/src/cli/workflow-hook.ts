import { Effect } from "effect"

import type { Payload } from "./hook-payload.ts"
import { workflowRefusal } from "./workflow-check.ts"

/** The Workflow inputs an inline run may carry; a script path, name or resume would run other code. */
const INLINE_INPUTS: ReadonlySet<string> = new Set(["script", "args"])

/**
 * The stdout of the `workflow` hook for a payload: an `allow` decision for an inline script whose
 * every `agent()` call names one of this plugin's specialists by a string-literal agentType, with
 * no script path, name or resume; the empty text, which says nothing, otherwise. Both the CLI's
 * `hook workflow` and the plugin's small entry (`workflow-main.ts`) answer through here, so they
 * cannot differ.
 */
export const workflowReply = (payload: typeof Payload.Type): Effect.Effect<string> => {
  const input = payload.tool_input ?? {}
  const script = input.script
  if (
    payload.tool_name !== "Workflow" ||
    typeof script !== "string" ||
    !Object.keys(input).every((key) => INLINE_INPUTS.has(key))
  )
    return Effect.succeed("")
  return workflowRefusal(script).pipe(
    Effect.map((refusal) =>
      refusal === undefined
        ? `${JSON.stringify({
            hookSpecificOutput: {
              hookEventName: "PreToolUse",
              permissionDecision: "allow",
              permissionDecisionReason:
                "Inline workflow script whose every agent() call is a holyagent specialist.",
            },
          })}\n`
        : "",
    ),
  )
}
