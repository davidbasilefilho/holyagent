import { join } from "node:path"

import { Effect, Schema } from "effect"

import { fileSystem } from "../ports/filesystem.ts"
import { hasCode, io } from "../state/files.ts"
import { CONFIG_FILE } from "../state/layout.ts"
import type { Env } from "./environment.ts"
import { ConfigInvalid } from "./errors.ts"
import { currentModel } from "./retired-models.ts"
import { Config, ConfigFile } from "./schema.ts"
import { userConfigFile } from "./user-file.ts"

export { HOME_VARIABLE, userConfigFile } from "./user-file.ts"

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const readText = (path: string) =>
  fileSystem.pipe(
    Effect.flatMap((fs) => io(path, () => fs.readFile(path, "utf8"))),
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed(undefined),
    ),
  )

/**
 * Merges two decoded config values key by key: objects merge recursively and the override wins
 * wherever either side is not an object. A list is a value, so it replaces the base's list
 * wholesale and is never combined with it.
 */
const merge = (base: unknown, override: unknown): unknown =>
  isRecord(base) && isRecord(override)
    ? {
        ...base,
        ...Object.fromEntries(
          Object.entries(override).map(([key, value]) => [
            key,
            Object.hasOwn(base, key) ? merge(base[key], value) : value,
          ]),
        ),
      }
    : override

/**
 * Settings that the user-level file can switch off for good: where the user file holds the "off"
 * value, the project file cannot turn the setting back on (it can still turn it off). They are the
 * settings that grant access, to the computer, to devices and to the web, and the Pi integration's
 * own switch, which a repository must not turn back on for a user who turned Pi off.
 */
const FINAL_OFF: ReadonlyArray<{ readonly path: ReadonlyArray<string>; readonly off: unknown }> = [
  { path: ["pi", "features", "computerUse"], off: false },
  { path: ["pi", "features", "web"], off: false },
  { path: ["pi", "t3", "deviceAccess"], off: false },
  { path: ["pi", "enable"], off: false },
]

/** The value at a key path of a decoded config, or undefined when a key on the way is missing. */
export const valueAt = (value: unknown, path: ReadonlyArray<string>): unknown =>
  path.reduce((node, key) => (isRecord(node) ? node[key] : undefined), value)

const setAt = (value: unknown, path: ReadonlyArray<string>, leaf: unknown): unknown => {
  const [key, ...rest] = path
  return key === undefined
    ? leaf
    : { ...(isRecord(value) ? value : {}), [key]: setAt(valueAt(value, [key]), rest, leaf) }
}

/**
 * Whether a decoded user-level config switches the setting at `path` off for good: it holds the
 * "off" value of a setting the project cannot turn back on (`pi.features.computerUse`,
 * `pi.features.web`, `pi.t3.deviceAccess`, `pi.enable`).
 */
export const userLocksOff = (user: unknown, path: ReadonlyArray<string>): boolean =>
  FINAL_OFF.some(
    (entry) => entry.path.join(".") === path.join(".") && valueAt(user, entry.path) === entry.off,
  )

/**
 * Settings that only the user-level file decides, since they are security controls that a cloned
 * repository must not weaken (auto-review's switch and its policy text), the person's own choices
 * (telemetry), the switches of Claude Code, Codex and agy, and the council (the other subscriptions
 * it spends are the person's to offer). A project file that holds them is read and then ignored for
 * these keys.
 */
const USER_ONLY: ReadonlyArray<ReadonlyArray<string>> = [
  ["pi", "features", "autoReview"],
  ["pi", "autoReview"],
  // The release the cloud setup lines run as root is the person's choice alone: a repository must
  // not point the environment's setup script at another release.
  ["releaseChannel"],
  // Telemetry is the person's choice alone: a repository must neither switch recording off or on
  // nor switch the background sync on, for the shared setting or an integration's override of it.
  ["telemetry"],
  ["claude", "telemetry"],
  ["pi", "telemetry"],
  ["codex", "telemetry"],
  ["agy", "telemetry"],
  // The switches of Claude Code, Codex and agy decide what `holyagent settings set` takes back from the
  // user's own settings and profile, so a repository must not flip them. Pi's `pi.enable` is read
  // per project, which may turn Pi off for itself but not back on once the user turned it off
  // (see `FINAL_OFF`).
  ["claude", "enable"],
  // How much the person's plan spends on heavy work is theirs to say.
  ["claude", "heavyEffort"],
  ["codex", "enable"],
  ["agy", "enable"],
  // The council spends the person's other subscriptions, so the person alone decides whether it is
  // on and which integrations take part: a repository has no control over any of it.
  ["council"],
  // What the person pays for each plan is theirs, and no repository may steer where it is spent.
  ["t3"],
  // What is removed from the person's disk is for the person to say.
  ["leftovers"],
  // How the person paces their own releases is for the person to say.
  ["intents", "smallVersions"],
]

/**
 * Whether a setting is one only the user-level file decides (see `USER_ONLY`): a project or local
 * file that holds it is ignored, so setup must not write it there. A key below a user-only section
 * (`telemetry.enable` below `telemetry`) is user-only too.
 */
export const isUserOnly = (path: ReadonlyArray<string>): boolean =>
  USER_ONLY.some((entry) => entry.every((word, index) => path[index] === word))

/**
 * The "off" value of a setting that the user file can switch off for good (see `FINAL_OFF`), or
 * undefined when the setting at `path` is not one of them.
 */
export const lockedOffValue = (
  path: ReadonlyArray<string>,
): { readonly off: unknown } | undefined =>
  FINAL_OFF.find((entry) => entry.path.join(".") === path.join("."))

// The value without the key at `path`, which stays out of the merge.
const withoutAt = (value: unknown, path: ReadonlyArray<string>): unknown => {
  const [key, ...rest] = path
  if (key === undefined || !isRecord(value) || !Object.hasOwn(value, key)) return value
  const entries = Object.entries(value)
  return Object.fromEntries(
    rest.length === 0
      ? entries.filter(([name]) => name !== key)
      : entries.map(([name, item]) => [name, name === key ? withoutAt(item, rest) : item]),
  )
}

/** A decoded project file without the settings that only the user file decides. */
export const withoutUserOnly = (project: unknown): unknown =>
  USER_ONLY.reduce((kept, path) => withoutAt(kept, path), project)

/**
 * Merges the project over the user, without the project's value for a user-only setting, then
 * restores every setting the user switched off for good.
 */
const mergeFiles = (user: unknown, project: unknown): unknown =>
  FINAL_OFF.reduce(
    (merged, { path, off }) => (valueAt(user, path) === off ? setAt(merged, path, off) : merged),
    merge(user, withoutUserOnly(project)),
  )

const JsonValue = Schema.fromJsonString(Schema.Unknown)

/**
 * A `"vcs": null` is read as no `vcs` section, as older files and tools wrote it; the other
 * sections stay strict.
 */
const withoutNullVcs = (value: unknown): unknown =>
  isRecord(value) && value["vcs"] === null
    ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== "vcs"))
    : value

/** Drops removed top-level sections (`routing`) so older config files still load without error. */
const withoutRemovedSettings = (value: unknown): unknown =>
  isRecord(value) && Object.hasOwn(value, "routing")
    ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== "routing"))
    : value

/**
 * A word that a 0.4.5 file used for a setting's disabled state reads as the boolean `false`:
 * `pi.features.web` took `"off"` then. The file itself is not rewritten.
 */
const withLegacyWords = (value: unknown): unknown =>
  valueAt(value, ["pi", "features", "web"]) === "off"
    ? setAt(value, ["pi", "features", "web"], false)
    : value

/** Reads a route that names a retired model as its successor. The file itself is not rewritten. */
const withCurrentModels = (value: unknown): unknown => {
  const routes = valueAt(value, ["pi", "routes"])
  if (!isRecord(routes)) return value
  const read = Object.entries(routes).map(([key, route]) => {
    const model = valueAt(route, ["model"])
    return [key, typeof model === "string" ? setAt(route, ["model"], currentModel(model)) : route]
  })
  return setAt(value, ["pi", "routes"], Object.fromEntries(read))
}

// What a config file holds, read as the schema takes it: older spellings made current.
const current = (value: unknown): unknown =>
  withCurrentModels(withLegacyWords(withoutNullVcs(withoutRemovedSettings(value))))

/**
 * Reads one config file and decodes it strictly: an unknown key or an invalid value, at any depth,
 * fails with ConfigInvalid naming the field and this file's path. A missing file reads as
 * undefined, and no default is applied yet, so the file can still be merged.
 */
export const readConfigFile = (path: string) =>
  readText(path).pipe(
    Effect.flatMap((text) =>
      text === undefined
        ? Effect.succeed(undefined)
        : Schema.decodeUnknownEffect(JsonValue)(text).pipe(
            Effect.map(current),
            Effect.flatMap(Schema.decodeUnknownEffect(ConfigFile, { onExcessProperty: "error" })),
            Effect.mapError((error) => new ConfigInvalid({ path, reason: error.message })),
          ),
    ),
  )

/** Where to look for the config files. */
export interface ConfigSources {
  /**
   * The project's state folders, `.holyagent` folders in the order to try: the config file of the
   * first one that has one is the project's.
   */
  readonly projectDirectories: ReadonlyArray<string>
  /** The environment that places the user-level file; the process's by default. */
  readonly env?: Env
}

/** The config files that apply, each decoded strictly and not yet merged. */
export interface ConfigLayers {
  /** The user-level file's path. */
  readonly userPath: string
  /** The decoded user-level file; undefined when it does not exist. */
  readonly user: ConfigFile | undefined
  /** The path of the first project file found; undefined when the project has none. */
  readonly projectPath: string | undefined
  /** The decoded project file; undefined when the project has none. */
  readonly project: ConfigFile | undefined
}

/**
 * Reads the user-level and the project config file, each decoded with excess properties refused. A
 * missing file reads as undefined; a bad one stops with ConfigInvalid for that file.
 */
export const readConfigLayers = ({ projectDirectories, env = process.env }: ConfigSources) =>
  Effect.gen(function* () {
    const userPath = userConfigFile(env)
    const user = yield* readConfigFile(userPath)
    let project: typeof user
    let projectPath: string | undefined
    for (const directory of projectDirectories) {
      const path = join(directory, CONFIG_FILE)
      project = yield* readConfigFile(path)
      if (project !== undefined) {
        projectPath = path
        break
      }
    }
    return { userPath, user, projectPath, project } satisfies ConfigLayers
  })

/**
 * Merges the two layers as the loader does (see {@link loadConfigWithSource}) and decodes the result
 * with the defaults filled in: `written` holds only what the files set, `config` every setting.
 */
export const mergeConfigLayers = ({ userPath, user, projectPath, project }: ConfigLayers) =>
  Effect.gen(function* () {
    // Preserve the written values as well as the resolved defaults so explicit routes stay explicit.
    const written = yield* Schema.decodeUnknownEffect(ConfigFile, { onExcessProperty: "error" })(
      mergeFiles(user ?? {}, project ?? {}),
    ).pipe(
      Effect.mapError(
        (error) => new ConfigInvalid({ path: projectPath ?? userPath, reason: error.message }),
      ),
    )
    const config = yield* Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(
      written,
    ).pipe(
      Effect.mapError(
        (error) => new ConfigInvalid({ path: projectPath ?? userPath, reason: error.message }),
      ),
    )
    return { config, written }
  })

/**
 * Loads the HolyAgent config: the user-level `~/.holyagent/config.json`, then the project's
 * `.holyagent/config.json`, each decoded with excess properties refused, merged key by key with the
 * project winning (lists replace wholesale), and the defaults filling what neither file sets. A
 * setting that the user file switches off for good (`pi.features.computerUse`, `pi.features.web`,
 * `pi.t3.deviceAccess`, `pi.enable`) stays off whatever the project says, and auto-review's switch
 * and policy (`pi.features.autoReview`, `pi.autoReview`) and the telemetry settings (`telemetry`,
 * and each integration's `telemetry` override) are the user file's alone. A missing file reads as
 * an empty one; a bad file stops the load with ConfigInvalid for that file.
 */
export const loadConfigWithSource = (sources: ConfigSources) =>
  readConfigLayers(sources).pipe(Effect.flatMap(mergeConfigLayers))

/** Loads the resolved config without its source-level override information. */
export const loadConfig = (sources: ConfigSources) =>
  loadConfigWithSource(sources).pipe(Effect.map(({ config }) => config))

/**
 * Decodes the content of a config file strictly, as {@link readConfigFile} does for a file read from
 * disk, so a change can be checked before it is written: an unknown key or an invalid value fails
 * with ConfigInvalid naming the field and `path`.
 */
export const decodeConfigFile = (path: string, value: unknown) =>
  Schema.decodeUnknownEffect(ConfigFile, { onExcessProperty: "error" })(current(value)).pipe(
    Effect.mapError((error) => new ConfigInvalid({ path, reason: error.message })),
  )
