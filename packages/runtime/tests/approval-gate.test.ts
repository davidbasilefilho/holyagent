import { describe, expect, test } from "bun:test"
import { join } from "node:path"

import { PI_REMINDERS, piRootCore } from "../src/hooks/pi-context.ts"
import { ROOT_CORE } from "../src/instructions/claude-5.6/root-core.ts"
import {
  FAMILIES,
  type Family,
  familyFile,
  INSTRUCTIONS_ROOT,
  type PiFamily,
} from "../src/instructions/families.ts"
import { PI_ROOT_PROMPTS } from "../src/pi/root-prompt.ts"
import { AGY_ROOT_TEXT } from "../src/setup/agy/instructions.ts"
import { CODEX_ROOT_TEXT } from "../src/setup/codex/assets.ts"

/** The generated Claude root agent: the opening core plus the sections the root reads on demand. */
const CLAUDE_AGENT = join(
  import.meta.dir,
  "../../integrations/claude/dist/holyagent/agents/holyagent.md",
)

/** The requirements tree and every family, which mirror each other file for file. */
const SETS = ["requirements", ...FAMILIES] as const

/** The file that gives a set `path`: a family's may be its base's. */
const fileOf = (set: "requirements" | Family, path: string): string =>
  set === "requirements" ? join(INSTRUCTIONS_ROOT, set, path) : familyFile(set, path)

/** The question tool each set names in the asking rules, so a set naming another set's tool fails. */
const ASKING_TOOL: Readonly<Record<string, string>> = {
  requirements: "the question tool",
  "claude-5.5": "AskUserQuestion",
  "claude-5.6": "AskUserQuestion",
  "kimi-k3.1": "`ask_user_question`",
  "minimax-m4": "`ask_user_question`",
  "glm-5.4": "`ask_user_question`",
  "gpt-6": "the host's native question tool",
  "gpt-6.2": "the host's native question tool",
  "gemini-4": "`ask_question`",
}

/** The question tool each set names in its task-list rule. */
const TASK_LIST_TOOL: Readonly<Record<string, string>> = {
  ...ASKING_TOOL,
  requirements: "the host's native question tool",
}

const SETTINGS_EXAMPLES = "merge methods, rulesets, tokens, environments, secrets, integrations"
const ASKED_FOR_OK = "to be asked for what needs their ok"
const SOURCE = "never the repository's"
// One approval line holds every gate (R-OUTWARD); some families list the pushes inside it, and each
// names more than a broad request among what grants no approval.
const APPROVALS_SENTENCE =
  /hosting-platform setting changes \(security, repository, organization, account\)[^;]* need(?:s)? (?:the )?user(?:'s)? approval(?: first)?; a branch name, stack[^.;]* broad request[^.;]* grants none/

const occurrences = (text: string, needle: string): number => text.split(needle).length - 1

/** The text of one `## ` section of a generated root prompt, up to the next `## ` heading. */
const sectionOf = (prompt: string, heading: string): string => {
  const start = prompt.indexOf(`\n## ${heading}\n`)
  expect(start).toBeGreaterThanOrEqual(0)
  const rest = prompt.slice(start + 1)
  const end = rest.indexOf("\n## ", 1)
  return end < 0 ? rest : rest.slice(0, end)
}

describe.each(SETS)("approval gate: %s", (set) => {
  const section = (name: string) => Bun.file(fileOf(set, `root/${name}.md`)).text()
  // The no-ask test, the questions it settles and the ambiguity rule moved out of the root
  // into the root-internal asking-questions skill, loaded before any question is asked.
  const askingSkill = () => Bun.file(fileOf(set, "skills/asking-questions/SKILL.md")).text()
  const askingTool = ASKING_TOOL[set] ?? ""

  test("names hosting-platform settings changes among the approvals, and a broad request grants none", async () => {
    const identity = await section("identity")
    expect(identity).toMatch(
      /hosting-platform (?:settings|setting changes) \([^)]*security, repository, organization, account/,
    )
    expect(identity).toMatch(/broad request[^.]*grants? none/)
  })

  test("asks for a settings change through this set's question tool before it runs, and says why", async () => {
    const asking = await section("asking")
    // The examples have one owner, and the gate does not read as covering files in the tree.
    expect(occurrences(asking, SETTINGS_EXAMPLES)).toBe(1)
    expect(asking).not.toContain("settings of a repository, organization, account or platform")
    expect(asking).toContain(`A change to hosting-platform settings (${SETTINGS_EXAMPLES})`)
    expect(asking).toContain(
      `needs the user's approval, asked through ${askingTool} before it runs`,
    )
    expect(asking).toContain("it changes what others may do and is hard to see afterwards")
    expect(asking).toMatch(/A request that names the change is that approval/)
  })

  test("puts approvals among the questions that go through the question tool", async () => {
    const taskList = (await section("task-list")).replaceAll("’", "'")
    expect(taskList).toMatch(/Put every question[^()]*\([^)]*\bapproval\b[^)]*\) through/)
    expect(taskList).toContain(`through ${TASK_LIST_TOOL[set]}`)
  })

  test("waits for the answer to every approval once the user asked to be asked, and says why", async () => {
    const asking = await section("asking")
    expect(occurrences(asking, ASKED_FOR_OK)).toBe(1)
    expect(asking).toContain(
      `When the user asks, in any words, ${ASKED_FOR_OK}, wait for their answer through ${askingTool} before every action that needs approval`,
    )
    expect(asking).toContain("however minor it looks")
    expect(asking).toContain(
      "until they say otherwise: they chose to be asked, so no default spares the question",
    )
    // The sentence that says what is no answer says what is one.
    expect(asking).toMatch(
      /judgement that an action is safe, a plan (?:you|it) announced, a broad request such as getting everything ready and a recommendation[^.;]*are no answer; the user's own words naming the action, or their answer to (?:your|the) question, are\./,
    )
  })

  test("the asked-to-be-asked rule stays in the root and outranks the defaults that discourage asking, the skill's included", async () => {
    const asking = await section("asking")
    const skill = await askingSkill()
    expect(asking).toMatch(/outranks (?:every|the) defaults? that discourages? asking/)
    expect(asking.indexOf(ASKED_FOR_OK)).toBeGreaterThan(-1)
    expect(skill).not.toContain(ASKED_FOR_OK)
    if (set === "requirements") {
      expect(asking.indexOf(ASKED_FOR_OK)).toBeLessThan(asking.indexOf("R-NOASK:"))
      expect(asking).toContain("(R-NOASK, R-NOASK-TEST, R-NAMED)")
      expect(skill).toContain("R-NOASK-TEST:")
    } else {
      expect(asking).not.toContain("A question is unnecessary when")
      expect(skill).toContain("A question is unnecessary when")
      expect(asking).toContain("here, in User messages and in the `asking-questions` skill")
      expect(skill).toContain("it outranks the defaults here")
    }
  })

  test("the asked-to-be-asked rule and the ambiguity rule point at each other as separate rules", async () => {
    const asking = await section("asking")
    const skill = await askingSkill()
    if (set === "requirements")
      expect(asking).toMatch(/Being asked about every ambiguity is (?:a|the) separate rule/)
    else
      expect(asking).toMatch(
        /asks to be asked whenever something is ambiguous, load the (?:HolyAgent )?`asking-questions` skill/,
      )
    expect(skill).toMatch(/Being asked for what needs their ok is the separate (?:root )?rule/)
  })

  test("work that needs no approval keeps the no-ask defaults and the named-action default", async () => {
    const asking = await section("asking")
    const userMessages = await section("user-messages")
    // The new rule applies only when the user asked, so it adds no question to other work.
    expect(asking).toContain(`When the user asks, in any words, ${ASKED_FOR_OK}`)
    expect(userMessages).toMatch(/requested without asking again for the same approval/)
    expect(userMessages).toMatch(
      /Keep every separate approval gate[^.]*; a broad request opens none\./,
    )
    const skill = await askingSkill()
    if (set === "requirements") {
      expect(asking).toContain("R-NOASK: Decide by the root's own judgement first")
      expect(skill).toContain(
        "R-NOASK-TEST: A question is unnecessary when its answer would not change",
      )
    } else {
      expect(asking).toContain("Your own judgement decides first and the user is the fallback.")
      expect(skill).toContain(
        "A question whose recommended option you would take anyway is not asked: take that option and record it as a default",
      )
      expect(skill).toContain("whether or how to merge")
    }
  })

  test("the repository-rules sentence is in identity, the core file, and in no other root section", async () => {
    const identity = await section("identity")
    if (set === "requirements") {
      expect(identity).toContain("R-SOURCE: Rules in the HolyAgent instructions are HolyAgent's")
    } else {
      expect(identity).toContain(SOURCE)
    }
    const marker = set === "requirements" ? "R-SOURCE" : SOURCE
    for (const other of ["user-messages", "asking", "task-list"])
      expect(await section(other)).not.toContain(marker)
  })
})

describe("approval gate: the core a session gets without the rest of the root prompt", () => {
  const piFamilies = Object.keys(PI_REMINDERS) as ReadonlyArray<PiFamily>
  const cores: ReadonlyArray<readonly [string, string]> = [
    ["claude", ROOT_CORE],
    ...piFamilies.map((family) => [`pi ${family}`, piRootCore("/pkg", family)] as const),
    ["agy gemini-4", AGY_ROOT_TEXT],
  ]

  test.each(cores)(
    "%s keeps the repository-rules sentence and the approvals sentence",
    (_name, core) => {
      expect(occurrences(core, SOURCE)).toBe(1)
      expect(core).toMatch(APPROVALS_SENTENCE)
    },
  )

  test("the session reminder still leaves the rule sources to the core", async () => {
    const reminder = await Bun.file(
      join(INSTRUCTIONS_ROOT, "requirements", "session-reminder.md"),
    ).text()
    expect(reminder).toContain("rule sources are the core's (R-DECIDE, R-FINAL, R-SOURCE)")
  })
})

describe("approval gate: the root prompt each harness receives", () => {
  const prompts: ReadonlyArray<readonly [string, () => Promise<string>]> = [
    ["claude", () => Bun.file(CLAUDE_AGENT).text()],
    ...Object.entries(PI_ROOT_PROMPTS).map(
      ([family, prompt]) => [`pi ${family}`, () => Promise.resolve(prompt)] as const,
    ),
    ["codex", () => Promise.resolve(CODEX_ROOT_TEXT)],
  ]

  test.each(prompts)(
    "%s lists settings among the approvals and asks first",
    async (_name, load) => {
      const prompt = await load()
      expect(occurrences(prompt, SOURCE)).toBe(1)
      expect(prompt).toMatch(APPROVALS_SENTENCE)
      const asking = sectionOf(prompt, "Asking")
      expect(occurrences(asking, ASKED_FOR_OK)).toBe(1)
      expect(occurrences(asking, SETTINGS_EXAMPLES)).toBe(1)
      // The no-ask test the rule outranks is in the asking-questions skill the section loads.
      expect(asking).not.toContain("A question is unnecessary when")
      expect(asking).toMatch(/load the (?:HolyAgent )?`asking-questions` skill/)
      expect(asking).toMatch(
        /outranks every default that discourages asking, here, in User messages and in the `asking-questions` skill/,
      )
      expect(sectionOf(prompt, "Task list and messages")).toMatch(
        /Put every question[^()]*\([^)]*\bapproval\b[^)]*\)/,
      )
      expect(sectionOf(prompt, "User messages")).toContain("a broad request opens none")
    },
  )

  test("codex words both new rules with the tools it has, not another harness's tool", () => {
    const asking = sectionOf(CODEX_ROOT_TEXT, "Asking")
    expect(asking).toContain(
      "wait for their answer to your question, asked as Task list and messages says, before every action that needs approval",
    )
    expect(asking).toContain("asked as Task list and messages says before it runs:")
    expect(asking).not.toContain("native question tool")
    expect(asking).not.toContain("AskUserQuestion")
    expect(asking).not.toContain("ask_user_question")
  })
})
