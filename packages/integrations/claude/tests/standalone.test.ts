import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { Effect } from "effect"

import {
  DESIGN_SKILLS,
  OWNED_GUIDANCE,
  skillFiles,
  STANDALONE_SKILLS,
  standaloneSkillFiles,
} from "../../../runtime/src/instructions/skills.ts"
import packageJson from "../package.json" with { type: "json" }
import { generatedNote } from "../src/files.ts"
import { generate, MARKETPLACE_PATH, STANDALONE_DIRECTORY } from "../src/generate.ts"
import { field, ROOT } from "./built.ts"

const generated = await generate()
const read = (path: string) => readFileSync(join(ROOT, path), "utf8")
/** The generated files of one standalone plugin, as paths relative to its folder. */
const pluginFiles = (name: string) =>
  generated
    .filter((file) => file.path.startsWith(`${STANDALONE_DIRECTORY}/${name}/`))
    .map((file) => file.path.slice(`${STANDALONE_DIRECTORY}/${name}/`.length))
    .toSorted()

/** The skills that need the root, its CLI or its state. */
const ROOT_INTERNAL = [
  "babysit",
  "dev-server",
  "evidence-judging",
  "instruction-writing",
  "performance-iteration",
  "state-mode",
  "user-busy",
  "visual-judging",
]

describe("standalone skills", () => {
  test("are the ones that work without the root, and every other skill stays root-internal", () => {
    expect([...STANDALONE_SKILLS].toSorted()).toEqual(
      [
        "desktop-design",
        "documentation-lookup",
        "hillclimb",
        "mobile-design",
        "tui-design",
        "web-design",
      ].toSorted(),
    )
    expect(OWNED_GUIDANCE.map(({ name }) => name).toSorted()).toEqual(
      [...STANDALONE_SKILLS, ...ROOT_INTERNAL].toSorted(),
    )
    for (const name of ROOT_INTERNAL)
      expect({ name, files: pluginFiles(name) }).toEqual({ name, files: [] })
  })

  test("each is a plugin of its own holding its manifest and its skill and nothing else", () => {
    for (const name of STANDALONE_SKILLS)
      expect({ name, files: pluginFiles(name) }).toEqual({
        name,
        files: [".claude-plugin/plugin.json", `skills/${name}/SKILL.md`],
      })
  })

  test("each manifest and marketplace entry names the skill and carries the package version and the skill's description", () => {
    const marketplace = JSON.parse(read(MARKETPLACE_PATH)) as {
      plugins: Array<Record<string, unknown>>
    }
    for (const name of STANDALONE_SKILLS) {
      const folder = `${STANDALONE_DIRECTORY}/${name}`
      const manifest = JSON.parse(read(`${folder}/.claude-plugin/plugin.json`)) as Record<
        string,
        unknown
      >
      const skill = read(`${folder}/skills/${name}/SKILL.md`)
      expect(field(skill, "name")).toBe(name)
      expect(manifest).toMatchObject({
        name,
        version: packageJson.version,
        description: field(skill, "description"),
      })
      expect(manifest).not.toHaveProperty("dependencies")
      expect(marketplace.plugins.find((plugin) => plugin.name === name)).toEqual({
        name,
        source: `./${folder}`,
        description: field(skill, "description"),
        version: packageJson.version,
      })
    }
  })

  test("name no root, CLI, state or root-internal skill", () => {
    const root =
      /Worker\.|Reviewer\.|Explorer\.|Librarian\.|\bthe root\b|\bAssignments?\b|\bIntents?\b|holyagent-cli|\.holyagent|AskUserQuestion|CLAUDE_PLUGIN_ROOT|\/guidance\//
    for (const name of STANDALONE_SKILLS) {
      const text = read(`${STANDALONE_DIRECTORY}/${name}/skills/${name}/SKILL.md`)
      expect({ name, found: root.exec(text)?.[0] }).toEqual({ name, found: undefined })
      for (const internal of ROOT_INTERNAL)
        expect({ name, internal, found: text.includes(internal) }).toEqual({
          name,
          internal,
          found: false,
        })
    }
  })

  test("a design skill keeps the shared core and the root's own copy keeps the root's wording", () => {
    for (const name of DESIGN_SKILLS) {
      const alone = read(`${STANDALONE_DIRECTORY}/${name}/skills/${name}/SKILL.md`)
      const owned = read(`packages/integrations/claude/dist/guidance/claude-5.5/${name}/SKILL.md`)
      expect(alone).toContain("### Focus expressive detail")
      expect(alone).toContain("the author before reporting, any reviewer in its findings")
      expect(owned).toContain("the worker before reporting, the reviewer in its findings")
    }
  })
})

describe("standaloneSkillFiles", () => {
  const owned = Effect.runPromise(skillFiles("claude-5.5", generatedNote))

  test("returns exactly the standalone skills", async () => {
    const files = await Effect.runPromise(standaloneSkillFiles(await owned))
    expect(files.map(({ path }) => path.split("/")[0] ?? "").toSorted()).toEqual(
      [...STANDALONE_SKILLS].toSorted(),
    )
  })

  test("fails when a standalone skill names a root-internal skill", async () => {
    const files = (await owned).map((file) =>
      file.path === "hillclimb/SKILL.md"
        ? { ...file, content: `${file.content}\nThen load \`state-mode\`.\n` }
        : file,
    )
    const failure = await Effect.runPromise(Effect.flip(standaloneSkillFiles(files)))
    expect(String(failure.cause)).toContain("names the root: state-mode")
  })

  test("fails when a source edit leaves a rewrite with no text to rewrite", async () => {
    const files = (await owned).filter(({ path }) => path === "documentation-lookup/SKILL.md")
    const failure = await Effect.runPromise(Effect.flip(standaloneSkillFiles(files)))
    expect(String(failure.cause)).toContain("standalone rewrite matches no text")
  })
})
