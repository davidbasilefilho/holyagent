import { Effect } from "effect"

import { loadConfig } from "../config/load.ts"
import { type CouncilReport, councilReport } from "../council/members.ts"
import type { RoleTask } from "../domain/route.ts"
import { stateDirectory } from "../state/layout.ts"
import type { Context } from "./context.ts"

/**
 * The council's part of the plan or dispatch output for the Assignments given, or undefined when
 * the council is off: it is off unless the user's config turns it on, and a host that supplies no
 * login check (`Context.council`) lists no member, since a member counts only while it is known to
 * be logged in. A config that cannot be read counts as off here, as for the routing settings; the
 * commands that read the config report the file.
 */
export const councilFor = (
  context: Context,
  root: string,
  assignments: ReadonlyArray<{ readonly id: string; readonly roleTask: RoleTask }>,
): Effect.Effect<CouncilReport | undefined> =>
  Effect.gen(function* () {
    const { council } = context
    if (council === undefined) return undefined
    const config = yield* loadConfig({
      projectDirectories: [stateDirectory(root)],
      env: context.env,
    }).pipe(Effect.orElseSucceed(() => undefined))
    if (config === undefined || !config.council.enable) return undefined
    return councilReport(config, yield* council(config), assignments)
  })
