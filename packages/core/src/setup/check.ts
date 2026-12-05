import { Effect, Option } from "effect"

import { inCloudSession } from "../vcs/identity.ts"
import { managedCtx7Bin } from "./context7.ts"
import { type Env, userFiles } from "./environment.ts"
import { projectSettingsFiles } from "./scope.ts"
import { gitInstructionsPending, missingSettingKeys } from "./settings.ts"
import { findCommand } from "./shell.ts"

/** What one settings file lacks: required keys, and whether the git recommendation is open. */
interface Gaps {
  readonly keys: ReadonlyArray<string>
  readonly git: boolean
}

/**
 * The one line a SessionStart hook adds when HolyAgent's setup is incomplete, or undefined when it
 * is complete. Incomplete means `ctx7` is not found (on the search path, in Bun's global bin
 * directory or in HolyAgent's tool directory), a required key of the user settings is missing, or
 * the `includeGitInstructions` recommendation is still unanswered: the key is unset and the setup
 * record holds no answer. The project and local settings of the session's folder (`cwd`) count
 * towards the keys and the answer too, so the line stops once `setup --scope project|local` has run
 * there. The line tells the root to load the setup skill before the user's task. It reads files and
 * looks commands up and nothing more: no process is spawned, nothing is installed and nothing is
 * written. In a claude.ai cloud session it says nothing: the session has no user settings to
 * complete, and the specialists' library documentation rules have the agent run `holyagent doctor
 * --fix` when ctx7 is missing. A file that is not a JSON object, or a record that cannot be read,
 * is not reported, since setup cannot repair it.
 */
export const setupNotice = (env: Env, cwd?: string): Effect.Effect<string | undefined> => {
  if (inCloudSession(env)) return Effect.succeed(undefined)
  const ctx7 = Option.orElse(findCommand(env, "ctx7", { includeBunBin: true }), () =>
    findCommand(env, "ctx7", { directory: managedCtx7Bin(env) }),
  )
  const gaps = Effect.fn("gaps")(function* (file: string) {
    return {
      keys: yield* missingSettingKeys(file),
      git: yield* gitInstructionsPending(env, file).pipe(Effect.orElseSucceed(() => false)),
    } satisfies Gaps
  })
  // A project or local file that cannot be read (or is no JSON object) adds nothing, so it never
  // hides a gap; the user file that cannot be read silences the check, as before.
  const lacking = (file: string) =>
    gaps(file).pipe(
      Effect.map((found): Gaps | undefined => found),
      Effect.orElseSucceed(() => undefined),
    )
  const missing = Effect.gen(function* () {
    const user = yield* gaps(userFiles(env).settings)
    if (cwd === undefined || (user.keys.length === 0 && !user.git)) return user
    const others = yield* Effect.all((yield* projectSettingsFiles(cwd)).map(lacking))
    return {
      keys: user.keys.filter((key) =>
        others.every((found) => found === undefined || found.keys.includes(key)),
      ),
      git: user.git && others.every((found) => found === undefined || found.git),
    } satisfies Gaps
  })
  return missing.pipe(
    Effect.orElseSucceed((): Gaps => ({ keys: [], git: false })),
    Effect.map(({ keys, git }) => {
      const lacks = [
        ...(Option.isNone(ctx7) ? ["ctx7"] : []),
        ...(keys.length === 0 ? [] : ["user settings keys"]),
        ...(git ? ["an answer on includeGitInstructions"] : []),
      ]
      return lacks.length === 0
        ? undefined
        : `holyagent: setup is incomplete (missing ${lacks.join(", ")}). Load the holyagent:setup skill before the user's task.`
    }),
  )
}
