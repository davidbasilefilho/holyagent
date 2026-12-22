import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { FAMILIES } from "../src/instructions/families.ts"
import {
  checkStandaloneSkills,
  forVariant,
  skillFiles,
  standaloneSkillFiles,
} from "../src/instructions/skills.ts"

const both = [
  "before",
  "",
  "<!-- holyagent-only -->",
  "root text",
  "<!-- /holyagent-only -->",
  "<!-- standalone-only -->",
  "neutral text",
  "<!-- /standalone-only -->",
  "",
  "after <!-- holyagent-only -->the root<!-- /holyagent-only --><!-- standalone-only -->you<!-- /standalone-only --> end",
  "",
].join("\n")

const run = (text: string, variant: "holyagent" | "standalone") =>
  Effect.runSync(forVariant(text, variant, "source"))
const failure = (text: string) =>
  String(Effect.runSync(Effect.flip(forVariant(text, "standalone", "src"))).cause)

describe("forVariant", () => {
  test("keeps the HolyAgent blocks in the HolyAgent copy and drops the standalone ones", () => {
    expect(run(both, "holyagent")).toBe(
      ["before", "", "root text", "", "after the root end", ""].join("\n"),
    )
  })

  test("keeps the standalone blocks in a standalone copy and drops the HolyAgent ones", () => {
    expect(run(both, "standalone")).toBe(
      ["before", "", "neutral text", "", "after you end", ""].join("\n"),
    )
  })

  test("leaves no doubled blank line where a block between paragraphs is dropped", () => {
    const text = "one\n\n<!-- holyagent-only -->\nonly here\n<!-- /holyagent-only -->\n\ntwo\n"
    expect(run(text, "standalone")).toBe("one\n\ntwo\n")
    expect(run(text, "holyagent")).toBe("one\n\nonly here\n\ntwo\n")
  })

  test("returns text without a marker as it is", () => {
    expect(run("plain\n\ntext\n", "standalone")).toBe("plain\n\ntext\n")
  })

  test("fails on an unclosed, stray, mismatched or nested marker", () => {
    expect(failure("a <!-- holyagent-only -->b")).toContain("unclosed")
    expect(failure("a <!-- /holyagent-only -->b")).toContain("misplaced")
    expect(failure("<!-- holyagent-only -->a<!-- /standalone-only -->")).toContain("misplaced")
    expect(
      failure(
        "<!-- holyagent-only --><!-- standalone-only -->a<!-- /standalone-only --><!-- /holyagent-only -->",
      ),
    ).toContain("misplaced")
  })
})

describe.each(FAMILIES)("the standalone skills of %s", (family) => {
  test("are leak-free and drop the HolyAgent-only text the HolyAgent copy keeps", async () => {
    const note = (source: string) => source
    const standalone = await Effect.runPromise(standaloneSkillFiles(family, note))
    const holyagent = await Effect.runPromise(skillFiles(family, note))
    const hillclimb = (files: ReadonlyArray<{ path: string; content: string }>) =>
      files.find(({ path }) => path === "hillclimb/SKILL.md")?.content ?? ""
    expect(hillclimb(holyagent)).toContain("`intent baseline`")
    expect(hillclimb(holyagent)).toContain("--criterion")
    expect(hillclimb(holyagent)).toMatch(/AskUserQuestion|ask_user_question|native question tool/)
    for (const word of [
      "intent",
      "Assignment",
      "AskUserQuestion",
      "ask_user_question",
      "question tool",
    ])
      expect({ family, word, found: hillclimb(standalone).includes(word) }).toEqual({
        family,
        word,
        found: false,
      })
    const references = standalone
      .filter(({ path }) => path.startsWith("hillclimb/references/"))
      .map(({ content }) => content)
      .join("\n")
    expect(references.length).toBeGreaterThan(0)
    for (const word of ["dev-server", "root's procedures", "specialist"])
      expect({ family, word, found: references.includes(word) }).toEqual({
        family,
        word,
        found: false,
      })
    for (const { path, content } of standalone)
      expect({
        family,
        path,
        markers: /<!-- \/?(?:holyagent|standalone)-only -->/.test(content),
      }).toEqual({
        family,
        path,
        markers: false,
      })
  })
})

/**
 * Per new standalone skill: text only the HolyAgent copy keeps, in each family's own words, and
 * text only the standalone copy has, so the standalone copy reads as a skill of its own.
 */
const NEW_SKILLS: ReadonlyArray<{
  readonly skill: string
  readonly holyagent: RegExp
  readonly standalone: ReadonlyArray<string>
}> = [
  {
    skill: "babysit",
    holyagent: /persisted Intent[\s\S]*affected Assignments/,
    standalone: ["## Deliver end to end", "## Pull requests and merge", "## Handoff"],
  },
  {
    skill: "dev-server",
    holyagent: /Worker\.operations/,
    standalone: ["## Target record", "## Start and share", "## Stop", "start none of their own"],
  },
  {
    skill: "user-busy",
    holyagent: /Asking rules/,
    standalone: ["# User busy", "The host's and the user's rules", "in your notes"],
  },
  {
    skill: "instruction-writing",
    holyagent: /\broute\b/i,
    standalone: ["# Writing instructions", "## Repository instructions"],
  },
  {
    skill: "version-control",
    holyagent: /holyagent\/state|holyagent-cli state sync/,
    standalone: [
      "## Merging",
      "It authorizes nothing",
      "Merge only on the user's own words",
      "the repository's merge method, else squash",
    ],
  },
]

describe.each(FAMILIES)("the new standalone skills of %s", (family) => {
  test("keep the HolyAgent wording in the HolyAgent copy and read as a whole skill without it", async () => {
    const note = (source: string) => source
    const standalone = await Effect.runPromise(standaloneSkillFiles(family, note))
    const holyagent = await Effect.runPromise(skillFiles(family, note))
    const copy = (files: ReadonlyArray<{ path: string; content: string }>, skill: string) =>
      files.find(({ path }) => path === `${skill}/SKILL.md`)?.content ?? ""
    for (const entry of NEW_SKILLS) {
      expect({
        skill: entry.skill,
        holyagent: entry.holyagent.test(copy(holyagent, entry.skill)),
      }).toEqual({
        skill: entry.skill,
        holyagent: true,
      })
      expect({
        skill: entry.skill,
        held: entry.holyagent.test(copy(standalone, entry.skill)),
      }).toEqual({
        skill: entry.skill,
        held: false,
      })
      for (const text of entry.standalone)
        expect({
          skill: entry.skill,
          text,
          found: copy(standalone, entry.skill).includes(text),
        }).toEqual({
          skill: entry.skill,
          text,
          found: true,
        })
      expect(copy(standalone, entry.skill)).not.toMatch(/<!-- \/?(?:holyagent|standalone)-only -->/)
    }
  })

  test("pass the standalone dependency check, which rejects a leak into each of them", async () => {
    const files = await Effect.runPromise(standaloneSkillFiles(family, (source) => source))
    for (const { skill } of NEW_SKILLS) {
      expect(files.some(({ path }) => path === `${skill}/SKILL.md`)).toBe(true)
      const leaking = files.map((file) =>
        file.path === `${skill}/SKILL.md`
          ? { ...file, content: `${file.content}\nAsk the Worker.operations specialist.\n` }
          : file,
      )
      const failure = await Effect.runPromise(Effect.flip(checkStandaloneSkills(leaking)))
      expect(failure.path).toBe(`${skill}/SKILL.md`)
    }
  })
})

describe.each(FAMILIES)("merge readiness in the delivery skills of %s", (family) => {
  test("is defined once in the standalone babysit, which the standalone version-control points to, and stays in the HolyAgent version-control", async () => {
    const note = (source: string) => source
    const standalone = await Effect.runPromise(standaloneSkillFiles(family, note))
    const holyagent = await Effect.runPromise(skillFiles(family, note))
    const copy = (files: ReadonlyArray<{ path: string; content: string }>, skill: string) =>
      files.find(({ path }) => path === `${skill}/SKILL.md`)?.content ?? ""
    const definition = "the applicable CI and gates pass"
    expect(copy(standalone, "babysit")).toContain(definition)
    expect(copy(standalone, "version-control")).not.toContain(definition)
    expect(copy(standalone, "version-control")).toContain("merge-ready as the `babysit` skill")
    expect(copy(holyagent, "version-control")).toContain(definition)
  })
})
