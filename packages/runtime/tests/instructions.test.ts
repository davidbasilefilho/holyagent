import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { ROUTES } from "@holyagent/core/domain/route.ts"

import { FAMILIES, type Family, familyFile } from "../src/instructions/families.ts"
import { SKILL_DESCRIPTIONS } from "../src/instructions/skill-catalog.ts"
import { OWNED_SKILLS } from "../src/instructions/skills.ts"
import { familyPaths, readFamily } from "./family-files.ts"

const INSTRUCTIONS = join(import.meta.dir, "../src/instructions")

/** The frontmatter keys claude.ai accepts in a skill. */
const SKILL_KEYS = ["name", "description", "license", "compatibility", "metadata", "allowed-tools"]

/** Every instruction file under the family and requirements folders, guides included. */
const instructionFiles = (directory: string): ReadonlyArray<string> =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? instructionFiles(join(directory, entry.name))
      : entry.name.endsWith(".md")
        ? [join(directory, entry.name)]
        : [],
  )

const FILES = instructionFiles(INSTRUCTIONS)

/** The Markdown files a family gives, its base's included, as absolute paths. */
const familyMarkdown = (family: Family): ReadonlyArray<string> =>
  familyPaths(family)
    .filter((path) => path.endsWith(".md"))
    .map((path) => familyFile(family, path))

const read = (path: string) => readFileSync(path, "utf8")

/** The top-level keys of a file's frontmatter, or undefined when it has none. */
const frontmatterKeys = (text: string): ReadonlyArray<string> | undefined => {
  const lines = text.split("\n")
  if (lines[0] !== "---") return undefined
  const end = lines.indexOf("---", 1)
  return lines.slice(1, end).flatMap((line) => /^([A-Za-z][\w-]*):/.exec(line)?.[1] ?? [])
}

/** The placeholder through which the Kimi text names the HolyAgent CLI; the Pi extension fills it. */
const PI_CLI = "${HOLYAGENT_PI_ROOT}/scripts/holyagent-cli.js"

/**
 * The checks of how a family's text starts the bundled CLI, given the family's files. Each family
 * names the CLI in one form only, so a project's `.env` and `bunfig.toml` stay out of it.
 */
const bareHolyAgentCli = (files: ReadonlyArray<string>) => {
  // GPT source text uses the bare CLI without wrappers or other hosts’ placeholders.
  const invoking = files.filter((path) => /`holyagent-cli (?:vcs|assignment)\b/.test(read(path)))
  expect(invoking.length).toBeGreaterThanOrEqual(2)
  for (const path of files)
    expect({
      path,
      found:
        /scripts\/holyagent|holyagent\.js|--no-env-file|CLAUDE_PLUGIN_ROOT|HOLYAGENT_PI_ROOT/.exec(
          read(path),
        )?.[0],
    }).toEqual({ path, found: undefined })
}

/**
 * The checks of how a Pi family's text starts the bundled CLI: Pi fills the CLI placeholder with
 * the absolute path and the isolated Bun invocation, and the family's text names it in that form
 * only.
 */
const piHolyAgentCli = (files: ReadonlyArray<string>) => {
  const mentions = files.flatMap((path) =>
    [...read(path).matchAll(/\S*scripts\/holyagent\S*/g)].map((match) => ({
      path,
      form: match[0].replace(/^["'`(]+|[`"').,;:]+$/g, ""),
    })),
  )
  expect(mentions.length).toBeGreaterThanOrEqual(2)
  for (const { path, form } of mentions) expect({ path, form }).toEqual({ path, form: PI_CLI })
  // Skills are shipped as written and nothing fills a placeholder in them; the wrapper's own
  // flags and Claude's path variable have no place in this text.
  for (const path of files) {
    const text = read(path)
    expect({
      path,
      found: /holyagent\.js|--no-env-file|CLAUDE_PLUGIN_ROOT/.exec(text)?.[0],
    }).toEqual({
      path,
      found: undefined,
    })
    if (path.includes("/skills/"))
      expect({ path, placeholder: text.includes("HOLYAGENT_PI_ROOT") }).toEqual({
        path,
        placeholder: false,
      })
  }
}

/** The checks of the Claude text, which runs the CLI from the plugin with its isolation flags. */
const claudeHolyAgentCli = (files: ReadonlyArray<string>) => {
  const invocations = files.flatMap((path) =>
    [...read(path).matchAll(/\bbun\b([^`\n]*?)\s"[^"\n]*holyagent-cli\.js"/g)].map((match) => ({
      path,
      flags: match[1] ?? "",
    })),
  )
  expect(invocations.length).toBeGreaterThanOrEqual(1)
  for (const { path, flags } of invocations) {
    expect({ path, noEnvFile: flags.includes("--no-env-file") }).toEqual({
      path,
      noEnvFile: true,
    })
    expect({
      path,
      config: /--config="\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/empty-bunfig\.toml"/.test(flags),
    }).toEqual({
      path,
      config: true,
    })
  }
  // Every mention of the script is one of the invocations checked above.
  for (const path of files)
    expect({ path, mentions: read(path).match(/holyagent-cli\.js/g)?.length ?? 0 }).toEqual({
      path,
      mentions: invocations.filter((invocation) => invocation.path === path).length,
    })
}

const CLI_CHECKS: Record<Family, (files: ReadonlyArray<string>) => void> = {
  "claude-5.5": claudeHolyAgentCli,
  "claude-5.6": claudeHolyAgentCli,
  "kimi-k3.1": piHolyAgentCli,
  "gpt-6": bareHolyAgentCli,
  "gpt-6.2": bareHolyAgentCli,
  "gemini-4": bareHolyAgentCli,
  "minimax-m4": piHolyAgentCli,
  "glm-5.4": piHolyAgentCli,
}

describe.each(FAMILIES)("instruction sources of family %s", (family) => {
  test("name in the methods index the roles each reference serves, so the role of a brief maps to its reference", () => {
    const skill = readFamily(family, "skills/methods/SKILL.md")
    const serves: Record<string, ReadonlyArray<string>> = {
      debugging: ["Worker.debugging"],
      "code-review": ["Reviewer.code", "Reviewer.testing", "Reviewer.audit"],
      "security-review": ["Reviewer.security"],
      changes: ["Worker.mechanical", "Worker.integration", "Worker.implementation"],
      operations: ["Worker.operations", "Worker.validation"],
      research: [
        "Librarian.lookup",
        "Librarian.research",
        "Explorer.lookup",
        "Explorer.map",
        "Explorer.trace",
      ],
      visual: ["Worker.visual", "Reviewer.visual"],
      "instruction-text": ["Worker.implementation", "Reviewer.artifact"],
    }
    for (const [reference, roles] of Object.entries(serves)) {
      const line = skill.split("\n").find((entry) => entry.includes(`(references/${reference}.md)`))
      for (const role of roles)
        expect({ reference, role, named: line?.includes(role) }).toEqual({
          reference,
          role,
          named: true,
        })
    }
    // Every role has a reference, library documentation aside, which any role may need.
    for (const route of ROUTES)
      expect({ role: route.roleTask, named: skill.includes(route.roleTask) }).toEqual({
        role: route.roleTask,
        named: true,
      })
  })

  test("give each skill a folder named after it and only the frontmatter keys claude.ai accepts", () => {
    const skills = [
      ...new Set(familyPaths(family, "skills").map((path) => path.split("/")[0] ?? "")),
    ]
    expect(skills.toSorted()).toEqual(
      OWNED_SKILLS.filter(({ name }) => name !== "babysit")
        .map(({ name }) => name)
        .toSorted(),
    )
    for (const skill of skills) {
      const text = readFamily(family, `skills/${skill}/SKILL.md`)
      const keys = frontmatterKeys(text)
      expect(keys).toBeDefined()
      for (const key of keys ?? []) expect(SKILL_KEYS).toContain(key)
      expect(keys).toContain("name")
      expect(keys).toContain("description")
      expect(text).toContain(`name: ${skill}\n`)
    }
  })

  test("start the bundled CLI only in the form the family documents", () => {
    CLI_CHECKS[family](familyMarkdown(family))
  })
})

describe("instruction sources", () => {
  test("each owned skill is described by the situation that loads it, in under 1024 characters", () => {
    for (const { name } of OWNED_SKILLS) {
      const description = SKILL_DESCRIPTIONS[name] ?? ""
      expect({ name, trigger: /^Use (?:right after|when|before)\b/.test(description) }).toEqual({
        name,
        trigger: true,
      })
      expect(description.length).toBeLessThan(1024)
    }
  })

  test("keep each skill body under 500 lines and link every reference from it, one level deep", () => {
    for (const family of FAMILIES) {
      const paths = familyPaths(family, "skills")
      for (const name of new Set(paths.map((path) => path.split("/")[0] ?? ""))) {
        const skill = readFamily(family, `skills/${name}/SKILL.md`)
        const body = skill.split("\n").slice(skill.split("\n").indexOf("---", 1) + 1)
        expect({ family, name, long: body.length >= 500 }).toEqual({ family, name, long: false })
        const files = familyPaths(family, `skills/${name}/references`)
        for (const file of files)
          expect({
            family,
            name,
            file,
            deep: file.includes("/"),
            linked: skill.includes(`](references/${file})`),
          }).toEqual({ family, name, file, deep: false, linked: true })
      }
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
