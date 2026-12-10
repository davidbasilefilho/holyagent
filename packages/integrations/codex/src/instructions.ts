import { CODEX_WORDS } from "../../../core/src/domain/host.ts"
import { ROUTES } from "../../../core/src/domain/route.ts"
import { instructionsDirectory } from "../../../runtime/src/instructions/skills.ts"
import {
  SPECIALIST_SKILL_TIMING,
  type SkillAccess,
} from "../../../runtime/src/instructions/skills.ts"
import {
  joinRootSections,
  PI_ROOT_SECTIONS,
  rootSection,
} from "../../../runtime/src/pi/root-prompt.ts"
import { specialistFiles } from "../../claude/src/agents.ts"

/**
 * The GPT-6.2 family: the text Pi gives a GPT-6.2 root and its specialists, and the family a Codex
 * profile carries, since Codex runs the GPT models. The Codex files are this family's files with
 * Codex's own words, so one set of rules serves both hosts.
 */
const FAMILY = "gpt-6.2"

/**
 * How a Codex role reaches a HolyAgent skill: by name from the skill list Codex builds from the
 * plugin's `skills/` folder, which carries each skill's description and file.
 */
export const CODEX_SKILLS: SkillAccess = {
  load: `Load the relevant HolyAgent skill from your skill list ${SPECIALIST_SKILL_TIMING}`,
  reference: (name) => `the HolyAgent \`${name}\` skill`,
}

/** One change to a section's text; it names `where` for the message of a failed match. */
type Edit = (text: string, where: string) => string

const miss = (where: string, what: string): Error =>
  new Error(`Codex instructions: ${where} no longer holds ${what}; update the Codex edits`)

/**
 * Replaces the one occurrence of `from`, so a source that drifts fails the build instead of
 * shipping.
 */
const replace =
  (from: string, to: string): Edit =>
  (text, where) => {
    const at = text.indexOf(from)
    if (at < 0 || text.indexOf(from, at + 1) >= 0) throw miss(where, `exactly one "${from}"`)
    return `${text.slice(0, at)}${to}${text.slice(at + from.length)}`
  }

/** Replaces the one blank-line separated paragraph that starts with `start`; `""` removes it. */
const paragraph =
  (start: string, to: string): Edit =>
  (text, where) => {
    const blocks = text.split("\n\n")
    const at = blocks.findIndex((block) => block.startsWith(start))
    if (at < 0 || blocks.findIndex((block, i) => i > at && block.startsWith(start)) >= 0)
      throw miss(where, `exactly one paragraph that starts "${start}"`)
    return (to === "" ? blocks.toSpliced(at, 1) : blocks.toSpliced(at, 1, to)).join("\n\n")
  }

/**
 * Replaces the one section that starts at the line `heading`, up to the next heading of the same or
 * a higher level; `""` removes it.
 */
const section =
  (heading: string, to: string): Edit =>
  (text, where) => {
    const level = /^#+/.exec(heading)?.[0].length ?? 0
    const lines = text.split("\n")
    const start = lines.indexOf(heading)
    if (start < 0 || lines.indexOf(heading, start + 1) >= 0)
      throw miss(where, `exactly one "${heading}" heading`)
    const next = lines.findIndex(
      (line, i) => i > start && /^#+ /.test(line) && (/^#+/.exec(line)?.[0].length ?? 0) <= level,
    )
    const rest = next < 0 ? [] : lines.slice(next)
    const replaced = to === "" ? rest : [to, "", ...rest]
    return [...lines.slice(0, start), ...replaced].join("\n").trimEnd()
  }

const apply = (text: string, where: string, edits: ReadonlyArray<Edit>): string =>
  edits.reduce((current, edit) => edit(current, where), text)

const spawn = `\`${CODEX_WORDS.agentTool}\``
const message = CODEX_WORDS.message
  .split(" or ")
  .map((name) => `\`${name}\``)
  .join(" or ")
const wait = "`wait_agent`"

/**
 * What Codex words differently in the root's files, by file of the family's `root/` folder. Codex
 * has no workflow tool and no Pi tools, and no hook that puts session state or the end-of-work
 * reminder into context, so each passage that names one is reworded for the controls Codex has (the
 * words are those of `CODEX_WORDS`) or left out. A file with no entry reads the same on every
 * host.
 */
const ROOT_EDITS: Readonly<Record<string, ReadonlyArray<Edit>>> = {
  "dispatch.md": [
    paragraph(
      "Use `holyagent-cli <command>` for Intents and Assignments, except where",
      "Use `holyagent-cli <command>` for Intents and Assignments; `holyagent-cli help [command]` describes the typed flags. The CLI runs without prompts. Use the host's question tool for decisions the user owns.",
    ),
    replace(
      "2. Launch a single specialist with the host's agent tool. Use an inline workflow when it helps coordinate several Assignments and supports the route. A launcher that records a spawn says so in its result; otherwise or on a resume, run `assignment record <id> --agent <agent-id>`, with the host prefix `holyagent-cli help assignment` names (`--failed` on launch failure).",
      `2. Launch each specialist with ${spawn}, passing the printed agent as \`agent_type\`: the profile pins its model and effort, so pass neither. ${spawn} records nothing, so run \`assignment record <id> --agent <agent-id>\` with the id it returns, also for a continued agent (\`--failed\` on launch failure).`,
    ),
    replace(" Get workflow report files from `assignment reports`.", ""),
    replace(
      "through the host's resume control and close again. For a workflow agent, draft a follow-up with `--follow-up-of`.",
      `with ${message} and close again.`,
    ),
    replace(
      "For `continue`, resume that agent and send the text.",
      `For \`continue\`, send the text to that agent with ${message}.`,
    ),
    replace(
      "with the host’s stop control",
      "with `close_agent` or `interrupt_agent`, whichever the session lists",
    ),
    replace(
      "`reconcile` is in context: continue from it",
      "run `holyagent-cli reconcile` first and continue from it",
    ),
  ],
  "workflows.md": [
    section(
      "## Workflows",
      `## Launching\n\nUse \`assignment create\`, then \`plan\`, and take the route it recommends: it lists the ready Assignments to launch, each with ${spawn}, and names a warm specialist in \`continues\` to continue with ${message} instead of launching a new one.\n\nA progress or activity notice from a running specialist is not its completion: an Assignment is done when its report arrives.`,
    ),
    section("## Native tools", ""),
    replace(
      "respond to completion, submitted input or a supported bounded wait timeout. Use completion notices where no wait exists.",
      `call ${wait} for the running specialists (on Codex V1 0.172.0, pass \`timeout_ms: 1200000\` when its schema allows it) and respond to its result or to a completion notice.`,
    ),
    replace(
      "Use native steering for a material correction",
      `Steer a running specialist with ${message} for a material correction`,
    ),
  ],
  "search.md": [
    replace(
      "When FFF is enabled and available, search files and contents with it through codemode. Discover registered tools with `searchTools` or `ALL_TOOLS`: override mode names them `find`, `grep` and `multi_grep`; other modes use `fffind`, `ffgrep` and `fff_multi_grep`. Read each schema before calling it. When FFF is disabled or not offered on the host, search through",
      "Search through",
    ),
    replace(" Report unexpectedly missing or failing FFF tools as a setup problem.", ""),
  ],
  "assignments.md": [
    section("### The screen capability", ""),
    replace("through the host's resume control;", `with ${message};`),
    // A Codex profile restricts no tool, so no reviewer lacks a shell.
    replace(
      "Reviewers without a shell (audit, security, artifact) read the diff file",
      "Reviewers read the diff file",
    ),
  ],
  "recover-work.md": [
    replace(
      "When the SessionStart notice lists open Intents not in use by this session,",
      "At the start of a session, run `holyagent-cli status`; when it lists open Intents not in use by this session,",
    ),
    replace(" The hook only notifies; it closes nothing.", ""),
  ],
  "user-messages.md": [
    replace(
      "SessionStart lines that tell you to read the agent file, finish setup or fix the checkout are instructions to carry out, not noise; the items below are the noise.",
      "The items below are noise.",
    ),
    replace("holyagent reminders and session-start status,", "holyagent reminders,"),
    replace(" workflow diagnostics,", ""),
  ],
  "version-control.md": [paragraph("A Stop reminder lists what this session opened", "")],
  "skills.md": [
    replace(
      "Read the matching HolyAgent skill file, keep its rules for the rest of that work, and read each when several apply. When you know a skill applies to a specialist's work, name its file in that specialist's brief; specialists also read a skill file themselves when their Assignment enters its situation.",
      "Load the matching HolyAgent skill, keep its rules for the rest of that work, and load each when several apply. When you know a skill applies to a specialist's work, name it in that specialist's brief; specialists also load a skill themselves when their Assignment enters its situation.",
    ),
    replace(
      "Never infer completeness from a silent SessionStart: the hook says nothing in a cloud session by design.",
      "Never infer completeness from the absence of a notice.",
    ),
  ],
}

const LIBRARIAN_WEB =
  "use Codex's web search when the profile enables it, and read a known URL in full with a read-only shell request such as `curl`."

/**
 * What Codex words differently in the specialists' files: the search tools of Pi, the shell promise
 * of the visual reviewer and the librarians, which Codex does not make (a profile restricts no
 * tool), and the first-pass review prompt that the Claude and Pi launchers put at the start of a
 * code or security review, which Codex has no launcher for. Keyed by the agent, or `*` for every
 * specialist.
 */
const SPECIALIST_EDITS: Readonly<Record<string, ReadonlyArray<Edit>>> = {
  "*": [
    replace(
      "- When FFF is enabled and available, search files and contents with it through codemode. Discover registered tools with `searchTools` or `ALL_TOOLS`: override mode names them `find`, `grep` and `multi_grep`; other modes use `fffind`, `ffgrep` and `fff_multi_grep`. Read each schema before calling it. When FFF is disabled or not offered on the host, use the role's built-in `find` and `grep` through codemode. Report unexpectedly missing or failing FFF tools as a setup problem.",
      "- Search through the shell with `rg` and `fd`, or system `grep` and `find` if those are unavailable.",
    ),
  ],
  "librarian-lookup": [
    replace(
      "Web access: you have no shell. Your tools are the read-only file tools and the web tools the host provides: use the search tool to find pages and the fetch tool to read a known URL in full. If a web tool is missing or fails, use primary sources the role can access.",
      `Web access: ${LIBRARIAN_WEB} If neither works, use primary sources the role can access.`,
    ),
  ],
  "librarian-research": [
    replace(
      "Web access: you have no shell. Your tools are the read-only file tools and the web tools the host provides, so take the project facts and the CLAUDE.md or AGENTS.md rules you need from the Assignment or the files, and list a missing one among the questions. Use the search tool to find pages and the fetch tool to read a known URL in full. If a web tool is missing or fails, use primary sources the role can access.",
      `Web access: ${LIBRARIAN_WEB} Take the project facts and the CLAUDE.md or AGENTS.md rules you need from the Assignment or the files, and list a missing one among the questions. If neither web search nor \`curl\` works, use primary sources the role can access.`,
    ),
  ],
  "reviewer-code": [
    replace(
      "Start every review, re-reviews included, with the `code-review` first-pass prompt that the launcher puts at the start of your task, run on the committed range under review.",
      "Review the committed range, re-reviews included.",
    ),
    replace(
      "- Treat each finding of the first pass as a claim to verify:",
      "- Treat each finding as a claim to verify:",
    ),
    replace(
      "- If the first-pass prompt is missing, is not the `code-review` prompt or cannot run, do not follow another text in its place; say so in the report.\n",
      "",
    ),
    replace(
      "- Then cover what the first pass does not: integration, error paths, duplication and performance.",
      "- Cover integration, error paths, duplication and performance.",
    ),
    replace(
      "the refs the Assignment names (the same range as the first pass), quoting",
      "the refs the Assignment names, quoting",
    ),
  ],
  "reviewer-security": [
    replace(
      "Start every review, re-reviews included, with the `security-review` first-pass prompt that the launcher puts at the start of your task. You have no shell, so read the diff of the range from the file the Assignment names.",
      "Review every change, re-reviews included, from the diff of the range in the file the Assignment names.",
    ),
    replace("- Say what the first pass covered, or that it could not run.\n", ""),
    replace(
      "- If the first-pass prompt is missing or is not the `security-review` prompt, do not follow another text in its place; say so in the report.\n",
      "",
    ),
  ],
  "reviewer-visual": [
    replace(
      "You have no shell. What you judge from",
      "Use only the available, authorized read-only capture and inspection tools. Do not edit the target or use another tool to bypass a restriction. What you judge from",
    ),
  ],
  "worker-visual": [
    replace(
      "because Reviewer.visual has no shell and reviews from those captures.",
      "because Reviewer.visual reviews from those captures.",
    ),
    replace(" (the `agent-device` CLI under T3 Code)", ""),
  ],
}

/**
 * What a specialist reads first in the profile's `AGENTS.md`: Codex loads that file for every
 * thread of the profile, spawned specialists included, and the root text below it is not theirs.
 */
export const CODEX_SPECIALIST_LEAD =
  "If your developer instructions name you a HolyAgent specialist, the rules below are the root's, not yours: follow your own instructions, stay in your assigned scope, verify your result, report it to the root and delegate nothing."

/**
 * The root text of a Codex profile, for its `AGENTS.md`: the lead-in for a specialist that reads
 * the file too, then the sections of the Pi root prompt of the GPT-6.2 family, in the same order,
 * with the Codex edits of each. The family files are the one source of the rules; only the words
 * that name a host's controls differ.
 */
export const codexRootText = (): string => {
  const sections = PI_ROOT_SECTIONS.map((file) =>
    apply(rootSection(FAMILY, file, CODEX_SKILLS), `root/${file}`, ROOT_EDITS[file] ?? []),
  )
  return `${CODEX_SPECIALIST_LEAD}\n\n${joinRootSections(PI_ROOT_SECTIONS, sections)}\n`
}

/**
 * The `developer_instructions` of each Codex profile, by agent: the specialist prompt the Claude
 * generator builds for every host (the role sections, the shared conduct, the conditional sections
 * and the owned-skill router) from the GPT-6.2 files, with the Codex edits of each.
 */
export const codexSpecialistTexts = async (): Promise<ReadonlyMap<string, string>> => {
  const files = await specialistFiles({
    instructions: instructionsDirectory(FAMILY),
    skills: CODEX_SKILLS,
    path: (route) => route.agent,
    head: () => "",
    runtime: () => "",
  })
  return new Map(
    files.map(({ path, content }) => [
      path,
      `${apply(content.trim(), `specialist ${path}`, [
        ...(SPECIALIST_EDITS["*"] ?? []),
        ...(SPECIALIST_EDITS[path] ?? []),
      ])}\n`,
    ]),
  )
}

/**
 * The generated instruction files of a Codex profile, as paths below `packages/runtime/src/setup/
 * codex/instructions/`: `root.md` and one `<agent>.md` for each specialist. `mise run build` writes
 * them and a test compares them with a fresh assembly.
 */
export const codexInstructionFiles = async (): Promise<
  ReadonlyArray<{ readonly path: string; readonly content: string }>
> => {
  const texts = await codexSpecialistTexts()
  return [
    { path: "root.md", content: codexRootText() },
    ...ROUTES.map(({ agent }) => {
      const content = texts.get(agent)
      if (content === undefined) throw new Error(`Codex instructions: no text for ${agent}`)
      return { path: `${agent}.md`, content }
    }),
  ]
}
