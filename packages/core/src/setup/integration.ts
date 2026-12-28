import { join } from "node:path"

import { Effect, Schema } from "effect"

import { INTEGRATIONS, type Integration } from "../config/integrations.ts"
import { userConfigFile } from "../config/user-file.ts"
import { fileSystem } from "../ports/filesystem.ts"
import { CONFIG_FILE, stateDirectory } from "../state/layout.ts"
import type { Env } from "./environment.ts"
import { hint } from "./report.ts"
import { projectRoots, type Scope } from "./scope.ts"

export { type Integration }

/** How each integration is named in what the user reads. */
export const INTEGRATION_LABELS: Readonly<Record<Integration, string>> = {
  claude: "Claude Code",
  pi: "Pi",
  codex: "Codex",
  agy: "Antigravity CLI",
}

/**
 * The setting that switches an integration on or off (`claude.enable`, `pi.enable`, `codex.enable`,
 * `agy.enable`).
 */
export const integrationSwitch = (integration: Integration): string => `${integration}.enable`

/** The integration a setting names as its on/off switch, or undefined when it is another setting. */
export const switchOf = (path: string): Integration | undefined =>
  INTEGRATIONS.find((integration) => integrationSwitch(integration) === path)

// Only the switches are read, from a config that is otherwise not decoded: the SessionStart
// hook asks on every session, so it must not load the whole config schema. The loader validates
// the file strictly where a setting is used; a file this cannot read counts as no answer.
const Switch = Schema.Struct({ enable: Schema.optionalKey(Schema.Boolean) })
const SwitchesFile = Schema.fromJsonString(
  Schema.Struct({
    claude: Schema.optionalKey(Switch),
    pi: Schema.optionalKey(Switch),
    codex: Schema.optionalKey(Switch),
    agy: Schema.optionalKey(Switch),
  }),
)

// What a config file says about one switch: whether the file could be read at all (the first
// project folder with a config file is the project's, as the loader picks it) and the value it sets.
const writtenIn = (path: string, integration: Integration) =>
  fileSystem.pipe(
    Effect.flatMap((fs) => Effect.tryPromise(() => fs.readFile(path, "utf8"))),
    Effect.flatMap((text) =>
      Schema.decodeUnknownEffect(SwitchesFile)(text).pipe(
        Effect.map((file): boolean | undefined => file[integration]?.enable),
        Effect.orElseSucceed((): boolean | undefined => undefined),
        Effect.map((value) => ({ read: true, value })),
      ),
    ),
    Effect.orElseSucceed(() => ({ read: false, value: undefined as boolean | undefined })),
  )

/**
 * Whether an integration is on. The switch defaults to on, so an install that never set it keeps
 * every check. `claude.enable`, `codex.enable` and `agy.enable` are the user file's alone, as are
 * the settings that decide what setup takes back from the user's own files. `pi.enable` is read as
 * the Pi steps read it: from the user's file only at scope `user`, and at the others with a
 * project's value over the user's, except that the user's off is final, as for the settings in
 * `FINAL_OFF` of the loader (a repository cannot turn Pi back on for a user who turned it off). The
 * project's file is the config of the first folder that has one, among the folders a session in
 * `cwd` finds a project in ({@link projectRoots}: `cwd`, then the top of its repository). A config
 * that cannot be read counts as on: the check that needs the config reports it, and a broken file
 * must not silence a check or leave an integration half off.
 */
export const integrationEnabled = (
  env: Env,
  integration: Integration,
  options: { readonly scope?: Scope; readonly cwd?: string } = {},
): Effect.Effect<boolean> =>
  Effect.gen(function* () {
    const user = (yield* writtenIn(userConfigFile(env), integration)).value
    if (integration !== "pi" || (options.scope ?? "user") === "user") return user ?? true
    // The user's off stays off whatever a project says.
    if (user === false) return false
    for (const root of yield* projectRoots(options.cwd ?? process.cwd())) {
      const project = yield* writtenIn(join(stateDirectory(root), CONFIG_FILE), integration)
      if (project.read) return project.value ?? user ?? true
    }
    return user ?? true
  })

/** What says an integration is off: what skips it and how to turn it back on. */
export const integrationOffText = (integration: Integration): string =>
  `${INTEGRATION_LABELS[integration]} integration is off (${integrationSwitch(integration)}): its checks are skipped; \`holyagent settings set ${integrationSwitch(integration)} true\` turns it back on`

/**
 * The one report line that says an integration is off ({@link integrationOffText}). Doctor and
 * setup's check each say it once and skip the integration's checks.
 */
export const integrationOffLine = (integration: Integration): string =>
  hint(integrationOffText(integration))
