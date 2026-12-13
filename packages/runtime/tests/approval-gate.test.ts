import { describe, expect, test } from "bun:test"
import { join } from "node:path"

import { piRootCore } from "../src/hooks/pi-context.ts"
import { ROOT_CORE } from "../src/instructions/claude-5.5/root-core.ts"
import { FAMILIES, INSTRUCTIONS_ROOT, type PiFamily } from "../src/instructions/families.ts"
import { PI_ROOT_PROMPTS } from "../src/pi/root-prompt.ts"
import { CODEX_ROOT_TEXT } from "../src/setup/codex/assets.ts"

/** The generated Claude root agent: the opening core plus the sections the root reads on demand. */
const CLAUDE_AGENT = join(
  import.meta.dir,
  "../../integrations/claude/dist/holyagent/agents/holyagent.md",
)

/** The requirements tree and every family, which mirror each other file for file. */
const SETS = ["requirements", ...FAMILIES]

/** The question tool each set names in the asking rules, so a set naming another set's tool fails. */
const ASKING_TOOL: Readonly<Record<string, string>> = {
  requirements: "the question tool",
  "claude-5.5": "AskUserQuestion",
  "kimi-k3.1": "`ask_user_question`",
  "minimax-m4": "`ask_user_question`",
  "glm-5.4": "`ask_user_question`",
  "gpt-6": "the host's native question tool",
  "gpt-6.2": "the host's native question tool",
}

/** The question tool each set names in its task-list rule. */
const TASK_LIST_TOOL: Readonly<Record<string, string>> = {
  ...ASKING_TOOL,
  requirements: "the host's native question tool",
}

const SETTINGS_EXAMPLES = "merge methods, rulesets, tokens, environments, secrets, integrations"
const ASKED_FOR_OK = "to be asked for what needs their ok"
const SOURCE = "never the repository's"
const APPROVALS_SENTENCE =
  /hosting-platform setting changes \(security, repository, organization, account\) need(?:s)? (?:the )?user(?:'s)? approval; a branch name, stack or broad request grants none/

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
  const section = (name: string) =>
    Bun.file(join(INSTRUCTIONS_ROOT, set, "root", `${name}.md`)).text()
  const askingTool = ASKING_TOOL[set] ?? ""

  test("names hosting-platform settings changes among the approvals, and a broad request grants none", async () => {
    const identity = await section("identity")
    expect(identity).toMatch(
      /hosting-platform (?:settings|setting changes) \(security, repository, organization, account/,
    )
    expect(identity).toMatch(/broad request[^.]*grants none/)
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

  test("the asked-to-be-asked rule outranks the defaults that discourage asking and sits before them", async () => {
    const asking = await section("asking")
    expect(asking).toMatch(/outranks (?:every|the) defaults? that discourages? asking/)
    const noAsk = set === "requirements" ? "R-NOASK:" : "A question is unnecessary when"
    expect(asking.indexOf(ASKED_FOR_OK)).toBeGreaterThan(-1)
    expect(asking.indexOf(ASKED_FOR_OK)).toBeLessThan(asking.indexOf(noAsk))
    if (set === "requirements") expect(asking).toContain("(R-NOASK, R-NOASK-TEST, R-NAMED)")
    else expect(asking).toContain("here and in User messages")
  })

  test("the asked-to-be-asked rule and the ambiguity rule point at each other as separate rules", async () => {
    const asking = await section("asking")
    expect(asking).toMatch(/Being asked about every ambiguity is (?:a|the) separate rule/)
    expect(asking).toMatch(/Being asked for what needs their ok is the separate rule/)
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
    if (set === "requirements") {
      expect(asking).toContain("R-NOASK: Decide by the root's own judgement first")
      expect(asking).toContain(
        "R-NOASK-TEST: A question is unnecessary when its answer would not change",
      )
    } else {
      expect(asking).toContain("Your own judgement decides first and the user is the fallback.")
      expect(asking).toContain(
        "A question whose recommended option you would take anyway is not asked: take that option and record it as a default.",
      )
      expect(asking).toContain("whether or how to merge")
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
  const piFamilies = FAMILIES.filter((family): family is PiFamily => family !== "claude-5.5")
  const cores: ReadonlyArray<readonly [string, string]> = [
    ["claude", ROOT_CORE],
    ...piFamilies.map((family) => [`pi ${family}`, piRootCore("/pkg", family)] as const),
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
      expect(asking.indexOf(ASKED_FOR_OK)).toBeLessThan(
        asking.indexOf("A question is unnecessary when"),
      )
      expect(asking).toMatch(/outranks every default that discourages asking/)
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
