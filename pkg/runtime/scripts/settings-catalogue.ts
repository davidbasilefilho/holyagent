import { join } from "node:path"

import { lockedOffValue } from "@holyagent/core/config/load.ts"
import { ConfigFile, defaultConfig } from "@holyagent/core/config/schema.ts"
import * as settings from "@holyagent/core/config/settings.ts"
import { SYNC_INTERVALS } from "@holyagent/core/config/sync-interval.ts"
import * as claude from "@holyagent/core/setup/settings.ts"
import { PI_KEYS } from "@holyagent/core/setup/t3-settings.ts"
import { Effect } from "effect"

import { helpRecord, menuRecord } from "../src/cli/settings.ts"

// The Blood program knows the settings from the config schema of the TypeScript, which it cannot
// read while it builds, so its copy of what it needs of them is written here.

type Ast = typeof ConfigFile.ast

/** What a value has to be past its type, by the name `Rule` in pkg/setup has for it. */
const RULES: Readonly<Record<string, string>> = {
  releaseChannel: "channel",
  "telemetry.machineName": "machineName",
  "telemetry.syncInterval": "interval",
  "t3.plans": "prices",
  "council.members": "members",
  "pi.providers": "filled",
}
const isRouteModel = (path: string) => /^pi\.routes\..+\.model$/.test(path)

const astAt = (segments: ReadonlyArray<string>): Ast => {
  let ast: Ast = ConfigFile.ast
  for (const segment of segments) {
    const next =
      ast._tag === "Objects"
        ? ast.propertySignatures.find(({ name }) => name === segment)?.type
        : undefined
    if (next === undefined) throw new Error(`${segments.join(".")}: no key of the schema`)
    ast = next
  }
  return ast
}

/** Whether the schema asks more of a value than its {@link settings.SettingType} says. */
const asksMore = ({ segments, type }: settings.SettingKey): boolean => {
  const ast = astAt(segments)
  const said = type.kind === "number" ? Number(type.integer) + Number(type.min !== undefined) : 0
  return (
    type.kind === "json" ||
    (ast.checks ?? []).length > said ||
    (ast._tag === "Arrays" && ast.elements.length > 0)
  )
}

const ruleOf = (key: settings.SettingKey): string | undefined => {
  const rule = isRouteModel(key.path) ? "model" : RULES[key.path]
  // A rule that only one of the two languages has would let one write what the other refuses.
  if (asksMore(key) !== (rule !== undefined))
    throw new Error(`${key.path}: give its rule a name here and a check in pkg/setup/rule.blood`)
  return rule
}

const isFinalOff = ({ path, segments }: settings.SettingKey): boolean => {
  const locked = lockedOffValue(segments)
  if (locked !== undefined && locked.off !== false) throw new Error(`${path}: off is not false`)
  return locked !== undefined
}

const defaults = Effect.runSync(defaultConfig)
const defaultAt = (segments: ReadonlyArray<string>) =>
  segments.reduce<unknown>(
    (value, segment) =>
      typeof value === "object" && value !== null
        ? (value as Readonly<Record<string, unknown>>)[segment]
        : undefined,
    defaults,
  )

const rows = settings.SETTINGS.map((key) =>
  JSON.stringify({
    path: key.path,
    group: key.group,
    type: key.type,
    rule: ruleOf(key),
    default: defaultAt(key.segments),
    overrides: key.overrides,
    userOnly: key.userOnly,
    finalOff: isFinalOff(key),
    description: key.description,
  }),
)

const agent = { surface: "agent" } as const
const list = (values: ReadonlyArray<string | number>) =>
  `[${values.map((value) => JSON.stringify(value)).join(", ")}]`
const constant = (doc: string, name: string, type: string, value: string) =>
  `/// ${doc}\npriv const ${name}: ${type} = ${value}\n`
const text = (doc: string, name: string, value: string) => {
  if (value.includes('"##')) throw new Error(`${name}: ends the string in Blood`)
  return constant(doc, name, "str", `r##"${value}"##`)
}
const words = (values: ReadonlyArray<string>) => `[str; ${values.length}]`

const groups = settings.SETTING_GROUPS.map(({ name }) => name)
await Bun.write(
  join(import.meta.dir, "../../setup/catalogue.blood"),
  `/// The settings. \`mise run build\` writes this file from the schema in pkg/core/src/config and the help in
/// pkg/runtime/src/cli/settings.ts, so change those.
namespace setup

${[
  constant("The menus, in the order they are listed.", "GROUPS", words(groups), list(groups)),
  constant(
    "The integrations, which may have a value of their own for a shared setting.",
    "INTEGRATIONS",
    words(settings.INTEGRATIONS),
    list(settings.INTEGRATIONS),
  ),
  constant(
    "The settings that a listing of everything shows as one line for all below each of these.",
    "COLLAPSED",
    words(settings.COLLAPSED_PREFIXES),
    list(settings.COLLAPSED_PREFIXES),
  ),
  constant(
    "The minutes between two syncs that every scheduler repeats evenly.",
    "INTERVALS",
    `[u64; ${SYNC_INTERVALS.length}]`,
    list(SYNC_INTERVALS),
  ),
  text(
    "What `settings` alone gives an agent.",
    "MENU",
    JSON.stringify(menuRecord(agent, settings)),
  ),
  text("What `settings help` gives an agent.", "HELP", JSON.stringify(helpRecord(agent, settings))),
  text("The settings, as `Setting` reads them.", "SETTINGS", `[\n${rows.join(",\n")}\n]`),
].join("\n")}`,
)

const keyOf = ({ path }: { readonly path: ReadonlyArray<string> }) => path.join(".")
const always = claude.userSettingsDefaults(claude.DEFAULT_CACHE_TTL)
/** The keys that `choices` add to the settings of the person, or to those a project shares. */
const addedBy = (choices: claude.ClaudeChoices, shared = false) => {
  const without = new Set(
    claude.userSettingsDefaults(claude.DEFAULT_CACHE_TTL, {}, false, shared).map(keyOf),
  )
  return claude
    .userSettingsDefaults(claude.DEFAULT_CACHE_TTL, choices, false, shared)
    .map(keyOf)
    .filter((key) => !without.has(key))
}
const everywhere = new Set(
  claude.userSettingsDefaults(claude.DEFAULT_CACHE_TTL, {}, false, true).map(keyOf),
)
const compaction = addedBy({ compaction: "apply" }, true)
const git = addedBy({ gitInstructions: "apply" })
const history = addedBy({ historyDays: claude.HISTORY_DAYS })
/** When setup writes a key, by the name `When` in pkg/setup/claude.blood has for it. */
const whenOf = (key: string) => {
  if (git.includes(key)) return "git"
  if (history.includes(key)) return "history"
  if (key === claude.CACHE_TTL_PATH.join(".")) return "lifetime"
  if (compaction.includes(key)) return "compaction"
  return everywhere.has(key) ? "always" : "personal"
}
const keys = claude
  .userSettingsDefaults(claude.DEFAULT_CACHE_TTL, {
    gitInstructions: "apply",
    historyDays: claude.HISTORY_DAYS,
  })
  .map((entry) =>
    JSON.stringify({
      path: entry.path,
      value: entry.value,
      forced: entry.overwrite === true,
      renewed: claude.CLOUD_PLUGIN_PATHS.has(keyOf(entry)) || entry.path === claude.CACHE_TTL_PATH,
      when: whenOf(keyOf(entry)),
    }),
  )
if (keys.length !== always.length + git.length + history.length)
  throw new Error("userSettingsDefaults: an answer adds a key that Blood does not know of")

await Bun.write(
  join(import.meta.dir, "../../setup/claude_catalogue.blood"),
  `/// What setup writes into the settings of Claude Code. \`mise run build\` writes this file from
/// pkg/core/src/setup/settings.ts, so change that.
namespace setup

${[
  text("The keys, as `ClaudeKey` reads them.", "CLAUDE_KEYS", `[\n${keys.join(",\n")}\n]`),
  constant(
    "The plugin as Claude Code names it.",
    "PLUGIN",
    "str",
    JSON.stringify(claude.PLUGIN_ID),
  ),
  constant(
    "How long Claude Code may keep what it reads for a specialist.",
    "LIFETIMES",
    words(claude.CACHE_TTLS),
    list(claude.CACHE_TTLS),
  ),
  constant(
    "The one that setup writes unasked.",
    "LIFETIME",
    "str",
    JSON.stringify(claude.DEFAULT_CACHE_TTL),
  ),
  constant(
    "The tokens at which Claude Code sums a session up.",
    "WINDOW",
    "u64",
    String(claude.COMPACT_WINDOW),
  ),
  constant(
    "The variable that counts over every setting of that window.",
    "WINDOW_VARIABLE",
    "str",
    JSON.stringify(claude.COMPACT_WINDOW_VARIABLE),
  ),
  constant(
    "Where older versions wrote a window for one model, which this one takes back.",
    "RETIRED_PATH",
    words(claude.RETIRED_WINDOW.path),
    list(claude.RETIRED_WINDOW.path),
  ),
  constant(
    "The window they wrote there.",
    "RETIRED_WINDOW",
    "u64",
    String(claude.RETIRED_WINDOW.value),
  ),
  constant(
    "The settings of T3 Code that belong to the setup of Pi.",
    "PI_KEYS",
    words(PI_KEYS),
    list(PI_KEYS),
  ),
].join("\n")}`,
)
