import { expect, test } from "bun:test"
import { join } from "node:path"

import { FAMILIES, type Family, familyFile } from "../src/instructions/families.ts"
import { PI_ROOT_PROMPTS } from "../src/pi/root-prompt.ts"
import { CODEX_ROOT_TEXT, codexSkillFiles } from "../src/setup/codex/assets.ts"

const integrations = join(import.meta.dir, "../../integrations")
const claudeRoot = join(integrations, "claude/dist/holyagent")
const source = (family: Family, path: string) => Bun.file(familyFile(family, path)).text()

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

test("sibling items share one review sized by the cost of a miss, and the root sends repairs back to the original writer", async () => {
  for (const [surface, text] of await skill("orchestration")) {
    expect(text, surface).toContain("Review sibling items together")
    expect(text, surface).toContain("one independent reviewer then judges the set")
    expect(text, surface).toContain("gives a verdict per item")
    expect(text, surface).toContain("depends on every sibling writer Assignment")
    expect(text, surface).toContain("A Critical item keeps its own review")
    expect(text, surface).toContain("Repair is your step after the review or workflow returns")
    expect(text, surface).toContain("`assignment create --follow-up-of <id>`")
    expect(text, surface).toContain("when that writer cannot be reached")
    // Per-item review and repair inside a workflow would contradict the set review and the root's repair.
    expect(text, surface).not.toContain("run review and repair per item")
    expect(text, surface).not.toContain("a review and repair round")
    expect(text, surface).toContain(
      "except that work that renders is judged on captures at any depth",
    )
  }
  for (const [surface, text] of await roots())
    expect(text, surface).toContain("sized by what a miss would cost")
  for (const [surface, text] of await skill("dev-server"))
    expect(text, surface).toMatch(/one Reviewer.visual judg(es|ing) sibling items together/i)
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
  for (const [surface, text] of await roots())
    expect(text, surface).not.toContain("a review and its repair")
  // The set shape: pipeline the writers, then one review stage that waits for them all.
  for (const family of FAMILIES) {
    const text = await source(family, "skills/orchestration/references/workflow-scripts.md")
    expect(text, family).toContain(
      "pipeline the writers, then run the one review stage through `parallel()`",
    )
    expect(text, family).toContain(
      "it waits for the slowest writer, and the reviewer gives a verdict per item",
    )
    expect(text, family).toContain("A repair is never a stage of the script")
  }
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
    // A short list runs as plain commands, a longer one in a script file, and the folder stays out of the checks.
    expect(text, family).toContain(
      "put a longer list in a small script file in your scratch folder",
    )
    expect(text, family).toContain(
      "keep it out of the paths your own checks read or remove it before they run",
    )
    expect(text, family).not.toContain("run each item of a loop as its own plain command")
    // The ban on scratch files inside the project names its one exception.
    expect(await source(family, "shared/writing.md"), family).toContain(
      "unless writes outside it are blocked (below)",
    )
  }
  for (const [surface, text] of await roots())
    for (const phrase of rule) expect(text, `${surface}: ${phrase}`).toContain(phrase)
  const agents = join(claudeRoot, "agents")
  for (const name of ["default-writer", "default-reader", "light-reader"])
    for (const phrase of rule)
      expect(await Bun.file(join(agents, `${name}.md`)).text(), `${name}: ${phrase}`).toContain(
        phrase,
      )
})

test("the root sends probes to a light worker, all but a single command off Claude and the long ones on it", async () => {
  for (const [surface, text] of await roots()) {
    expect(text, surface).toContain(
      surface === "Claude"
        ? "Send a long or noisy probe or tool build"
        : "Run no probe and build no tool yourself",
    )
    expect(text, surface).toContain("light Worker.operations or Worker.validation")
    // The captures the root takes for direct visual work are exempt.
    expect(text, surface).toContain(
      surface === "Claude"
        ? "the captures of visual work you do yourself"
        : "the captures the `dev-server` skill has you take for direct visual work",
    )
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
    const router = await source(family, "skills/methods/SKILL.md")
    expect(router, family).toContain("references/reviewing.md")
    expect(router, family).toContain("and for any review the `reviewing` reference as well")
    // The router reaches every reviewer, so no always-loaded text points there.
    expect(await source(family, "specialist/code-quality.md"), family).not.toContain("`reviewing`")
    expect(reference, family).not.toContain("which set their own severity")
    for (const file of ["working.md", "report.md", "code-quality.md", "merge-ready.md"]) {
      const text = await source(family, `specialist/${file}`)
      for (const phrase of reviewerOnly)
        expect(text, `${family} ${file}: ${phrase}`).not.toContain(phrase)
    }
  }
  const agents = join(claudeRoot, "agents")
  for (const name of ["default-writer", "default-reader", "light-reader"]) {
    const text = await Bun.file(join(agents, `${name}.md`)).text()
    for (const phrase of reviewerOnly) expect(text, `${name}: ${phrase}`).not.toContain(phrase)
  }
  expect(
    await Bun.file(join(claudeRoot, "skills/methods/references/reviewing.md")).text(),
  ).toContain("`REVIEW.md`")
})
