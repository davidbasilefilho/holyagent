import { describe, expect, test } from "bun:test"
import { join } from "node:path"

import { Effect } from "effect"

import { REQUIREMENT_COVERAGE } from "../src/instructions/coverage.ts"
import {
  FAMILIES,
  FAMILY_BASES,
  familyFile,
  folderOf,
  GUIDE_FILE,
  INSTRUCTIONS_ROOT,
  isMirrored,
  REQUIREMENTS_FOLDER,
} from "../src/instructions/families.ts"
import { listTree, parseRequirements, REQUIREMENT_ID } from "../src/instructions/requirements.ts"
import { familyPaths, isClaude, readFamily } from "./family-files.ts"

const REPOSITORY = join(import.meta.dir, "../../..")

const mirroredFiles = (name: string) =>
  Effect.runPromise(listTree(folderOf(name))).then(({ files }) => files.filter(isMirrored))
const text = (path: string) => Bun.file(path).text()

/** Every requirements file with the ids it defines and the ones it refers to. */
const requirementFiles = async () =>
  Promise.all(
    (await mirroredFiles(REQUIREMENTS_FOLDER)).map(async (file) => ({
      file,
      ...parseRequirements(await text(join(folderOf(REQUIREMENTS_FOLDER), file))),
    })),
  )

describe("requirements parser", () => {
  test("reads definitions and references and ignores every other line", () => {
    expect(
      parseRequirements(
        [
          "Prose before.",
          "- R-ONE: first",
          "- R-TWO-PART: second",
          "- R-EMPTY:",
          "- not a requirement: text",
          "- See: R-ONE, R-OTHER",
          "  - R-NESTED: indented",
        ].join("\n"),
      ),
    ).toEqual({ ids: ["R-ONE", "R-TWO-PART"], references: ["R-ONE", "R-OTHER"] })
  })

  test("reads CRLF line endings the same as LF", () => {
    const lf = parseRequirements("- R-A: x\n- See: R-A\n")
    expect(parseRequirements("- R-A: x\r\n- See: R-A\r\n")).toEqual(lf)
    expect(lf).toEqual({ ids: ["R-A"], references: ["R-A"] })
  })

  test("mirrors Markdown files only, and not the guide", () => {
    expect(isMirrored("root/identity.md")).toBe(true)
    expect(isMirrored("skills/x/SKILL.md")).toBe(true)
    expect(isMirrored("root-core.ts")).toBe(false)
    expect(isMirrored(GUIDE_FILE)).toBe(false)
  })
})

describe("requirements tree", () => {
  test("defines each requirement id once, in the shape of an id", async () => {
    const files = await requirementFiles()
    const ids = files.flatMap((entry) => entry.ids)
    expect(ids.length).toBeGreaterThan(0)
    for (const id of ids)
      expect({ id, valid: REQUIREMENT_ID.test(id) }).toEqual({ id, valid: true })
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([])
  })

  test("holds the web-design rules for the defects a render shows, with the capture frames that show them", async () => {
    const web = (await requirementFiles()).find(({ file }) => file === "skills/web-design/SKILL.md")
    expect(web?.ids.toSorted()).toEqual([
      "R-WEB-ALIGNMENT",
      "R-WEB-BRIEF-FEATURES",
      "R-WEB-BUILD-TIME",
      "R-WEB-CAPTURE-FRAMES",
      "R-WEB-CONTEXT-MENU",
      "R-WEB-CONTROL-STATES",
      "R-WEB-DESKTOP-FILL",
      "R-WEB-DESKTOP-LAYOUT",
      "R-WEB-DESKTOP-WIDTH",
      "R-WEB-DIRECT-TOGGLE",
      "R-WEB-KEYBOARD-DRAG",
      "R-WEB-ONE-STEP",
      "R-WEB-PHONE-CHROME",
      "R-WEB-ROUTE-ENTRY",
      "R-WEB-SYSTEM-CHARACTER",
      "R-WEB-TARGET-SIZE",
      "R-WEB-TOUCH-TARGET",
      "R-WEB-UX-SCOPE",
      "R-WEB-VERTICAL-SPACE",
    ])
    const text = await Bun.file(
      join(folderOf(REQUIREMENTS_FOLDER), "skills/web-design/SKILL.md"),
    ).text()
    for (const rule of [
      "fixed and sticky chrome (bars, trays, floating buttons) together leave most of the viewport to content and never hide it",
      "A keyboard alternative to drag shows its preview, keeps the preview scrolled into view, and says so when a drop collides with other content",
      "Pointer targets are at least 24 by 24 px, including shapes drawn on charts or dials",
      "Where touch is the input (any phone width, or a coarse pointer), targets are at least 44 by 44 px",
      "At desktop widths the layout uses the available width instead of a narrow column with large empty margins, keeps using it on a wider screen (for example 1920 px) and gives a progress bar or rule that heads the page its whole span, verified by a narrow-column check: at a desktop viewport (for example 1440 px) measure the main content's width against the viewport and report a narrow column that leaves empty space the design does not justify",
      "Every feature the brief names, motion included, is present in every variant or vision of the page",
      "a phone capture mid-scroll with the fixed chrome in place and, where something drags, a keyboard drag sequence frame with its preview showing",
      "(R-DESIGN-WORK-OBJECT)",
      "the work fills the viewport's height as well as its width",
      "The design system is judged on its quality as well as its consistency",
      "A page or route has a short entry transition when it loads or the route changes",
    ])
      expect({ rule, stated: text.includes(rule) }).toEqual({ rule, stated: true })
  })

  test("holds the rules that fit every platform in the shared design core, where each design skill gets them", async () => {
    const core = (await requirementFiles()).find(({ file }) => file === "design-core/core.md")
    expect(core?.ids).toEqual(
      expect.arrayContaining([
        "R-DESIGN-PRIMARY-ACTION",
        "R-DESIGN-SUMMARY-AGREES",
        "R-DESIGN-DIALOG-FIT",
        "R-DESIGN-MARKER-CLEAR",
      ]),
    )
  })

  test("holds the UI and UX rules of each platform design skill, with their boundaries and capture frames", async () => {
    const files = await requirementFiles()
    const rules: Readonly<
      Record<
        string,
        { readonly ids: ReadonlyArray<string>; readonly stated: ReadonlyArray<string> }
      >
    > = {
      "skills/web-design/SKILL.md": {
        ids: [
          "R-WEB-ALIGNMENT",
          "R-WEB-CONTEXT-MENU",
          "R-WEB-CONTROL-STATES",
          "R-WEB-DIRECT-TOGGLE",
          "R-WEB-ONE-STEP",
          "R-WEB-UX-SCOPE",
        ],
        stated: [
          "no border, ring or underline outside it",
          "neither runs past the control toward its container's ends nor curves round the corners of a shape nobody sees",
          "A tooltip sits clear of its control",
          "The keyboard focus ring is the exception",
          "along the edges and baselines that elements share",
          "changes state directly on each press",
          "a dropdown is for a choice too long to cycle through",
          "opens the same actions at the pointer",
          "never the only one",
          "sits where it is used and takes one step",
          "a rare or destructive action may take more",
        ],
      },
      "skills/desktop-design/SKILL.md": {
        ids: [
          "R-DESKTOP-ALIGNMENT",
          "R-DESKTOP-CAPTURE-FRAMES",
          "R-DESKTOP-CONTEXT-MENU",
          "R-DESKTOP-CONTROL-STATES",
          "R-DESKTOP-DIRECT-TOGGLE",
          "R-DESKTOP-ONE-STEP",
          "R-DESKTOP-UX-SCOPE",
        ],
        stated: [
          "no border, ring or underline outside it",
          "a secondary click on the item's information or on its dropdown trigger",
          "changes state directly on each activation",
        ],
      },
      "skills/mobile-design/SKILL.md": {
        ids: [
          "R-MOBILE-ALIGNMENT",
          "R-MOBILE-CAPTURE-FRAMES",
          "R-MOBILE-CONTEXT-MENU",
          "R-MOBILE-DIRECT-TOGGLE",
          "R-MOBILE-ONE-STEP",
          "R-MOBILE-TARGET-SIZE",
          "R-MOBILE-UX-SCOPE",
        ],
        stated: [
          "also opens them as a context menu on long press",
          "a gesture never replaces a visible control",
          "changes state directly on each tap",
        ],
      },
      "skills/tui-design/SKILL.md": {
        ids: [
          "R-TUI-ALIGNMENT",
          "R-TUI-CAPTURE-FRAMES",
          "R-TUI-DIRECT-TOGGLE",
          "R-TUI-ONE-STEP",
          "R-TUI-UX-SCOPE",
        ],
        stated: ["by display cell", "changes state directly on each press of its key"],
      },
    }
    for (const [file, { ids, stated }] of Object.entries(rules)) {
      const entry = files.find((candidate) => candidate.file === file)
      for (const id of ids)
        expect({ file, id, defined: entry?.ids.includes(id) }).toEqual({ file, id, defined: true })
      const body = await text(join(folderOf(REQUIREMENTS_FOLDER), file))
      for (const phrase of [
        "The skill covers UX as well as UI",
        "rules of thumb with a boundary, not one uniform style",
        "need not look or behave alike",
        ...stated,
      ])
        expect({ file, phrase, stated: body.includes(phrase) }).toEqual({
          file,
          phrase,
          stated: true,
        })
    }
  })

  test("refers only to ids that another file defines", async () => {
    const files = await requirementFiles()
    for (const { file, references } of files)
      for (const id of references) {
        const owners = files.filter((entry) => entry.ids.includes(id))
        expect({ file, id, defined: owners.length === 1 && owners[0]?.file !== file }).toEqual({
          file,
          id,
          defined: true,
        })
      }
  })

  test("holds a guide in every family folder, listed or not, and nothing else in an unlisted one", async () => {
    const { directories } = await Effect.runPromise(listTree(INSTRUCTIONS_ROOT))
    const families = directories.filter(
      (path) => !path.includes("/") && path !== REQUIREMENTS_FOLDER,
    )
    expect(families.length).toBeGreaterThanOrEqual(FAMILIES.length)
    for (const family of families) {
      const { files } = await Effect.runPromise(listTree(folderOf(family)))
      expect({ family, guide: files.includes(GUIDE_FILE) }).toEqual({ family, guide: true })
      if (!(FAMILIES as ReadonlyArray<string>).includes(family))
        expect({ family, files }).toEqual({ family, files: [GUIDE_FILE] })
    }
    for (const family of FAMILIES) expect(families).toContain(family)
  })
})

describe.each(FAMILIES)("family %s", (family) => {
  test("has a requirements file for each of its Markdown files, its base's included, and no other file", async () => {
    const own = familyPaths(family).filter(isMirrored)
    const required = await mirroredFiles(REQUIREMENTS_FOLDER)
    expect({
      withoutRequirements: own.filter((file) => !required.includes(file)),
      withoutFile: required.filter((file) => !own.includes(file)),
    }).toEqual({ withoutRequirements: [], withoutFile: [] })
  })

  test("covers every requirement id and no id that no requirement defines", async () => {
    const ids = (await requirementFiles()).flatMap((entry) => entry.ids)
    const covered = Object.keys(REQUIREMENT_COVERAGE[family])
    expect({
      uncovered: ids.filter((id) => !covered.includes(id)).toSorted(),
      unknown: covered.filter((id) => !ids.includes(id)).toSorted(),
    }).toEqual({ uncovered: [], unknown: [] })
  })

  test("holds the phrase of each covering entry in the file the entry names", async () => {
    for (const [id, entry] of Object.entries(REQUIREMENT_COVERAGE[family])) {
      const path =
        "section" in entry ? familyFile(family, entry.section) : join(REPOSITORY, entry.carriedBy)
      if ("section" in entry)
        expect({ id, mirrored: isMirrored(entry.section) }).toEqual({ id, mirrored: true })
      const file = Bun.file(path)
      expect({ id, path, exists: await file.exists() }).toEqual({ id, path, exists: true })
      expect({ id, path, holds: (await file.text()).includes(entry.phrase) }).toEqual({
        id,
        path,
        holds: true,
      })
    }
  })
})

describe("a family that inherits", () => {
  const inheriting = FAMILIES.flatMap((family) => {
    const base = FAMILY_BASES[family]
    return base === undefined ? [] : [{ family, base }]
  })

  test("holds no file that repeats its base's, so a rule both share is written once", async () => {
    expect(inheriting.length).toBeGreaterThan(0)
    for (const { family, base } of inheriting) {
      const repeated: Array<string> = []
      for (const file of await mirroredFiles(family))
        if (readFamily(base, file) === (await text(join(folderOf(family), file))))
          repeated.push(file)
      expect({ family, repeated }).toEqual({ family, repeated: [] })
    }
  })

  test("gives its own file where it has one and its base's for the rest", () => {
    expect(familyFile("claude-5.6", "root/task-list.md")).toBe(
      join(folderOf("claude-5.6"), "root/task-list.md"),
    )
    expect(familyFile("claude-5.6", "root/asking.md")).toBe(
      join(folderOf("claude-5.5"), "root/asking.md"),
    )
    // Without a base, a missing file is the family's own to report.
    expect(familyFile("gpt-6", "root/absent.md")).toBe(join(folderOf("gpt-6"), "root/absent.md"))
  })
})

describe("commit workflow by harness", () => {
  test("requires the commit wrapper only in Claude Code and scopes author setup to its web sessions", async () => {
    for (const claude of FAMILIES.filter(isClaude)) {
      expect(readFamily(claude, "root/identity.md")).toContain(
        "commit with `holyagent-cli vcs commit -m <headline> [-m <body>] -- <paths…>`",
      )
      expect(readFamily(claude, "session-cloud-identity.md")).toContain(
        "holyagent-cli vcs identity --name",
      )
    }
    for (const family of FAMILIES.filter((name) => !isClaude(name))) {
      const folder = folderOf(family)
      expect(await Bun.file(join(folder, "root/identity.md")).text()).toMatch(
        /record accepted work according to the version control rules/i,
      )
      expect(await Bun.file(join(folder, "root/version-control.md")).text()).toMatch(
        /Use (?:`git commit` for commits|plain Git for commits)/,
      )
      for (const path of [
        "root/identity.md",
        "root/version-control.md",
        "root/user-messages.md",
        "session-cloud-identity.md",
        "skills/state-mode/SKILL.md",
      ]) {
        expect(await Bun.file(join(folder, path)).text()).not.toMatch(/vcs (commit|identity)\b/)
      }
    }
  })
})
