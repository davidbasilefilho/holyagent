import { expect, test } from "bun:test"
import { join } from "node:path"

import { Effect } from "effect"

import { FAMILIES } from "../src/instructions/families.ts"
import { skillFiles, standaloneSkillFiles } from "../src/instructions/skills.ts"
import { PI_ROOT_PROMPTS } from "../src/pi/root-prompt.ts"
import { CODEX_ROOT_TEXT, codexSkillFiles } from "../src/setup/codex/assets.ts"
import { codexStartupFiles } from "../src/setup/codex/startup.ts"
import { readFamily } from "./family-files.ts"

const claude = join(import.meta.dir, "../../integrations/claude/dist/holyagent/agents/holyagent.md")

/**
 * The root-internal skills each root loads on demand: the orchestration, version-control and asking
 * detail moved out of the root text into them, so a rule "reaches" a root when its root text or one
 * of these skills, as that harness receives them, carries it.
 */
const ROOT_SKILLS = ["asking-questions", "orchestration", "version-control"] as const

const claudeSkills = async (): Promise<string> =>
  (
    await Promise.all(
      ROOT_SKILLS.map((name) =>
        Bun.file(
          join(import.meta.dir, `../../integrations/claude/dist/holyagent/skills/${name}/SKILL.md`),
        ).text(),
      ),
    )
  ).join("\n")

const piSkills = async (family: string): Promise<string> =>
  (
    await Promise.all(
      ROOT_SKILLS.map((name) =>
        Bun.file(
          join(import.meta.dir, `../../integrations/pi/dist/skills/${family}/${name}/SKILL.md`),
        ).text(),
      ),
    )
  ).join("\n")

const codexSkills = ROOT_SKILLS.map(
  (name) => codexSkillFiles.find(({ path }) => path === `skills/${name}/SKILL.md`)?.content ?? "",
).join("\n")

/** Each harness's root text, Codex last, joined with the root-internal skills it receives. */
const rootsWithSkills = async (): Promise<ReadonlyArray<readonly [string, string]>> => [
  ["Claude", `${await Bun.file(claude).text()}\n${await claudeSkills()}`],
  ...(await Promise.all(
    Object.entries(PI_ROOT_PROMPTS).map(
      async ([family, prompt]) => [family, `${prompt}\n${await piSkills(family)}`] as const,
    ),
  )),
  ["Codex", `${CODEX_ROOT_TEXT}\n${codexSkills}`],
]

test("each root receives one recovery rule without giving it additional authority", async () => {
  const prompts = [
    await Bun.file(claude).text(),
    ...Object.values(PI_ROOT_PROMPTS),
    CODEX_ROOT_TEXT,
  ]
  for (const text of prompts) {
    expect(text.match(/^## Recover existing work$/gm)).toHaveLength(1)
    expect(text).toMatch(/accessible prior|existing, accessible|accessible past/i)
    expect(text).toContain("authorized destination")
    expect(text).toContain("Keep access, approval and sandbox boundaries")
  }
})

test("effective root guidance keeps independent work moving while rejecting overlapping authority", async () => {
  const prompts = [await Bun.file(claude).text(), ...Object.values(PI_ROOT_PROMPTS)]
  for (const [, text] of await rootsWithSkills())
    expect(text).toContain("Serialize only for a real dependency")
  for (const text of [...prompts, CODEX_ROOT_TEXT]) {
    expect(text).toContain("stop that dispatch")
    // A family words it its own way: authorized work goes on while the missing role is reported.
    expect(text).toMatch(
      /Proceed with authorized direct or independent work|go on with other authorized work/,
    )
    expect(text).not.toContain("no polling, steering")
    expect(text).toContain("Recheck head, approvals, checks and protections before merging")
  }
  for (const text of prompts)
    expect(text).toContain("Use native steering for a material correction or handoff")
  // Codex words the steering with the tools it has.
  expect(CODEX_ROOT_TEXT).toContain(
    "Steer a running specialist with `send_input` or `followup_task` for a material correction or handoff",
  )
})

test("every root ends a wake that brings nothing new with a short status and follows a merge only where it produces something", async () => {
  const prompts = [
    await Bun.file(claude).text(),
    ...Object.values(PI_ROOT_PROMPTS),
    CODEX_ROOT_TEXT,
  ]
  for (const text of prompts) {
    expect(text).toContain("A wake that changes nothing you would do")
    expect(text).toContain("a one-line status at most and no reread of state, PR or records")
    expect(text).toContain("each reread costs the whole context")
    // How to read CI is the babysit skill's; the root's wake rule does not restate it.
    expect(text).not.toContain("Read CI's checks once")
    expect(text).toContain("A merge ends its PR's follow-up unless it should produce something")
    expect(text).not.toContain("An authorized merge does not finish expected post-merge")
    expect(text).not.toContain("A wake that changes nothing needs only a status")
  }
})

test("every root keeps the Intent status replaceable, assumptions real, and offers a fresh session once at a natural break", async () => {
  const prompts = [
    await Bun.file(claude).text(),
    ...Object.values(PI_ROOT_PROMPTS),
    CODEX_ROOT_TEXT,
  ]
  for (const text of prompts) {
    expect(text).toContain("`intent update --status`")
    expect(text).toContain("next action, open PRs")
    expect(text).toMatch(/assumptions (are|for) (for )?real ones/)
    expect(text).toContain("say once in the final message that")
    expect(text).toMatch(/new session[^.]*from the state/)
    expect(text).toMatch(/not a question, with no counts|no question or counts/)
  }
})

test("parallel orchestration, briefs, the final report and open Intents reach every root", async () => {
  for (const [surface, text] of await rootsWithSkills()) {
    expect(text).toContain("each writer in its own git worktree")
    expect(text).toContain("removed by you after its PR merges")
    // The plan and the CLI's writer budget enforce the rest of when to serialize.
    expect(text).toContain("the plan and the CLI's budget hold the rest")
    expect(text).toContain("heavy-check lease")
    expect(text).toContain("one owner per wave")
    expect(text).toContain("Never merge a generated file")
    expect(text).toMatch(/then rebuild once(?: and|; with no CI,) run one full verify/)
    expect(text).toContain("what done means")
    expect(text).toContain("when to stop")
    expect(text).toContain("for the end of the task")
    // Reversible doubts never stop the work, and the approvals the rules reserve still do.
    expect(text).toContain("Act first and correct later.")
    expect(text).toContain("only for an approval the rules reserve, a step that cannot be undone")
    expect(text).toContain("someone who was not watching")
    expect(text).toContain("redo the work on it and remove the stopgap")
    expect(text).toContain("open Intents not in use by this session")
    expect(text).toContain("recommending continue, park or close")
    // Codex has no hook: its root reads the open Intents itself and the line about the hook is gone.
    if (surface !== "Codex") expect(text).toContain("The hook only notifies; it closes nothing")
    const lower = text.toLowerCase()
    for (const section of ["what needs the user", "what changed", "what was found"])
      expect(lower).toContain(section)
    expect(lower).toMatch(/merging, publishing, deploying.*approval first/)
    expect(text).toContain("merge only when the user's words authorize it")
    expect(text).toContain("with credit to its author")
    // Effort comes from the route: no root text asks a model to think hard or at maximum effort.
    expect(text).not.toMatch(/think (carefully|hard|harder|deeply)|maximum effort|max effort/i)
  }
  expect(CODEX_ROOT_TEXT).toContain("At the start of a session, run `holyagent-cli status`")
  expect(CODEX_ROOT_TEXT).not.toContain("SessionStart")
})

test("comparison and steering guidance reaches each root", async () => {
  const surfaces = {
    Claude: await Bun.file(claude).text(),
    ...PI_ROOT_PROMPTS,
    "Codex root": CODEX_ROOT_TEXT,
  }
  for (const [surface, text] of Object.entries(surfaces)) {
    // The request is read, and a comparison answered, among the user-message rules; the
    // conditions and corrections stay under Evidence and steering.
    const messages = text.split(/^## User messages$/m)
    expect(messages, surface).toHaveLength(2)
    const request = messages[1]?.split(/^## /m)[0] ?? ""
    expect(request, surface).toMatch(/question.*(?:ask you to act|request to act)/i)
    expect(request, surface).toMatch(/mention.*not approval/i)
    const comparison = request.split("\n").find((line) => /evidence.*per option/i.test(line)) ?? ""
    expect(comparison, surface).toMatch(/comparison/i)
    expect(comparison, surface).toMatch(/(?:this|that|the requested) turn/i)
    expect(comparison, surface).toMatch(/(?:cannot|could not) (?:be verified|verify)/i)
    expect(comparison, surface).toMatch(/verified.*not.*why/i)
    expect(comparison, surface).toMatch(/(?:status|state)(?: report| recap)?.*promise/i)
    expect(comparison, surface).toMatch(/without changing|unchanged|no changes|change no state/i)
    expect(comparison, surface).toMatch(/independently authorized/i)
    const sections = text.split(/^## Evidence and steering$/m)
    expect(sections, surface).toHaveLength(2)
    const guidance = sections[1]?.split(/^## /m)[0] ?? ""
    expect(guidance, surface).toMatch(/missing.*keep.*current state/i)
    expect(guidance, surface).toMatch(/condition.*exception/i)
    expect(guidance, surface).toMatch(/each.*before changing/i)
    expect(guidance, surface).toMatch(/repeat.*original wording/i)
    expect(guidance, surface).toMatch(/["“]no["”].*stop.*scope/i)
  }
})

// These checks measure propagation of the contract, not model responses. The paired trials in
// fixtures/root-communication.md require a host with an independently verified load receipt.
test.each([
  [
    "requested action versus mention or verification",
    [
      /question.*(?:ask you to act|request to act)/i,
      /mention.*not approval/i,
      /(?:single fact or a comparison.*(?:without changing|unchanged)|change no state unless a change is independently authorized)/i,
    ],
  ],
  [
    "direct follow-up without abandoning authorized work",
    [
      /(?:answer.*status, explanation or comparison.*turn|a status, a comparison, a check\).*in the requested turn)/i,
      /continue authorized work.*not change/i,
      /outcome.*verified.*not.*why/i,
    ],
  ],
  [
    "correction with an unresolved consequential target",
    [/resolve.*from context/i, /leave the disputed scope unchanged/i, /ask one focused question/i],
  ],
  [
    "disconfirmed premise without unapproved substitution",
    [/false premise.*concrete blocker/i, /(?:do not|never) silently substitute/i],
  ],
  [
    "CI and PR evidence is retrieved before asking",
    [
      /before asking.*babysit.*checks.*PR conversation/i,
      /denied access.*not yet checked/i,
      /ask only for.*decision.*authorization.*fact/i,
    ],
  ],
] as const)("root communication guidance reaches every entry point: %s", async (_case, checks) => {
  const startup = await Effect.runPromise(
    codexStartupFiles(join(import.meta.dir, "unused-profile")),
  )
  // The asking-questions skill, loaded before any question, carries the CI and PR evidence rule.
  const piSurfaces = await Promise.all(
    Object.entries(PI_ROOT_PROMPTS).map(
      async ([family, prompt]) => [family, `${prompt}\n${await piSkills(family)}`] as const,
    ),
  )
  const surfaces = {
    Claude: `${await Bun.file(claude).text()}\n${await claudeSkills()}`,
    ...Object.fromEntries(piSurfaces),
    "Codex startup": `${startup.find(({ path }) => path === "AGENTS.md")?.content ?? ""}\n${codexSkills}`,
  }
  const missing = Object.entries(surfaces).flatMap(([surface, text]) =>
    checks.filter((check) => !check.test(text)).map((check) => `${surface} is missing ${check}`),
  )
  expect(missing).toEqual([])
})

test("a root held over the writer budget does the item itself instead of idling", async () => {
  for (const [surface, text] of await rootsWithSkills()) {
    expect(text, surface).toContain("(`OverBudget`)")
    expect(text, surface).toContain("do that item yourself")
    expect(text, surface).toContain("record it as direct work")
    expect(text, surface).toContain("release it to a writer if a slot frees")
  }
})

test("throwaway files and extra worktrees stay outside the project in every family, root and specialists", async () => {
  const rule = [
    "outside the project tree, in the scratchpad or the system temp area",
    "extra git worktrees",
    "never inside the project",
  ]
  for (const family of FAMILIES) {
    const text = readFamily(family, "shared/writing.md")
    for (const phrase of rule) expect(text, `${family}: ${phrase}`).toContain(phrase)
  }
  // The shared section reaches the roots and the Claude specialists as built.
  for (const [surface, text] of await rootsWithSkills())
    for (const phrase of rule) expect(text, `${surface}: ${phrase}`).toContain(phrase)
  const agents = join(claude, "..")
  for (const name of ["default-writer", "default-reader"])
    for (const phrase of rule)
      expect(await Bun.file(join(agents, `${name}.md`)).text(), `${name}: ${phrase}`).toContain(
        phrase,
      )
})

test("friction that slows the iteration loop is fixed on the spot, in the hillclimb skill and the root's fix rule", async () => {
  for (const family of FAMILIES) {
    const hillclimb = readFamily(family, "skills/hillclimb/SKILL.md")
    expect(hillclimb, family).toContain("fix on the spot as part of the loop")
    // The root's fix rule holds the no-proposal rule; the standalone copy has no root, so it keeps its own.
    expect(hillclimb, family).toContain("without proposing it to the user first")
    expect(hillclimb, family).toContain("leaves files that fail its gates")
    const root = readFamily(family, "root/task-list.md")
    expect(root, family).toContain("Friction that slows the iteration loop itself")
    expect(root, family).toContain("without proposing it to the user first")
  }
})

test("with the council off, a root reads only the one-line condition on the council list and a standalone skill reads nothing", async () => {
  // The root text and the root-internal skills' bodies of every harness: the council reference is
  // a separate file that the orchestration skill names for a session whose plan prints a council.
  for (const [surface, text] of await rootsWithSkills()) {
    const lines = text.split("\n").filter((line) => /council/i.test(line) && !line.startsWith("#"))
    expect(lines.length, surface).toBeGreaterThan(0)
    for (const line of lines) expect(line, surface).toMatch(/`council` list/)
    expect(text, surface).not.toMatch(/council (run|step)|--member|--question/)
  }
  for (const family of FAMILIES) {
    const note = () => "synthetic source label"
    const standalone = await Effect.runPromise(standaloneSkillFiles(family, note))
    for (const { path, content } of standalone)
      expect(content, `${family} ${path}`).not.toMatch(/council/i)
    // The HolyAgent copy of hillclimb holds one condition on the list, and the roles themselves
    // stay in the orchestration reference, which no other skill carries.
    const held = await Effect.runPromise(skillFiles(family, note))
    const hillclimb = held.find(({ path }) => path === "hillclimb/SKILL.md")?.content ?? ""
    const mentions = hillclimb.split("\n").filter((line) => /council/i.test(line))
    expect(mentions, family).toHaveLength(1)
    expect(mentions[0], family).toMatch(
      /^When `plan` or `assignment dispatch` prints a `council` list/,
    )
    expect(
      held.filter(({ path }) => /council/i.test(path)).map(({ path }) => path),
      family,
    ).toEqual(["orchestration/references/council.md"])
  }
})
