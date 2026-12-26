import { AGY_HEAVY_SUFFIX } from "@holyagent/core/domain/launch.ts"
import { type Route, ROUTES, type Tier } from "@holyagent/core/domain/route.ts"

import { version } from "../../../../../package.json" with { type: "json" }
import { codexSkillFiles } from "../codex/assets.ts"
import { AGY_ROOT_TEXT, agySpecialistInstructions } from "./instructions.ts"
import setupSkill from "./setup-skill.md" with { type: "text" }
import ownSkills from "./skills.generated.json" with { type: "json" }

/** The plugin's name, which is also the name of its folder and of its root agent. */
export const AGY_PLUGIN = "holyagent"

/** One UTF-8 file of the plugin, by its path below the plugin's folder. */
export interface AgyAsset {
  readonly path: string
  readonly content: string
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`

// An agent with no list gets six tools, so each names its own. `agy` 1.6.4 refuses
// to start an agent whose list holds a name its registry lacks, and `swarm`, which its own default
// agent has, is one.
const READER = ["read_file", "run_command", "manage_task", "search_web", "send_message"]
const WRITER = [...READER, "write_file", "edit_file"]
const ROOT = [
  ...WRITER,
  "update_steps",
  "ask_question",
  "invoke_subagent",
  "manage_subagents",
  "define_subagent",
  "schedule",
  "run_workflow",
]

/**
 * The model of each tier. The maintainer chose Neon for the root and heavy work and Helium for the
 * rest, but an agent file takes only `inherit`, `flash` or `pro`, and Google's server decides what
 * the last two run. On a signed-in account in December 2026 (`agy` 1.6.4) `flash` was Hydrogen at
 * high and `pro` Helium at xhigh, so `pro` is the name that reaches Helium, and `inherit` the one
 * that keeps heavy work on the root's Neon. `agy` ignores the `Model` of a launch when the file is
 * a custom agent's, so the file is the one place to choose.
 */
const TIER_MODEL = {
  light: "pro",
  default: "pro",
  heavy: "inherit",
} as const satisfies Readonly<Record<Tier, string>>

const agent = (
  name: string,
  description: string,
  kind: "root" | "specialist",
  model: "inherit" | (typeof TIER_MODEL)[Tier],
  tools: ReadonlyArray<string>,
  body: string,
): AgyAsset => ({
  path: `agents/${name}.md`,
  content: [
    "---",
    `name: ${name}`,
    `description: ${JSON.stringify(description)}`,
    `mainAgent: ${kind === "root"}`,
    `subagent: ${kind === "specialist"}`,
    `model: ${model}`,
    "tools:",
    ...tools.map((tool) => `  - ${tool}`),
    "---",
    "",
    `${body.trim()}\n`,
  ].join("\n"),
})

const specialist = (route: Route, tier: Tier, suffix = ""): AgyAsset =>
  agent(
    `${AGY_PLUGIN}-${route.agent}${suffix}`,
    `HolyAgent ${route.agent} specialist${suffix === "" ? "" : " on the root's model, for open-ended work"}. Launch it with the brief that holyagent-cli assignment dispatch prints.`,
    "specialist",
    TIER_MODEL[tier],
    route.mutability === "ScopedWrite" ? WRITER : READER,
    agySpecialistInstructions(route.agent),
  )

/** The files of a role: its own agent and, unless that is heavy already, its heavy copy. */
const specialists = (route: Route): ReadonlyArray<AgyAsset> => [
  specialist(route, route.tier),
  ...(route.tier === "heavy" ? [] : [specialist(route, "heavy", AGY_HEAVY_SUFFIX)]),
]

/**
 * How much of a skill's body `agy` loads: `agy plugin validate` says the rest is left out, and the
 * design skills are longer.
 */
export const AGY_SKILL_BYTES = 24_000

const REST = "references/continued.md"

/**
 * A skill file as `agy` can load it whole: one that is too long keeps the sections that fit and
 * names a second file, read next, that holds the rest. It is cut before a `##` heading, so no
 * section is split; a skill that has none early enough fails the build of the plugin.
 */
export const fitSkill = (file: AgyAsset): ReadonlyArray<AgyAsset> => {
  if (!file.path.endsWith("/SKILL.md") || Buffer.byteLength(file.content) <= AGY_SKILL_BYTES)
    return [file]
  const next = `\n## The rest of this skill\n\nThis file is cut to what a skill may load. Read \`${REST}\`, beside this file, before you act on the skill: its sections are as binding as these.\n`
  const cut = [...file.content.matchAll(/\n(?=## )/g)]
    .map(({ index }) => index)
    .findLast(
      (at) =>
        Buffer.byteLength(file.content.slice(0, at)) + Buffer.byteLength(next) < AGY_SKILL_BYTES,
    )
  if (cut === undefined) throw new Error(`${file.path}: no section ends early enough to cut it`)
  return [
    { path: file.path, content: `${file.content.slice(0, cut)}${next}` },
    { path: file.path.replace(/SKILL\.md$/, REST), content: file.content.slice(cut + 1) },
  ]
}

const skills = (): ReadonlyArray<AgyAsset> => {
  const own = new Map(ownSkills.map(({ path, content }) => [path, content]))
  return codexSkillFiles.flatMap(({ path, content }) =>
    fitSkill({ path, content: own.get(path) ?? content }),
  )
}

/**
 * The files of the HolyAgent plugin for the Antigravity CLI, by their path below its folder: the
 * manifest, the session-start hook, the root agent, the agents of each specialist and the skills.
 * The root keeps the model the user picked and is not launched by another agent, and no specialist
 * can be the main one.
 */
export const agyPluginFiles = (assetVersion = version): ReadonlyArray<AgyAsset> => [
  {
    path: "plugin.json",
    content: json({
      $schema: "https://antigravity.google/schemas/v1/plugin.json",
      name: AGY_PLUGIN,
      version: assetVersion,
      description: "Scope, ownership and evidence for Antigravity work.",
    }),
  },
  {
    path: "hooks.json",
    content: json({
      [AGY_PLUGIN]: {
        SessionStart: [{ type: "command", command: "holyagent-cli hook agy-session-start" }],
      },
    }),
  },
  agent(
    AGY_PLUGIN,
    "HolyAgent root: owns the request, dispatches the specialists and verifies their work.",
    "root",
    "inherit",
    ROOT,
    AGY_ROOT_TEXT,
  ),
  ...ROUTES.flatMap(specialists),
  ...skills(),
  { path: "skills/setup/SKILL.md", content: setupSkill },
]
