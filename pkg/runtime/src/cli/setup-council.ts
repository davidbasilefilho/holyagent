import { booleanFromText } from "@holyagent/core/config/boolean.ts"
import { COUNCIL_INTEGRATIONS } from "@holyagent/core/config/integrations.ts"
import { loadSettings } from "@holyagent/core/config/settings-lazy.ts"
import { CouncilRole } from "@holyagent/core/domain/council.ts"
import { errorMessage } from "@holyagent/core/setup/errors.ts"
import { added, hint, present, type Report } from "@holyagent/core/setup/report.ts"
import { Effect } from "effect"

import { stringFlag } from "./args.ts"
import { Usage } from "./errors.ts"

type Args = Parameters<typeof stringFlag>[0]

/** The usage words of the council flags, added to the setup command's usage line. */
export const COUNCIL_USAGE = " [--council true|false] [--council-members <list>]"

/** The council flags of the setup command. */
export const COUNCIL_FLAGS = { council: "string", "council-members": "string" } as const

/** The help line that describes the council flags. */
export const COUNCIL_NOTE =
  "council: --council true|false turns the council on or off (council.enable in your own config, false by default) and --council-members <list> names the integrations that may take part (council.members): a comma-separated list of `<claude|pi|codex>[:<role>+<role>]`, the roles being delegate, review and opine and none meaning all three, such as `codex,pi:review+opine`; it replaces the saved list, and one integration appears once. The council is optional and only your own config decides it, never a repository's: a member runs in its own harness on its own subscription, and counts only while its integration is enabled and logged in and is not the integration the root runs in. A flag left out changes nothing; `setup status` asks the question once, only when a member could take part"

/** The council answers a command line gives; a flag not given adds none. */
export interface CouncilChoice {
  readonly enable?: boolean
  readonly members?: ReadonlyArray<{
    readonly integration: string
    readonly roles?: ReadonlyArray<string>
  }>
}

/** Whether the command line gave any council answer. */
export const hasCouncilChoice = (choice: CouncilChoice): boolean =>
  choice.enable !== undefined || choice.members !== undefined

/**
 * The council answers of a command line: `--council true|false` and `--council-members
 * <integration>[:<role>+<role>],...`. A word that names no integration or role stops the run with
 * the usage before anything is written; the list's own rules (one entry per integration, no role
 * twice) are checked by the settings schema when the answer is saved.
 */
export const councilChoice = Effect.fn("councilChoice")(function* (args: Args, usage: string) {
  const fail = (message: string) => new Usage({ message, hint: `Usage: holyagent ${usage}` })
  const given = stringFlag(args, "council")
  const enable = given === undefined ? undefined : booleanFromText(given)
  if (given !== undefined && enable === undefined)
    return yield* fail(`Invalid value for --council: ${given}`)
  const list = stringFlag(args, "council-members")
  if (list === undefined) return (enable === undefined ? {} : { enable }) satisfies CouncilChoice
  const members: Array<{ integration: string; roles?: ReadonlyArray<string> }> = []
  for (const entry of list.split(",").map((word) => word.trim())) {
    const [integration = "", roles, ...extra] = entry.split(":")
    if (extra.length > 0)
      return yield* fail(
        `Invalid value for --council-members: ${JSON.stringify(entry)} has more than one ":"; write <integration>[:<role>+<role>]`,
      )
    if (!(COUNCIL_INTEGRATIONS as ReadonlyArray<string>).includes(integration))
      return yield* fail(
        `Invalid value for --council-members: ${JSON.stringify(entry)} names no integration; use ${COUNCIL_INTEGRATIONS.join(", ")}`,
      )
    const named = roles === undefined ? undefined : roles.split("+").map((word) => word.trim())
    const unknown = named?.find(
      (word) => !(CouncilRole.literals as ReadonlyArray<string>).includes(word),
    )
    if (unknown !== undefined)
      return yield* fail(
        `Invalid value for --council-members: ${JSON.stringify(unknown)} is no role; use ${CouncilRole.literals.join(", ")}`,
      )
    members.push({ integration, ...(named === undefined ? {} : { roles: named }) })
  }
  return { ...(enable === undefined ? {} : { enable }), members } as CouncilChoice
})

/**
 * Saves the council answers of a setup run in the user's config (`council.enable`,
 * `council.members`: the council is the user's alone, so never in a project file) and reports each,
 * as `settings set` would write it, so the same schema decides what is valid. A run with no answer
 * says nothing. A dry run reports what it would save and writes nothing; a failure to save an
 * answer given on purpose is a `!` line.
 */
export const councilStep = Effect.fn("councilStep")(function* (step: {
  readonly env: Readonly<Record<string, string | undefined>>
  readonly choice: CouncilChoice
  readonly dryRun: boolean
}) {
  const { env, choice, dryRun } = step
  if (!hasCouncilChoice(choice)) return { lines: [], ok: true } satisfies Report
  const settings: ReadonlyArray<readonly [string, unknown]> = [
    ...(choice.enable === undefined ? [] : [["council.enable", choice.enable] as const]),
    ...(choice.members === undefined ? [] : [["council.members", choice.members] as const]),
  ]
  if (dryRun)
    return {
      lines: settings.map(([path, value]) => hint(`${path}: would save ${JSON.stringify(value)}`)),
      ok: true,
    } satisfies Report
  return yield* Effect.gen(function* () {
    const core = yield* loadSettings()
    const lines: Array<string> = []
    for (const [path, value] of settings) {
      const key = yield* core.requireSetting(path)
      const changed = yield* core.setSetting({ env, root: undefined }, "user", key, value)
      lines.push(
        (changed.changed ? added : present)(
          `${path}: ${changed.changed ? "saved" : "already"} ${JSON.stringify(value)}`,
        ),
      )
    }
    return { lines, ok: true } satisfies Report
  }).pipe(
    Effect.catch((error) =>
      Effect.succeed({
        lines: [`! council: could not save the answer: ${errorMessage(error)}`],
        ok: false,
      } satisfies Report),
    ),
  )
})
