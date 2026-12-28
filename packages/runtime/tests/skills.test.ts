import { afterEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { FAMILIES } from "../src/instructions/families.ts"
import { skillFiles, validateOwnedSkills } from "../src/instructions/skills.ts"

const roots: string[] = []

/** A root for the shared folder and the family folders of a test. */
const makeRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "skills-"))
  roots.push(root)
  return root
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe("the skill files", () => {
  test.each(FAMILIES)(
    "are those of the owned skills, with frontmatter that is YAML and no comment left, in %s",
    async (family) => {
      const files = await Effect.runPromise(skillFiles(family, (source) => source))
      expect(() => validateOwnedSkills(files)).not.toThrow()
      for (const { path, content } of files.filter(({ path }) => path.endsWith("SKILL.md"))) {
        const header = content.split("\n---\n")[0]?.replace(/^---\n/, "") ?? ""
        const parsed = Bun.YAML.parse(header) as Record<string, unknown>
        expect({ path, descriptionType: typeof parsed["description"] }).toEqual({
          path,
          descriptionType: "string",
        })
        expect(String(parsed["description"]).length).toBeGreaterThan(0)
        expect({ path, comment: /<!--/.exec(content)?.[0] }).toEqual({ path, comment: undefined })
      }
    },
  )

  test("fail the build when a skill has no entry in the owned list, or an entry no source", async () => {
    const files = await Effect.runPromise(skillFiles("claude-5.6", (source) => source))
    expect(() =>
      validateOwnedSkills([...files, { path: "performance/SKILL.md", content: "" }]),
    ).toThrow("not in OWNED_SKILLS")
    expect(() =>
      validateOwnedSkills(files.filter((file) => file.path !== "delivery/SKILL.md")),
    ).toThrow("has no source")
  })

  test("leave out dotfiles, dot folders and symbolic links, and ship the rest", async () => {
    const root = await makeRoot()
    const skills = join(root, "shared", "skills")
    await mkdir(join(skills, "a", "refs"), { recursive: true })
    await mkdir(join(skills, ".hidden"), { recursive: true })
    await mkdir(join(skills, "outside"), { recursive: true })
    await writeFile(join(skills, "a", "SKILL.md"), "---\nname: a\n---\nbody\n")
    await writeFile(join(skills, "a", "refs", "guide.md"), "guide")
    await writeFile(join(skills, "a", ".DS_Store"), "junk")
    await writeFile(join(skills, ".hidden", "SKILL.md"), "---\nname: hidden\n---\n")
    await writeFile(join(skills, "outside", "target.md"), "target")
    await symlink(join(skills, "outside", "target.md"), join(skills, "a", "link.md"))
    await symlink(join(skills, "outside"), join(skills, "a", "linked"))

    const files = await Effect.runPromise(skillFiles("claude-5.5", (source) => source, root))

    expect(files.map(({ path }) => path)).toEqual([
      "a/SKILL.md",
      "a/refs/guide.md",
      "outside/target.md",
    ])
  })
})

describe("the skill files of a family with text of its own", () => {
  test("take its own file over the shared one, list the rest and name the file each came from", async () => {
    const root = await makeRoot()
    const base = join(root, "shared", "skills", "a")
    await mkdir(join(base, "references"), { recursive: true })
    await writeFile(join(base, "SKILL.md"), "---\nname: a\n---\nshared\n")
    await writeFile(join(base, "references", "deep.md"), "deep\n")
    const own = join(root, "claude-5.6", "skills", "a")
    await mkdir(own, { recursive: true })
    await writeFile(join(own, "SKILL.md"), "---\nname: a\n---\nown\n")

    const files = await Effect.runPromise(skillFiles("claude-5.6", (source) => source, root))

    expect(files.map(({ path, content }) => ({ path, content }))).toEqual([
      {
        path: "a/SKILL.md",
        content:
          "---\n# packages/runtime/src/instructions/claude-5.6/skills/a/SKILL.md\nname: a\n---\nown\n",
      },
      {
        path: "a/references/deep.md",
        content:
          "<!-- packages/runtime/src/instructions/shared/skills/a/references/deep.md -->\ndeep\n",
      },
    ])
  })
})
