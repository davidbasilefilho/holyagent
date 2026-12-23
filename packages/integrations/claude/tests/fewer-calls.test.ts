import { beforeAll, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import { methodLine, ROLE_METHODS } from "../../../core/src/domain/methods.ts"
import { BASE_AGENTS, ROUTES } from "../../../core/src/domain/route.ts"
import { freshPlugin } from "./built.ts"

/** The text of every shipped agent and skill file, by its path inside the plugin. */
const files = new Map<string, string>()
let plugin = ""

/** One shipped file, with its line breaks as spaces so a phrase matches wherever it wraps. */
const text = (path: string): string => {
  const found = files.get(path)
  if (found === undefined) throw new Error(`the plugin ships no ${path}`)
  return found
}

beforeAll(async () => {
  plugin = await freshPlugin
  for (const folder of ["agents", "skills"])
    for (const name of await readdir(join(plugin, folder), { recursive: true }))
      if (name.endsWith(".md"))
        files.set(
          `${folder}/${name.replaceAll("\\", "/")}`,
          (await readFile(join(plugin, folder, name), "utf8")).replaceAll(/\s+/g, " "),
        )
})

/** Asserts that a shipped file states each rule and none of the wordings it replaced. */
const states = (path: string, rules: ReadonlyArray<string>, gone: ReadonlyArray<RegExp> = []) => {
  for (const rule of rules)
    expect({ path, rule, found: text(path).includes(rule) }).toEqual({ path, rule, found: true })
  for (const old of gone) expect(text(path)).not.toMatch(old)
}

const ROOT = "agents/holyagent.md"
const ORCHESTRATION = "skills/orchestration/SKILL.md"

describe("contradictions that cost calls stay fixed", () => {
  test("no shipped text has each writer run the full suite", () => {
    for (const [path, content] of files)
      expect({
        path,
        asks: /run everything here|each writer runs the full/i.test(content),
      }).toEqual({ path, asks: false })
    states(ORCHESTRATION, ["Merge branches in dependency order, then rebuild once"])
  })

  test("the design skills size the behavior checks to the actions the request names", () => {
    for (const platform of ["web", "mobile", "desktop", "tui"])
      states(`skills/${platform}-design/SKILL.md`, [
        "doing each action the request names by pointer and by keyboard, once at the widest size and once at the narrowest",
        "Build no general tester that presses every control at every size",
        "with no closing pass over what already passed",
      ])
  })

  test("the web skill counts what a product UI's first desktop view shows", () => {
    states("skills/web-design/SKILL.md", [
      "count what the first view shows at 1280 px wide",
      "tighten the scale and the header until most of the range shows",
    ])
  })

  test("a platform design skill is only for work that changes or judges what renders", () => {
    const design = /holyagent:(?:web|mobile|desktop|tui)-design/
    for (const { name, kind } of BASE_AGENTS) {
      const lines = text(`agents/${name}.md`)
        .split(/ (?=- )/)
        .filter((line) => design.test(line))
      const renders = kind !== "reader" && name !== "light-writer"
      expect({ name, lines: lines.length }).toEqual({ name, lines: renders ? 1 : 0 })
      for (const line of lines)
        expect(line).toMatch(/(?:alters|judge) what an interface renders and the brief names no/)
    }
  })

  test("open Intents that are not the user's request wait for the end, with no forced choice before the work", () => {
    states(
      ROOT,
      [
        "read before your first work step only those that may be the same work as the user's request, and continue a match without asking",
        "Leave the others until the requested work is done",
        "Never close one another live session may be using",
      ],
      [/With several Intents open/i, /read each one before your first work step/],
    )
  })

  test("parallel writers each keep their own worktree, and the shared-tree rules say it may be shared", () => {
    states(ORCHESTRATION, ["each writer in its own git worktree"])
    for (const { name, kind } of BASE_AGENTS)
      if (kind === "writer" || kind === "visual")
        states(
          `agents/${name}.md`,
          ["Other workers may share your tree"],
          [/Other workers share the tree/],
        )
  })
})

describe("the approved cuts", () => {
  test("a method reaches the specialist by path, for files the plugin ships", () => {
    const folder = join(plugin, "skills", "methods", "references")
    for (const { roleTask } of ROUTES) {
      const { always = [], when = [] } = ROLE_METHODS[roleTask]
      const line = methodLine(roleTask, folder)
      const named = [...always, ...when.map(({ file }) => file)]
      expect({ roleTask, line: line !== undefined }).toEqual({ roleTask, line: named.length > 0 })
      for (const file of named) {
        const path = join(folder, `${file}.md`)
        expect({ path, shipped: existsSync(path) }).toEqual({ path, shipped: true })
        expect(line).toContain(path)
      }
    }
  })

  test("a security re-review reads the repair and scans the branch again only for new attack surface or doubt", () => {
    states(
      "skills/methods/references/security-review.md",
      [
        "Start a first review with Claude Code's built-in `/security-review` in full",
        "or when you cannot tell whether it does",
      ],
      [/re-reviews included/],
    )
  })

  test("catch-up cleans up when asked to resume or clean, and asks after a question about status", () => {
    states("skills/catch-up/SKILL.md", [
      "The user's request to resume the work or to clean it up is their ask for the clean-up",
      "ask through AskUserQuestion before you close a pull request or remove a worktree",
      "Your root rules still decide every other push, merge and destructive step",
    ])
  })

  test("independent questions go in one call, and a decision that can change another goes first and alone", () => {
    states(
      "skills/asking-questions/SKILL.md",
      ["Put independent decisions in one AskUserQuestion call", "Ask alone, and first, a decision"],
      [/Ask one decision at a time/],
    )
    states("skills/user-busy/SKILL.md", ["independent decisions together"])
  })

  test("a writer saves a diff file only when its brief asks, and a long command runs in the foreground", () => {
    for (const { name, kind } of BASE_AGENTS) {
      if (kind !== "writer" && kind !== "visual") continue
      states(`agents/${name}.md`, [
        "When the brief asks for `diff-file` evidence",
        "Otherwise save none",
        "run a long command in the foreground with a timeout that covers it",
      ])
    }
  })

  test("the root answers a short documentation question itself and sends wider reading to a specialist", () => {
    states(ROOT, [
      "or about the documentation of a library, tool or product",
      "Librarian.lookup for one fact or Librarian.research for several sources",
    ])
  })

  test("the hover check covers one element of each kind of control", () => {
    states("skills/web-design/SKILL.md", ["One element of each kind of control is enough"])
  })

  test("a long file is read in the part the work needs, and a compaction rereads only what changes next", () => {
    states(ROOT, [
      "take the part the work needs in one call",
      "After a compaction, reread only the files you are about to change",
    ])
  })

  test("the captures of a view are read on one sheet in every design skill", () => {
    for (const platform of ["web", "mobile", "desktop", "tui"])
      states(`skills/${platform}-design/SKILL.md`, [
        "lay the captures of each view side by side on one sheet",
        "Open a single capture only for the first screen at the widest size and for a detail a sheet cannot settle",
        "Look at a view again only after a fix changed it",
      ])
  })

  test("the capture script measures what a still hides in every design skill", () => {
    for (const platform of ["web", "mobile", "desktop", "tui"])
      states(`skills/${platform}-design/SKILL.md`, [
        "Have the capture script measure each view too",
        "each box whose content is wider than the box",
        "that an open message or menu covers",
      ])
  })

  test("the scan joins the capture script and no walkthrough runs again at other sizes or before the report", () => {
    for (const platform of ["web", "mobile", "desktop", "tui"])
      states(`skills/${platform}-design/SKILL.md`, [
        "it runs the platform's automated accessibility scan where there is one and prints only what fails",
        "It reads each point it presses or drops on from the element's box",
        "get captures, not another run of the actions",
        "not even before the report or the commit",
      ])
  })

  test("a toast has a place of its own, a spanning item names itself once and focus keeps the view", () => {
    states("skills/web-design/SKILL.md", [
      "give it an empty corner or a strip of its own",
      "shows its title once, whole",
      "the view stays where the person was working",
      "or inside a panel",
    ])
  })

  test("focus outlives its control, placing starts where the item fits and a short item keeps its title", () => {
    states("skills/web-design/SKILL.md", [
      "focus moves to what replaced it or to the nearest related control",
      "It starts on the first place where the item fits, not on a taken one",
      "still shows its title readable on one line",
    ])
  })

  test("a dialog opens on its first field, a toast covers no needed control and placing ends with its item", () => {
    states("skills/web-design/SKILL.md", [
      "opens with the keyboard focus in its first field, not on its close button",
      "A toast appears where it covers no control the person needs next, at every width",
      "The placing mode ends, with its bar and preview, as soon as its item is placed, completed or removed",
    ])
  })
})
