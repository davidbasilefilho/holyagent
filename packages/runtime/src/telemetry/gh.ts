import { homeDirectory } from "@holyagent/core/setup/environment.ts"
import { Effect } from "effect"

import { Shell, type ShellResult } from "../setup/shell.ts"

type Env = Readonly<Record<string, string | undefined>>

/** The name of the private repository setup creates in the signed-in account. */
export const REPOSITORY_NAME = "holyagent-telemetry"

/** How long one `gh` call may take before it is given up. */
const GH_TIMEOUT = "60 seconds"

const TIMED_OUT: ShellResult = { exitCode: 124, stdout: "", stderr: "timed out after 60 seconds" }

/**
 * Runs `gh` through the Bun Shell, in the home directory and against github.com alone (the only
 * host telemetry uses), with its prompts and update notices off.
 */
export const gh = (env: Env, args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const shell = yield* Shell
    return yield* shell.run("gh", args, {
      cwd: homeDirectory(env),
      env: { GH_HOST: "github.com", GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" },
    })
  }).pipe(Effect.timeoutOrElse({ duration: GH_TIMEOUT, orElse: () => Effect.succeed(TIMED_OUT) }))

/** A GitHub account name: letters, digits, hyphens and, for managed accounts, underscores. */
export const LOGIN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/
