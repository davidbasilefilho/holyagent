import { type Context } from "@holyagent/core"
import * as hillclimb from "@holyagent/core/api/hillclimb.ts"
import { Effect } from "effect"

import { stateModeUnset } from "../hooks/state-mode-notice.ts"

/**
 * The line a save carries while no layer has chosen the state mode: the hillclimb is saved as
 * `local`, in the work tree's `.holyagent/` and out of git, so it does not reach other clones until
 * a mode is chosen. It names the skill that makes the choice, as the result of `intent create`
 * does.
 */
export const HILLCLIMB_STATE_MODE_NOTICE =
  "The state mode is unset, so this hillclimb is saved as local and does not travel to other clones. Load the project-records skill to choose where state lives."

/**
 * Saves a hillclimb (see `hillclimb.save`) and, while the state mode is unset, adds the notice to
 * the result. The CLI and the native tool share it, since a native host has no session-start line.
 */
export const saveWithNotice = (context: Context, input: typeof hillclimb.schemas.save.Encoded) =>
  Effect.gen(function* () {
    const saved = yield* hillclimb.save(context, input)
    return (yield* stateModeUnset(context.cwd, context.env))
      ? { ...saved, notice: HILLCLIMB_STATE_MODE_NOTICE }
      : saved
  })
