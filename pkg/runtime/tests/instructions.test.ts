import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { Effect } from "effect"

import { FAMILIES, familyFile } from "../src/instructions/families.ts"
import { listFamily } from "../src/instructions/files.ts"
import { SKILL_DESCRIPTIONS } from "../src/instructions/skill-catalog.ts"
import { OWNED_SKILLS } from "../src/instructions/skills.ts"

const INSTRUCTIONS = join(import.meta.dir, "../src/instructions")

/** The frontmatter keys claude.ai accepts in a skill. */
const SKILL_KEYS = ["name", "description", "license", "compatibility", "metadata", "allowed-tools"]

/** Every instruction file under the shared and family folders, guides included. */
const instructionFiles = (directory: string): ReadonlyArray<string> =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? instructionFiles(join(directory, entry.name))
      : entry.name.endsWith(".md")
        ? [join(directory, entry.name)]
        : [],
  )

const FILES = instructionFiles(INSTRUCTIONS)

const read = (path: string) => readFileSync(path, "utf8")

/** The top-level keys of a file's frontmatter, or undefined when it has none. */
const frontmatterKeys = (text: string): ReadonlyArray<string> | undefined => {
  const lines = text.split("\n")
  if (lines[0] !== "---") return undefined
  const end = lines.indexOf("---", 1)
  return lines.slice(1, end).flatMap((line) => /^([A-Za-z][\w-]*):/.exec(line)?.[1] ?? [])
}

const families = await Promise.all(
  FAMILIES.map(async (family) => ({
    family,
    files: await Effect.runPromise(listFamily(family, "")),
  })),
)

describe.each(families)("the instructions of $family", ({ family, files }) => {
  const skills = files.filter((path) => path.startsWith("skills/")).map((path) => path.slice(7))
  const text = (path: string) => read(familyFile(family, path))

  test("give each owned skill a folder named after it and only the frontmatter keys claude.ai accepts", () => {
    const names = [...new Set(skills.map((path) => path.split("/")[0] ?? ""))]
    expect(names.toSorted()).toEqual(OWNED_SKILLS.map(({ name }) => name).toSorted())
    for (const name of names) {
      const skill = text(`skills/${name}/SKILL.md`)
      const keys = frontmatterKeys(skill) ?? []
      for (const key of keys) expect(SKILL_KEYS).toContain(key)
      expect(keys).toContain("name")
      expect(keys).toContain("description")
      expect(skill).toContain(`name: ${name}\n`)
    }
  })

  test("link every reference from its skill, one level deep", () => {
    for (const path of skills.filter((entry) => entry.includes("/references/"))) {
      const [name = "", ...rest] = path.split("/")
      expect({
        path,
        deep: rest.length > 2,
        linked: text(`skills/${name}/SKILL.md`).includes(`](${rest.join("/")})`),
      }).toEqual({ path, deep: false, linked: true })
    }
  })
})

describe("instruction sources", () => {
  test("each owned skill has a description in under 1024 characters", () => {
    for (const { name } of OWNED_SKILLS) {
      const description = SKILL_DESCRIPTIONS[name] ?? ""
      expect({ name, described: description.length > 0 }).toEqual({ name, described: true })
      expect(description.length).toBeLessThan(1024)
    }
  })

  test("hold no dates, times or other time-varying text, so prompts stay cache-stable", () => {
    const varying = [
      /\b\d{4}-\d{2}-\d{2}\b/,
      /\b20\d{2}\b/,
      /\b\d{1,2}:\d{2}\b/,
      /\b(today|yesterday|tomorrow)\b/i,
    ]
    for (const path of FILES)
      for (const pattern of varying)
        expect({ path, found: pattern.exec(read(path))?.[0] }).toEqual({ path, found: undefined })
  })
})
