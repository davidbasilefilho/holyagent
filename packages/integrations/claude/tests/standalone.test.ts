import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { cp, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { DistributionError } from "../../../runtime/src/instructions/distribution.ts"
import {
  checkStandaloneSkills,
  OWNED_SKILLS,
  SKILL_CATEGORIES,
  skillCategories,
  standaloneSkillFiles,
} from "../../../runtime/src/instructions/skills.ts"
import { GUI_REFERENCES, HILLCLIMB_REFERENCES } from "../../../runtime/tests/fixtures.ts"
import { layoutProblems, verifyClaudeDistribution } from "../src/distribution.ts"
import { DIST_DIRECTORY, generatedNote, PLUGIN_NAME, ROOT_PLUGIN_DIRECTORY } from "../src/files.ts"
import { generate, MARKETPLACE_PATH, pluginDirectory } from "../src/generate.ts"
import { fresh, ROOT } from "./built.ts"

const generated = await generate()
const read = (path: string) => readFileSync(join(ROOT, path), "utf8")
/** The generated files of one plugin, as paths relative to its folder. */
const pluginFiles = (name: string) =>
  generated
    .filter((file) => file.path.startsWith(`${pluginDirectory(name)}/`))
    .map((file) => file.path.slice(`${pluginDirectory(name)}/`.length))
    .toSorted()

/** Each category plugin and the skills it publishes. */
const CATEGORIES = {
  design: ["dev-server", "common-design", "gui-design", "tui-design"],
  iteration: ["hillclimb"],
  delivery: ["delivery"],
  prompting: ["instruction-writing"],
}

describe("standalone skills", () => {
  test("each category plugin holds its manifest and its skills and nothing else", () => {
    for (const [name, skills] of Object.entries(CATEGORIES))
      expect({ name, files: pluginFiles(name) }).toEqual({
        name,
        files: [
          ".claude-plugin/plugin.json",
          ...skills.flatMap((skill) => [
            `skills/${skill}/SKILL.md`,
            ...(skill === "hillclimb"
              ? HILLCLIMB_REFERENCES.map(
                  (reference) => `skills/${skill}/references/${reference}.md`,
                )
              : []),
            ...(skill === "gui-design"
              ? [
                  ...GUI_REFERENCES.map((platform) => `skills/${skill}/references/${platform}.md`),
                  `skills/${skill}/scripts/capture.mjs`,
                ]
              : []),
          ]),
        ].toSorted(),
      })
  })

  test("each category manifest and marketplace entry carries the category's name and description", () => {
    const marketplace = JSON.parse(read(MARKETPLACE_PATH)) as {
      plugins: Array<Record<string, unknown>>
    }
    for (const { name, description } of SKILL_CATEGORIES) {
      const folder = pluginDirectory(name)
      const manifest = JSON.parse(read(`${folder}/.claude-plugin/plugin.json`)) as Record<
        string,
        unknown
      >
      expect(manifest).toMatchObject({ name, description })
      expect(manifest).not.toHaveProperty("dependencies")
      expect(marketplace.plugins.find((plugin) => plugin["name"] === name)).toEqual({
        name,
        source: `./${folder}`,
        description,
      })
    }
  })
})

describe("skillCategories", () => {
  test("fails when a skill names an unknown category", async () => {
    const failure = await Effect.runPromise(
      Effect.flip(skillCategories([...OWNED_SKILLS, { name: "extra", standalone: "games" }])),
    )
    expect(String(failure.cause)).toContain("skill extra names an unknown category: games")
  })

  test("fails when a category has no skill, which would publish an empty plugin", async () => {
    const failure = await Effect.runPromise(
      Effect.flip(skillCategories(OWNED_SKILLS.filter(({ name }) => name !== "hillclimb"))),
    )
    expect(String(failure.cause)).toContain("category iteration has no skill")
  })
})

describe("standaloneSkillFiles", () => {
  test("fails when a standalone skill names a root-internal skill, another plugin's skill or a specialist", async () => {
    for (const [leak, word] of [
      ["Then load `state-mode`.", "state-mode"],
      ["Then load `delivery`.", "delivery"],
      ["Hand it to a specialist.", "specialist"],
    ] as const) {
      const standalone = await Effect.runPromise(standaloneSkillFiles("claude-5.6", generatedNote))
      const files = standalone.map((file) =>
        file.path === "hillclimb/SKILL.md"
          ? { ...file, content: `${file.content}\n${leak}\n` }
          : file,
      )
      const failure = await Effect.runPromise(Effect.flip(checkStandaloneSkills(files)))
      expect(String(failure.cause)).toMatch(new RegExp(`names the root: .?${word}`))
    }
  })

  test("lets a skill name a skill of its own plugin", async () => {
    const standalone = await Effect.runPromise(standaloneSkillFiles("claude-5.6", generatedNote))
    const files = standalone.map((file) =>
      file.path === "gui-design/SKILL.md"
        ? { ...file, content: `${file.content}\nStart the target with \`dev-server\`.\n` }
        : file,
    )
    expect((await Effect.runPromise(checkStandaloneSkills(files))).length).toBe(files.length)
  })
})

describe("the plugin layout", () => {
  const plugins = [PLUGIN_NAME, ...SKILL_CATEGORIES.map(({ name }) => name)]

  test("reports a nested plugin and a file outside every plugin folder", () => {
    expect(
      layoutProblems(
        [
          "holyagent/.claude-plugin/plugin.json",
          "holyagent/standalone/gui-design/.claude-plugin/plugin.json",
          "design/skills/gui-design/.claude-plugin/plugin.json",
          "stray.json",
          "other/file.md",
        ],
        plugins,
      ),
    ).toEqual([
      "nested plugin: design/skills/gui-design/.claude-plugin/plugin.json",
      "nested plugin: holyagent/standalone/gui-design/.claude-plugin/plugin.json",
      "outside a plugin: other/file.md",
      "outside a plugin: stray.json",
    ])
  })

  test("the build check fails when a plugin.json appears nested inside a plugin folder", async () => {
    const root = await mkdtemp(join(tmpdir(), "holyagent-nested-"))
    try {
      await cp(join(await fresh(), DIST_DIRECTORY), join(root, DIST_DIRECTORY), { recursive: true })
      await Effect.runPromise(verifyClaudeDistribution(root))
      await Bun.write(
        join(root, ROOT_PLUGIN_DIRECTORY, "standalone/design/.claude-plugin/plugin.json"),
        "{}",
      )
      const error = await Effect.runPromise(Effect.flip(verifyClaudeDistribution(root)))
      expect(error).toBeInstanceOf(DistributionError)
      expect(error instanceof DistributionError ? error.problems : []).toEqual([
        "nested plugin: holyagent/standalone/design/.claude-plugin/plugin.json",
      ])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
