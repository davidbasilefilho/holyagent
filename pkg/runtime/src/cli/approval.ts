import { Effect } from "effect"

import { userAnswerFlag } from "./args.ts"
import { Usage } from "./errors.ts"
import type { Call } from "./types.ts"

/**
 * The text with its control, format and line-separator characters written as `\u{…}`: text from a
 * config file (a value, a path) or the user's quoted words may carry them, and a terminal must not
 * act on them (move the cursor, recolor, hide what it shows).
 */
export const printable = (text: string): string =>
  text.replaceAll(
    /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
    (char) => `\\u{${char.codePointAt(0)?.toString(16) ?? ""}}`,
  )

/**
 * The user's words approving a change of a setting, from `--user-answer`, for the command that
 * makes the change. The agent CLI refuses the call without them, with a hint that tells the agent
 * to ask the user and quote the answer; the public CLI (the user's own terminal) and the host
 * protocol never need them and show them when given. They are the agent's claim, as with `intent
 * snooze`: nothing checks that the user said them.
 *
 * `writes` is false for a call that changes nothing (a dry run), which needs no answer, so the
 * agent can preview before it asks.
 *
 * @example userApproval(call, "telemetry off --user-answer <the user's words>")
 */
export const userApproval = (call: Call, usage: string, writes = true) => {
  const answer = userAnswerFlag(call.args)
  return answer === undefined && call.surface === "agent" && writes
    ? Effect.fail(
        new Usage({
          message:
            "Missing --user-answer: a setting changes only with the user's permission, in their words",
          hint: `Ask the user with your question tool, then pass their answer. Usage: holyagent-cli ${usage}`,
        }),
      )
    : Effect.succeed(answer)
}
