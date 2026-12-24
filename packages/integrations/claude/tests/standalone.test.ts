import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { cp, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { DistributionError } from "../../../runtime/src/instructions/distribution.ts"
import {
  checkStandaloneSkills,
  DESIGN_SKILLS,
  OWNED_SKILLS,
  SKILL_CATEGORIES,
  skillCategories,
  skillFiles,
  STANDALONE_SKILLS,
  standaloneSkillFiles,
} from "../../../runtime/src/instructions/skills.ts"
import { HILLCLIMB_REFERENCES } from "../../../runtime/tests/fixtures.ts"
import packageJson from "../package.json" with { type: "json" }
import { layoutProblems, verifyClaudeDistribution } from "../src/distribution.ts"
import { DIST_DIRECTORY, generatedNote, PLUGIN_NAME, ROOT_PLUGIN_DIRECTORY } from "../src/files.ts"
import { generate, MARKETPLACE_PATH, pluginDirectory } from "../src/generate.ts"
import { field, fresh, ROOT } from "./built.ts"

const generated = await generate()
const read = (path: string) => readFileSync(join(ROOT, path), "utf8")
/** The generated files of one plugin, as paths relative to its folder. */
const pluginFiles = (name: string) =>
  generated
    .filter((file) => file.path.startsWith(`${pluginDirectory(name)}/`))
    .map((file) => file.path.slice(`${pluginDirectory(name)}/`.length))
    .toSorted()

/** The skills that need HolyAgent state or serve only the root, which stay in the root plugin. */
const ROOT_INTERNAL = ["asking-questions", "catch-up", "methods", "orchestration", "state-mode"]

/** Each category plugin and the skills it publishes. */
const CATEGORIES = {
  design: ["dev-server", "web-design", "mobile-design", "desktop-design", "tui-design"],
  iteration: ["hillclimb"],
  delivery: ["babysit", "version-control"],
  prompting: ["instruction-writing"],
}

describe("standalone skills", () => {
  test("are the ones that work without the root, and every other skill stays root-internal", () => {
    expect([...STANDALONE_SKILLS].toSorted()).toEqual(Object.values(CATEGORIES).flat().toSorted())
    expect(OWNED_SKILLS.map(({ name }) => name).toSorted()).toEqual(
      [...STANDALONE_SKILLS, ...ROOT_INTERNAL].toSorted(),
    )
  })

  test("are grouped into the design, iteration, delivery and prompting categories, one plugin each", async () => {
    const categories = await Effect.runPromise(skillCategories())
    expect(Object.fromEntries(categories.map(({ name, skills }) => [name, skills]))).toEqual(
      CATEGORIES,
    )
    expect(categories.map(({ name }) => name)).toEqual(SKILL_CATEGORIES.map(({ name }) => name))
    expect(SKILL_CATEGORIES.map(({ name }) => name)).toEqual([
      "design",
      "iteration",
      "delivery",
      "prompting",
    ])
    for (const name of [...STANDALONE_SKILLS, ...ROOT_INTERNAL])
      expect({ name, files: pluginFiles(name) }).toEqual({ name, files: [] })
  })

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
            ...(skill === "web-design" ? [`skills/${skill}/scripts/capture.mjs`] : []),
          ]),
        ].toSorted(),
      })
  })

  test("each category manifest and marketplace entry carries the category's name, description and the package version", () => {
    const marketplace = JSON.parse(read(MARKETPLACE_PATH)) as {
      plugins: Array<Record<string, unknown>>
    }
    for (const { name, description } of SKILL_CATEGORIES) {
      const folder = pluginDirectory(name)
      const manifest = JSON.parse(read(`${folder}/.claude-plugin/plugin.json`)) as Record<
        string,
        unknown
      >
      expect(manifest).toMatchObject({ name, version: packageJson.version, description })
      expect(manifest).not.toHaveProperty("dependencies")
      expect(marketplace.plugins.find((plugin) => plugin["name"] === name)).toEqual({
        name,
        source: `./${folder}`,
        description,
        version: packageJson.version,
      })
    }
  })

  test("the marketplace lists exactly the root plugin and the four category plugins, as sibling folders", () => {
    const marketplace = JSON.parse(read(MARKETPLACE_PATH)) as {
      plugins: Array<Record<string, unknown>>
    }
    expect(marketplace.plugins.map((plugin) => plugin["source"])).toEqual([
      "./packages/integrations/claude/dist/holyagent",
      "./packages/integrations/claude/dist/design",
      "./packages/integrations/claude/dist/iteration",
      "./packages/integrations/claude/dist/delivery",
      "./packages/integrations/claude/dist/prompting",
    ])
    expect(ROOT_PLUGIN_DIRECTORY).toBe(pluginDirectory(PLUGIN_NAME))
  })

  test("every skill keeps its own name and description in its category plugin", () => {
    for (const [category, skills] of Object.entries(CATEGORIES))
      for (const name of skills) {
        const alone = read(`${pluginDirectory(category)}/skills/${name}/SKILL.md`)
        const owned = read(`${ROOT_PLUGIN_DIRECTORY}/skills/${name}/SKILL.md`)
        expect(field(alone, "name")).toBe(name)
        expect(field(alone, "description")).toBe(field(owned, "description"))
      }
  })

  test("name no root, CLI, state or skill of another plugin", () => {
    const root =
      /Worker\.|Reviewer\.|Explorer\.|Librarian\.|\bthe root\b|\bAssignments?\b|\bIntents?\b|holyagent-cli|\.holyagent|AskUserQuestion|CLAUDE_PLUGIN_ROOT|\bholyagent:/
    for (const [category, skills] of Object.entries(CATEGORIES))
      for (const name of skills) {
        const text = read(`${pluginDirectory(category)}/skills/${name}/SKILL.md`)
        expect({ name, found: root.exec(text)?.[0] }).toEqual({ name, found: undefined })
        // A plugin installs alone, so a skill names only the skills of its own plugin.
        const others = [
          ...ROOT_INTERNAL,
          ...Object.entries(CATEGORIES).flatMap(([other, members]) =>
            other === category ? [] : members,
          ),
        ]
        for (const internal of others)
          expect({ name, internal, found: new RegExp(`\\b${internal}\\b`).test(text) }).toEqual({
            name,
            internal,
            found: false,
          })
      }
  })

  test("a design skill keeps the shared core and the root's own copy keeps the root's wording", () => {
    for (const name of DESIGN_SKILLS) {
      const alone = read(`${pluginDirectory("design")}/skills/${name}/SKILL.md`)
      const owned = read(`${ROOT_PLUGIN_DIRECTORY}/skills/${name}/SKILL.md`)
      expect(alone).toContain("### Focus expressive detail")
      expect(alone).toContain("the author before reporting, any reviewer in its findings")
      expect(owned).toContain("the worker before reporting, the reviewer in its findings")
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

  test("leaves an unmarked skill root-internal", async () => {
    const categories = await Effect.runPromise(
      skillCategories([...OWNED_SKILLS, { name: "private" }]),
    )
    expect(categories.flatMap(({ skills }) => skills)).not.toContain("private")
  })
})

describe("standaloneSkillFiles", () => {
  const owned = Effect.runPromise(skillFiles("claude-5.6", generatedNote))

  test("returns exactly the standalone skills", async () => {
    const files = await Effect.runPromise(standaloneSkillFiles("claude-5.6", generatedNote))
    expect([...new Set(files.map(({ path }) => path.split("/")[0] ?? ""))].toSorted()).toEqual(
      [...STANDALONE_SKILLS].toSorted(),
    )
    expect(files.map(({ path }) => path).filter((path) => !path.endsWith("/SKILL.md"))).toEqual([
      ...HILLCLIMB_REFERENCES.map((name) => `hillclimb/references/${name}.md`),
      "web-design/scripts/capture.mjs",
    ])
  })

  test("fails when a standalone skill names a root-internal skill, another plugin's skill or a specialist", async () => {
    for (const [leak, word] of [
      ["Then load `state-mode`.", "state-mode"],
      ["Then load `babysit`.", "babysit"],
      ["Hand it to a specialist.", "specialist"],
    ] as const) {
      const standalone = await Effect.runPromise(standaloneSkillFiles("claude-5.6", generatedNote))
      const files = standalone.map((file) =>
        file.path === "hillclimb/SKILL.md"
          ? { ...file, content: `${file.content}\n${leak}\n` }
          : file,
      )
      const failure = await Effect.runPromise(Effect.flip(checkStandaloneSkills(files)))
      expect(String(failure.cause)).toContain(`names the root: ${word}`)
    }
  })

  test("lets a skill name a skill of its own plugin", async () => {
    const standalone = await Effect.runPromise(standaloneSkillFiles("claude-5.6", generatedNote))
    const files = standalone.map((file) =>
      file.path === "web-design/SKILL.md"
        ? { ...file, content: `${file.content}\nStart the target with \`dev-server\`.\n` }
        : file,
    )
    expect((await Effect.runPromise(checkStandaloneSkills(files))).length).toBe(files.length)
  })

  test("drops the HolyAgent-only text that the HolyAgent copy keeps, in each new standalone skill", async () => {
    const standalone = await Effect.runPromise(standaloneSkillFiles("claude-5.6", generatedNote))
    const pick = (files: ReadonlyArray<{ path: string; content: string }>, skill: string) =>
      files.find(({ path }) => path === `${skill}/SKILL.md`)?.content ?? ""
    for (const [skill, holyagentOnly, standaloneOnly] of [
      ["babysit", "persisted Intent", "pull request description or a handoff note"],
      ["dev-server", "Worker.operations", "Start the target in the background per the record"],
      ["version-control", "holyagent-cli state sync", "the repository's merge method, else squash"],
      ["instruction-writing", "the route", "the host's effort setting"],
    ] as const) {
      expect(pick(await owned, skill)).toContain(holyagentOnly)
      expect(pick(standalone, skill)).not.toContain(holyagentOnly)
      expect(pick(standalone, skill)).toContain(standaloneOnly)
    }
  })

  test("drops the HolyAgent-only text that the HolyAgent copy keeps", async () => {
    const standalone = await Effect.runPromise(standaloneSkillFiles("claude-5.6", generatedNote))
    const hillclimb = (files: ReadonlyArray<{ path: string; content: string }>) =>
      files.find(({ path }) => path === "hillclimb/SKILL.md")?.content ?? ""
    expect(hillclimb(await owned)).toContain("intent baseline")
    expect(hillclimb(await owned)).toContain("--assumption")
    expect(hillclimb(standalone)).not.toContain("intent baseline")
    expect(hillclimb(standalone)).not.toContain("AskUserQuestion")
  })
})

describe("the plugin layout", () => {
  const plugins = [PLUGIN_NAME, ...SKILL_CATEGORIES.map(({ name }) => name)]

  test("no generated plugin folder holds another plugin's manifest", () => {
    const below = generated
      .filter((file) => file.path.startsWith(`${DIST_DIRECTORY}/`))
      .map((file) => file.path.slice(`${DIST_DIRECTORY}/`.length))
    expect(layoutProblems(below, plugins)).toEqual([])
    expect(below.filter((path) => path.endsWith(".claude-plugin/plugin.json")).toSorted()).toEqual(
      plugins.map((name) => `${name}/.claude-plugin/plugin.json`).toSorted(),
    )
  })

  test("reports a nested plugin and a file outside every plugin folder", () => {
    expect(
      layoutProblems(
        [
          "holyagent/.claude-plugin/plugin.json",
          "holyagent/standalone/web-design/.claude-plugin/plugin.json",
          "design/skills/web-design/.claude-plugin/plugin.json",
          "stray.json",
          "other/file.md",
        ],
        plugins,
      ),
    ).toEqual([
      "nested plugin: design/skills/web-design/.claude-plugin/plugin.json",
      "nested plugin: holyagent/standalone/web-design/.claude-plugin/plugin.json",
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
