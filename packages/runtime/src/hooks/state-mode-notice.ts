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
  "holyagent: this project's state mode is not chosen, so state stays local. Load the holyagent:state-mode skill before the first `intent create`."

/**
 * The one line the result of `intent create` carries while no layer has chosen the project's state
 * mode and the created Intent is the project's only one. It names the same skill for a harness that
 * reaches the CLI without the session-start line, and says nothing once a mode is chosen.
 */
export const CREATE_STATE_MODE_NOTICE =
  "The state mode is unset, so this Intent is stored locally. Load the state-mode skill to choose where state lives."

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
