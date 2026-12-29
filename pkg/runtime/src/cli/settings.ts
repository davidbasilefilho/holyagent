import { join } from "node:path"

import { loadSettings } from "@holyagent/core/config/settings-lazy.ts"
import type * as SettingsCore from "@holyagent/core/config/settings.ts"
import type {
  Integration,
  SettingKey,
  SettingRow,
  SettingScope,
  SettingsView,
  SettingSource,
  SettingType,
} from "@holyagent/core/config/settings.ts"
import { mainScript } from "@holyagent/core/platform/index.ts"
import {
  INTEGRATION_LABELS,
  integrationEnabled,
  integrationSwitch,
  switchOf,
} from "@holyagent/core/setup/integration.ts"
import type { Report } from "@holyagent/core/setup/report.ts"
import { Effect } from "effect"

import type { Tone } from "../setup/tui/theme.ts"
import type { TerminalOutputLine } from "../setup/tui/types.ts"
import { HARNESSES, harnessOf, telemetryFolder } from "../telemetry/folder.ts"
import { clearMarker, markerSet, OFF_FILE } from "../telemetry/marker.ts"
import { printable, userApproval } from "./approval.ts"
import { booleanFlag, choiceFlag, stringFlag } from "./args.ts"
import { Usage } from "./errors.ts"
import { type Call, type Command, Presented, Verbatim } from "./types.ts"

type Core = typeof SettingsCore

/**
 * The rule an agent follows for every settings change, carried as text only: the help and the
 * result of a change repeat it, and the command itself changes whatever it is told to. No code
 * blocks an agent.
 */
export const SETTINGS_PERMISSION =
  "A coding agent must have the user's permission before it changes a setting."

// What the agent CLI asks of an agent before `set` or `unset`: the user's words, quoted back.
const SETTINGS_ANSWER =
  "`set` and `unset` are refused without --user-answer <the user's words>: ask the user first, then pass their answer. The result shows it."

const ANSWER_NOTE =
  "the agent CLI refuses it without --user-answer, the user's own words approving this change, asked for at the time and quoted as given; the public CLI a person runs needs none, and neither does --dry-run, which writes nothing"

const SET_USAGE =
  "settings set <key> <value> [--scope user|project] [--dry-run] --user-answer <the user's words>"
const UNSET_USAGE = "settings unset <key> [--scope user|project] --user-answer <the user's words>"

const program = (call: Pick<Call, "surface">) =>
  call.surface === "agent" ? "holyagent-cli" : "holyagent"

// The user's words that approve a change are shown in its result (`userApproval`). A dry run writes
// nothing, so it needs none, and the agent can preview before it asks.
const approval = (call: Call, usage: string) =>
  userApproval(call, usage, !booleanFlag(call.args, "dry-run"))

const INTEGRATION_HINT = "Choose claude, pi, codex or agy."

// The integration the values are resolved for: the `--integration` flag, else the host the process
// runs for (`HOLYAGENT_HOST`); neither shows the shared values and lists each override.
const integrationOf = (call: Call) =>
  Effect.gen(function* () {
    const { integrationOf: byName, INTEGRATIONS } = yield* loadSettings()
    const given = stringFlag(call.args, "integration")
    if (given === undefined) return byName(call.env.HOLYAGENT_HOST)
    const found = byName(given)
    if (found === undefined)
      return yield* new Usage({
        message: `Unknown integration ${given}`,
        hint: `${INTEGRATION_HINT} (${INTEGRATIONS.join(", ")}).`,
      })
    return found
  })

/**
 * The folder whose `off` marker (an older `telemetry off`, or one made when the config could not be
 * written) stops recording for an integration: the integration named, else the host's.
 */
const markerFolder = (call: Call, integration: Integration | undefined) =>
  telemetryFolder(
    // agy has no telemetry of its own, so its view shows what the host's marker says.
    integration === undefined || integration === "agy" ? harnessOf(call.env) : integration,
    call.env,
    mainScript(),
  )

// The marker stops recording whatever `telemetry.enable` says, so the shared setting reads false
// while it is there, with the marker's path as its source.
const withMarker = (
  call: Call,
  result: SettingsView,
  integration: Integration | undefined,
): SettingsView => {
  const folder = markerFolder(call, integration)
  if (!markerSet(folder)) return result
  return {
    ...result,
    rows: result.rows.map((row) =>
      row.key.path === "telemetry.enable"
        ? { ...row, value: false, source: { layer: "user", via: join(folder, OFF_FILE) } }
        : row,
    ),
  }
}

/** Removes the marker of every integration a `telemetry.enable` key turned on. */
const clearMarkers = (call: Call, key: SettingKey) => {
  const [first] = key.segments
  const own = HARNESSES.find((harness) => harness === first)
  const named = own === undefined ? HARNESSES : [own]
  return Effect.forEach(named, (harness) =>
    clearMarker(telemetryFolder(harness, call.env, mainScript())),
  )
}

const view = (call: Call) =>
  Effect.gen(function* () {
    const settings = yield* loadSettings()
    const integration = yield* integrationOf(call)
    const found = yield* settings.settingsView({ env: call.env, root: call.root }, integration)
    return { settings, result: withMarker(call, found, integration), integration }
  })

const typeText = (type: SettingType): string => {
  switch (type.kind) {
    case "enum":
      return [...type.values, ...(type.orFalse === true ? ["false"] : [])].join(" | ")
    case "number":
      return `${type.integer ? "integer" : "number"}${type.min === undefined ? "" : ` ${type.min} to ${type.max}`}`
    case "list":
      return type.values === undefined ? "list of text" : `list of ${type.values.join(" | ")}`
    default:
      return type.kind
  }
}

const sourceText = ({ layer, via }: SettingSource): string =>
  via === undefined ? layer : `${layer}, from ${via}`

const compact = (text: string, width: number) =>
  text.length > width ? `${text.slice(0, width - 1)}…` : text

// The value as a person reads it in a table.
const shown = (row: Pick<SettingRow, "key" | "value">): string => {
  const { value, key } = row
  if (value === undefined) return key.overrides === undefined ? "(unset)" : "(inherits)"
  if (typeof value === "string") return value === "" ? '""' : value
  if (Array.isArray(value) && value.every((item) => typeof item === "string"))
    return value.join(", ")
  return typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : compact(JSON.stringify(value), 40)
}

// The value as a record carries it: a scalar as itself, null for unset, structured data as is.
const carried = (value: unknown): unknown => (value === undefined ? null : value)

const overridesText = (row: SettingRow): string | undefined => {
  const entries = Object.entries(row.overrides)
  return entries.length === 0
    ? undefined
    : entries.map(([name, value]) => `${name}=${shown({ key: row.key, value })}`).join(", ")
}

/** The rows a listing shows, by menu or dotted prefix, and the groups it collapses to one line. */
const select = (rows: ReadonlyArray<SettingRow>, prefix: string | undefined, settings: Core) => {
  const inside = (row: SettingRow) =>
    prefix === undefined ||
    row.key.group === prefix ||
    row.key.path === prefix ||
    row.key.path.startsWith(`${prefix}.`)
  const chosen = rows.filter(inside)
  const collapsed = settings.COLLAPSED_PREFIXES.filter(
    (collapse) =>
      prefix === undefined || !(prefix === collapse || prefix.startsWith(`${collapse}.`)),
  )
  const folded = (row: SettingRow) =>
    collapsed.some((collapse) => row.key.path.startsWith(`${collapse}.`))
  return {
    chosen,
    shownRows: chosen.filter((row) => !folded(row)),
    folds: collapsed.flatMap((collapse) => {
      const keys = chosen.filter((row) => row.key.path.startsWith(`${collapse}.`)).length
      return keys === 0 ? [] : [{ prefix: collapse, keys }]
    }),
  }
}

type Line = TerminalOutputLine
const line = (text: string, tone: Tone): Line => ({ text: printable(text), tone })
const blank = line("", "argument")

const present = (lines: ReadonlyArray<Line>) => new Presented(lines)

const listLines = (
  call: Call,
  settings: Core,
  result: SettingsView,
  integration: Integration | undefined,
  prefix: string | undefined,
): ReadonlyArray<Line> => {
  const { shownRows, folds, chosen } = select(result.rows, prefix, settings)
  const keyWidth = Math.max(0, ...shownRows.map(({ key }) => key.path.length))
  const valueWidth = Math.min(32, Math.max(0, ...shownRows.map((row) => shown(row).length)))
  const out: Array<Line> = [
    line(
      integration === undefined
        ? "HolyAgent settings (shared values; --integration <name> resolves them for one integration)"
        : `HolyAgent settings for ${integration}`,
      "heading",
    ),
    line(`  user file:    ${result.userPath}`, "hint"),
    line(`  project file: ${result.projectPath ?? "none"}`, "hint"),
  ]
  for (const group of settings.SETTING_GROUPS) {
    const rows = shownRows.filter((row) => row.key.group === group.name)
    const folded = folds.filter(({ prefix: folding }) => folding.split(".")[0] === group.name)
    if (rows.length === 0 && folded.length === 0) continue
    out.push(blank, line(`${group.name}: ${group.title}`, "heading"))
    for (const row of rows)
      out.push(
        line(
          `  ${row.key.path.padEnd(keyWidth)}  ${compact(shown(row), valueWidth).padEnd(valueWidth)}  ${sourceText(row.source)}`,
          row.source.layer === "default" ? "argument" : "option",
        ),
        line(`      ${row.key.description}`, "hint"),
      )
    for (const fold of folded)
      out.push(
        line(
          `  ${fold.prefix}.*  ${fold.keys} settings: ${program(call)} settings list ${fold.prefix}`,
          "hint",
        ),
      )
  }
  out.push(
    blank,
    line(
      `${chosen.length} settings. Change one: ${program(call)} settings set <key> <value>`,
      "hint",
    ),
  )
  return out
}

const listRecord = (
  settings: Core,
  result: SettingsView,
  integration: Integration | undefined,
  prefix: string | undefined,
  call: Call,
) => {
  const { shownRows, folds } = select(result.rows, prefix, settings)
  const order = (row: SettingRow) =>
    settings.SETTING_GROUPS.findIndex(({ name }) => name === row.key.group)
  return {
    ...(integration === undefined ? {} : { integration }),
    files: {
      user: result.userPath,
      project: result.projectPath ?? "none",
    },
    settings: shownRows
      .toSorted((a, b) => order(a) - order(b))
      .map((row) => ({
        group: row.key.group,
        key: row.key.path,
        value: carried(row.value),
        source: sourceText(row.source),
        description: row.key.description,
      })),
    ...(folds.length === 0
      ? {}
      : {
          collapsed: folds.map(({ prefix: folding, keys }) => ({
            prefix: folding,
            keys,
            list: `${program(call)} settings list ${folding}`,
          })),
        }),
  }
}

const groupsText = (settings: Core) =>
  settings.SETTING_GROUPS.flatMap(({ name, title }) => {
    const keys = settings.SETTINGS.filter((key) => key.group === name).length
    return keys === 0 ? [] : [{ name, title, keys }]
  })

const USAGES: ReadonlyArray<readonly [string, string]> = [
  ["settings", "show the groups of settings"],
  ["settings list|ls [group|prefix]", "list settings with their value and source"],
  ["settings get <key>", "show one setting's effective value and where it comes from"],
  ["settings set <key> <value> [--scope user|project] [--dry-run]", "change a setting"],
  [
    "settings unset <key> [--scope user|project]",
    "remove a setting, so the next layer or the default applies",
  ],
  ["settings help", "explain the commands and list every key"],
]

const usageLines = (call: Pick<Call, "surface">): ReadonlyArray<string> => {
  const width = Math.max(...USAGES.map(([text]) => text.length))
  return USAGES.map(([text, what]) => `${program(call)} ${text.padEnd(width)}  ${what}`)
}

const ruleLines = (call: Pick<Call, "surface">): ReadonlyArray<string> => [
  "Where a value is read from: the project's .holyagent/config.json wins over the user file (HOLYAGENT_HOME or ~/.holyagent/config.json), and the default fills the rest.",
  "`set` and `unset` write the user file; --project writes the project's. It is refused where the value would be ignored: a setting only the user file decides (telemetry, auto-review) and a setting the user file switched off for good (pi.features.computerUse, pi.features.web=false, pi.t3.deviceAccess, pi.enable).",
  "An integration may override a shared setting in its own section (claude.telemetry.enable, pi.telemetry.enable, codex.telemetry.enable). The override wins for that integration, which is the one named by --integration or by the host the command runs under.",
  "A value is checked against the config schema before the file is written, and the file is replaced atomically.",
  ...(call.surface === "agent" ? [SETTINGS_PERMISSION, SETTINGS_ANSWER] : []),
]

const helpLines = (call: Call, settings: Core): ReadonlyArray<Line> => {
  const name = program(call)
  const keyWidth = Math.max(...settings.SETTINGS.map(({ path }) => path.length))
  const folded = settings.COLLAPSED_PREFIXES
  const out: Array<Line> = [
    line(`${name} settings: read and change HolyAgent's settings`, "heading"),
    blank,
    line("Usage:", "heading"),
    ...usageLines(call).map((text) => line(`  ${text}`, "option")),
    blank,
    ...ruleLines(call).map((text) => line(text, "hint")),
    blank,
    line("Groups:", "heading"),
    ...groupsText(settings).map(({ name: group, title, keys }) =>
      line(
        `  ${group.padEnd(10)} ${String(keys).padStart(3)} ${keys === 1 ? "setting " : "settings"}  ${title}`,
        "argument",
      ),
    ),
  ]
  for (const group of settings.SETTING_GROUPS) {
    const keys = settings.SETTINGS.filter(
      (key) => key.group === group.name && !folded.some((fold) => key.path.startsWith(`${fold}.`)),
    )
    if (keys.length === 0) continue
    out.push(blank, line(`${group.name}:`, "heading"))
    for (const key of keys)
      out.push(
        line(`  ${key.path.padEnd(keyWidth)}  ${typeText(key.type)}`, "option"),
        line(`      ${key.description}`, "hint"),
      )
    for (const fold of folded)
      if (fold.startsWith(`${group.name}.`) || fold === group.name)
        out.push(
          line(
            `  ${fold}.<route>.provider|model|thinking  see ${name} settings list ${fold}`,
            "hint",
          ),
        )
  }
  return out
}

/** What `settings help` gives an agent. */
export const helpRecord = (call: Pick<Call, "surface">, settings: Core) => ({
  usage: USAGES.map(([text]) => `${program(call)} ${text}`),
  rules: ruleLines(call),
  groups: groupsText(settings),
  settings: settings.SETTINGS.filter(
    ({ path }) => !settings.COLLAPSED_PREFIXES.some((fold) => path.startsWith(`${fold}.`)),
  ).map((key) => ({
    key: key.path,
    type: typeText(key.type),
    description: key.description,
  })),
  collapsed: settings.COLLAPSED_PREFIXES.map((prefix) => ({
    prefix,
    keys: settings.settingsUnder(prefix).length,
    list: `${program(call)} settings list ${prefix}`,
  })),
})

/** What `settings` alone gives an agent. */
export const menuRecord = (call: Pick<Call, "surface">, settings: Core) => ({
  groups: groupsText(settings),
  commands: USAGES.map(([text]) => `${program(call)} ${text}`),
  ...(call.surface === "agent" ? { note: SETTINGS_PERMISSION } : {}),
})

const detailLines = (
  call: Call,
  row: SettingRow,
  result: SettingsView,
  integration: Integration | undefined,
): ReadonlyArray<Line> => {
  const { key } = row
  const overrides = overridesText(row)
  return [
    line(`${key.path} = ${shown(row)}`, "heading"),
    line(`  source:      ${sourceText(row.source)}`, "argument"),
    ...(integration === undefined ? [] : [line(`  integration: ${integration}`, "argument")]),
    line(`  type:        ${typeText(key.type)}`, "argument"),
    line(`  default:     ${shown({ key, value: row.default })}`, "argument"),
    ...(key.overrides === undefined
      ? []
      : [line(`  overrides:   ${key.overrides} for this integration`, "argument")]),
    ...(overrides === undefined ? [] : [line(`  overridden:  ${overrides}`, "argument")]),
    ...(key.userOnly
      ? [line("  scope:       only the user file decides this setting", "argument")]
      : []),
    line(`  ${key.description}`, "hint"),
    line(`  user file:    ${result.userPath}`, "hint"),
    line(`  project file: ${result.projectPath ?? "none"}`, "hint"),
    line(`  change it: ${program(call)} settings set ${key.path} <value>`, "hint"),
  ]
}

const detailRecord = (
  row: SettingRow,
  result: SettingsView,
  integration: Integration | undefined,
) => {
  const { key } = row
  const overrides = overridesText(row)
  return {
    key: key.path,
    value: carried(row.value),
    source: sourceText(row.source),
    ...(integration === undefined ? {} : { integration }),
    type: typeText(key.type),
    default: carried(row.default),
    description: key.description,
    ...(key.overrides === undefined ? {} : { overrides: key.overrides }),
    ...(overrides === undefined ? {} : { overridden: overrides }),
    ...(key.userOnly ? { userOnly: true } : {}),
    files: { user: result.userPath, project: result.projectPath ?? "none" },
  }
}

const scopeOf = Effect.fn(function* (call: Call, usage: string) {
  const { SettingScope: scope } = yield* loadSettings()
  return yield* choiceFlag(scope, "scope", stringFlag(call.args, "scope") ?? "user", usage)
})

// Setup is loaded when an integration is switched, not before: the agent CLI avoids loading it.
const setupCommands = () => Effect.promise(() => import("./setup.ts"))

/**
 * Takes an integration's switch out of the user file, so its default (on) applies; an explicit
 * setup of an integration that is off does this before it runs. Fails like `settings unset`.
 */
export const clearSwitch = (call: Pick<Call, "env" | "root">, integration: Integration) =>
  Effect.gen(function* () {
    const settings = yield* loadSettings()
    const key = yield* settings.requireSetting(integrationSwitch(integration))
    return yield* settings.unsetSetting({ env: call.env, root: call.root }, "user", key)
  })

/**
 * Writes an integration's switch off in the user file, as `settings set <integration>.enable false`
 * does before it takes anything back; the setup chooser's off row does the same. Returns the line
 * that says so. Fails like `settings set`.
 */
export const writeSwitchOff = (call: Pick<Call, "env" | "root">, integration: Integration) =>
  Effect.gen(function* () {
    const settings = yield* loadSettings()
    const key = yield* settings.requireSetting(integrationSwitch(integration))
    const change = yield* settings.setSetting(
      { env: call.env, root: call.root },
      "user",
      key,
      false,
    )
    return `+ ${key.path} = false (user file: ${change.file})`
  })

// What a change to an integration's switch did, as one text for both surfaces: the line of the
// change, then the lines of what turning it off took back or turning it on installed. A step that
// failed is a `!` line and exits 1; the switch stays as written, so the same command can run again.
const switchResult = (call: Call, head: string, report: Report, answer: string | undefined) =>
  new Verbatim(
    `${[
      head,
      ...(answer === undefined ? [] : [`  user answer: ${printable(answer)}`]),
      ...report.lines,
      ...(call.surface === "agent" ? [SETTINGS_PERMISSION] : []),
    ].join("\n")}\n`,
    "",
    report.ok ? 0 : 1,
  )

// `settings set <integration>.enable <value>`: writes the switch and then does what it means, in
// the same command. Off takes back what that integration's setup recorded (a dry run only says what
// it would take back and writes nothing, the switch included); on runs its setup unattended. A
// project file's `pi.enable` changes what that project checks, so it takes nothing back.
const setSwitch = (
  call: Call,
  key: SettingKey,
  integration: Integration,
  on: boolean,
  answer: string | undefined,
) =>
  Effect.gen(function* () {
    const settings = yield* loadSettings()
    const scope = yield* scopeOf(call, SET_USAGE)
    const dryRun = booleanFlag(call.args, "dry-run")
    const label = INTEGRATION_LABELS[integration]
    const { turnOffReport, turnOnReport } = yield* setupCommands()
    if (dryRun) {
      if (on || scope !== "user")
        return yield* new Usage({
          message: "--dry-run previews turning an integration off in the user file",
          hint: `Usage: ${program(call)} settings set ${key.path} false --dry-run`,
        })
      const { result } = yield* view(call)
      return switchResult(
        call,
        `~ dry run: would set ${key.path} = false in the user file (${result.userPath}); nothing was written`,
        yield* turnOffReport(call, integration, true),
        answer,
      )
    }
    const was = yield* integrationEnabled(call.env, integration, { scope: "user" })
    const change = yield* settings.setSetting({ env: call.env, root: call.root }, scope, key, on)
    const head = `+ ${key.path} = ${on} (${scope} file: ${change.file})`
    if (scope === "project")
      return switchResult(
        call,
        head,
        {
          ok: true,
          lines: [
            `~ ${label} stays installed: a project switch only decides what this project checks; \`${program(call)} settings set ${key.path} ${on ? "false" : "true"}\` without --scope project is the user's own`,
          ],
        },
        answer,
      )
    // Off runs even when the file already held it, so a command that failed halfway can be run again.
    if (!on) return switchResult(call, head, yield* turnOffReport(call, integration, false), answer)
    return switchResult(
      call,
      head,
      was ? { ok: true, lines: [] } : yield* turnOnReport(call, integration),
      answer,
    )
  })

// An integration's switch removed from the user file turns the integration on, as `set ... on` does.
const unsetSwitch = (
  call: Call,
  key: SettingKey,
  integration: Integration,
  answer: string | undefined,
) =>
  Effect.gen(function* () {
    const settings = yield* loadSettings()
    const { turnOnReport } = yield* setupCommands()
    const scope = yield* scopeOf(call, UNSET_USAGE)
    const was = yield* integrationEnabled(call.env, integration, { scope: "user" })
    const change = yield* settings.unsetSetting({ env: call.env, root: call.root }, scope, key)
    const head = `- ${key.path} removed from the ${scope} file (${change.file})`
    return switchResult(
      call,
      head,
      scope === "user" && !was ? yield* turnOnReport(call, integration) : { ok: true, lines: [] },
      answer,
    )
  })

// What a change did: the value that now applies, with a note when it is not the one that was set.
const changeResult = (
  call: Call,
  verb: "set" | "unset",
  key: SettingKey,
  scope: SettingScope,
  file: string,
  written: unknown,
  changed: boolean,
  answer: string | undefined,
) =>
  Effect.gen(function* () {
    const { result, integration } = yield* view(call)
    const row = result.rows.find((entry) => entry.key.path === key.path)
    const notes = [
      ...(changed
        ? []
        : [
            verb === "set"
              ? "The file already held this value."
              : "The file did not hold this setting.",
          ]),
      ...(row !== undefined &&
      verb === "set" &&
      JSON.stringify(row.value) !== JSON.stringify(written)
        ? [
            `The value that applies is ${shown(row)} (${sourceText(row.source)}), not ${shown({ key, value: written })}.`,
          ]
        : []),
      ...(call.surface === "agent" ? [SETTINGS_PERMISSION] : []),
    ]
    const effective = row === undefined ? undefined : shown(row)
    if (call.surface === "public")
      return present([
        line(
          verb === "set"
            ? `+ ${key.path} = ${shown({ key, value: written })} (${scope} file: ${file})`
            : `- ${key.path} removed from the ${scope} file (${file})`,
          "success",
        ),
        ...(answer === undefined ? [] : [line(`  user answer: ${answer}`, "argument")]),
        ...(effective === undefined || row === undefined
          ? []
          : [
              line(
                row.value === undefined
                  ? `  now: ${effective}`
                  : `  now: ${effective} (${sourceText(row.source)})`,
                "argument",
              ),
            ]),
        ...notes.map((note) => line(`  note: ${note}`, "hint")),
      ])
    return {
      ok: true,
      key: key.path,
      action: verb,
      scope,
      file,
      changed,
      ...(answer === undefined ? {} : { userAnswer: answer }),
      ...(verb === "set" ? { value: carried(written) } : {}),
      effective: row === undefined ? null : carried(row.value),
      ...(integration === undefined ? {} : { integration }),
      ...(row === undefined ? {} : { source: sourceText(row.source) }),
      ...(notes.length === 0 ? {} : { notes }),
    }
  })

// The public CLI's own switches for plain output; `publicOutput` reads them from the arguments, so
// the commands only accept them.
const PLAIN = { "no-tui": "boolean", "non-interactive": "boolean" } as const

const KEY_USAGE = "settings get <key> [--integration <name>]"

/** The `settings` commands: set, unset, get, list (ls), help and the bare menu. */
export const SETTINGS_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["settings", "set"],
    usage: SET_USAGE,
    summary: "Change a setting in the user's config file, or in the project's with --scope project",
    output:
      "the key, the value written, the file, the user's answer, and the value that now applies with its source (TOON on the agent CLI)",
    notes: [
      ANSWER_NOTE,
      "the value is checked against the config schema first and the file is replaced atomically; nothing is written when it is refused",
      "lists take comma-separated words (vcs.allowWords=a,b) or a JSON array, structured settings take JSON",
      "refused with a hint where the value would be ignored: the project file for a setting only the user decides (telemetry, auto-review), and turning on in the project a setting the user file switched off for good",
      "claude.enable, pi.enable, codex.enable and agy.enable switch an integration (true by default). false, in the same command, takes back what that integration's setup wrote and recorded, only while the value is unchanged; a value the user changed, or setup never recorded, stays with a `~` line, and what other integrations share (the CLI, ctx7, the state branch, telemetry) stays. Doctor, setup's check and the session-start notice then skip the integration. true runs its setup again. --dry-run (false only, user file) says what would be taken back and writes nothing",
      SETTINGS_PERMISSION,
    ],
    renamedFlags: { project: "--scope project" },
    flags: { scope: "string", "dry-run": "boolean", "user-answer": "string", ...PLAIN },
    state: "peek",
    positionals: 2,
    run: (call) =>
      Effect.gen(function* () {
        const answer = yield* approval(call, SET_USAGE)
        const settings = yield* loadSettings()
        const key = yield* settings.requireSetting(call.args.positionals[0] ?? "")
        const value = yield* settings.parseSettingValue(key, call.args.positionals[1] ?? "")
        const integration = switchOf(key.path)
        if (integration !== undefined && typeof value === "boolean")
          return yield* setSwitch(call, key, integration, value, answer)
        if (booleanFlag(call.args, "dry-run"))
          return yield* new Usage({
            message: `--dry-run applies to turning an integration off, not to ${key.path}`,
            hint: `Usage: ${program(call)} settings set <claude|pi|codex|agy>.enable false --dry-run`,
          })
        const scope = yield* scopeOf(call, SET_USAGE)
        const change = yield* settings.setSetting(
          { env: call.env, root: call.root },
          scope,
          key,
          value,
        )
        // Turning recording on also drops the marker of an older `telemetry off`, which would keep
        // it off. Only a user-file write of `true` does: the project cannot decide telemetry.
        if (
          key.segments.at(-2) === "telemetry" &&
          key.segments.at(-1) === "enable" &&
          value === true
        )
          yield* clearMarkers(call, key)
        return yield* changeResult(
          call,
          "set",
          key,
          scope,
          change.file,
          value,
          change.changed,
          answer,
        )
      }),
  },
  {
    path: ["settings", "unset"],
    usage: UNSET_USAGE,
    summary:
      "Remove a setting from the user's config file, or the project's with --scope project, so the next layer or the default applies",
    output: "the key, the file, the user's answer, and the value that now applies with its source",
    notes: [
      ANSWER_NOTE,
      "sections that the removal leaves empty are removed with it",
      "an unknown key is refused; a key the file does not hold changes nothing",
      SETTINGS_PERMISSION,
    ],
    renamedFlags: { project: "--scope project" },
    flags: { scope: "string", "user-answer": "string", ...PLAIN },
    state: "peek",
    positionals: 1,
    run: (call) =>
      Effect.gen(function* () {
        const answer = yield* approval(call, UNSET_USAGE)
        const settings = yield* loadSettings()
        const key = yield* settings.requireSetting(call.args.positionals[0] ?? "")
        const integration = switchOf(key.path)
        if (integration !== undefined) return yield* unsetSwitch(call, key, integration, answer)
        const scope = yield* scopeOf(call, UNSET_USAGE)
        const change = yield* settings.unsetSetting({ env: call.env, root: call.root }, scope, key)
        return yield* changeResult(
          call,
          "unset",
          key,
          scope,
          change.file,
          undefined,
          change.changed,
          answer,
        )
      }),
  },
  {
    path: ["settings", "get"],
    usage: KEY_USAGE,
    summary: "Show one setting's effective value, where it comes from, its type and its default",
    output:
      "key, value, source (default, user or project; an integration override names its key), type, default, description",
    notes: [
      "the integration is the one named by --integration, else the host the command runs under; without one the shared value is shown, with the integrations' overrides listed",
    ],
    flags: { integration: "string", ...PLAIN },
    state: "peek",
    positionals: 1,
    run: (call) =>
      Effect.gen(function* () {
        const { settings, result, integration } = yield* view(call)
        const key = yield* settings.requireSetting(call.args.positionals[0] ?? "")
        const row = result.rows.find((entry) => entry.key.path === key.path)
        if (row === undefined)
          return yield* new Usage({
            message: `Unknown setting ${key.path}`,
            hint: "Run `settings list`.",
          })
        return call.surface === "public"
          ? present(detailLines(call, row, result, integration))
          : detailRecord(row, result, integration)
      }),
  },
  ...(["list", "ls"] as const).map((word): Command => ({
    path: ["settings", word],
    usage: `settings ${word} [group|prefix] [--integration <name>]`,
    summary:
      word === "list"
        ? "List the settings by group with their effective value, source and a one-line description"
        : "List the settings (alias of `settings list`)",
    output:
      "one entry per setting: group, key, value, source, description; the files read; groups of many alike settings (pi.routes) collapse to one entry",
    notes: [
      "a group is telemetry, claude, pi, codex, agy, vcs or routing; a dotted prefix such as pi.routes or pi.features lists just those keys",
      "the integration is the one named by --integration, else the host the command runs under; without one the shared values are shown",
    ],
    flags: { integration: "string", ...PLAIN },
    state: "peek",
    positionals: 1,
    optional: true,
    run: (call) =>
      Effect.gen(function* () {
        const { settings, result, integration } = yield* view(call)
        const prefix = call.args.positionals[0]
        if (prefix !== undefined && select(result.rows, prefix, settings).chosen.length === 0)
          return yield* new Usage({
            message: `No settings in ${prefix}`,
            hint: `Groups: ${settings.SETTING_GROUPS.map(({ name: group }) => group).join(", ")}. Run \`${program(call)} settings help\`.`,
          })
        return call.surface === "public"
          ? present(listLines(call, settings, result, integration, prefix))
          : listRecord(settings, result, integration, prefix, call)
      }),
  })),
  {
    path: ["settings", "help"],
    usage: "settings help",
    summary: "Explain the settings commands and list every group and key",
    notes: [
      "`settings help` takes no argument; `settings get <key>` shows one setting's details",
      SETTINGS_PERMISSION,
    ],
    flags: { ...PLAIN },
    stateless: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const settings = yield* loadSettings()
        return call.surface === "public"
          ? present(helpLines(call, settings))
          : helpRecord(call, settings)
      }),
  },
  {
    path: ["settings"],
    usage: "settings [list|ls|get|set|unset|help]",
    summary:
      "Show the groups of HolyAgent's settings; `settings list|ls`, `get`, `set`, `unset` and `help` read and change them",
    output: "the groups of settings with their key counts and the commands",
    notes: [
      ...USAGES.map(([text, what]) => `${text}: ${what}`),
      "keys are dotted paths into .holyagent/config.json; integrations (claude, pi, codex) may override shared settings such as telemetry.enable",
      SETTINGS_PERMISSION,
    ],
    flags: { ...PLAIN },
    stateless: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const settings = yield* loadSettings()
        const groups = groupsText(settings)
        return call.surface === "public"
          ? present([
              line("HolyAgent settings", "heading"),
              ...groups.map(({ name, title, keys }) =>
                line(
                  `  ${name.padEnd(10)} ${String(keys).padStart(3)} ${keys === 1 ? "setting " : "settings"}  ${title}`,
                  "argument",
                ),
              ),
              blank,
              ...usageLines(call).map((text) => line(`  ${text}`, "option")),
            ])
          : menuRecord(call, settings)
      }),
  },
]
