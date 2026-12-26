import { join, resolve } from "node:path"

import { Effect, Equal } from "effect"

import {
  CAPABILITIES,
  type CapabilityDefinition,
  type CapabilityForm,
  RETIRED_COMPUTER_USE_SETTINGS,
} from "../config/capabilities.ts"
import type { Config, PiProviderSelection } from "../config/schema.ts"
import { FFF_RETIRED_SETTINGS } from "../pi/fff/settings.ts"
import { PROVIDERS, ROOT_MODEL_KEYS, ROOT_MODEL_PAIR, rootModelSettings } from "../pi/provider.ts"
import {
  BILLION_CONTEXT_FILE,
  PI_FFF_FILE,
  PI_SETTINGS_FILE,
  SUBAGENTS_SETTINGS_FILE,
  toolSettings,
} from "../pi/tools.ts"
import { type Env, firstNonEmpty, homeDirectory } from "./environment.ts"
import { SetupFailure } from "./errors.ts"
import {
  applyDefaults,
  type Default,
  isJsonObject,
  type JsonObject,
  readJsonObject,
  readJsonObjectSnapshot,
  writeJsonObject,
  writeJsonObjectIfUnchanged,
} from "./json-file.ts"
import { type CapabilityChoices, loadPiConfig, piAgentDirectory, piInUse } from "./pi-check.ts"
import type { PiInstallOptions } from "./pi-install.ts"
import { addRecorded, clearRecorded, readRecorded, removeRecorded } from "./record.ts"
import { hint, show, skipped } from "./report.ts"
import { refuseLinks, type Scope } from "./scope.ts"
import { take } from "./settings.ts"

/**
 * What each package does when its setting is unset, per settings file as {@link toolSettings} names
 * it, read from the released sources HolyAgent pins (`pi-packages.json`). Setup leaves out a key
 * whose wanted value equals the default, since writing it would only freeze today's default in the
 * user's file. A key with no entry has no default to equal (`fallbackSubagent` unset means the
 * package's `general-purpose` fallback; `pi.subagents` unset means an object of package defaults
 * with the delegate tools on, which is not the boolean `false`).
 *
 * - Codemode is a built-in extension of Pi: `codemode.mode` defaults to `on`
 *   (`SETTINGS_DEFAULTS.codemode.mode`, docs/guide/settings.md of
 *   `@earendil-works/pi-coding-agent`).
 * - `@tintinweb/pi-subagents@0.23.1`, README "Disable defaults": `disableDefaultAgents` is `false`.
 * - `pi-provider-kimi-code@0.6.13`, `src/config.ts` `makeDefaultTools`: each Moonshot tool is
 *   `enabled: false`.
 * - `@ff-labs/pi-fff@0.11.0`, `README.md` and `src/index.ts`: `mode` defaults to `tools-and-ui`, and
 *   `enableHomeDirScanning` defaults to `true`.
 */
const PACKAGE_DEFAULTS: ReadonlyMap<string, JsonObject> = new Map<string, JsonObject>([
  [
    PI_SETTINGS_FILE,
    {
      codemode: { mode: "on" },
    },
  ],
  [SUBAGENTS_SETTINGS_FILE, { disableDefaultAgents: false }],
  [PI_FFF_FILE, { mode: "tools-and-ui", enableHomeDirScanning: true }],
  ...Object.values(PROVIDERS).flatMap((profile) =>
    profile.toolsFile === undefined
      ? []
      : [
          [
            profile.toolsFile,
            {
              tools: Object.fromEntries(profile.webTools.map((tool) => [tool, { enabled: false }])),
            },
          ] as const,
        ],
  ),
])

/** The value at a key path of a JSON object, or undefined when a level is missing. */
const valueAt = (node: unknown, path: ReadonlyArray<string>): unknown =>
  path.reduce<unknown>((current, key) => (isJsonObject(current) ? current[key] : undefined), node)

/** The leaves of a settings fragment: every path down to a value that is not an object. */
const leaves = (content: JsonObject, prefix: ReadonlyArray<string> = []): ReadonlyArray<Default> =>
  Object.entries(content).flatMap(([key, child]) =>
    isJsonObject(child)
      ? leaves(child, [...prefix, key])
      : [{ path: [...prefix, key] as unknown as Default["path"], value: child }],
  )

/** The settings files {@link toolSettings} can name, as it names them. */
const KNOWN_FILES: ReadonlyArray<string> = [
  PI_SETTINGS_FILE,
  SUBAGENTS_SETTINGS_FILE,
  PI_FFF_FILE,
  BILLION_CONTEXT_FILE,
  ...Object.values(PROVIDERS).flatMap((profile) =>
    profile.toolsFile === undefined ? [] : [profile.toolsFile],
  ),
]

const AGENT_PREFIX = "~/.pi/agent/"
const PI_PREFIX = "~/.pi/"
const KIMI_SETTINGS = PROVIDERS["kimi-coding-global"].toolsFile

// The Kimi extension captures its environment while modules load, before HolyAgent can apply
// providerEnv in a session. Use the provider's own settings for a new global user configuration.
const kimiRegionDefault = (env: Env, scope: Scope, config: Config) =>
  scope === "user" &&
  config.pi.enable &&
  config.pi.providers?.includes("kimi-coding-global") === true &&
  firstNonEmpty(
    env["KIMI_CODE_REGION"],
    env["KIMI_CODE_BASE_URL"],
    env["KIMI_BASE_URL"],
    env["KIMI_CODE_OAUTH_HOST"],
    env["KIMI_OAUTH_HOST"],
  ) === undefined

/**
 * Where a settings file of {@link toolSettings} lives at a scope, or `undefined` when it has no
 * place there. Scope `user` is the global location: Pi's agent folder for `~/.pi/agent/...`
 * (`PI_CODING_AGENT_DIR` honored), the home directory's `.pi` for the provider's file, and for
 * Billion Context `BILI_CONFIG_FILE`, else `XDG_CONFIG_HOME`, else `~/.config`. Scopes `project`
 * and `local` use the project's `.pi` folder, where Pi and the packages read project settings;
 * Billion Context has no project file, and `@ff-labs/pi-fff` reads `pi-fff.json` from Pi's agent
 * folder only (its project config could not safely choose tool names), so their settings are user
 * scope only.
 */
const locate = (env: Env, cwd: string, scope: Scope, logical: string): string | undefined => {
  const project = scope !== "user"
  const home = homeDirectory(env)
  if (logical === BILLION_CONTEXT_FILE) {
    if (project) return undefined
    const explicit = firstNonEmpty(env["BILI_CONFIG_FILE"])
    if (explicit !== undefined) return resolve(cwd, explicit)
    const base = firstNonEmpty(env["XDG_CONFIG_HOME"]) ?? join(home, ".config")
    return join(base, "billion-context", "billion-context.json")
  }
  if (logical === PI_FFF_FILE)
    return project ? undefined : join(piAgentDirectory(env, cwd), "pi-fff.json")
  if (logical.startsWith(AGENT_PREFIX)) {
    const name = logical.slice(AGENT_PREFIX.length)
    return project ? join(cwd, ".pi", name) : join(piAgentDirectory(env, cwd), name)
  }
  if (logical.startsWith(PI_PREFIX)) {
    const name = logical.slice(PI_PREFIX.length)
    return project ? join(cwd, ".pi", name) : join(home, ".pi", name)
  }
  return project || !logical.startsWith("~/") ? undefined : join(home, logical.slice(2))
}

/**
 * One settings file setup may write: every leaf {@link toolSettings} asks for, where the user's
 * global file for it is (at project and local scope), and the package defaults of the file.
 */
interface Target {
  readonly file: string
  /** The user-scope file of the same settings, set at project and local scope only. */
  readonly global: string | undefined
  readonly all: ReadonlyArray<Default>
  readonly defaults: JsonObject | undefined
  readonly startupModel: ReadonlyArray<Default>
}

/** The settings key of a leaf as a dotted name. */
const keyName = ({ path }: Default): string => path.join(".")

/** Whether a settings leaf is one of the root model's provider and model, which go as a pair. */
const inPair = (leaf: Default): boolean => ROOT_MODEL_PAIR.includes(keyName(leaf))

/** What {@link toolSettings} asks for at a scope: the files to write, and files with no place there. */
interface Plan {
  readonly targets: ReadonlyArray<Target>
  readonly unplaced: ReadonlyArray<string>
}

const planFor = (
  env: Env,
  cwd: string,
  scope: Scope,
  config: Config,
  form: CapabilityForm | undefined,
): Plan => {
  const byFile = new Map<string, Array<Default>>()
  for (const patch of toolSettings(config, undefined, form)) {
    byFile.set(patch.file, [...(byFile.get(patch.file) ?? []), ...leaves(patch.content)])
  }
  if (KIMI_SETTINGS !== undefined && kimiRegionDefault(env, scope, config))
    byFile.set(KIMI_SETTINGS, [
      ...(byFile.get(KIMI_SETTINGS) ?? []),
      ...leaves({ region: "global" }),
    ])
  const startupModel = leaves(rootModelSettings(config) ?? {})
  const targets: Array<Target> = []
  const unplaced: Array<string> = []
  for (const [logical, all] of byFile) {
    const file = locate(env, cwd, scope, logical)
    if (file === undefined) {
      unplaced.push(logical)
      continue
    }
    targets.push({
      file,
      global: scope === "user" ? undefined : locate(env, cwd, "user", logical),
      all,
      defaults: PACKAGE_DEFAULTS.get(logical),
      startupModel: logical === PI_SETTINGS_FILE ? startupModel : [],
    })
  }
  return { targets, unplaced }
}

/** A {@link Target} after layering: the keys to set, and the leaves left out and why. */
interface Resolved {
  readonly file: string
  /** What the file holds now, read once for the layering and for the merge or check after it. */
  readonly existing: JsonObject
  readonly unchangedSince: string | undefined
  readonly keys: ReadonlyArray<Default>
  readonly atDefault: ReadonlyArray<string>
  readonly atGlobal: ReadonlyArray<string>
  readonly startupNote: string | undefined
}

/**
 * Layers a target. At project and local scope a key the user's global file already sets, to any
 * value, is left out: the global value is the user's choice and a repository's file must not
 * override it (a user's `off` wins for the risky settings). A key equal to the package default is
 * left out rather than freezing today's default. Skipping such a key cannot hide a global value.
 * Fails with SetupFailure when either settings file is not a JSON object.
 */
const resolveTarget = Effect.fn("resolveToolSettingsTarget")(function* (env: Env, target: Target) {
  const global = target.global === undefined ? undefined : yield* readJsonObject(target.global)
  const { value: existing, text: unchangedSince } = yield* readJsonObjectSnapshot(target.file)
  const setIn = (content: JsonObject | undefined, key: Default) =>
    content !== undefined && applyDefaults(content, [key]).entries[0]?.status !== "added"
  const setGlobally = (key: Default) => setIn(global, key)
  const isDefault = ({ path, value }: Default) =>
    target.defaults !== undefined && Equal.equals(valueAt(target.defaults, path), value)
  const free = target.all.filter((key) => !setGlobally(key))
  const startupNote =
    target.startupModel.length === 0
      ? undefined
      : ROOT_MODEL_KEYS.some((key) => global?.[key] !== undefined)
        ? "kept the startup model preferences in your global file"
        : ROOT_MODEL_KEYS.some((key) => existing[key] !== undefined)
          ? "kept the existing startup model preferences"
          : (yield* readRecorded(env, target.file)).some(({ path }) =>
                ROOT_MODEL_KEYS.includes(path.join(".")),
              )
            ? "kept the startup model reset"
            : undefined
  return {
    file: target.file,
    existing,
    unchangedSince,
    keys: [...free.filter((key) => !isDefault(key)), ...(startupNote ? [] : target.startupModel)],
    atDefault: free.filter(isDefault).map(keyName),
    atGlobal: target.all.filter(setGlobally).map(keyName),
    startupNote,
  } satisfies Resolved
})

/**
 * The plan for a scope from the HolyAgent config that scope reads ({@link loadPiConfig}), or
 * `undefined` with `pi.enable` false or a config that cannot be loaded (the Pi package step and
 * doctor's Pi checks already report that).
 */
const planAt = (
  env: Env,
  cwd: string,
  scope: Scope,
  form?: CapabilityForm,
  choices?: CapabilityChoices,
  providers?: PiProviderSelection,
) =>
  loadPiConfig(env, cwd, scope, choices, providers).pipe(
    Effect.map((config) => (config.pi.enable ? planFor(env, cwd, scope, config, form) : undefined)),
    Effect.orElseSucceed(() => undefined),
  )

/** Whether the config of the scope loads and turns `pi.enable` false, which plans no setting at all. */
const piDisabledAt = (env: Env, cwd: string, scope: Scope, choices?: CapabilityChoices) =>
  loadPiConfig(env, cwd, scope, choices).pipe(
    Effect.map((config) => !config.pi.enable),
    Effect.orElseSucceed(() => false),
  )

const label = "tool settings"

/** Merges one target into its file and returns its report line. */
const mergeTarget = Effect.fn("mergeToolSettingsFile")(function* (
  env: Env,
  options: PiInstallOptions,
  planned: Target,
) {
  const { dryRun } = options
  const { file } = planned
  yield* refuseLinks(options.cwd, options.scope, file, "write")
  const target = yield* resolveTarget(env, planned)
  const { merged, entries } = applyDefaults(target.existing, target.keys)
  const added = entries.filter((entry) => entry.status === "added")
  const kept = entries.filter((entry) => entry.status === "kept")
  const present = entries.filter((entry) => entry.status === "present")
  if (added.length > 0 && !dryRun) {
    const names = new Set(added.map((entry) => entry.path))
    // Read the record first, so one that cannot be decoded stops the run before the file changes.
    yield* readRecorded(env, file)
    if (planned.startupModel.length === 0) yield* writeJsonObject(file, merged)
    else if (!(yield* writeJsonObjectIfUnchanged(file, merged, target.unchangedSince)))
      return yield* new SetupFailure({
        message: `${file} changed while setup was working on it, so nothing was written. Run setup again`,
      })
    // The keys are in the file now, so a record that fails here is named: `--undo` would skip them.
    yield* addRecorded(
      env,
      file,
      target.keys.filter(({ path }) => names.has(path.join("."))),
    ).pipe(
      Effect.mapError(
        (error) =>
          new SetupFailure({
            message: `${file} was written, but its keys could not be recorded, so --undo will not remove them: ${error.message}`,
          }),
      ),
    )
  }
  const parts = [
    ...(added.length === 0
      ? []
      : [
          `${dryRun ? "would add" : "added"} ${added.map((entry) => `${entry.path} ${show(entry.value)}`).join(", ")}`,
        ]),
    ...(present.length === 0
      ? []
      : [`already set: ${present.map((entry) => entry.path).join(", ")}`]),
    ...kept.map(
      (entry) =>
        `kept ${entry.path} ${show(entry.value)} (HolyAgent sets ${show(entry.wanted)}; yours wins)`,
    ),
    ...(target.atGlobal.length === 0
      ? []
      : [`left out, set in your global file: ${target.atGlobal.join(", ")}`]),
    ...(target.atDefault.length === 0
      ? []
      : [`left out, the package default: ${target.atDefault.join(", ")}`]),
    ...(target.startupNote === undefined ? [] : [target.startupNote]),
  ]
  const mark = added.length > 0 ? "+" : kept.length > 0 ? "~" : "="
  return `${mark} ${label} ${file}: ${parts.join("; ")}${added.length > 0 && dryRun ? " (dry run, nothing written)" : ""}`
})

/**
 * The keys that setup takes back out when their patch is no longer planned (`revertWhenOff`), and
 * the keys an earlier setup wrote that no capability plans any more ({@link FFF_RETIRED_SETTINGS}),
 * which the next run clears by the record while the capability is on.
 */
const REVERTABLE: ReadonlyArray<{ readonly file: string; readonly leaf: Default }> = [
  ...(CAPABILITIES as ReadonlyArray<CapabilityDefinition>)
    .flatMap((capability) => capability.settings)
    .filter((patch) => patch.revertWhenOff === true)
    .flatMap((patch) => leaves(patch.content).map((leaf) => ({ file: patch.file, leaf }))),
  ...leaves(FFF_RETIRED_SETTINGS).map((leaf) => ({ file: PI_FFF_FILE, leaf })),
  ...leaves(RETIRED_COMPUTER_USE_SETTINGS).map((leaf) => ({ file: PI_SETTINGS_FILE, leaf })),
]

/**
 * Takes the revertable keys of one file back out: each key that the setup record names with the
 * value it holds now. A key the record does not name (the user's own, or set before setup) is never
 * touched, and one whose value changed since stays and is named. The record forgets all of them.
 */
const revertFile = Effect.fn("revertToolSettingsFile")(function* (
  env: Env,
  options: PiInstallOptions,
  file: string,
  wanted: ReadonlyArray<Default>,
) {
  const recorded = yield* readRecorded(env, file)
  const mine = wanted.filter((leaf) =>
    recorded.some(
      (item) => item.path.join(".") === keyName(leaf) && Equal.equals(item.value, leaf.value),
    ),
  )
  if (mine.length === 0) return []
  yield* refuseLinks(options.cwd, options.scope, file, "edit")
  let result = yield* readJsonObject(file)
  const removed: Array<string> = []
  const kept: Array<string> = []
  for (const { path, value } of mine) {
    const [next, removal] = take(result, path, 0, value)
    result = next
    if (removal.status === "removed") removed.push(`${removal.path} ${show(removal.value)}`)
    if (removal.status === "kept")
      kept.push(`${removal.path} ${show(removal.value)} (setup wrote ${show(removal.wanted)})`)
  }
  if (!options.dryRun) {
    if (removed.length > 0) yield* writeJsonObject(file, result)
    yield* removeRecorded(
      env,
      file,
      mine.map(({ path }) => path),
    )
  }
  const parts = [
    ...(removed.length === 0
      ? []
      : [`${options.dryRun ? "would remove" : "removed"} ${removed.join(", ")}`]),
    ...(kept.length === 0 ? [] : [`kept ${kept.join(", ")}`]),
  ]
  const mark = removed.length > 0 ? "-" : kept.length > 0 ? "~" : "="
  return [
    `${mark} ${label} ${file}: ${parts.length === 0 ? "nothing of setup's left to remove" : parts.join("; ")}${removed.length > 0 && options.dryRun ? " (dry run, nothing written)" : ""}`,
  ]
})

/**
 * The lines for the keys of a setting that must not outlive its capability: those of
 * {@link REVERTABLE} that the plan no longer asks for and that setup recorded writing are taken back
 * out of their file at the scope, so turning the capability off restores what it changed. With no
 * plan (`pi.enable` false) every revertable key is unplanned.
 */
const revertUnplanned = Effect.fn("revertUnplannedToolSettings")(function* (
  env: Env,
  options: PiInstallOptions,
  plan: Plan | undefined,
) {
  const byFile = new Map<string, Array<Default>>()
  for (const { file: logical, leaf } of REVERTABLE) {
    const file = locate(env, options.cwd, options.scope, logical)
    if (file === undefined) continue
    const planned = (plan?.targets ?? []).some(
      (target) =>
        target.file === file &&
        target.all.some(
          (key) => keyName(key) === keyName(leaf) && Equal.equals(key.value, leaf.value),
        ),
    )
    if (!planned) byFile.set(file, [...(byFile.get(file) ?? []), leaf])
  }
  const lines: Array<string> = []
  for (const [file, wanted] of byFile)
    lines.push(
      ...(yield* revertFile(env, options, file, wanted).pipe(
        Effect.catchTag("SetupFailure", (error) =>
          Effect.succeed([`! ${label}: ${error.message}`]),
        ),
      )),
    )
  return lines
})

/**
 * The tool settings step of `holyagent setup`: writes the settings {@link toolSettings} returns for
 * the HolyAgent config of the scope into the files the Pi packages read them from, one report line
 * per file. A key is written only where it is unset in the file and its value differs from the
 * package's own default ({@link PACKAGE_DEFAULTS}); a value the user set stays, whatever it is, so
 * a user's `off` wins for the risky settings too. The startup provider, model and thinking are
 * seeded together only if none is set or was written by setup earlier. At project and local scope a
 * key the user's global file sets is not written either ({@link resolveTarget}), and a symlinked
 * `.pi` folder or file is a `!` line with nothing written ({@link refuseLinks}). Keys the file
 * already holds are never touched. The keys it adds are recorded outside the project, which is what
 * {@link undoPiToolSettings} removes. Scope `user` writes Pi's global files, `project` and `local`
 * the project's `.pi` folder (the files of Billion Context and `@ff-labs/pi-fff`, which have no
 * project location, are skipped with a `-` line). A file that is not a JSON object is a `!` line
 * and stays as it is, and the other files are still written. Each write goes through a temporary
 * file renamed over the target. With `dryRun` nothing is written or recorded. With `pi.enable`
 * false nothing is written, but the keys of a revertable setting that setup recorded are still
 * taken back out; a config that cannot be loaded gives no lines.
 */
export const installPiToolSettings = Effect.fn("installPiToolSettings")(function* (
  env: Env,
  options: PiInstallOptions,
) {
  const plan = yield* planAt(
    env,
    options.cwd,
    options.scope,
    options.form,
    options.choices,
    options.providers,
  )
  if (plan === undefined)
    return (yield* piDisabledAt(env, options.cwd, options.scope, options.choices))
      ? yield* revertUnplanned(env, options, undefined)
      : []
  const lines: Array<string> = []
  for (const target of plan.targets) {
    lines.push(
      yield* mergeTarget(env, options, target).pipe(
        Effect.catchTag("SetupFailure", (error) => Effect.succeed(`! ${label}: ${error.message}`)),
      ),
    )
  }
  for (const logical of plan.unplaced) {
    lines.push(
      skipped(
        `${label} ${logical}: has no file at ${options.scope} scope; run \`holyagent setup\` at user scope`,
      ),
    )
  }
  lines.push(...(yield* revertUnplanned(env, options, plan)))
  return lines
})

/**
 * Backs out {@link installPiToolSettings} at a scope: in each file that the setup record names, a
 * recorded key is removed only while its value still equals what setup wrote, so a value the user
 * changed since stays and is named in the line; a key setup did not record (it was there before, or
 * the user added it) is never removed. A parent object the removal empties is dropped, and the
 * record of the file is cleared after a real run. The recorded provider and model go or stay
 * together: when either was changed since, both stay. It follows the record, not the config or Pi's
 * presence, so a feature turned off since still gets its keys backed out. Files with no record get
 * no line, and a file that is not a JSON object is a `!` line left as it is. With `dryRun` nothing
 * is written and the record stays. At project and local scope a symlinked `.pi` folder or file is a
 * `!` line and nothing is edited through it.
 */
export const undoPiToolSettings = Effect.fn("undoPiToolSettings")(function* (
  env: Env,
  options: PiInstallOptions,
) {
  const lines: Array<string> = []
  const files = new Set(
    KNOWN_FILES.flatMap((logical) => locate(env, options.cwd, options.scope, logical) ?? []),
  )
  for (const file of files) {
    lines.push(
      ...(yield* Effect.gen(function* () {
        const recorded = yield* readRecorded(env, file)
        if (recorded.length === 0) return []
        yield* refuseLinks(options.cwd, options.scope, file, "edit")
        let result = yield* readJsonObject(file)
        const removed: Array<string> = []
        const kept: Array<string> = []
        // The pair goes whole or stays whole: with one half changed since, removing the other
        // would leave a model beside a provider that is not its own.
        const pairChanged = recorded.some(
          (leaf) =>
            inPair(leaf) &&
            valueAt(result, leaf.path) !== undefined &&
            !Equal.equals(valueAt(result, leaf.path), leaf.value),
        )
        for (const leaf of recorded) {
          const { path, value } = leaf
          if (pairChanged && inPair(leaf)) {
            const current = valueAt(result, path)
            if (current !== undefined)
              kept.push(
                `${path.join(".")} ${show(current)} (setup wrote ${show(value)}${Equal.equals(current, value) ? "; kept with its changed pair" : ""})`,
              )
            continue
          }
          const [next, removal] = take(result, path, 0, value)
          result = next
          if (removal.status === "removed") removed.push(`${removal.path} ${show(removal.value)}`)
          if (removal.status === "kept")
            kept.push(
              `${removal.path} ${show(removal.value)} (setup wrote ${show(removal.wanted)})`,
            )
        }
        if (!options.dryRun) {
          if (removed.length > 0) yield* writeJsonObject(file, result)
          yield* clearRecorded(env, file)
        }
        const parts = [
          ...(removed.length === 0
            ? []
            : [`${options.dryRun ? "would remove" : "removed"} ${removed.join(", ")}`]),
          ...(kept.length === 0 ? [] : [`kept ${kept.join(", ")}`]),
        ]
        const mark = removed.length > 0 ? "-" : kept.length > 0 ? "~" : "="
        return [
          `${mark} ${label} ${file}: ${parts.length === 0 ? "nothing of setup's left to remove" : parts.join("; ")}${removed.length > 0 && options.dryRun ? " (dry run, nothing written)" : ""}`,
        ]
      }).pipe(
        Effect.catchTag("SetupFailure", (error) =>
          Effect.succeed([`! ${label}: ${error.message}`]),
        ),
      )),
    )
  }
  return lines
})

/**
 * The Pi tool settings files of the project at `cwd` (its `.pi` folder, at project and local scope)
 * that the setup record holds keys for: what turning Pi off leaves in place, since the project's
 * files may be shared and only `setup --undo --scope project` in the project edits them. A file
 * that is also a user-scope file, when `cwd` is the home directory, is left to the user-scope undo.
 * Reads the record only. Fails with SetupFailure when the record cannot be read.
 */
export const recordedProjectToolSettings = Effect.fn("recordedProjectToolSettings")(function* (
  env: Env,
  cwd: string,
) {
  const placed = (scope: Scope) =>
    new Set(KNOWN_FILES.flatMap((logical) => locate(env, cwd, scope, logical) ?? []))
  const user = placed("user")
  const held: Array<string> = []
  for (const file of placed("project")) {
    if (!user.has(file) && (yield* readRecorded(env, file)).length > 0) held.push(file)
  }
  return held
})

/** The command that writes the missing settings, for doctor's hint. */
const fixFor = (scope: Scope) =>
  scope === "user" ? "run `holyagent setup`" : `run \`holyagent setup --scope ${scope}\``

/**
 * Doctor's check of the tool settings: one `~` line for each file at the scope that lacks keys
 * setup would write (or cannot be read), naming the keys and the setup command that fixes it. It
 * adds nothing when the files are complete or unless Pi is in use ({@link piInUse}) and `pi.enable`
 * is on in the config of the scope, the same conditions as the Pi checks. A key the user set to
 * another value is not missing. Reads files only.
 */
export const checkPiToolSettings = (
  env: Env,
  cwd: string,
  scope: Scope,
  form?: CapabilityForm,
  t3Settings?: string,
) =>
  Effect.gen(function* () {
    if (!(yield* piInUse(env, { cwd, ...(t3Settings === undefined ? {} : { t3Settings }) })))
      return []
    const plan = yield* planAt(env, cwd, scope, form)
    if (plan === undefined) return []
    const lines: Array<string> = []
    for (const planned of plan.targets) {
      lines.push(
        ...(yield* Effect.gen(function* () {
          yield* refuseLinks(cwd, scope, planned.file, "write")
          const target = yield* resolveTarget(env, planned)
          const missing = applyDefaults(target.existing, target.keys)
            .entries.filter((entry) => entry.status === "added")
            .map((entry) => entry.path)
          return missing.length === 0
            ? []
            : [hint(`${label} ${target.file} lacks ${missing.join(", ")}; ${fixFor(scope)}`)]
        }).pipe(
          Effect.catchTag("SetupFailure", (error) =>
            Effect.succeed([
              hint(`${label}: ${error.message}; fix the file, then ${fixFor(scope)}`),
            ]),
          ),
        )),
      )
    }
    return lines
  })
