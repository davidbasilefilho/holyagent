import { hint, pass } from "@holyagent/core/setup/report.ts"
import { Effect } from "effect"

import type { Shell } from "../setup/shell.ts"
import { councilConfig, memberStatuses, sessionRoot } from "./eligibility.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The doctor lines of the council, which say nothing while it is off (it is optional, and nothing
 * that needs another subscription is checked unasked). With it on, one line for each configured
 * member: `ok` with the roles it may take, or a `~` line that says the member is skipped and why
 * (its integration is the root's, is switched off or is not logged in). A skipped member fails no
 * check, since the council simply goes on without it. The integration the root runs in is the one
 * `HOLYAGENT_HOST` names; a person's own terminal has none.
 */
export const councilDoctorLines = (
  env: Env,
  cwd: string,
): Effect.Effect<ReadonlyArray<string>, never, Shell> =>
  Effect.gen(function* () {
    const config = yield* councilConfig(env, cwd)
    if (config === undefined || !config.council.enable) return []
    if (config.council.members.length === 0)
      return [
        hint(
          'council: on, but council.members names no integration, so no model of another integration is used; `holyagent settings set council.members \'[{"integration":"codex"}]\'` adds one',
        ),
      ]
    const statuses = yield* memberStatuses({ config, env, root: sessionRoot(env) })
    return statuses.map((status) =>
      status.eligible
        ? pass(`council ${status.member}`, `can take part as ${status.roles.join(", ")}`)
        : hint(`council ${status.member}: skipped, ${status.reason}`),
    )
  })
