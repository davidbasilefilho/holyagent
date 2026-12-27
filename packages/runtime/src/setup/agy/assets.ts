import { launchedAgent } from "@holyagent/core/domain/host.ts"
import {
  type AgentKind,
  agentPurpose,
  BASE_AGENTS,
  type BaseAgent,
  type Tier,
} from "@holyagent/core/domain/route.ts"
import { AGY_PLUGIN } from "@holyagent/core/setup/agy-folders.ts"

import { version } from "../../../../../package.json" with { type: "json" }
import { codexSkillFiles } from "../codex/assets.ts"
import { AGY_ROOT_TEXT, agySpecialistInstructions } from "./instructions.ts"
import setupSkill from "./setup-skill.md" with { type: "text" }
import ownSkills from "./skills.generated.json" with { type: "json" }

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
 * The tools of each kind. No tool here drives a browser, so a visual agent and an inspector capture
 * a render with a command. An inspector has the shell on `agy`, unlike on Claude Code and Pi,
 * because `run_command` is also how a specialist gets its brief.
 */
const KIND_TOOLS: Readonly<Record<AgentKind, ReadonlyArray<string>>> = {
  reader: READER,
  writer: WRITER,
  visual: WRITER,
  inspector: READER,
}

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

const specialist = (base: BaseAgent): AgyAsset =>
  agent(
    launchedAgent("agy", base.name),
    `${agentPurpose(base)}${base.tier === "heavy" ? " Runs on the root's own model." : ""} The brief names the role.`,
    "specialist",
    TIER_MODEL[base.tier],
    KIND_TOOLS[base.kind],
    agySpecialistInstructions(base.name),
  )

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
 * The tools the gate looks at: the ones that launch an agent or ask the user, and the one through
 * which `agy` calls a tool of T3 Code by name. No other call waits for the hook.
 */
const LAUNCH_AND_ASK =
  "invoke_subagent|define_subagent|run_workflow|ask_question|.*_(delegate_task|create_threads|t3_thread_launch|tool_call)"

/**
 * The files of the HolyAgent plugin for the Antigravity CLI, by their path below its folder: the
 * manifest, the hooks, the root agent, the ten base agents and the skills. The root keeps the model
 * the user picked and is not launched by another agent, and no specialist can be the main one.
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
        PreToolUse: [
          {
            matcher: LAUNCH_AND_ASK,
            hooks: [{ type: "command", command: "holyagent-cli hook agy-tool-gate" }],
          },
        ],
        Stop: [{ type: "command", command: "holyagent-cli hook agy-stop" }],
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
  ...BASE_AGENTS.map(specialist),
  ...skills(),
  { path: "skills/setup/SKILL.md", content: setupSkill },
]
