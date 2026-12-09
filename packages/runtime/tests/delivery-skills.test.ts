import { expect, test } from "bun:test"

import { Effect } from "effect"

import { CLAUDE_SKILLS } from "../../integrations/claude/src/agents.ts"
import { FAMILIES } from "../src/instructions/families.ts"
import { SKILL_DESCRIPTIONS } from "../src/instructions/skill-catalog.ts"
import { BABYSIT_SKILL, OWNED_SKILLS, skillFiles, skillRouter } from "../src/instructions/skills.ts"
import { piSkillAccess } from "../src/pi/skills.ts"
import { CODEX_STARTUP_NOTE, codexSkillFiles } from "../src/setup/codex/assets.ts"

const read = (path: string) => Bun.file(new URL("../../../" + path, import.meta.url)).text()
const codex = (name: string) =>
  codexSkillFiles.find(({ path }) => path === `skills/${name}/SKILL.md`)?.content ?? ""
const retired = /^(ci-watch|hillclimb-iteration|babysit-(ci|pr))\//
const description = (text: string): unknown =>
  JSON.parse(/^description: (.+)$/m.exec(text)?.[1] ?? "null")

test("the generated catalog has one babysit and identical descriptions for each shipped skill", async () => {
  const routed = OWNED_SKILLS.map(({ name }) => name).toSorted()
  expect(Object.keys(SKILL_DESCRIPTIONS).toSorted()).toEqual(routed)
  for (const family of FAMILIES) {
    const root = await read(`packages/runtime/src/instructions/${family}/root/version-control.md`)
    expect(root).toContain("After every relevant push or merge")
    expect(root).toContain("without waiting for another request")
    expect(root).toContain("Keep Intent and Assignment records current while you work")
    const access = family === "claude-5.5" ? CLAUDE_SKILLS : piSkillAccess(family, "/fixture")
    expect(skillRouter("root", access)).toContain(access.reference("babysit"))
    const files = (
      await Effect.runPromise(skillFiles(family, () => "synthetic source label"))
    ).filter(({ path }) => path.endsWith("/SKILL.md"))
    const emitted = files.map(({ path }) => path.split("/")[0] ?? "").toSorted()
    expect(emitted).toEqual(routed)
    expect(files.some(({ path }) => retired.test(path))).toBe(false)
    for (const { path, content } of files) {
      const name = path.split("/")[0]!
      const host = family === "claude-5.5" ? "claude" : "pi"
      const shipped = await read(
        `packages/integrations/${host}/dist/${host === "claude" ? "holyagent/skills/" : `skills/${family}/`}${path}`,
      )
      expect(description(shipped)).toBe(SKILL_DESCRIPTIONS[name])
      expect(description(content)).toBe(SKILL_DESCRIPTIONS[name])
      if (name === "babysit") {
        const body = (text: string) => text.replace(/^# [^\n]*\n/m, "")
        expect(body(shipped)).toBe(body(content))
        expect(body(shipped)).toContain("persisted Intent")
        expect(body(shipped)).not.toMatch(/<!-- \/?(?:holyagent|standalone)-only -->/)
      }
    }
  }
  const exposed = codexSkillFiles.map(({ path }) => path.slice("skills/".length))
  expect(exposed.filter((path) => path.startsWith("babysit"))).toEqual([BABYSIT_SKILL.path])
  expect(exposed.some((path) => retired.test(path))).toBe(false)
  expect(
    exposed
      .filter((path) => path.endsWith("/SKILL.md"))
      .map((path) => path.split("/")[0] ?? "")
      .toSorted(),
  ).toEqual(routed)
  for (const { path, content } of codexSkillFiles) {
    if (path.endsWith("/SKILL.md"))
      expect(description(content)).toBe(SKILL_DESCRIPTIONS[path.split("/")[1]!])
    expect(await Bun.file(new URL(`../../../.claude/${path}`, import.meta.url)).exists()).toBe(
      false,
    )
  }
  const discovery = description(BABYSIT_SKILL.content) as string
  expect(discovery).toContain("a finished change must reach its destination")
  expect(discovery).toContain("opening or updating its pull request")
  expect(discovery).toContain("brings it to merge-ready")
  expect(discovery).toContain("with credit to its author")
  expect(discovery).toContain("only when the user's words authorize it")
  expect(discovery).toContain("confirms that the merge produced what was expected")
  expect(discovery).not.toMatch(/\bCI\b|\bSHA\b|\bCLI\b|babysit/i)
  expect(CODEX_STARTUP_NOTE).toContain("Use it after every relevant push or merge")
  expect(CODEX_STARTUP_NOTE).toContain("verify the expected outputs after any authorized merge")
})

test("synthetic PR with four releases stays open after merge and green CI until every authorized release is verified", () => {
  const scenario = {
    head: "head-a",
    merge: "squash-b",
    publishes: ["server", "desktop", "web", "assets"],
  }
  expect(scenario.head).not.toBe(scenario.merge)
  expect(scenario.publishes).toHaveLength(4)
  const babysit = codex("babysit")
  expect(babysit).toContain("unresolved threads and mergeability")
  expect(babysit).toContain("Revalidate affected checks and reviews when the head or base changes")
  expect(babysit).toContain("Merge only within existing authorization")
  expect(babysit).toContain("Use that exact merge or squash SHA for post-merge CI")
  expect(babysit).toContain("A confirmed merge is a transition, not completion")
  expect(babysit).toContain("Do not use the old PR head for post-merge verification")
  expect(babysit).toContain("A green build is not publication")
  expect(babysit).toContain(
    "Keep tracking until every expected item is verified or has a named blocker",
  )
})

test("standalone push and unauthorized merge finish in scope without publication assumptions", () => {
  const babysit = codex("babysit")
  expect(babysit).toContain("Record repository, ref, exact SHA")
  expect(babysit).toContain(
    "For a standalone push, follow its commit without assuming a PR or publication",
  )
  expect(babysit).toContain("Do not create a PR or wait for a merge just to finish monitoring")
  expect(babysit).toContain(
    "If merge is not authorized, finish the in-scope head checks and reviews, then leave the PR open",
  )
  expect(babysit).toContain("use only authorized durable monitoring actually available")
  expect(babysit).toContain("say monitoring did not continue")
})

// These assertions pin the instructions and worked examples, not a model's response to them.
test("babysit reads available finding metadata and distinguishes actual denial", () => {
  const babysit = codex("babysit")
  expect(babysit).toMatch(/check runs and annotations.*failed job logs/i)
  expect(babysit).toMatch(/PR conversation.*reviews.*review threads.*bot comments/i)
  expect(babysit).toMatch(/finding type.*file path.*line anchor.*reported revision/i)
  expect(babysit).toMatch(/Do not ask the user to relay information already available/i)
  expect(babysit).toMatch(/do not retrieve.*secret values/i)
  const readable = babysit.split("Visible comment:")[1]?.split("\n")[0] ?? ""
  expect(readable).toContain("Fixture policy finding")
  expect(readable).toContain("sample/config.txt#L17")
  expect(readable).toContain("fixture-head")
  expect(readable).toContain("without a question")
  const denied = babysit.split("Access denied:")[1]?.split("\n")[0] ?? ""
  expect(denied).toContain("403")
  expect(denied).toContain("location Unknown")
  expect(denied).toContain("continue independent checks")
  expect(denied).toContain("only if that missing fact is essential")
})
