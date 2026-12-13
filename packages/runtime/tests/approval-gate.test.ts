import { describe, expect, test } from "bun:test"
import { join } from "node:path"

import { FAMILIES, INSTRUCTIONS_ROOT } from "../src/instructions/families.ts"
import { PI_ROOT_PROMPTS } from "../src/pi/root-prompt.ts"
import { CODEX_ROOT_TEXT } from "../src/setup/codex/assets.ts"

/** The generated Claude root agent: the opening core plus the sections the root reads on demand. */
const CLAUDE_AGENT = join(
  import.meta.dir,
  "../../integrations/claude/dist/holyagent/agents/holyagent.md",
)

/** The requirements tree and every family, which mirror each other file for file. */
const SETS = ["requirements", ...FAMILIES]

/**
 * Every way a set names the question tool: the requirements, Claude, Pi (Kimi, MiniMax, GLM) and
 * GPT.
 */
const QUESTION_TOOL =
  "(?:the question tool|AskUserQuestion|`ask_user_question`|the host's native question tool)"

const SETTINGS = "repository, organization, account or platform settings"
const SETTINGS_EXAMPLES = "merge methods, rulesets, tokens, environments, secrets, integrations"
const ASKED_FOR_OK = "to be asked for what needs their ok"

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

  test("names settings changes among the approvals, and a broad request grants none", async () => {
    const identity = await section("identity")
    expect(identity).toContain(SETTINGS)
    expect(identity).toMatch(/a broad request[^.]*grants none/)
  })

  test("asks for a settings change through the question tool before it runs", async () => {
    const asking = await section("asking")
    expect(asking).toContain(SETTINGS_EXAMPLES)
    expect(asking).toMatch(
      new RegExp(`needs the user's approval, asked through ${QUESTION_TOOL} before it runs`),
    )
    expect(asking).toMatch(/a broad request such as getting everything ready are not that approval/)
    expect(asking).toMatch(/a request that names the change is/)
  })

  test("puts approvals among the questions that go through the question tool", async () => {
    const taskList = await section("task-list")
    expect(taskList).toMatch(/Put every question[^()]*\([^)]*\bapproval\b[^)]*\) through/)
  })

  test("waits for the answer to every approval once the user asked to be asked", async () => {
    const asking = await section("asking")
    expect(occurrences(asking, ASKED_FOR_OK)).toBe(1)
    expect(asking).toMatch(
      new RegExp(
        `When the user asks, in any words, ${ASKED_FOR_OK}, wait for their answer through ${QUESTION_TOOL} before every action that needs approval`,
      ),
    )
    expect(asking).toContain("however minor it looks")
    expect(asking).toContain("until they say otherwise")
    expect(asking).toMatch(
      /judgement that an action is safe, a plan (?:you|it) announced, a broad request and a recommendation[^.]*are no answer/,
    )
  })

  test("the asked-to-be-asked rule outranks the defaults that discourage asking", async () => {
    const asking = await section("asking")
    expect(asking).toMatch(/outranks (?:every|the) defaults? that discourages? asking/)
    // It comes first, so no default that discourages asking is read before it.
    const noAsk = set === "requirements" ? "R-NOASK:" : "A question is unnecessary when"
    expect(asking.indexOf(ASKED_FOR_OK)).toBeGreaterThan(-1)
    expect(asking.indexOf(ASKED_FOR_OK)).toBeLessThan(asking.indexOf(noAsk))
    if (set === "requirements") expect(asking).toContain("(R-NOASK, R-NOASK-TEST, R-NAMED)")
    else expect(asking).toContain("here and in User messages")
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
      expect(prompt).toMatch(
        new RegExp(
          `changes to (?:security, )?${SETTINGS} need(?:s)? (?:the )?user(?:'s)? approval; a branch name, a stack or a broad request \\(get everything ready\\) grants none`,
        ),
      )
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
})
