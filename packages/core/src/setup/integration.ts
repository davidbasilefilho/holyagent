import { join } from "node:path"

import { Effect, Schema } from "effect"

import { userConfigFile } from "../config/user-file.ts"
import { fileSystem } from "../ports/filesystem.ts"
import { CONFIG_FILE, stateDirectory } from "../state/layout.ts"
import type { Env } from "./environment.ts"
import { hint } from "./report.ts"
import type { Scope } from "./scope.ts"

/** An integration with an on/off switch in the HolyAgent config. */
export type Integration = "claude" | "pi" | "codex"

/** How each integration is named in what the user reads. */
export const INTEGRATION_LABELS: Readonly<Record<Integration, string>> = {
  claude: "Claude Code",
  pi: "Pi",
  codex: "Codex",
}

/**
 * The setting that switches an integration on or off (`claude.enable`, `pi.enable`,
 * `codex.enable`).
 */
export const integrationSwitch = (integration: Integration): string => `${integration}.enable`

/** The integration a setting names as its on/off switch, or undefined when it is another setting. */
export const switchOf = (path: string): Integration | undefined =>
  (Object.keys(INTEGRATION_LABELS) as ReadonlyArray<Integration>).find(
    (integration) => integrationSwitch(integration) === path,
  )

// Only the three switches are read, from a config that is otherwise not decoded: the SessionStart
// hook asks on every session, so it must not load the whole config schema. The loader validates
// the file strictly where a setting is used; a file this cannot read counts as no answer.
const Switch = Schema.Struct({ enable: Schema.optionalKey(Schema.Boolean) })
const SwitchesFile = Schema.fromJsonString(
  Schema.Struct({
    claude: Schema.optionalKey(Switch),
    pi: Schema.optionalKey(Switch),
    codex: Schema.optionalKey(Switch),
  }),
)

const writtenIn = (path: string, integration: Integration) =>
  fileSystem.pipe(
    Effect.flatMap((fs) => Effect.tryPromise(() => fs.readFile(path, "utf8"))),
    Effect.flatMap(Schema.decodeUnknownEffect(SwitchesFile)),
    Effect.map((file): boolean | undefined => file[integration]?.enable),
    Effect.orElseSucceed((): boolean | undefined => undefined),
  )

/**
 * Whether an integration is on. The switch defaults to on, so an install that never set it keeps
 * every check. `claude.enable` and `codex.enable` are the user file's alone, as are the settings
 * that decide what setup takes back from the user's own files; `pi.enable` is read as the Pi steps
 * read it, from the user's file only at scope `user` and with the project's over it at the others
 * (`scope` and `cwd`). A config that cannot be read counts as on: the check that needs the config
 * reports it, and a broken file must not silence a check or leave an integration half off.
 */
export const integrationEnabled = (
  env: Env,
  integration: Integration,
  options: { readonly scope?: Scope; readonly cwd?: string } = {},
): Effect.Effect<boolean> =>
  Effect.gen(function* () {
    const user = yield* writtenIn(userConfigFile(env), integration)
    const project =
      integration === "pi" && (options.scope ?? "user") !== "user"
        ? yield* writtenIn(
            join(stateDirectory(options.cwd ?? process.cwd()), CONFIG_FILE),
            integration,
          )
        : undefined
    return project ?? user ?? true
  })

/** What says an integration is off: what skips it and how to turn it back on. */
export const integrationOffText = (integration: Integration): string =>
  `${INTEGRATION_LABELS[integration]} integration is off (${integrationSwitch(integration)}): its checks are skipped; \`holyagent settings set ${integrationSwitch(integration)} on\` turns it back on`

/**
 * The one report line that says an integration is off ({@link integrationOffText}). Doctor and
 * setup's check each say it once and skip the integration's checks.
 */
export const integrationOffLine = (integration: Integration): string =>
  hint(integrationOffText(integration))
