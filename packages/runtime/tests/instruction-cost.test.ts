import { expect, test } from "bun:test"
import { join } from "node:path"

import { FAMILIES } from "../src/instructions/families.ts"
import { PI_ROOT_PROMPTS } from "../src/pi/root-prompt.ts"
import { CODEX_ROOT_TEXT, codexSkillFiles } from "../src/setup/codex/assets.ts"

const integrations = join(import.meta.dir, "../../integrations")
const claudeRoot = join(integrations, "claude/dist/holyagent")
const source = (family: string, path: string) =>
  Bun.file(join(import.meta.dir, `../src/instructions/${family}/${path}`)).text()

/** The skills a root reads, by harness: Claude, each Pi family and Codex. */
const skill = async (name: string): Promise<ReadonlyArray<readonly [string, string]>> => [
  ["Claude", await Bun.file(join(claudeRoot, `skills/${name}/SKILL.md`)).text()],
  ...(await Promise.all(
    Object.keys(PI_ROOT_PROMPTS).map(
      async (family) =>
        [
          family,
          await Bun.file(join(integrations, `pi/dist/skills/${family}/${name}/SKILL.md`)).text(),
        ] as const,
    ),
  )),
  ["Codex", codexSkillFiles.find(({ path }) => path === `skills/${name}/SKILL.md`)?.content ?? ""],
]

/** Each harness's root prompt, Codex last. */
const roots = async (): Promise<ReadonlyArray<readonly [string, string]>> => [
  ["Claude", await Bun.file(join(claudeRoot, "agents/holyagent.md")).text()],
  ...Object.entries(PI_ROOT_PROMPTS),
  ["Codex", CODEX_ROOT_TEXT],
]

test("sibling items share one review sized by the cost of a miss, and repairs resume the original writer", async () => {
  for (const [surface, text] of await skill("orchestration")) {
    expect(text, surface).toContain("Review sibling items together")
    expect(text, surface).toContain("one independent reviewer then judges the set")
    expect(text, surface).toContain("A Critical item keeps its own review")
    expect(text, surface).toContain("fresh writer takes over only when that writer is gone")
  }
  for (const [surface, text] of await roots())
    expect(text, surface).toContain("sized by what a miss would cost")
  for (const [surface, text] of await skill("dev-server"))
    expect(text, surface).toContain("one Reviewer.visual judging sibling items together")
})

test("a root runs two or more Assignments that belong together as one workflow, so it wakes once", async () => {
  for (const [surface, text] of await skill("orchestration"))
    expect(text, surface).toContain("you wake once with the results instead of once per agent")
  // Codex has no workflow tool, so its root keeps the rule that launches the batch together.
  for (const [surface, text] of await roots())
    expect(text, surface).toContain(
      surface === "Codex"
        ? "Start ready independent work together"
        : "you wake once with the results instead of once per agent",
    )
})

test("shell calls are written for an auto-approver, with a fallback for blocked writes outside the project", async () => {
  const rule = [
    "so an auto-approver can read it",
    "avoid `for` loops and heredocs",
    "run the steps as plain separate commands",
    "one git-ignored folder inside the project",
  ]
  for (const family of FAMILIES) {
    const text = await source(family, "shared/records.md")
    for (const phrase of rule) expect(text, `${family}: ${phrase}`).toContain(phrase)
  }
  for (const [surface, text] of await roots())
    for (const phrase of rule) expect(text, `${surface}: ${phrase}`).toContain(phrase)
  const agents = join(claudeRoot, "agents")
  for (const name of ["worker-implementation", "reviewer-code", "explorer-lookup"])
    for (const phrase of rule)
      expect(await Bun.file(join(agents, `${name}.md`)).text(), `${name}: ${phrase}`).toContain(
        phrase,
      )
})

test("the root runs no probes and builds no tools, and judges the evidence of a light worker", async () => {
  for (const [surface, text] of await roots()) {
    expect(text, surface).toContain("Run no probe and build no tool yourself")
    expect(text, surface).toContain("light Worker.operations or Worker.validation")
  }
})

test("rules only a reviewer uses load with the methods skill, not with every specialist", async () => {
  const reviewerOnly = [
    "`REVIEW.md`",
    "verified by running something",
    "with no limit on the report's length",
    "duplication of logic or instructions that the change introduces",
    "horizontal slicing",
  ]
  for (const family of FAMILIES) {
    const reference = await source(family, "skills/methods/references/reviewing.md")
    for (const phrase of reviewerOnly) expect(reference, `${family}: ${phrase}`).toContain(phrase)
    expect(await source(family, "skills/methods/SKILL.md"), family).toContain(
      "references/reviewing.md",
    )
    for (const file of ["working.md", "report.md", "code-quality.md", "merge-ready.md"]) {
      const text = await source(family, `specialist/${file}`)
      for (const phrase of reviewerOnly)
        expect(text, `${family} ${file}: ${phrase}`).not.toContain(phrase)
    }
  }
  const agents = join(claudeRoot, "agents")
  for (const name of [
    "worker-implementation",
    "reviewer-code",
    "explorer-lookup",
    "default-reader",
  ]) {
    const text = await Bun.file(join(agents, `${name}.md`)).text()
    for (const phrase of reviewerOnly) expect(text, `${name}: ${phrase}`).not.toContain(phrase)
  }
  expect(
    await Bun.file(join(claudeRoot, "skills/methods/references/reviewing.md")).text(),
  ).toContain("`REVIEW.md`")
})
