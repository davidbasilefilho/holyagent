import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { Effect } from "effect"

import { withHostAudit } from "../packages/integrations/claude/src/generate.ts"
import { generateStandalone } from "../packages/integrations/pi/src/standalone.ts"
import { FAMILIES } from "../packages/runtime/src/instructions/families.ts"
import {
  checkStandaloneSkills,
  type SkillFile,
  skillCategories,
  STANDALONE_SKILLS,
  standaloneSkillFiles,
} from "../packages/runtime/src/instructions/skills.ts"
import { codexMarketplaceFiles } from "../packages/runtime/src/setup/codex/assets.ts"

const root = join(import.meta.dir, "..")
const read = (path: string) => readFileSync(join(root, path), "utf8")

/** A host's standalone skills as shipped: the skill folder name and file text, with the category. */
interface Shipped {
  readonly category: string
  readonly files: ReadonlyArray<SkillFile>
}

const categories = await Effect.runPromise(skillCategories())
const categoryOf = (skill: string) =>
  categories.find(({ skills }) => skills.includes(skill))?.name ?? ""
const paths = (skill: string) => `${skill}/SKILL.md`

/** A built skill folder's files: its SKILL.md and any reference files, as paths below `skills/`. */
const builtSkill = (skillsDirectory: string, skill: string): ReadonlyArray<SkillFile> => {
  const references = join(root, skillsDirectory, skill, "references")
  const names = (() => {
    try {
      return readdirSync(references).toSorted()
    } catch {
      return []
    }
  })()
  return [paths(skill), ...names.map((name) => `${skill}/references/${name}`)].map((path) => ({
    path,
    content: read(`${skillsDirectory}/${path}`),
  }))
}

/** What Claude ships: one plugin folder per category below its built `dist`. */
const claude: ReadonlyArray<Shipped> = categories.map(({ name, skills }) => ({
  category: name,
  files: skills.flatMap((skill) =>
    builtSkill(`packages/integrations/claude/dist/${name}/skills`, skill),
  ),
}))

/** What Codex ships: the standalone plugins of its marketplace, beside the HolyAgent plugin. */
const codex: ReadonlyArray<Shipped> = categories.map(({ name }) => ({
  category: name,
  files: codexMarketplaceFiles()
    .filter(({ path }) => path.startsWith(`plugins/${name}/skills/`))
    .map(({ path, content }) => ({ path: path.slice(`plugins/${name}/skills/`.length), content })),
}))

/** What Pi ships: one package of skills, which the categories share. */
const piFiles: ReadonlyArray<SkillFile> = STANDALONE_SKILLS.flatMap((skill) =>
  builtSkill("packages/integrations/pi/dist-standalone/skills", skill),
)
const pi: ReadonlyArray<Shipped> = categories.map(({ name, skills }) => ({
  category: name,
  files: piFiles.filter(({ path }) => skills.includes(path.split("/")[0] ?? "")),
}))

const hosts = { claude, codex, pi }
const shippedSkills = (shipped: ReadonlyArray<Shipped>) =>
  [
    ...new Set(shipped.flatMap(({ files }) => files.map(({ path }) => path.split("/")[0] ?? ""))),
  ].toSorted()
const shippedPaths = (shipped: ReadonlyArray<Shipped>) =>
  shipped.flatMap(({ files }) => files.map(({ path }) => path)).toSorted()

/**
 * The text without the note that names the host's generator: a frontmatter comment on the second
 * line of a SKILL.md, or an HTML comment on the first line of a reference file.
 */
const withoutNote = (text: string) =>
  text
    .split("\n")
    .filter(
      (line, index) =>
        !(index === 1 && line.startsWith("# ")) &&
        !(index === 0 && line.startsWith("<!-- ") && line.endsWith(" -->")),
    )
    .join("\n")

const frontmatter = (text: string) => {
  const body = withoutNote(text)
  return body.slice(0, body.indexOf("\n---", 3))
}
// A section that one model family's guide adds on purpose and the others lack: the GPT families
// carry a spacing section that corrects a habit of those models.
const FAMILY_SECTIONS: ReadonlyArray<string> = ["### Spacing and alignment"]
// A skill whose section structure each family sets for its own model: instruction-writing teaches
// how to write for that family, and version-control is grouped around the Claude family's commit
// wrapper or around plain Git in the others, so their sections differ by family on purpose. Their
// name and description still match across hosts, and same-family copies are compared byte for byte
// below.
const FAMILY_STRUCTURE: ReadonlyArray<string> = ["instruction-writing", "version-control"]
const headings = (text: string) =>
  withoutNote(text)
    .split("\n")
    .filter((line) => /^#{1,6} /.test(line) && !FAMILY_SECTIONS.includes(line))
const copy = (shipped: ReadonlyArray<Shipped>, skill: string) =>
  shipped.flatMap(({ files }) => files).find(({ path }) => path === paths(skill))?.content ?? ""

describe("standalone skills on every host", () => {
  test("ship the same skills in the same categories on Claude, Codex and Pi", () => {
    for (const [host, shipped] of Object.entries(hosts)) {
      expect({ host, skills: shippedSkills(shipped) }).toEqual({
        host,
        skills: [...STANDALONE_SKILLS].toSorted(),
      })
      expect({ host, paths: shippedPaths(shipped) }).toEqual({
        host,
        paths: shippedPaths(claude),
      })
      for (const { category, files } of shipped)
        for (const { path } of files)
          expect({ host, skill: path, category }).toEqual({
            host,
            skill: path,
            category: categoryOf(path.split("/")[0] ?? ""),
          })
    }
  })

  test("name no root, specialist, Intent, Assignment, CLI or root-internal skill", async () => {
    for (const [host, shipped] of Object.entries(hosts)) {
      const files = shipped.flatMap(({ files: own }) => own)
      const leak = await Effect.runPromise(
        Effect.flip(checkStandaloneSkills(files)).pipe(Effect.option),
      )
      expect({ host, leak: leak._tag === "Some" ? String(leak.value.cause) : undefined }).toEqual({
        host,
        leak: undefined,
      })
    }
  })

  test("share each skill's name and description and its section structure across hosts", () => {
    for (const skill of STANDALONE_SKILLS) {
      const [first, ...others] = Object.entries(hosts).map(([host, shipped]) => ({
        host,
        text: copy(shipped, skill),
      }))
      expect(first?.text.length).toBeGreaterThan(0)
      for (const other of others) {
        expect({ skill, host: other.host, frontmatter: frontmatter(other.text) }).toEqual({
          skill,
          host: other.host,
          frontmatter: frontmatter(first?.text ?? ""),
        })
        if (FAMILY_STRUCTURE.includes(skill)) continue
        expect({ skill, host: other.host, headings: headings(other.text) }).toEqual({
          skill,
          host: other.host,
          headings: headings(first?.text ?? ""),
        })
      }
    }
  })

  test("differ between hosts of one family only by the generated note", async () => {
    // Claude and Codex ship the text of their own family, so the same family is built for the
    // other generator: Pi's for Claude's text, and `standaloneSkillFiles` with the GPT-6.2 family
    // for Codex's.
    // Claude Code ships its own prompt audit, so its copy alone names that one (`withHostAudit`).
    const fromPi = withHostAudit(
      (await generateStandalone("claude-5.6")).map(({ path, content }) => ({
        path: path.slice(path.indexOf("/skills/") + "/skills/".length),
        content,
      })),
    )
    const claudeFiles = claude.flatMap(({ files }) => files)
    for (const { path: skillPath, content } of fromPi) {
      if (!STANDALONE_SKILLS.includes(skillPath.split("/")[0] ?? "")) continue
      expect({ skillPath, text: withoutNote(content) }).toEqual({
        skillPath,
        text: withoutNote(claudeFiles.find((file) => file.path === skillPath)?.content ?? ""),
      })
    }
    const codexOwn = await Effect.runPromise(standaloneSkillFiles("gpt-6.2", (source) => source))
    const codexFiles = codex.flatMap(({ files }) => files)
    for (const { path, content } of codexOwn)
      expect({ path, text: withoutNote(content) }).toEqual({
        path,
        text: withoutNote(codexFiles.find((file) => file.path === path)?.content ?? ""),
      })
  })

  test("have a copy in every family, with the HolyAgent-only text dropped from each", async () => {
    for (const family of FAMILIES) {
      const files = await Effect.runPromise(standaloneSkillFiles(family, (source) => source))
      expect({
        family,
        skills: [...new Set(files.map(({ path }) => path.split("/")[0] ?? ""))].toSorted(),
      }).toEqual({
        family,
        skills: [...STANDALONE_SKILLS].toSorted(),
      })
      const hillclimb = files.find(({ path }) => path === "hillclimb/SKILL.md")?.content ?? ""
      expect({ family, intent: hillclimb.includes("intent baseline") }).toEqual({
        family,
        intent: false,
      })
    }
  })
})
