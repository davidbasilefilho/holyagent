import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { Effect } from "effect"

import { toPosix } from "../../../runtime/src/domain/paths.ts"
import { REQUIREMENT_COVERAGE } from "../../../runtime/src/instructions/coverage.ts"
import { FAMILIES } from "../../../runtime/src/instructions/families.ts"
import {
  DESIGN_CORE_MARKER,
  DESIGN_SKILLS,
  embedMateriality,
  forVariant,
  MATERIALITY_MARKER,
  skillBody,
} from "../../../runtime/src/instructions/skills.ts"
import { MATERIALITY_FILE } from "../src/agents.ts"
import { INSTRUCTIONS_DIRECTORY } from "../src/files.ts"
import { DESIGN_CORE_FILE, generate } from "../src/generate.ts"
import { field, ROOT } from "./built.ts"

const read = (path: string) => readFileSync(join(ROOT, path), "utf8")
const generated = await generate()
// CLI bundles also carry the catalog as data for export. Only these files are instructions
// actually presented as Markdown to the Claude integration.
const promptFiles = generated.filter(({ path }) => path.endsWith(".md"))
/** Every instruction source (Markdown) under the instructions folder, requirements included. */
const INSTRUCTION_FILES = (
  await Array.fromAsync(
    new Bun.Glob("**/*.md").scan({ cwd: join(ROOT, "packages/runtime/src/instructions") }),
  )
)
  .map((path) => toPosix(`packages/runtime/src/instructions/${path}`))
  .toSorted()
/** The instruction folder of a family, relative to the repository root. */
const familyDirectory = (family: string) => `packages/runtime/src/instructions/${family}`
/** The sources of a family folder, as paths relative to it. */
const familySources = (family: string) =>
  INSTRUCTION_FILES.filter((path) => path.startsWith(`${familyDirectory(family)}/`)).map((path) =>
    path.slice(familyDirectory(family).length + 1),
  )
const materiality = read(MATERIALITY_FILE).trim()
const core = Effect.runSync(
  embedMateriality(read(DESIGN_CORE_FILE), materiality, DESIGN_CORE_FILE).pipe(
    Effect.flatMap((text) => forVariant(text, "holyagent", DESIGN_CORE_FILE)),
  ),
).trim()
const run = Effect.runSync
const skill = (name: string) =>
  generated.find((file) => file.path.endsWith(`/dist/holyagent/skills/${name}/SKILL.md`))
    ?.content ?? ""

/**
 * Frameworks, libraries, component kits and APIs that a stack-agnostic design skill never names,
 * matched as whole words and case-sensitively. OS, platform and design-system names stay allowed.
 */
const BANNED = [
  "React",
  "Next\\.js",
  "Vue",
  "Svelte",
  "Angular",
  "Tailwind",
  "Bootstrap",
  "shadcn",
  "Radix",
  "Electron",
  "Tauri",
  "SwiftUI",
  "UIKit",
  "AppKit",
  "Cocoa",
  "Jetpack",
  "Compose",
  "Flutter",
  "Kotlin",
  "Xamarin",
  "MAUI",
  "WinUI",
  "WPF",
  "WinForms",
  "GTK",
  "libadwaita",
  "Qt",
  "Bubble Tea",
  "Lip Gloss",
  "Ratatui",
  "Textual",
  "ncurses",
  "Blessed",
  "Dynamic Type",
  "SF Symbols",
]
const BANNED_PATTERN = new RegExp(`\\b(?:${BANNED.join("|")})\\b`)

describe("the platform design skills", () => {
  test("are four generated skills with distinct platform triggers", () => {
    expect(DESIGN_SKILLS.toSorted()).toEqual([
      "desktop-design",
      "mobile-design",
      "tui-design",
      "web-design",
    ])
    const platforms: Readonly<Record<string, string>> = {
      "desktop-design": "native desktop app on Windows, macOS or GNOME",
      "mobile-design": "iOS, iPadOS or Android app",
      "tui-design": "terminal UI or a command-line tool's terminal output, interactive or not",
      "web-design": "website or web app",
    }
    for (const name of DESIGN_SKILLS) {
      const text = skill(name)
      expect({ name, named: text.includes(`\nname: ${name}\n`) }).toEqual({ name, named: true })
      expect(field(text, "description"), name).toContain(platforms[name]!)
    }
  })

  test("each generated skill is self-contained at about 80 to 150 lines and carries the current shared core", () => {
    for (const name of DESIGN_SKILLS) {
      const text = skill(name)
      expect({ name, core: text.includes(core) }).toEqual({ name, core: true })
      expect({ name, marker: text.includes(DESIGN_CORE_MARKER) }).toEqual({ name, marker: false })
      const lines = text.trimEnd().split("\n").length
      expect({ name, fits: lines >= 80 && lines <= 150, lines }).toEqual({
        name,
        fits: true,
        lines,
      })
      for (const part of [
        "## Refuse list",
        "## Capture checklist",
        "Report only checks actually run",
      ])
        expect({ name, part, found: text.includes(part) }).toEqual({ name, part, found: true })
    }
  })

  test("take the shared core from its one source file, which no skill source repeats", () => {
    for (const name of DESIGN_SKILLS) {
      const source = read(`${INSTRUCTIONS_DIRECTORY}/skills/${name}/SKILL.md`)
      const markers = source.split("\n").filter((line) => line === DESIGN_CORE_MARKER)
      expect({ name, markers }).toEqual({ name, markers: [DESIGN_CORE_MARKER] })
      expect({ name, repeats: source.includes("### Focus expressive detail") }).toEqual({
        name,
        repeats: false,
      })
    }
    const holders = generated
      .filter(
        (file) =>
          file.path.includes("/dist/holyagent/skills/") &&
          file.content.includes("### Focus expressive detail"),
      )
      .map((file) => file.path.split("/").at(-2) ?? "")
    expect(holders.toSorted()).toEqual([...DESIGN_SKILLS].toSorted())
  })

  test("say once, in the shared core, when the capture checklist applies and that only checks run are reported", () => {
    const rule = "on the final captures: the worker before reporting"
    expect(core.split(rule)).toHaveLength(2)
    for (const name of DESIGN_SKILLS) {
      expect({
        name,
        source: read(`${INSTRUCTIONS_DIRECTORY}/skills/${name}/SKILL.md`).includes(
          "Report only checks actually run",
        ),
      }).toEqual({ name, source: false })
      expect({ name, copies: skill(name).split(rule).length - 1 }).toEqual({ name, copies: 1 })
    }
  })

  test("fail the build when a skill outside the design list holds the core marker", () => {
    const text = `---\nname: other\n---\n${DESIGN_CORE_MARKER}\n`
    expect(() => run(skillBody("other/SKILL.md", text, core, "other"))).toThrow("DESIGN_SKILLS")
    expect(
      run(skillBody("other/SKILL.md", "---\nname: other\n---\nbody\n", core, "other")),
    ).toContain("body")
    expect(run(skillBody("web-design/SKILL.md", text, core, "web"))).toContain(
      "### Focus expressive detail",
    )
  })

  test("name no framework, library, component kit or API", () => {
    const texts: ReadonlyArray<readonly [string, string]> = [
      ["core", core],
      ...DESIGN_SKILLS.map((name) => [name, skill(name)] as const),
    ]
    for (const [name, text] of texts)
      expect({ name, found: BANNED_PATTERN.exec(text)?.[0] }).toEqual({ name, found: undefined })
  })

  test("the banned-term check catches a framework name and spares platform names", () => {
    for (const sample of ["built with React", "use SwiftUI", "a Bubble Tea model", "Qt widgets"])
      expect({ sample, caught: BANNED_PATTERN.test(sample) }).toEqual({ sample, caught: true })
    expect(BANNED_PATTERN.test("Android, iOS, Windows, GNOME, Material, Liquid Glass, Mica")).toBe(
      false,
    )
  })
})

/** Instruction sources whose line {@link MATERIALITY_MARKER} the build replaces with the definition. */
const MATERIALITY_SOURCES = ["design-core/core.md", "specialist/interface-inspection.md"]
/**
 * The generated files that carry the definition: the visual base agents and the two visual aliases,
 * the four design skills and the copy of each design skill in the design plugin.
 */
const MATERIALITY_OUTPUTS = [
  "agents/default-visual.md",
  "agents/heavy-visual.md",
  "agents/default-inspector.md",
  "agents/heavy-inspector.md",
  "agents/reviewer-visual.md",
  "agents/worker-visual.md",
  ...DESIGN_SKILLS.map((name) => `dist/holyagent/skills/${name}/SKILL.md`),
  ...DESIGN_SKILLS.map((name) => `dist/design/skills/${name}/SKILL.md`),
]
/** Wording that only the definition may hold, so a restatement shows as a second copy. */
const DEFINITION_MARKERS = [
  "hierarchy or composition",
  "unnecessary text, headings, cards or badges",
]

describe("the materiality definition", () => {
  test("the shipped root decides visual acceptance through dev-server, without a separate skill body", () => {
    const root = generated.find(({ path }) => path.endsWith("agents/holyagent.md"))?.content ?? ""
    const devServer =
      generated.find(({ path }) => path.endsWith("holyagent/skills/dev-server/SKILL.md"))
        ?.content ?? ""
    const reviewer =
      generated.find(({ path }) => path.endsWith("holyagent/skills/methods/references/visual.md"))
        ?.content ?? ""
    expect(root).toContain("load the HolyAgent `dev-server` skill")
    expect(devServer).toContain("Your final pass decides visual acceptance")
    expect(devServer).toContain("A report alone cannot establish a visual pass")
    expect(devServer).toContain("If captures are missing or unviewable")
    expect(reviewer).toContain("Report the viewport or frame, interaction and visible result")
    expect(reviewer).toContain(
      "an intermediate comparison only when it changes the evidence or risk",
    )
    expect(generated.some(({ path }) => path.endsWith("/visual-judging/SKILL.md"))).toBe(false)
  })

  test("has one source file that every generated place carries whole", () => {
    expect(materiality.length).toBeGreaterThan(200)
    for (const path of MATERIALITY_OUTPUTS) {
      const file = generated.find((candidate) => candidate.path.endsWith(path))
      expect({ path, carries: file?.content.includes(materiality) }).toEqual({
        path,
        carries: true,
      })
    }
  })

  test("is embedded by the build and ships no marker line", () => {
    for (const file of generated)
      expect({
        path: file.path,
        marker: file.content.split("\n").includes(MATERIALITY_MARKER),
      }).toEqual({ path: file.path, marker: false })
    for (const family of FAMILIES) {
      const sources = familySources(family).filter((path) =>
        read(`${familyDirectory(family)}/${path}`)
          .split("\n")
          .includes(MATERIALITY_MARKER),
      )
      expect({ family, sources: sources.toSorted() }).toEqual({
        family,
        sources: MATERIALITY_SOURCES,
      })
    }
    expect(
      INSTRUCTION_FILES.filter(
        (path) =>
          !FAMILIES.some((family) => path.startsWith(`${familyDirectory(family)}/`)) &&
          read(path).split("\n").includes(MATERIALITY_MARKER),
      ),
    ).toEqual([])
  })

  test("is restated by no other instruction source or generated prompt", () => {
    for (const path of INSTRUCTION_FILES) {
      if (FAMILIES.some((family) => path === `${familyDirectory(family)}/shared/materiality.md`))
        continue
      const text = read(path)
      for (const marker of DEFINITION_MARKERS)
        expect({ path, marker, found: text.includes(marker) }).toEqual({
          path,
          marker,
          found: false,
        })
    }
    for (const file of promptFiles) {
      const holds = MATERIALITY_OUTPUTS.some((path) => file.path.endsWith(path))
      for (const marker of DEFINITION_MARKERS)
        expect({ path: file.path, marker, found: file.content.includes(marker) }).toEqual({
          path: file.path,
          marker,
          found: holds,
        })
    }
  })

  test("embeds nothing into a source without the marker and fails on a second marker", () => {
    expect(run(embedMateriality("body\n", "definition", "a"))).toBe("body\n")
    expect(run(embedMateriality(`one\n${MATERIALITY_MARKER}\ntwo`, " definition \n", "a"))).toBe(
      "one\ndefinition\ntwo",
    )
    expect(() =>
      run(embedMateriality(`${MATERIALITY_MARKER}\n${MATERIALITY_MARKER}`, "definition", "a")),
    ).toThrow("at most once")
  })

  test("matches the marker line after trimming, so a stray space cannot ship it as a comment", () => {
    expect(run(embedMateriality(`one\n  ${MATERIALITY_MARKER} \ntwo`, "definition", "a"))).toBe(
      "one\ndefinition\ntwo",
    )
    expect(() =>
      run(embedMateriality(`${MATERIALITY_MARKER}\n\t${MATERIALITY_MARKER}  `, "definition", "a")),
    ).toThrow("at most once")
  })
})

describe("the rendered-design audit in every published skill", () => {
  for (const family of FAMILIES) {
    test(`${family} ships the audit, signature, dependency order and source credit on all four platforms`, () => {
      const host = family === "claude-5.5" ? "claude" : "pi"
      for (const name of DESIGN_SKILLS) {
        const body = read(
          `packages/integrations/${host}/dist/${host === "claude" ? "holyagent/skills/" : `skills/${family}/`}${name}/SKILL.md`,
        )
        for (const id of ["R-DESIGN-AUDIT", "R-DESIGN-SIGNATURE", "R-DESIGN-DEPENDENCIES"]) {
          const coverage = REQUIREMENT_COVERAGE[family][id]
          expect(coverage).toBeDefined()
          expect(body).toContain(coverage?.phrase ?? "missing coverage")
        }
        expect(body).toContain("Damir Sokolovsky")
        expect(body).toContain("https://github.com/heydamir/unslop/blob/")
        expect(body).toContain("https://creativecommons.org/licenses/by/4.0/")
      }
    })
  }
})

describe("the hover-diff and narrow-column checks in every published skill", () => {
  for (const family of FAMILIES) {
    test(`${family} asks every platform skill for distinct hover and pressed states and the web skill for a measured use of the desktop width`, () => {
      const host = family === "claude-5.5" ? "claude" : "pi"
      const body = (name: string) =>
        read(
          `packages/integrations/${host}/dist/${host === "claude" ? "holyagent/skills/" : `skills/${family}/`}${name}/SKILL.md`,
        )
      for (const name of DESIGN_SKILLS)
        for (const part of [
          "Every interactive element has distinct hover (where the platform has a pointer) and pressed states",
          "capture the element at rest, hovered and pressed",
          "report every element whose captures match",
        ])
          expect({ name, part, found: body(name).includes(part) }).toEqual({
            name,
            part,
            found: true,
          })
      for (const part of [
        "the layout uses the available width instead of a narrow column with large empty margins",
        "at a desktop viewport (for example 1440 px), measure the main content's width against the viewport",
        "report a narrow column that leaves empty space the design does not justify",
      ])
        expect({ part, found: body("web-design").includes(part) }).toEqual({ part, found: true })
    })
  }
})
