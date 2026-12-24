import { type Context, intent } from "@holyagent/core"
import { readStateMode } from "@holyagent/core/state/tree.ts"
import { Effect } from "effect"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The one line the SessionStart hook adds while no layer has chosen the project's state mode and
 * the project holds no Intent. It names the skill that makes the choice, so the root loads it
 * before its first `intent create`, when the choice is still free; once a mode is chosen, or an
 * Intent exists, the hook says nothing.
 */
export const SESSION_STATE_MODE_NOTICE =
  "holyagent: this project's state mode is unset. If the work needs an Intent, load the holyagent:state-mode skill right before the first `intent create`; otherwise leave it."

/**
 * The one line the result of `intent create` carries while no layer has chosen the project's state
 * mode and the created Intent is the project's only one. It names the same skill for a harness that
 * reaches the CLI without the session-start line, and says nothing once a mode is chosen.
 */
export const CREATE_STATE_MODE_NOTICE =
  "The state mode is unset. Load the state-mode skill to choose where state lives."

/**
 * Whether no layer has chosen the state mode of the project `cwd` is in, so that state stays local
 * by default (`holyagent-cli state mode` reports `source: unset`). False where the mode cannot be
 * read, outside a git repository included, because a notice that cannot be checked is not shown.
 * Reads git settings; writes nothing.
 */
export const stateModeUnset = (cwd: string, env: Env): Effect.Effect<boolean> =>
  readStateMode(cwd, env).pipe(
    Effect.map((view) => !view.configured),
    Effect.orElseSucceed(() => false),
  )

/**
 * The line the result of `intent create` carries, or `undefined` when there is none: the state mode
 * is unset and the project's only Intent is the one just created. The CLI and the native tool of a
 * host that cannot show the session-start line share it. Reads git settings and the Intent list;
 * writes nothing.
 */
export const createStateModeNotice = (context: Context): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    if (!(yield* stateModeUnset(context.cwd, context.env))) return undefined
    const only = yield* intent.list(context, {}).pipe(
      Effect.map((found) => found.intents.length <= 1),
      Effect.orElseSucceed(() => false),
    )
    return only ? CREATE_STATE_MODE_NOTICE : undefined
  })
