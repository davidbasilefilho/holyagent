import { Effect, Equal } from "effect"

import { DEFAULT_RELEASE_CHANNEL } from "../config/release-channel.ts"
import { pluginRef } from "./channel.ts"
import { type Env } from "./environment.ts"
import {
  applyDefaults,
  type Default,
  type Entry,
  isJsonObject,
  type JsonObject,
  readJsonObject,
  writeJsonObject,
} from "./json-file.ts"
import {
  addRecorded,
  clearRecorded,
  type CompactionAnswer,
  type GitAnswer,
  readCompactionAnswer,
  readRecorded,
  recordCompactionAnswer,
  recordGitAnswer,
  removeRecorded,
  type Recorded,
} from "./record.ts"
import { hint, present, show } from "./report.ts"

/** The marketplace and plugin the user settings point Claude Code at. */
export const MARKETPLACE = { name: "holyagent", repo: "davidbasilefilho/holyagent" } as const
/** The plugin id Claude Code uses, `plugin@marketplace`. */
export const PLUGIN_ID = `${MARKETPLACE.name}@${MARKETPLACE.name}`
/**
 * The id Claude Code gives the HolyAgent plugin that claude.ai syncs from the person's account
 * (`plugin@synced`). The synced copy follows the repository's main branch, so a cloud session on
 * another channel switches it off in favour of {@link PLUGIN_ID}.
 */
export const SYNCED_PLUGIN_ID = `${MARKETPLACE.name}@synced`

/**
 * The plugin entries a claude.ai cloud session needs for `channel`. `latest` and no channel need
 * none: claude.ai syncs the plugin itself, from main. `dev` and an exact version point the
 * marketplace at that git ref ({@link pluginRef}) and enable its plugin in place of the synced
 * copy, which `enabledPlugins` switches off so that the two do not load side by side. The claude.ai
 * account route cannot pin a ref (its plugin settings page accepts only `owner/repo` or a Git URL),
 * so this is how a chosen channel's plugin reaches the session.
 */
export const cloudPluginDefaults = (channel: string | undefined): ReadonlyArray<Default> => {
  const ref = pluginRef(channel)
  return ref === undefined
    ? []
    : [
        {
          path: ["extraKnownMarketplaces", MARKETPLACE.name],
          value: { source: { source: "github", repo: MARKETPLACE.repo, ref } },
        },
        { path: ["enabledPlugins", PLUGIN_ID], value: true },
        { path: ["enabledPlugins", SYNCED_PLUGIN_ID], value: false },
      ]
}

/**
 * The report text that says what a cloud run does about the plugin for `channel`, so a person who
 * chose a channel sees whether its plugin is the one the session loads.
 */
export const cloudPluginNote = (channel: string | undefined): string => {
  const ref = pluginRef(channel)
  return ref === undefined
    ? "cloud: marketplace and plugin entries are not written, because claude.ai installs the plugin"
    : `cloud: channel ${channel}: the session loads the plugin from ${MARKETPLACE.repo} at ${ref}, and ${SYNCED_PLUGIN_ID} (the copy claude.ai syncs from main) is switched off`
}

/** The key paths of {@link cloudPluginDefaults}, whatever the channel. */
const CLOUD_PLUGIN_PATHS: ReadonlySet<string> = new Set([
  `extraKnownMarketplaces.${MARKETPLACE.name}`,
  `enabledPlugins.${PLUGIN_ID}`,
  `enabledPlugins.${SYNCED_PLUGIN_ID}`,
])

/** The command of the cloud setup line, which a notice that names the line always carries. */
const cloudSetupCommand = (harness: "claude" | "codex"): string =>
  `setup ${harness} --cloud --non-interactive`

/**
 * The line a cloud environment runs as its setup script for `harness`: it runs as root before the
 * agent starts, and the settings it writes are read by every session started afterwards. It runs
 * from the home directory in a subshell, because `bunx` reads `bunfig.toml` and `.npmrc` from the
 * working directory, which a setup script may share with a repository checkout whose files could
 * redirect the package registry.
 *
 * The Claude Code line ends in `|| true`, which keeps a failed `bunx` (the registry unreachable, a
 * release that does not start) from stopping the session from starting: the run records its outcome
 * in the shared HolyAgent home and the SessionStart notice reports a failed or missing run, so a
 * failure is seen without a pin. Nothing records or reports a Codex Cloud run, so its line has no
 * `|| true` and a failed `bunx` fails the Install script, where its log shows it.
 *
 * `channel` is the release the person chose: `latest`, `dev` or an exact version. Without one the
 * line runs `latest` (the recommended default) and carries no `--channel`. With one it runs that
 * release and states the answer as `--channel`, so the run records it whatever bunx does with its
 * environment. `flags` are the other saved answers, such as the telemetry flags.
 */
export const cloudSetupLine = (
  harness: "claude" | "codex",
  channel?: string,
  flags?: string,
): string =>
  `(cd ~ && bunx --bun holyagent@${channel ?? DEFAULT_RELEASE_CHANNEL} ${cloudSetupCommand(harness)}${channel === undefined ? "" : ` --channel ${channel}`}${flags === undefined || flags === "" ? "" : ` ${flags}`})${harness === "claude" ? " || true" : ""}`

/**
 * Whether a notice already names the Claude Code cloud setup line (see {@link cloudSetupLine}),
 * whatever channel it carries: the fix a notice or `holyagent doctor` gives. A notice that reports
 * only a compaction override or the default window does not, so the SessionStart line about a
 * missing run still has to.
 */
export const namesCloudSetupLine = (notice: string): boolean =>
  notice.includes(cloudSetupCommand("claude"))

/**
 * The Claude Code cloud line with no answer saved: it runs `latest` (see {@link cloudSetupLine}).
 * Where a saved channel is known, build the line from it instead.
 */
export const CLOUD_SETUP_COMMAND = cloudSetupLine("claude")

/**
 * The Codex Cloud line with no answer saved, to the environment's Install script: it applies the
 * native Codex profile and installs the HolyAgent plugin to `CODEX_HOME` when the environment sets
 * one, else Codex's default `~/.codex`. That the managed launcher reads that profile is not
 * verified.
 */
export const CODEX_CLOUD_SETUP_COMMAND = cloudSetupLine("codex")

/**
 * What to do about incomplete setup in a claude.ai cloud session, where nothing a running session
 * writes reaches that session: set the environment's setup script, with the release the person
 * chose when one is saved. One line, so it joins a notice or a doctor line as it is.
 */
export const cloudFix = (channel?: string): string =>
  `add the line \`${cloudSetupLine("claude", channel)}\` as the claude.ai environment's setup script; it takes effect from the next new session`

/** Prompt cache lifetimes Claude Code accepts for `subagentPromptCacheTtl`. */
export const CACHE_TTLS = ["1h", "5m"] as const

/** A prompt cache lifetime of {@link CACHE_TTLS}. */
export type CacheTtl = (typeof CACHE_TTLS)[number]

/**
 * The lifetime setup writes for `subagentPromptCacheTtl` when the user chose none: one hour,
 * because a specialist waits for long commands in the foreground, and a wait of more than five
 * minutes makes a `5m` cache write the whole context again. Each `1h` write costs more, so `5m`
 * pays only where no command takes that long.
 */
export const DEFAULT_CACHE_TTL: CacheTtl = "1h"

/** Where Claude Code reads the cache lifetime of subagents. */
const CACHE_TTL_PATH = ["subagentPromptCacheTtl"] as const

/**
 * HolyAgent's default compaction window in tokens, written as the top-level `autoCompactWindow`.
 * With {@link COMPACT_PERCENT} it reproduces the window, effective window and threshold of Claude
 * Code's Auto experiment (400000, 380000 and 367000 tokens) in every session.
 */
export const COMPACT_WINDOW = 400000

const COMPACT_PERCENT_VARIABLE = "CLAUDE_AUTOCOMPACT_PCT_OVERRIDE"

/** The environment variable that sets Claude Code's compaction window and outranks every setting. */
const COMPACT_WINDOW_VARIABLE = "CLAUDE_CODE_AUTO_COMPACT_WINDOW"

/**
 * HolyAgent's default `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`, the percent of the effective window at
 * which Claude Code compacts, written under the settings' `env`. A string, as Claude Code reads
 * environment variables.
 */
export const COMPACT_PERCENT = "97"

/**
 * The root agent setup writes as the top-level `agent`, in the plugin-qualified form Claude Code
 * resolves (`plugin:agent`). The plugin does not set it: Claude Code deprecated a plugin that sets
 * the session's agent and warns on every run. Until setup wrote this, the session-start hook sends
 * the main thread to the root's file.
 */
export const ROOT_AGENT = "holyagent:holyagent"

/**
 * The model Claude Code keyed the `modelSettings` entry of the root by, `claude-opus-5-5`. Earlier
 * versions of setup wrote a 450000 `autoCompactWindow` there; setup no longer writes it (the window
 * is now the top-level {@link COMPACT_WINDOW}) and only takes back what its record shows it added.
 */
const LEGACY_ROOT_MODEL = "claude-opus-5-5"

/**
 * The answers a user can give to setup. Claude Code's built-in git instructions stay in force by
 * default, since HolyAgent's root follows them where they agree with its own version-control rules
 * and governs where they differ, so setup asks nothing about them; dropping them is written only
 * for a user who answers `apply`. Compaction keys in the project's shared settings, which every
 * collaborator of the repository reads, are a question that setup still asks.
 */
export interface ClaudeChoices {
  /**
   * `apply` writes `includeGitInstructions: false` where unset, for a user who wants Claude Code's
   * git instructions dropped; `keep` records the answer and writes nothing, as without an answer.
   */
  readonly gitInstructions?: GitAnswer
  /**
   * For the project's shared settings only: `apply` writes the compaction keys there, `keep`
   * records the answer and writes nothing. The user and local settings take the keys without it.
   */
  readonly compaction?: CompactionAnswer
  /**
   * How many days Claude Code keeps conversations and the rest of its history on this machine,
   * written as {@link HISTORY_KEY} where unset. Never written to the project's shared settings,
   * where it would decide for every collaborator.
   */
  readonly historyDays?: number
}

/**
 * The root's effort per model, which only a per-model `modelSettings` entry sets: Claude Code
 * ignores the root agent's own `effort` on the main thread, a plugin cannot ship settings, and a
 * top-level `effortLevel` does not apply to Opus 5.5 and later. Opus 5.6 (what `opus` resolves to)
 * runs the root at medium, Opus 5.5 and Fable 5.2 at high, and Sonnet 5.6 and 5.5, the lighter
 * roots, at xhigh. An explicit setup run writes each, replacing a different value; between runs
 * nothing reverts it, so the model and the effort stay the user's to change.
 */
export const ROOT_EFFORTS = {
  "claude-opus-5-6": "medium",
  "claude-opus-5-5": "high",
  "claude-fable-5-2": "high",
  "claude-sonnet-5-6": "xhigh",
  "claude-sonnet-5-5": "xhigh",
} as const

/**
 * {@link ROOT_EFFORTS} in words, for the help of `setup`: the levels in the order of the table,
 * each with its models.
 *
 * @example
 *   ROOT_EFFORT_WORDS // "medium for claude-opus-5-6, high for claude-opus-5-5 and claude-fable-5-2, ..."
 */
export const ROOT_EFFORT_WORDS = [...new Set(Object.values(ROOT_EFFORTS))]
  .map((level) => {
    const models = Object.entries(ROOT_EFFORTS).flatMap(([model, effort]) =>
      effort === level ? [model] : [],
    )
    return `${level} for ${models.join(" and ")}`
  })
  .join(", ")

/**
 * The per-model `effortLevel` keys setup writes for the root ({@link ROOT_EFFORTS}). They are the
 * only defaults that overwrite: an explicit setup run applies them again, replacing a developer's
 * value and adding the key to an entry that `/effort auto` left without one. A run that keeps the
 * effort (see {@link withoutChosenEffort}) writes them only for a model without an entry.
 */
const ROOT_EFFORT_DEFAULTS: ReadonlyArray<Default> = Object.entries(ROOT_EFFORTS).map(
  ([model, effort]) => ({
    path: ["modelSettings", model, "effortLevel"],
    value: effort,
    overwrite: true,
  }),
)

/**
 * The defaults without the root's effort for each model that has a `modelSettings` entry already:
 * the user's own choice of effort, including the model's default that `/effort auto` leaves by
 * removing the key and keeping the entry. {@link missingSettingKeys} uses it so that choice is never
 * reported as missing, and a run that keeps the effort ({@link mergeUserSettings}'s `reapplyEffort`
 * off) so that nothing reverts it; only a model without an entry still gets the default.
 */
const withoutChosenEffort = (
  settings: Readonly<Record<string, unknown>>,
  defaults: ReadonlyArray<Default>,
): ReadonlyArray<Default> => {
  const models = settings["modelSettings"]
  return defaults.filter(({ path }) => {
    if (path[0] !== "modelSettings" || path[2] !== "effortLevel" || models === undefined)
      return true
    return isJsonObject(models) && models[path[1] ?? ""] === undefined
  })
}

/**
 * The setting of Claude Code that says after how many days it deletes conversations and the other
 * files of old sessions. It deletes them after 30 days while the key is unset, and takes 1 or
 * more.
 */
export const HISTORY_KEY = "cleanupPeriodDays"

/** The days setup recommends for {@link HISTORY_KEY}: 6 months of history to learn from. */
export const HISTORY_DAYS = 180

/** The compaction keys setup writes, {@link COMPACT_WINDOW} and {@link COMPACT_PERCENT}. */
const COMPACTION_DEFAULTS: ReadonlyArray<Default> = [
  { path: ["autoCompactWindow"], value: COMPACT_WINDOW },
  { path: ["env", COMPACT_PERCENT_VARIABLE], value: COMPACT_PERCENT },
]

/**
 * The variable that makes Claude Code tell the agent how much context is used and left, counted to
 * the compaction and not to the model's own window. It is off by default and Claude Code's
 * documentation does not list it, so a version that drops it only stops showing the number.
 */
const CONTEXT_LEFT_VARIABLE = "CLAUDE_CODE_ENABLE_TOKEN_USAGE_ATTACHMENT"

/**
 * The user settings `holyagent setup` makes sure exist: the keys a plugin cannot set itself, the
 * root agent ({@link ROOT_AGENT}, which stays the user's when they set another), the compaction
 * defaults ({@link COMPACT_WINDOW} and {@link COMPACT_PERCENT}, which hold HolyAgent's window in
 * every session and never replace a value the user set), the root's per-model effort
 * ({@link ROOT_EFFORTS}, the one default setup applies again on each run over a different value;
 * not in the project's shared settings, where it would set every collaborator's level), plus
 * `includeGitInstructions: false` once the user chose to apply it, and {@link HISTORY_KEY} once the
 * user said how long to keep their history. {@link CONTEXT_LEFT_VARIABLE} stays out of the
 * project's shared settings. In a claude.ai cloud session (`cloud`) the marketplace and plugin
 * entries follow the release `channel` the person chose: `latest`, or none, leaves them out,
 * because claude.ai syncs the plugin itself from main; `dev` or an exact version writes
 * {@link cloudPluginDefaults}, which load that release's plugin instead. For the project's shared
 * settings (`shared`) the compaction defaults are written only once the user answered
 * `choices.compaction` with `apply`, since they change compaction for everyone who works in the
 * repository.
 */
export const userSettingsDefaults = (
  subagentCacheTtl: CacheTtl,
  choices: ClaudeChoices = {},
  cloud = false,
  shared = false,
  channel?: string,
): ReadonlyArray<Default> => [
  { path: ["attribution", "commit"], value: "" },
  { path: ["attribution", "pr"], value: "" },
  { path: ["attribution", "sessionUrl"], value: false },
  { path: ["agent"], value: ROOT_AGENT },
  ...(choices.gitInstructions === "apply"
    ? [{ path: ["includeGitInstructions"], value: false } satisfies Default]
    : []),
  ...(choices.historyDays === undefined || shared
    ? []
    : [{ path: [HISTORY_KEY], value: choices.historyDays } satisfies Default]),
  { path: CACHE_TTL_PATH, value: subagentCacheTtl },
  ...(shared && choices.compaction !== "apply" ? [] : COMPACTION_DEFAULTS),
  ...(shared
    ? []
    : [
        { path: ["env", CONTEXT_LEFT_VARIABLE], value: "1" } satisfies Default,
        ...ROOT_EFFORT_DEFAULTS,
      ]),
  ...(cloud
    ? cloudPluginDefaults(channel)
    : [
        {
          path: ["extraKnownMarketplaces", MARKETPLACE.name],
          value: { source: { source: "github", repo: MARKETPLACE.repo } },
        } satisfies Default,
        { path: ["enabledPlugins", PLUGIN_ID], value: true } satisfies Default,
      ]),
]

/**
 * Whether the compaction question of the project's shared settings `file` is still open: a
 * compaction key is unset and the record holds no answer. Fails with SetupFailure when the file or
 * the record cannot be read.
 */
const compactionQuestionOpen = Effect.fn("compactionQuestionOpen")(function* (
  env: Env,
  file: string,
  existing: JsonObject,
) {
  return (
    COMPACTION_DEFAULTS.some(({ path }) => valueAt(existing, path) === undefined) &&
    (yield* readCompactionAnswer(env, file)) === undefined
  )
})

/**
 * The key names of the compaction defaults as {@link missingSettingKeys} lists them, which the
 * SessionStart check drops for a settings file whose compaction question was answered.
 */
export const COMPACTION_KEYS: ReadonlyArray<string> = COMPACTION_DEFAULTS.map(({ path }) =>
  path.join("."),
)

/**
 * Whether the record holds an answer to the compaction question of the settings file `file`. Fails
 * with SetupFailure when the record cannot be decoded.
 */
export const compactionAnswered = Effect.fn("compactionAnswered")(function* (
  env: Env,
  file: string,
) {
  return (yield* readCompactionAnswer(env, file)) !== undefined
})

/**
 * Whether the record holds a `keep` answer for the settings file `file`: the user chose to hold a
 * larger compaction window, so the SessionStart line about it stays silent. Fails with SetupFailure
 * when the record cannot be decoded.
 */
export const compactionKept = Effect.fn("compactionKept")(function* (env: Env, file: string) {
  return (yield* readCompactionAnswer(env, file)) === "keep"
})

/** The report line for an open compaction question: a note, since setup is complete without it. */
const compactionNote = (answerWith: string) =>
  hint(
    `compaction: recommended autoCompactWindow ${COMPACT_WINDOW} and env.${COMPACT_PERCENT_VARIABLE} ${COMPACT_PERCENT}, not written to the shared project settings that every collaborator reads; ${answerWith}`,
  )

const describe = ({ path, status, value, wanted, previous }: Entry): string => {
  switch (status) {
    case "added":
      return `+ ${path}: added ${show(value)}`
    case "present":
      return `= ${path}: already ${show(value)}`
    case "kept":
      return `~ ${path}: kept ${show(value)} (recommended ${show(wanted)})`
    case "replaced":
      return `~ ${path}: replaced ${show(previous)} with ${show(value)}`
  }
}

/**
 * The root's per-model compaction window that earlier versions of setup wrote. Setup no longer
 * writes it (the top-level {@link COMPACT_WINDOW} replaces it) and takes back the value it recorded
 * adding (docs/reference/decisions.md, "HolyAgent sets the compaction window").
 */
const RETIRED_WINDOW = {
  path: ["modelSettings", LEGACY_ROOT_MODEL, "autoCompactWindow"],
  value: 450000,
} as const satisfies Default

/**
 * Whether the value of `entry` in `settings` is exactly what the record shows setup wrote. A value
 * setup did not record, or that was changed since, is the user's.
 */
const writtenBySetup = (
  entry: Default,
  settings: JsonObject,
  record: ReadonlyArray<Recorded>,
): boolean => {
  const name = entry.path.join(".")
  const current = valueAt(settings, entry.path)
  return (
    current !== undefined &&
    record.some((item) => item.path.join(".") === name && Equal.equals(item.value, current))
  )
}

/**
 * Whether setup may replace the value of `entry` with a newer default of its own: a cloud plugin
 * entry ({@link cloudPluginDefaults}) after the channel changed, or the subagents' cache lifetime
 * after its default did, and only while the value is the one setup wrote.
 */
const replaceable = (
  entry: Default,
  settings: JsonObject,
  record: ReadonlyArray<Recorded>,
): boolean =>
  (CLOUD_PLUGIN_PATHS.has(entry.path.join(".")) || entry.path === CACHE_TTL_PATH) &&
  writtenBySetup(entry, settings, record)

/** What {@link retireWindow} decided for a settings file. */
interface Retirement {
  /** The settings with the retired window taken out, or unchanged when it stays. */
  readonly settings: JsonObject
  /** The report line, when there is something to say. */
  readonly line: string | undefined
  readonly removed: boolean
  /** Whether the record names the window, which is then no longer setup's to track. */
  readonly forget: boolean
}

/**
 * Takes the retired 450000 window out of `existing` when the record shows setup added it and the
 * file still holds that value, dropping a model entry or `modelSettings` that this leaves empty. A
 * recorded key whose value changed stays and is reported as kept; any value setup did not record
 * adding, 450000 included, is the user's own and stays without a line. A record that names the
 * window while the file lacks it (the user deleted it, or an earlier run wrote the file but could
 * not update the record) is forgotten without a line, so a 450000 set later is not taken for
 * setup's. `record` is what setup recorded for the file (see `readRecorded`).
 */
const retireWindow = (existing: JsonObject, record: ReadonlyArray<Recorded>): Retirement => {
  const { path, value } = RETIRED_WINDOW
  const name = path.join(".")
  const current = valueAt(existing, path)
  const stays = (line?: string, forget = false): Retirement => ({
    settings: existing,
    line,
    removed: false,
    forget,
  })
  const recorded = record.some(
    (item) => item.path.join(".") === name && Equal.equals(item.value, value),
  )
  if (!recorded) return stays()
  if (current === undefined) return stays(undefined, true)
  if (!Equal.equals(current, value))
    return stays(
      `~ ${name}: kept ${show(current)} (setup added ${show(value)} earlier and no longer writes it)`,
      true,
    )
  const [settings] = take(existing, path, 0, value)
  return {
    settings,
    line: `- ${name}: removed ${show(current)} (the top-level autoCompactWindow applies)`,
    removed: true,
    forget: true,
  } satisfies Retirement
}

/**
 * Adds the missing keys to the settings file `file` (the user, project or local settings, see
 * `settingsFile`), creating it when needed. With `cloud`, the marketplace and plugin entries follow
 * `channel` (see {@link userSettingsDefaults}). Existing keys and values are never changed, with
 * three exceptions: a cloud plugin entry or the subagents' cache lifetime that the record shows
 * setup wrote and that is unchanged is replaced by the value wanted now (see {@link replaceable});
 * a lifetime other than {@link DEFAULT_CACHE_TTL} is the user's choice, so it is not recorded and
 * no later run replaces it; the root's per-model `effortLevel` ({@link ROOT_EFFORTS}) is set to
 * HolyAgent's level, replacing a different value (reporting the replaced one) or adding the key to
 * an entry left without one, unless `reapplyEffort` is false; and the retired 450000 compaction
 * window is removed when the record shows setup added it and it is unchanged (see
 * {@link retireWindow}). The file is written only when something was added, replaced or removed
 * (and not at all on a dry run). The keys it added are recorded outside the project (see
 * `recordPath`), which is what `--undo` removes; a replaced value is recorded as setup's too, and
 * `--undo` cannot bring back what it replaced. Returns the report lines: the file, one line per key
 * and a summary. A `choices.gitInstructions` answer is recorded for the file; setup says nothing
 * about the git instructions without one, and `keep` only confirms it kept them. In the project's
 * shared settings (`shared`) the compaction keys are written only for a `choices.compaction` answer
 * of `apply`: unanswered, a `~` note naming `--compaction` stands in for them, and an answer is
 * recorded for the file like the git one. Fails with SetupFailure when the file or the record
 * cannot be read or written; a record that cannot be read fails before anything is written.
 */
export const mergeUserSettings = Effect.fn("mergeUserSettings")(function* (options: {
  readonly env: Env
  readonly file: string
  readonly subagentCacheTtl: CacheTtl
  /** The answers the user gave; none when absent. */
  readonly choices?: ClaudeChoices
  /** Whether to add the note for an open compaction question; true when absent. */
  readonly recommend?: boolean
  /**
   * A claude.ai cloud session: the marketplace and plugin entries follow `channel` (see
   * {@link userSettingsDefaults}); false when absent.
   */
  readonly cloud?: boolean
  /**
   * The release channel the person chose, for a cloud session's plugin entries: `dev` or an exact
   * version writes them, `latest` or none leaves them to claude.ai.
   */
  readonly channel?: string
  /**
   * Set the root's effort again over what the file holds, the explicit setup run; true when absent.
   * False keeps every model's existing entry (the effort the user chose) and writes the default
   * only for a model without one, which is what a run that merely completes missing settings
   * (`doctor --fix`, `setup --keep-effort`) needs.
   */
  readonly reapplyEffort?: boolean
  /**
   * The file is the project's shared settings, where compaction waits for an answer; false when
   * absent.
   */
  readonly shared?: boolean
  readonly dryRun: boolean
}) {
  const { file, env } = options
  const read = yield* readJsonObject(file)
  // Read first, so a record that cannot be decoded stops the run before the settings change.
  const record = yield* readRecorded(env, file)
  const retirement = retireWindow(read, record)
  const choice = options.choices?.gitInstructions
  const shared = options.shared === true
  const answer = options.choices?.compaction
  // The shared file records either answer; any other file records only `keep`, the user's choice
  // to hold a larger window, since `apply` there is what setup does anyway.
  const compaction = shared || answer === "keep" ? answer : undefined
  const wanted = userSettingsDefaults(
    options.subagentCacheTtl,
    options.choices,
    options.cloud === true,
    shared,
    options.channel,
  )
  const required =
    options.reapplyEffort === false ? withoutChosenEffort(retirement.settings, wanted) : wanted
  const defaults = required.map((entry) =>
    replaceable(entry, retirement.settings, record) ? { ...entry, overwrite: true } : entry,
  )
  const { merged, entries } = applyDefaults(retirement.settings, defaults)
  const names = new Set(
    entries
      .filter((entry) => entry.status === "added" || entry.status === "replaced")
      .map((entry) => entry.path),
  )
  const added = entries.filter((entry) => entry.status === "added").length
  const replaced = names.size - added
  const removed = retirement.removed ? 1 : 0
  if (added + replaced + removed > 0 && !options.dryRun) {
    yield* writeJsonObject(file, merged)
    yield* addRecorded(
      env,
      file,
      defaults
        .filter(({ path }) => names.has(path.join(".")))
        .map(({ path, value }) => ({ path, value })),
    )
  }
  const forgotten = [
    ...(retirement.forget ? [RETIRED_WINDOW.path] : []),
    ...(options.subagentCacheTtl === DEFAULT_CACHE_TTL ? [] : [CACHE_TTL_PATH]),
  ]
  if (forgotten.length > 0 && !options.dryRun) yield* removeRecorded(env, file, forgotten)
  if (choice !== undefined && !options.dryRun) yield* recordGitAnswer(env, file, choice)
  if (compaction !== undefined && !options.dryRun)
    yield* recordCompactionAnswer(env, file, compaction)
  const git =
    choice === "keep"
      ? [
          options.dryRun
            ? hint(
                "includeGitInstructions: would keep Claude Code's git instructions and record the answer",
              )
            : present(
                "includeGitInstructions: keeping Claude Code's git instructions; answer recorded",
              ),
        ]
      : []
  const compactionLines =
    compaction === "keep"
      ? [
          shared
            ? options.dryRun
              ? hint(
                  "compaction: would leave the shared project settings without it and record the answer",
                )
              : present("compaction: not written to the shared project settings; answer recorded")
            : options.dryRun
              ? hint("compaction: would keep a larger window and record the answer")
              : present("compaction: keeping a larger window than HolyAgent's; answer recorded"),
        ]
      : shared &&
          compaction === undefined &&
          options.recommend !== false &&
          (yield* compactionQuestionOpen(env, file, read))
        ? [compactionNote("answer with --compaction apply|keep")]
        : []
  const historyLines =
    shared && options.choices?.historyDays !== undefined
      ? [
          hint(
            `${HISTORY_KEY}: not written to the shared project settings, where it would decide for everyone who works on the project; run setup with --scope user`,
          ),
        ]
      : []
  const changes = [
    ...(added > 0 ? [options.dryRun ? `add ${added}` : `added ${added}`] : []),
    ...(replaced > 0 ? [options.dryRun ? `replace ${replaced}` : `replaced ${replaced}`] : []),
    ...(removed > 0 ? [options.dryRun ? `remove ${removed}` : `removed ${removed}`] : []),
  ].join(", ")
  const summary =
    changes === ""
      ? "no changes"
      : options.dryRun
        ? `dry run: would ${changes}, nothing written`
        : changes
  return [
    file,
    ...entries.map(describe),
    ...(retirement.line === undefined ? [] : [retirement.line]),
    ...git,
    ...compactionLines,
    ...historyLines,
    summary,
  ] as ReadonlyArray<string>
})

/** One planned removal: `removed` when setup's value is there, `absent` when nothing of it is. */
export interface Removal {
  readonly path: string
  readonly status: "removed" | "absent" | "kept" | "unrecorded"
  /** What was taken out, or the existing value for `kept` and `unrecorded`. */
  readonly value: unknown
  readonly wanted: unknown
}

const without = (node: JsonObject, key: string): JsonObject =>
  Object.fromEntries(Object.entries(node).filter(([name]) => name !== key))

/** The value at `path`, or undefined when a level is missing or not an object. */
const valueAt = (node: JsonObject, path: readonly string[]): unknown => {
  let current: unknown = node
  for (const key of path) {
    if (!isJsonObject(current)) return undefined
    current = current[key]
  }
  return current
}

/**
 * Takes setup's value for `path` out of `node`. A scalar or object is removed only when equal to
 * `wanted`. A list is cut by the entries `wanted` names, so the user's own entries stay. A parent
 * object that the removal leaves empty is dropped too.
 */
export const take = (
  node: JsonObject,
  path: readonly [string, ...Array<string>],
  depth: number,
  wanted: unknown,
): readonly [JsonObject, Removal] => {
  const key = path[depth] as string
  const full = path.join(".")
  const current = node[key]
  const absent = { path: full, status: "absent", value: undefined, wanted } satisfies Removal
  if (current === undefined) return [node, absent]
  if (depth < path.length - 1) {
    // A scalar or list where setup needs an object means setup wrote nothing here.
    if (!isJsonObject(current)) return [node, absent]
    const [child, removal] = take(current, path, depth + 1, wanted)
    if (removal.status !== "removed") return [node, removal]
    return [
      Object.keys(child).length === 0 ? without(node, key) : { ...node, [key]: child },
      removal,
    ]
  }
  if (Array.isArray(wanted)) {
    if (!Array.isArray(current)) return [node, { ...absent, status: "kept", value: current }]
    const named = (item: unknown) => wanted.some((entry) => Equal.equals(item, entry))
    const gone = current.filter(named)
    if (gone.length === 0) return [node, absent]
    const left = current.filter((item) => !named(item))
    return [
      left.length === 0 ? without(node, key) : { ...node, [key]: left },
      { path: full, status: "removed", value: gone, wanted },
    ]
  }
  if (!Equal.equals(current, wanted)) return [node, { ...absent, status: "kept", value: current }]
  return [without(node, key), { path: full, status: "removed", value: current, wanted }]
}

const describeRemoval = ({ path, status, value, wanted }: Removal): string => {
  switch (status) {
    case "removed":
      return `- ${path}: removed ${show(value)}`
    case "absent":
      return `= ${path}: nothing to remove`
    case "kept":
      return `~ ${path}: kept ${show(value)} (setup writes ${show(wanted)})`
    case "unrecorded":
      return `~ ${path}: kept ${show(value)} (setup did not record adding it; remove it by hand if you want it gone)`
  }
}

/**
 * Backs out what {@link mergeUserSettings} recorded for the settings file `file`. A recorded key is
 * removed only while its value still equals what setup wrote (from a list such as
 * `permissions.deny`, only the entries setup added), so a changed value stays and is reported as
 * kept; recorded values of keys that setup no longer writes (`permissions.deny` entries, the
 * per-model `autoCompactWindow`) go the same way, so earlier versions' additions can be taken back.
 * The compaction defaults ({@link COMPACT_WINDOW}, {@link COMPACT_PERCENT}) are ordinary recorded
 * keys: a value the user changed stays. A key that setup has no record of adding, such as one that
 * was there before setup or was added by an earlier version, stays and is reported with a hint. A
 * parent object left empty is dropped. The file is rewritten only when something was removed (and
 * not on a dry run), a missing file is not created, and the record of the file, the git answer
 * included, is cleared after a real run. Returns the report lines: the file, one line per key and a
 * summary. Fails with SetupFailure when the file or the record cannot be read as JSON or written.
 */
export const undoUserSettings = Effect.fn("undoUserSettings")(function* (options: {
  readonly env: Env
  readonly file: string
  readonly dryRun: boolean
}) {
  const { file, env } = options
  let result = yield* readJsonObject(file)
  const recorded = yield* readRecorded(env, file)
  const plan: ReadonlyArray<Recorded> = [
    ...recorded,
    ...userSettingsDefaults(DEFAULT_CACHE_TTL, { gitInstructions: "apply" })
      .filter(({ path }) => !recorded.some((item) => item.path.join(".") === path.join(".")))
      .map(({ path }) => ({ path, value: undefined })),
  ]
  const removals: Array<Removal> = []
  for (const { path, value } of plan) {
    if (value === undefined) {
      const existing = valueAt(result, path)
      removals.push(
        existing === undefined
          ? { path: path.join("."), status: "absent", value: undefined, wanted: undefined }
          : { path: path.join("."), status: "unrecorded", value: existing, wanted: undefined },
      )
      continue
    }
    const [next, removal] = take(result, path, 0, value)
    result = next
    removals.push(removal)
  }
  const removed = removals.filter((removal) => removal.status === "removed").length
  if (!options.dryRun) {
    if (removed > 0) yield* writeJsonObject(file, result)
    yield* clearRecorded(env, file)
  }
  const summary =
    removed === 0
      ? "no changes"
      : options.dryRun
        ? `dry run: would remove ${removed}, nothing written`
        : `removed ${removed}`
  return [file, ...removals.map(describeRemoval), summary] as ReadonlyArray<string>
})

/**
 * The key paths the settings file `file` lacks, without writing anything; with `cloud`, the
 * marketplace and plugin entries are those of the release `channel` (see
 * {@link userSettingsDefaults}), none for `latest`, and with `shared` (the project's shared
 * settings) the compaction keys do not count, which wait for an answer. `includeGitInstructions` is
 * no required key: Claude Code's git instructions stay in force unless the user answers `apply`.
 * Neither is the count of the context left, which only informs: naming it would ask everyone who
 * updates to run setup again. A root `effortLevel` that differs from setup's, or a model entry
 * without one (`/effort auto`), is the user's choice and never counts. Fails with SetupFailure when
 * the file cannot be read as a JSON object.
 */
export const missingSettingKeys = Effect.fn("missingSettingKeys")(function* (
  file: string,
  cloud = false,
  shared = false,
  channel?: string,
) {
  const existing = yield* readJsonObject(file)
  return applyDefaults(
    existing,
    withoutChosenEffort(
      existing,
      userSettingsDefaults(DEFAULT_CACHE_TTL, {}, cloud, shared, channel),
    ),
  )
    .entries.filter((entry) => entry.status === "added")
    .map((entry) => entry.path)
    .filter((path) => path !== `env.${CONTEXT_LEFT_VARIABLE}`)
})

/**
 * The root's efforts and the subagents' cache lifetime in the settings file `file` that an earlier
 * setup wrote and whose default has changed since, each as `<key> is still <value>, now <default>`.
 * A value the user set or changed is theirs and never listed. Fails with SetupFailure when the file
 * or the record cannot be read.
 */
export const outdatedSettings = Effect.fn("outdatedSettings")(function* (env: Env, file: string) {
  const settings = yield* readJsonObject(file)
  const record = yield* readRecorded(env, file)
  return [{ path: CACHE_TTL_PATH, value: DEFAULT_CACHE_TTL }, ...ROOT_EFFORT_DEFAULTS].flatMap(
    (entry) => {
      const current = valueAt(settings, entry.path)
      return writtenBySetup(entry, settings, record) && !Equal.equals(current, entry.value)
        ? [`${entry.path.join(".")} is still ${show(current)}, now ${show(entry.value)}`]
        : []
    },
  )
})

/** The tokens a settings value names: a non-negative integer, or a string of digits; else undefined. */
const tokens = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : typeof value === "string" && /^\d+$/.test(value.trim())
      ? Number(value.trim())
      : undefined

/**
 * The one line that says HolyAgent's compaction window is defeated, or undefined while it holds. It
 * reads the user settings file `file` and names every override that makes the effective window
 * larger than {@link COMPACT_WINDOW}: an `autoCompactWindow` above it in a `modelSettings` entry
 * (which `/autocompact <tokens>` writes and which beats the top-level key for that model),
 * `autoCompactEnabled: false`, or a `CLAUDE_CODE_AUTO_COMPACT_WINDOW` above it in the settings
 * `env` (which outranks both). The line suggests `/autocompact auto all`, which sets every 1M model
 * back to auto (near 400k), says when the environment variable also has to go, and offers
 * `--compaction keep` to keep the window ({@link compactionKept} then silences the SessionStart
 * line). Fails with SetupFailure when the file cannot be read as a JSON object.
 */
export const compactionOverride = Effect.fn("compactionOverride")(function* (file: string) {
  const settings = yield* readJsonObject(file)
  const models = valueAt(settings, ["modelSettings"])
  const perModel = isJsonObject(models)
    ? Object.entries(models).flatMap(([model, entry]) => {
        const window = isJsonObject(entry) ? tokens(entry["autoCompactWindow"]) : undefined
        return window !== undefined && window > COMPACT_WINDOW
          ? [`modelSettings.${model}.autoCompactWindow ${window}`]
          : []
      })
    : []
  const environment = tokens(valueAt(settings, ["env", COMPACT_WINDOW_VARIABLE]))
  const reasons = [
    ...perModel,
    ...(settings["autoCompactEnabled"] === false ? ["autoCompactEnabled false"] : []),
    ...(environment !== undefined && environment > COMPACT_WINDOW
      ? [`env.${COMPACT_WINDOW_VARIABLE} ${environment}`]
      : []),
  ]
  if (reasons.length === 0) return undefined
  const outranks =
    environment !== undefined && environment > COMPACT_WINDOW
      ? ` and remove env.${COMPACT_WINDOW_VARIABLE}, which outranks it`
      : ""
  return `compaction: HolyAgent's ${COMPACT_WINDOW}-token window is overridden (${reasons.join("; ")}); type /autocompact auto all to restore it${outranks}, or answer setup with --compaction keep to keep it and stop the SessionStart notice`
})

/**
 * The line a SessionStart hook adds in a claude.ai cloud session that has no compaction window set:
 * the session compacts at the model's default window, which a hook cannot change once the session
 * runs (Claude Code reads the window at start), so only the environment's setup script, which runs
 * before it starts, fixes it. One line, so it joins a notice as it is.
 */
export const CLOUD_WINDOW_NOTE = `holyagent: no compaction window is set, so this cloud session compacts at the model's default window, not HolyAgent's ${COMPACT_WINDOW} tokens. Tell the user once: running holyagent setup in the claude.ai environment's setup script fixes it from the next new session.`

/** Whether the settings object sets a compaction window: top level, per model or in `env`. */
const namesWindow = (settings: JsonObject): boolean => {
  const models = valueAt(settings, ["modelSettings"])
  return (
    tokens(settings["autoCompactWindow"]) !== undefined ||
    tokens(valueAt(settings, ["env", COMPACT_WINDOW_VARIABLE])) !== undefined ||
    (isJsonObject(models) &&
      Object.values(models).some(
        (entry) => isJsonObject(entry) && tokens(entry["autoCompactWindow"]) !== undefined,
      ))
  )
}

/**
 * Whether nothing sets a compaction window, so a session compacts at the model's default window: no
 * `CLAUDE_CODE_AUTO_COMPACT_WINDOW` in the process environment `env`, and no top-level or per-model
 * `autoCompactWindow` and no `CLAUDE_CODE_AUTO_COMPACT_WINDOW` in the `env` of the user settings
 * `file` or of any of the `others` (the project and local settings of the session's folder). An
 * `other` that cannot be read as a JSON object adds nothing, as for the keys; fails with
 * SetupFailure when `file` cannot, since setup cannot repair it.
 */
export const compactionWindowDefaulted = Effect.fn("compactionWindowDefaulted")(function* (
  env: Env,
  file: string,
  others: ReadonlyArray<string> = [],
) {
  if (
    tokens(env[COMPACT_WINDOW_VARIABLE]) !== undefined ||
    namesWindow(yield* readJsonObject(file))
  )
    return false
  const named = yield* Effect.all(
    others.map((other) =>
      readJsonObject(other).pipe(
        Effect.map(namesWindow),
        Effect.orElseSucceed(() => false),
      ),
    ),
  )
  return !named.some(Boolean)
})
