import { join } from "node:path"

import { Effect, Equal, Schema } from "effect"

import { Usage } from "../api/usage.ts"
import {
  isJsonObject,
  type JsonObject,
  readJsonObjectSnapshot,
  writeJsonObjectIfUnchanged,
} from "../setup/json-file.ts"
import { refuseLinks } from "../setup/scope.ts"
import { CONFIG_FILE, stateDirectory } from "../state/layout.ts"
import { booleanFromText } from "./boolean.ts"
import { CAPABILITIES } from "./capabilities.ts"
import type { Env } from "./environment.ts"
import { SettingRefused } from "./errors.ts"
import { INTEGRATIONS, type Integration } from "./integrations.ts"
import {
  type ConfigLayers,
  decodeConfigFile,
  isUserOnly,
  lockedOffValue,
  mergeConfigLayers,
  readConfigLayers,
  userLocksOff,
  valueAt,
  withoutUserOnly,
} from "./load.ts"
import { ConfigFile, defaultConfig } from "./schema.ts"

export { INTEGRATIONS, type Integration }

/** The integration a name stands for, or undefined when it names none. */
export const integrationOf = (name: string | undefined): Integration | undefined =>
  INTEGRATIONS.find((integration) => integration === name?.trim())

/** The kind of value a setting holds, with the closed set or the range the schema allows. */
export type SettingType =
  | { readonly kind: "boolean" }
  | {
      readonly kind: "number"
      readonly integer: boolean
      readonly min?: number
      readonly max?: number
    }
  | { readonly kind: "string" }
  | {
      readonly kind: "enum"
      readonly values: ReadonlyArray<string>
      /** Whether the boolean `false` is one more value: the setting is switched off. */
      readonly orFalse?: true
    }
  | { readonly kind: "list"; readonly values?: ReadonlyArray<string> }
  | { readonly kind: "json" }

/** One setting of `config.json`: a leaf key of the config schema. */
export interface SettingKey {
  /** The dotted path, such as `telemetry.enable`. */
  readonly path: string
  /** The path's words. */
  readonly segments: ReadonlyArray<string>
  /** The menu the key is listed under: its first word, or `general` for a key with only one. */
  readonly group: string
  readonly type: SettingType
  /** One line that says what the setting does. */
  readonly description: string
  /**
   * The shared setting this key overrides for one integration (`claude.telemetry.enable` overrides
   * `telemetry.enable`); absent for every other key.
   */
  readonly overrides?: string
  /** Whether only the user-level file decides the setting; a project file's value is ignored. */
  readonly userOnly: boolean
}

/** A menu of settings. */
export interface SettingGroup {
  readonly name: string
  readonly title: string
}

/**
 * The menus, in the order they are listed: the shared telemetry settings, one menu for each
 * integration, then the settings of the project's version control, Intents and routing. A key whose
 * first word is not here is a schema addition that was not given a menu, which a test refuses.
 */
export const SETTING_GROUPS: ReadonlyArray<SettingGroup> = [
  { name: "general", title: "General settings shared by every integration" },
  { name: "telemetry", title: "Telemetry, shared by every integration" },
  { name: "claude", title: "Claude Code: the integration switch and overrides of shared settings" },
  {
    name: "pi",
    title:
      "Pi: the integration switch, model routing, capabilities, T3 Code and overrides of shared settings",
  },
  { name: "codex", title: "Codex: the integration switch and overrides of shared settings" },
  { name: "agy", title: "Antigravity CLI: the integration switch" },
  { name: "vcs", title: "Version control: commit and state settings" },
  { name: "intents", title: "Intents: whether they need a ship timing and versions stay small" },
  { name: "leftovers", title: "Leftovers: the daily removal of what sessions left on the disk" },
  { name: "council", title: "Council: other integrations' models, used only when you turn it on" },
]

// A setting that no schema walk should list: kept in the schema so an older file still reads.
const HIDDEN: ReadonlySet<string> = new Set(["vcs.api"])

type Ast = typeof ConfigFile.ast

const typeOf = (ast: Ast): SettingType => {
  switch (ast._tag) {
    case "Boolean":
      return { kind: "boolean" }
    case "String":
      return { kind: "string" }
    case "Number": {
      const payloads = (ast.checks ?? []).flatMap((check) => {
        const payload = check.annotations?.["representation"] as
          | { readonly id: string; readonly payload: unknown }
          | undefined
        return payload === undefined ? [] : [payload]
      })
      const bounds = payloads.find(({ id }) => id === "effect/schema/isBetween")?.payload as
        | { readonly minimum: number; readonly maximum: number }
        | undefined
      return {
        kind: "number",
        integer: payloads.some(({ id }) => id === "effect/schema/isInt"),
        ...(bounds === undefined ? {} : { min: bounds.minimum, max: bounds.maximum }),
      }
    }
    case "Literal":
      return { kind: "enum", values: [String(ast.literal)] }
    case "Union": {
      if (!ast.types.every((member) => member._tag === "Literal")) return { kind: "json" }
      const words = ast.types.flatMap((member) => (member.literal === false ? [] : [member]))
      return {
        kind: "enum",
        values: words.map((member) => String(member.literal)),
        ...(words.length < ast.types.length ? { orFalse: true as const } : {}),
      }
    }
    case "Arrays": {
      const item = ast.rest[0] ?? ast.elements[0]
      if (item?._tag === "String") return { kind: "list" }
      const items = item === undefined ? undefined : typeOf(item)
      return items?.kind === "enum" ? { kind: "list", values: items.values } : { kind: "json" }
    }
    default:
      return { kind: "json" }
  }
}

const walk = (ast: Ast, prefix: ReadonlyArray<string>): ReadonlyArray<SettingKey> => {
  const path = prefix.join(".")
  if (HIDDEN.has(path)) return []
  if (ast._tag === "Objects" && ast.indexSignatures.length === 0)
    return ast.propertySignatures.flatMap((signature) =>
      typeof signature.name === "string" ? walk(signature.type, [...prefix, signature.name]) : [],
    )
  return [
    {
      path,
      segments: prefix,
      group: prefix.length === 1 ? "general" : (prefix[0] ?? "general"),
      type: typeOf(ast),
      description: "",
      userOnly: isUserOnly(prefix),
    },
  ]
}

// Each description is the text of its key; a `*` stands for one word. The first that matches wins.
const DESCRIPTIONS: ReadonlyArray<readonly [string, string]> = [
  [
    "releaseChannel",
    "The release the cloud setup lines run as root: latest (the default), dev or an exact version such as 0.5.0; latest and dev follow what is published, an exact version never changes",
  ],
  [
    "telemetry.enable",
    "Record each hook and CLI run (name, duration, exit code) and what the sessions used in the local telemetry repository",
  ],
  [
    "telemetry.autosync",
    "Sync the recorded runs with the telemetry remote in the background; false until you opt in",
  ],
  [
    "telemetry.syncInterval",
    "Minutes between background syncs, for the scheduled job and the cloud loop (30 by default): 1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60, 120, 180, 240, 360, 480, 720 or 1440, the periods every scheduler repeats evenly",
  ],
  [
    "telemetry.machineName",
    "A readable name for this machine in the shared telemetry repository; unset, its short id (letters, digits, space and ._-)",
  ],
  [
    "*.telemetry.enable",
    "This integration's own value of telemetry.enable; unset inherits the shared one",
  ],
  [
    "*.telemetry.autosync",
    "This integration's own value of telemetry.autosync; unset inherits the shared one",
  ],
  ["vcs.allowWords", "Phrases of the commit and PR text check that this project uses legitimately"],
  [
    "vcs.stateMode",
    "Where the project keeps its state: branch, work or local. Read from the default branch; `holyagent-cli state mode` shows and sets the mode in use",
  ],
  ["vcs.stateBranch", "The state branch's name, used in branch mode"],
  [
    "intents.requireShip",
    "Whether intent create needs a ship timing (a release version, future or whenever) and status marks open Intents without one; false by default",
  ],
  [
    "intents.requireStretch",
    "Whether every hillclimb run gets a stretch, a further goal to try for once its target is met; false by default, so a run asks for a target only. A stretch you give is always taken",
  ],
  [
    "intents.smallVersions",
    "Publish finished work immediately in small versions instead of waiting while wishes gather. This option stays off unless your own settings turn it on. It was made for the maintainer, who has trouble with scope.",
  ],
  [
    "leftovers.enable",
    "Whether what agent sessions left on the disk is removed once a day (work trees that agents committed in, once GitHub merged their pull request and nothing is only in them, and what tools make again, such as node_modules, in the scratch folders of ended sessions); true by default, and only your own config decides it",
  ],
  [
    "council.enable",
    "Whether the council is on: other integrations' models (Claude Code, Codex, Pi) run in their own harness to do delegated work, review it or give an opinion; false by default, and only your own config decides it",
  ],
  [
    "council.members",
    'The integrations that may take part, as a JSON list of {"integration": "claude"|"pi"|"codex", "roles"?: ["delegate", "review", "opine"]} (no roles means all three, except that Pi takes delegate only when its entry names it, since Pi has no sandbox), one entry per integration; a member counts only while its integration is enabled and logged in and it is not the integration the root runs in, and its model is what that integration has configured for the role',
  ],
  [
    "t3.plans",
    'What each of your plans costs a month, as JSON by provider ({"claude": 100, "agy": 20}), so that a dispatch in T3 Code knows that 50% of a small plan is less than 50% of a large one; the price of a Claude plan is looked up when it is not here, and with fewer than two prices every plan counts as the same size',
  ],
  [
    "claude.enable",
    "Whether the Claude Code integration is enabled (true or false); false takes back what its setup recorded, and doctor and the SessionStart notice skip it",
  ],
  [
    "claude.heavyEffort",
    "How much Claude thinks in a specialist dispatched as heavy: low, medium, high or xhigh; medium by default, and only your own config decides it",
  ],
  [
    "pi.enable",
    "Whether the Pi integration is enabled (true or false); false takes back what its setup recorded, and doctor and setup skip it",
  ],
  [
    "codex.enable",
    "Whether the Codex integration is enabled (true or false); false takes back what its setup recorded, and doctor and setup skip it",
  ],
  [
    "agy.enable",
    "Whether the Antigravity CLI integration is enabled (true or false); false takes back what its setup recorded, and doctor and setup skip it",
  ],
  ["pi.provider", "The default Pi model provider"],
  [
    "pi.providers",
    "The Pi model providers enabled for setup, packages, MCP servers and the root's default provider",
  ],
  ["pi.profile", "The routing cost profile: fast moves specialists to cheaper models"],
  ["pi.routes.*.provider", "The model provider of this route; unset follows the selected provider"],
  ["pi.routes.*.model", "The model of this route; unset uses the provider's table"],
  ["pi.routes.*.thinking", "The reasoning level of this route; unset uses the provider's table"],
  ["pi.features.web", "How a Pi session reaches the web: provider, pi-web-kit, or false for none"],
  ["pi.codemode.mode", "Whether codemode sits beside other tools (on) or replaces them (only)"],
  ["pi.codemode.maxWorkers", "The most codemode workers that run at once"],
  [
    "pi.t3.scope",
    "Where setup writes T3 Code settings: for every project or as overrides of this one",
  ],
  ["pi.t3.worktrees", "Whether T3 Code starts new threads in worktrees"],
  ["pi.t3.deviceAccess", "Whether setup prepares devices for T3 Code threads"],
  ["pi.autoReview.policy", "Policy text that replaces the Codex auto-review's default policy"],
  ["pi.autoReview.extraPolicy", "Policy text added after the Codex auto-review's policy"],
]

const matches = (pattern: string, segments: ReadonlyArray<string>): boolean => {
  const words = pattern.split(".")
  return (
    words.length === segments.length &&
    words.every((word, at) => word === "*" || word === segments[at])
  )
}

const describe = (segments: ReadonlyArray<string>): string => {
  if (segments[0] === "pi" && segments[1] === "features") {
    const capability = CAPABILITIES.find(({ feature }) => feature === segments[2])
    if (capability !== undefined) return capability.description
  }
  return DESCRIPTIONS.find(([pattern]) => matches(pattern, segments))?.[1] ?? ""
}

const derived: ReadonlyArray<SettingKey> = walk(ConfigFile.ast, [])
const sharedPaths: ReadonlySet<string> = new Set(derived.map(({ path }) => path))

/**
 * Every setting of the config, derived from the schema {@link ConfigFile}: each leaf key with its
 * type and allowed values, so the list cannot drift from the config. An integration's key whose
 * remainder is another key (`claude.telemetry.enable`) is marked as the override of that key.
 */
export const SETTINGS: ReadonlyArray<SettingKey> = derived.map((key) => {
  const [first, ...rest] = key.segments
  const shared = rest.join(".")
  return {
    ...key,
    description: describe(key.segments),
    ...(integrationOf(first) !== undefined && sharedPaths.has(shared) ? { overrides: shared } : {}),
  }
})

/** The setting with this dotted path, or undefined when the config has none. */
export const settingNamed = (path: string): SettingKey | undefined =>
  SETTINGS.find((key) => key.path === path)

/** The group names a listing accepts: a menu name, or a dotted prefix of keys. */
export const settingsUnder = (prefix: string): ReadonlyArray<SettingKey> =>
  SETTINGS.filter(({ path }) => path === prefix || path.startsWith(`${prefix}.`))

/** The prefixes whose keys a listing of everything collapses to one line each, being many alike. */
export const COLLAPSED_PREFIXES: ReadonlyArray<string> = ["pi.routes"]

/** Where the effective value of a setting comes from. */
export interface SettingSource {
  readonly layer: "default" | "user" | "project"
  /** For an integration's override: the key whose value won over the shared one. */
  readonly via?: string
}

/** One setting with its effective value. */
export interface SettingRow {
  readonly key: SettingKey
  /** What applies: undefined for an optional setting that nothing sets. */
  readonly value: unknown
  /** The value when no file sets the setting; undefined for an optional setting with none. */
  readonly default: unknown
  readonly source: SettingSource
  /**
   * The values an integration's override gives a shared setting, for each integration that sets
   * one.
   */
  readonly overrides: Readonly<Partial<Record<Integration, unknown>>>
}

/** The settings and the files they were read from. */
export interface SettingsView {
  readonly rows: ReadonlyArray<SettingRow>
  readonly userPath: string
  /** The project file that applies; undefined when the project has none. */
  readonly projectPath: string | undefined
  /** The integration the values were resolved for; undefined shows the shared values. */
  readonly integration: Integration | undefined
}

/** What decides where the settings are read from and written to. */
export interface SettingsSources {
  readonly env: Env
  /** The project's top-level folder; without it only the user file is read and written. */
  readonly root: string | undefined
}

const projectDirectories = ({ root }: SettingsSources): ReadonlyArray<string> =>
  root === undefined ? [] : [stateDirectory(root)]

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Reads every setting's effective value and where it comes from: the project's value wins over the
 * user's unless the setting is one only the user decides or one the user switched off for good, and
 * the defaults fill the rest. With an `integration`, a shared setting the integration overrides
 * takes the override's value, whichever file holds it.
 */
export const settingsView = (sources: SettingsSources, integration: Integration | undefined) =>
  Effect.gen(function* () {
    const layers = yield* readConfigLayers({
      projectDirectories: projectDirectories(sources),
      env: sources.env,
    })
    const { config, written } = yield* mergeConfigLayers(layers)
    const defaults = yield* defaultConfig
    const project = withoutUserOnly(layers.project)
    const layerOf = (segments: ReadonlyArray<string>): SettingSource["layer"] => {
      const fromProject = valueAt(project, segments)
      if (fromProject !== undefined && sameValue(fromProject, valueAt(written, segments)))
        return "project"
      return valueAt(layers.user, segments) === undefined ? "default" : "user"
    }
    const rows = SETTINGS.map((key): SettingRow => {
      const overrides = Object.fromEntries(
        INTEGRATIONS.flatMap((name) => {
          const value = valueAt(written, [name, ...key.segments])
          return key.overrides === undefined &&
            sharedPaths.has(`${name}.${key.path}`) &&
            value !== undefined
            ? [[name, value]]
            : []
        }),
      ) as SettingRow["overrides"]
      const own = integration === undefined ? undefined : overrides[integration]
      return {
        key,
        value: own === undefined ? valueAt(config, key.segments) : own,
        default: valueAt(defaults, key.segments),
        source:
          own === undefined
            ? { layer: layerOf(key.segments) }
            : {
                layer: layerOf([integration as Integration, ...key.segments]),
                via: `${integration}.${key.path}`,
              },
        overrides,
      }
    })
    return {
      rows,
      userPath: layers.userPath,
      projectPath: layers.projectPath,
      integration,
    } satisfies SettingsView
  })

const bad = (key: SettingKey, text: string, expected: string) =>
  new Usage({
    message: `${JSON.stringify(text)} is not a valid value for ${key.path}`,
    hint: `${key.path} takes ${expected}. Run \`holyagent settings help\` for every setting.`,
  })

/**
 * Reads the text given on the command line as a value of the setting's type: a boolean as true or
 * false (and, as 0.4.5 took them, silently on, off, yes and no, see {@link booleanFromText}), a
 * number, one of the allowed words, a list as comma-separated words or a JSON array, and JSON text
 * for a structured setting. A word setting that can also be switched off (`orFalse`) takes false,
 * and the off words, as the boolean `false`. The schema still decodes the result before anything is
 * written, so a value this accepts can be refused there (a model id with a space).
 */
export const parseSettingValue = (key: SettingKey, text: string) => {
  const { type } = key
  switch (type.kind) {
    case "boolean": {
      const value = booleanFromText(text)
      return value === undefined
        ? Effect.fail(bad(key, text, "true or false"))
        : Effect.succeed<unknown>(value)
    }
    case "number": {
      const value = text.trim() === "" ? Number.NaN : Number(text)
      const within =
        Number.isFinite(value) &&
        (!type.integer || Number.isInteger(value)) &&
        (type.min === undefined || value >= type.min) &&
        (type.max === undefined || value <= type.max)
      return within
        ? Effect.succeed<unknown>(value)
        : Effect.fail(
            bad(
              key,
              text,
              `${type.integer ? "a whole number" : "a number"}${type.min === undefined ? "" : ` from ${type.min} to ${type.max}`}`,
            ),
          )
    }
    case "enum":
      if (type.orFalse === true && booleanFromText(text) === false)
        return Effect.succeed<unknown>(false)
      return type.values.includes(text)
        ? Effect.succeed<unknown>(text)
        : Effect.fail(
            bad(
              key,
              text,
              `one of ${[...type.values, ...(type.orFalse === true ? ["false"] : [])].join(", ")}`,
            ),
          )
    case "string":
      return Effect.succeed<unknown>(text)
    case "list": {
      const trimmed = text.trim()
      const items = trimmed.startsWith("[")
        ? Effect.try({
            try: () => JSON.parse(trimmed) as unknown,
            catch: () => bad(key, text, "a comma-separated list or a JSON array of text"),
          })
        : Effect.succeed<unknown>(
            trimmed === "" ? [] : trimmed.split(",").map((item) => item.trim()),
          )
      return items.pipe(
        Effect.filterOrFail(
          (list) =>
            Array.isArray(list) &&
            list.every(
              (item) =>
                typeof item === "string" &&
                (type.values === undefined || type.values.includes(item)),
            ),
          () =>
            bad(
              key,
              text,
              type.values === undefined
                ? "a comma-separated list or a JSON array of text"
                : `a comma-separated list of ${type.values.join(", ")}`,
            ),
        ),
      )
    }
    case "json":
      return Effect.try({
        try: () => JSON.parse(text) as unknown,
        catch: () => bad(key, text, "JSON"),
      })
  }
}

/** The keys that are close to a word a person typed, for the hint of an unknown key. */
const near = (word: string): ReadonlyArray<string> => {
  const last = word.split(".").at(-1) ?? word
  return SETTINGS.filter(
    ({ path }) => path.startsWith(`${word.split(".")[0]}.`) || path.endsWith(`.${last}`),
  )
    .slice(0, 5)
    .map(({ path }) => path)
}

/**
 * The setting a dotted path names, or a Usage error: an unknown key lists close ones, and a group
 * (`pi.routes`, `claude`) says it holds keys and is not one.
 */
export const requireSetting = (path: string) => {
  const key = settingNamed(path)
  if (key !== undefined) return Effect.succeed(key)
  const children = settingsUnder(path)
  return Effect.fail(
    children.length > 0
      ? new Usage({
          message: `${path} is a group of settings, not one setting`,
          hint: `Run \`holyagent settings list ${path}\` to see its keys, such as ${children[0]?.path}.`,
        })
      : new Usage({
          message: `Unknown setting ${path}`,
          hint: (() => {
            const similar = near(path)
            return similar.length > 0
              ? `Did you mean ${similar.join(", ")}? Run \`holyagent settings list\` for every setting.`
              : "Run `holyagent settings list` for every setting."
          })(),
        }),
  )
}

/** The scope a change is written to: the user's file, or the project's. */
export const SettingScope = Schema.Literals(["user", "project"])
/** A decoded {@link SettingScope}. */
export type SettingScope = typeof SettingScope.Type

/** The command that sets, for one user, a setting the user's config file cannot hold. */
const STATE_COMMANDS: Readonly<Record<string, string>> = {
  "vcs.stateMode": "holyagent-cli state mode",
  "vcs.stateBranch": "holyagent-cli state branch",
}

/**
 * Refuses a change that the loader would ignore, naming what to do instead: a project file's value
 * for a setting only the user decides, and a project file's attempt to turn on a setting the user
 * file switched off for good. At user scope only the two settings of where state goes are refused,
 * since `state/settings.ts` reads them from the project's file and the git config alone; an unset
 * (`value` undefined) still clears one written before.
 */
export const refuseIgnored = (
  key: SettingKey,
  scope: SettingScope,
  value: unknown,
  user: unknown,
  userPath: string,
) => {
  if (scope === "user") {
    const command = STATE_COMMANDS[key.path]
    return command === undefined || value === undefined
      ? Effect.void
      : Effect.fail(
          new SettingRefused({
            message: `${key.path} is not read from the user's config, so a value there would be ignored`,
            hint: `Run \`${command} <value>\` for your own choice in this project, or add --scope project to set it for everyone who works on it.`,
          }),
        )
  }
  if (key.userOnly)
    return Effect.fail(
      new SettingRefused({
        message: `${key.path} is read from the user's config alone, so a value in the project file would be ignored`,
        hint: "Leave out --scope project to change it in your own config file.",
      }),
    )
  const locked = lockedOffValue(key.segments)
  if (locked !== undefined && userLocksOff(user, key.segments) && !Equal.equals(value, locked.off))
    return Effect.fail(
      new SettingRefused({
        message: `${key.path} is switched off for good in ${userPath}, so the project file cannot turn it on`,
        hint: "Change it in your own config file (leave out --scope project), or set the off value here.",
      }),
    )
  return Effect.void
}

/** What a change did. */
export interface SettingChange {
  readonly key: SettingKey
  readonly scope: SettingScope
  /** The file written, or the one that would be. */
  readonly file: string
  /** The value written; undefined for an unset. */
  readonly value: unknown
  /** The effective value before and after, for the integration asked. */
  readonly changed: boolean
}

const setIn = (node: JsonObject, segments: ReadonlyArray<string>, leaf: unknown): JsonObject => {
  const [head, ...rest] = segments
  if (head === undefined) return node
  const child = node[head]
  return {
    ...node,
    [head]: rest.length === 0 ? leaf : setIn(isJsonObject(child) ? child : {}, rest, leaf),
  }
}

// Removes the key, and every object it leaves empty on the way up. The node itself comes back when
// there was nothing to remove, and the other keys keep their order.
const removeIn = (node: JsonObject, segments: ReadonlyArray<string>): JsonObject => {
  const [head, ...rest] = segments
  if (head === undefined || !Object.hasOwn(node, head)) return node
  const child = node[head]
  if (rest.length > 0) {
    if (!isJsonObject(child)) return node
    const next = removeIn(child, rest)
    if (next === child) return node
    if (Object.keys(next).length > 0)
      return Object.fromEntries(
        Object.entries(node).map(([name, value]) => [name, name === head ? next : value]),
      )
  }
  return Object.fromEntries(Object.entries(node).filter(([name]) => name !== head))
}

/** How many times a change is computed again when its file changed under it before the write. */
const WRITE_ATTEMPTS = 3

const fileOf = (layers: ConfigLayers, root: string, scope: SettingScope) =>
  scope === "user"
    ? layers.userPath
    : (layers.projectPath ?? join(stateDirectory(root), CONFIG_FILE))

const apply = (
  sources: SettingsSources,
  scope: SettingScope,
  key: SettingKey,
  change: (raw: JsonObject) => JsonObject,
  value: unknown,
) =>
  Effect.gen(function* () {
    const { root } = sources
    if (scope === "project" && root === undefined)
      return yield* new Usage({
        message: "There is no project to write to",
        hint: "Run the command inside the project, or leave out --scope project.",
      })
    const layers = yield* readConfigLayers({
      projectDirectories: projectDirectories(sources),
      env: sources.env,
    })
    yield* refuseIgnored(key, scope, value, layers.user, layers.userPath)
    const file = fileOf(layers, root ?? "", scope)
    if (root !== undefined) yield* refuseLinks(root, scope, file, "write")
    // The file is replaced only while it still has the text this change was computed from, so a
    // program that edits it at the same moment (a person's editor, another `settings set`) never
    // loses its edit; a changed file is read again, a few times.
    for (let attempt = 1; attempt <= WRITE_ATTEMPTS; attempt += 1) {
      const { value: before, text } = yield* readJsonObjectSnapshot(file)
      const after = change(before)
      if (sameValue(before, after))
        return { key, scope, file, value, changed: false } satisfies SettingChange
      // The strict decode of the whole file, then of the merge with the other file, so nothing that
      // the loader would refuse reaches the disk.
      const decoded = yield* decodeConfigFile(file, after).pipe(
        Effect.mapError(
          (error) =>
            new Usage({
              message: `${key.path} cannot take that value: ${error.reason}`,
              hint: `Nothing was written. Run \`holyagent settings help\` for the values each setting takes.`,
            }),
        ),
      )
      yield* mergeConfigLayers(
        scope === "user"
          ? { ...layers, user: decoded }
          : { ...layers, project: decoded, projectPath: file },
      )
      if (yield* writeJsonObjectIfUnchanged(file, after, text))
        return { key, scope, file, value, changed: true } satisfies SettingChange
    }
    return yield* new Usage({
      message: `${file} kept changing while the setting was written`,
      hint: "Nothing was written. Run the command again.",
    })
  })

/**
 * Sets one setting to a value already read with {@link parseSettingValue}, in the user file or the
 * project's, writing it atomically after the whole file and its merge with the other file decode
 * strictly. A change that the loader's precedence rules would ignore is refused ({@link
 * refuseIgnored}), and a file that is not valid, or is a symlink at project scope, stops it before
 * anything is written.
 */
export const setSetting = (
  sources: SettingsSources,
  scope: SettingScope,
  key: SettingKey,
  value: unknown,
) => apply(sources, scope, key, (raw) => setIn(raw, key.segments, value), value)

/**
 * Removes one setting from the user file or the project's, so the next layer or the default applies
 * again; empty sections it leaves are removed with it. A setting the file does not hold changes
 * nothing.
 */
export const unsetSetting = (sources: SettingsSources, scope: SettingScope, key: SettingKey) =>
  apply(sources, scope, key, (raw) => removeIn(raw, key.segments), undefined)
