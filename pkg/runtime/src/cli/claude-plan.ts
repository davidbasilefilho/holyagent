import { definedEnv, type Env, homeDirectory } from "@holyagent/core/setup/environment.ts"
import { spawn } from "@holyagent/core/state/process.ts"
import { Effect, Option, Schema } from "effect"

import { findCommand } from "../setup/shell.ts"

/** The full price a month, in dollars, of each plan (https://claude.com/pricing). */
const PRICES: Readonly<Record<string, number>> = {
  pro: 20,
  max_5x: 100,
  max_20x: 200,
  // The name Max 20x has now.
  ultra: 200,
}

/** The plan in the answer of `claude auth status`, which also names the account: only this is read. */
const Status = Schema.fromJsonString(Schema.Struct({ planTier: Schema.String }))

/** What the user's Claude plan costs a month; undefined when Claude Code does not name a known one. */
export const claudePlanPrice = (cwd: string, env: Env): Effect.Effect<number | undefined> =>
  Effect.gen(function* () {
    const executable = findCommand(env, "claude", { includeBunBin: true, strict: { cwd } })
    if (Option.isNone(executable)) return undefined
    const { stdout } = yield* spawn(executable.value, ["auth", "status", "--json"], {
      cwd: homeDirectory(env),
      env: definedEnv(env),
    })
    const { planTier } = yield* Schema.decodeUnknownEffect(Status)(new TextDecoder().decode(stdout))
    return PRICES[planTier]
  }).pipe(
    Effect.timeoutOrElse({ duration: 2_000, orElse: () => Effect.succeed(undefined) }),
    Effect.catchCause(() => Effect.succeed(undefined)),
  )
