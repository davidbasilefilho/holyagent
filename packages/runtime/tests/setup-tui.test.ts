import { afterEach, describe, expect, test } from "bun:test"

import { cells } from "../src/setup/tui/cells.ts"
import { mount, type Mounted } from "./setup-tui-harness.ts"

let open: Mounted | undefined
const shown = async (options: Parameters<typeof mount>[0]) => {
  open = await mount(options)
  return open
}
afterEach(() => open?.destroy())

const ROW = (text: string) => (line: string) => line.includes(text)
const clickText = async (screen: Mounted, text: string, exact = false) => {
  const lines = screen.lines()
  const row = lines.findIndex(exact ? (line) => line.replace(/^❯ /, "").trim() === text : ROW(text))
  expect(row).toBeGreaterThanOrEqual(0)
  const line = lines[row] ?? ""
  await screen.click(cells(line.slice(0, line.indexOf(text))), row)
}

describe("the setup interface, review and apply", () => {
  test("a long mixed conflict review keeps Replace focused without applying and supports both scroll controls", async () => {
    const width = 54
    const conflicts = Array.from({ length: 18 }, (_, index) => ({
      harness: index === 0 ? "Pi" : "Codex",
      file: `/isolated/managed-${index}.md`,
      detail: "Save the existing copy before replacing it.",
    }))
    const screen = await shown({
      width,
      height: 20,
      review: async () => ({ file: undefined, choices: [], always: [], conflicts }),
    })
    await clickText(screen, "Review choices")
    expect(screen.lines().join("\n")).toContain("❯ Apply and replace conflicts")
    expect(screen.lines().join("\n")).toContain("managed-0.md")
    expect(screen.applies).toEqual([])
    await screen.keys("pagedown")
    expect(screen.lines().join("\n")).not.toContain("managed-0.md")
    const rail = screen.lines().flatMap((line, row) => (/[█│]$/.test(line) ? [row] : []))
    expect(rail.length).toBeGreaterThan(0)
    await screen.click(width - 1, rail.at(-1) ?? -1)
    expect(screen.lines().join("\n")).toContain("managed-17.md")
    expect(screen.applies).toEqual([])
    await clickText(screen, "Keep current files", true)
    expect(screen.reviews.at(-1)?.keepManagedConflicts).toBe(true)
    expect(screen.lines().join("\n")).toContain("❯ Apply and keep current files")
    expect(screen.applies).toEqual([])
    await screen.keys("escape")
    expect(screen.outcomes).toEqual([{ _tag: "Cancelled" }])
  })

  test("only confirming the Replace action calls apply with the reviewed choice", async () => {
    const screen = await shown({
      width: 80,
      height: 24,
      review: async () => ({
        file: undefined,
        choices: [],
        always: [],
        conflicts: [
          { harness: "Pi", file: "/isolated/pi.json", detail: "One managed registration" },
        ],
      }),
    })
    await screen.keys("end", "enter")
    expect(screen.applies).toEqual([])
    const [reviewed] = screen.reviews
    if (reviewed === undefined) throw new Error("Expected reviewed choices")
    await screen.keys("enter")
    expect(screen.applies).toEqual([reviewed])
  })

  test("verified Codex desktop shows two distinct browser paths and the extension store is opt-in", async () => {
    const screen = await shown({
      width: 88,
      height: 22,
      combined: true,
      codexHome: "/isolated/profile",
      codexDesktop: {
        name: "ChatGPT desktop app",
        version: "26.1120",
        extensionBrowsers: [
          { id: "edge:Default", name: "Microsoft Edge (Default)" },
          { id: "edge:Profile 2", name: "Microsoft Edge (Profile 2)" },
        ],
      },
    })
    await screen.keys("left", "enter")
    expect(screen.lines().find(ROW("Codex In-App Browser"))).toContain("Built-in")
    expect(screen.lines().find(ROW("ChatGPT browser extension"))).toContain("[ ] Skip")
    await clickText(screen, "Codex In-App Browser")
    expect(screen.lines().join("\n")).toContain("has its own profile")
    await screen.keys("escape")
    await clickText(screen, "ChatGPT browser extension")
    expect(screen.lines().join("\n")).toContain("[x] Skip")
    await clickText(screen, "Open store in Microsoft Edge (Profile 2)")
    await screen.keys("escape")
    expect(screen.lines().find(ROW("ChatGPT browser extension"))).toContain("[x] Open store")
    expect(screen.applies).toHaveLength(0)
    await screen.keys("end", "enter")
    expect(screen.reviews[0]?.codexBrowserHandoff).toBe("edge:Profile 2")
    expect(screen.applies).toHaveLength(0)
  })

  test("retains multiple harnesses and Pi providers by keyboard without applying", async () => {
    const screen = await shown({ width: 80, height: 30, combined: true })
    const initial = screen.lines().join("\n")
    expect(initial).toMatch(/Kimi for Coding[^\n]*\[x\][^\n]*enabled/)
    expect(initial).toMatch(/OpenAI Codex[^\n]*\[ \][^\n]*disabled/)
    expect(initial).not.toMatch(/\[x\][^\n]*default/)
    await screen.keys("down", "down", "enter")
    const selected = screen.lines().join("\n")
    expect(selected).toMatch(/Kimi for Coding[^\n]*\[x\][^\n]*enabled/)
    expect(selected).toMatch(/OpenAI Codex[^\n]*\[x\][^\n]*enabled/)
    await screen.keys("right", "enter", "right")
    expect(screen.lines().join("\n")).toContain("Codex setup is not available")
    await screen.keys("right", "end", "enter")
    expect(screen.reviews).toEqual([
      {
        worktrees: true,
        deviceAccess: true,
        capabilities: {},
        harnesses: { pi: true, claude: true },
        piProviders: {
          providers: ["kimi-coding-global", "openai-codex"],
        },
      },
    ])
    expect(screen.applies).toEqual([])
  })

  test("goes through choices, back, apply and close using only the mouse", async () => {
    const screen = await shown({ width: 80, height: 36 })
    await clickText(screen, "New threads in worktrees")
    await clickText(screen, "Review choices")
    expect(screen.reviews).toEqual([{ worktrees: false, deviceAccess: true, capabilities: {} }])
    expect(screen.applies).toEqual([])
    await clickText(screen, "Back", true)
    await clickText(screen, "T3 Device Simulator")
    await clickText(screen, "Review choices")
    await clickText(screen, "Apply", true)
    expect(screen.applies).toEqual([{ worktrees: false, deviceAccess: false, capabilities: {} }])
    await clickText(screen, "Close (Enter or q)")
    expect(screen.outcomes.map(({ _tag }) => _tag)).toEqual(["Applied"])
  })

  test("confirming applies the choices once and shows the result; closing reports it", async () => {
    const screen = await shown({ width: 80, height: 24 })
    await screen.keys("down", "enter", "end", "enter", "enter")
    expect(screen.applies).toEqual([{ worktrees: false, deviceAccess: true, capabilities: {} }])
    const text = screen.lines().join("\n")
    expect(text).toContain("RESULT")
    expect(text).toContain("Setup finished.")
    expect(text).toContain("CHANGES\nt3 settings")
    expect(text).not.toContain("defaultThreadEnvMode")
    expect(screen.outcomes).toEqual([])
    await screen.click(3, 2)
    expect(screen.lines().join("\n")).toContain("+ t3 settings: added defaultThreadEnvMode")
    await screen.click(3, 1)
    expect(screen.outcomes).toEqual([
      {
        _tag: "Applied",
        applied: { ok: true, lines: ["+ t3 settings: added defaultThreadEnvMode"] },
      },
    ])
  })

  test("an apply that rejects is shown as a failed setup line", async () => {
    const screen = await shown({
      width: 80,
      height: 24,
      apply: () => Promise.reject(new Error("the process was killed")),
    })
    await screen.keys("end", "enter", "enter", "d")
    expect(screen.lines().join("\n")).toContain("! setup: the process was killed")
  })

  test("a review that cannot be read offers Back and Cancel only", async () => {
    const screen = await shown({
      width: 80,
      height: 24,
      review: () => Promise.reject(new Error("settings.json is not a JSON object")),
    })
    await screen.keys("end", "enter")
    const text = screen.lines().join("\n")
    expect(text).toContain("settings.json is not a JSON object")
    expect(text).not.toContain("Apply")
    await screen.keys("enter")
    expect(screen.lines()[3]).toBe("T3 CODE")
    expect(screen.applies).toEqual([])
  })
})

describe("the setup interface, cancel", () => {
  test.each([["escape"], ["ctrl-c"], ["q"]])(
    "%s on the choices cancels and runs nothing",
    async (key) => {
      const screen = await shown({ width: 80, height: 24 })
      await screen.keys("enter", key)
      expect(screen.outcomes).toEqual([{ _tag: "Cancelled" }])
      expect(screen.reviews).toEqual([])
      expect(screen.applies).toEqual([])
    },
  )

  test.each([["escape"], ["ctrl-c"]])("%s on the review cancels and runs no apply", async (key) => {
    const screen = await shown({ width: 80, height: 24 })
    await screen.keys("end", "enter", key)
    expect(screen.outcomes).toEqual([{ _tag: "Cancelled" }])
    expect(screen.applies).toEqual([])
  })

  test("a slow step shows real transitions, keeps time, and accepts Ctrl+C", async () => {
    const install = Promise.withResolvers<void>()
    const next = Promise.withResolvers<void>()
    const harness = { index: 1, total: 2, label: "Pi / T3 Code" }
    const screen = await shown({
      width: 42,
      height: 20,
      apply: async (_choices, signal, report) => {
        report?.({ harness, phase: { index: 1, total: 2, label: "Pi packages" } })
        report?.({
          harness,
          phase: { index: 1, total: 2, label: "Pi packages", activity: "Installing npm:tool@1.0" },
        })
        await install.promise
        report?.({ harness, phase: { index: 2, total: 2, label: "Pi tool settings" } })
        await next.promise
        signal.throwIfAborted()
        return { ok: true, lines: [] }
      },
    })
    const text = () => screen.lines().join("\n")
    await screen.keys("end", "enter", "enter")
    expect(text()).toContain("APPLYING")
    expect(text()).toContain("Harness 1 of 2: Pi / T3 Code")
    expect(text()).toContain("Step 1 of 2: Pi packages")
    expect(text()).toContain("Installing npm:tool@1.0")
    expect(text()).not.toContain("Step 2 of 2")
    await Bun.sleep(1250)
    await screen.keys("escape", "down")
    expect(text()).toMatch(/Elapsed [1-9]\d*s/)
    expect(text()).toContain("Step 1 of 2: Pi packages")
    expect(screen.outcomes).toEqual([])
    expect(screen.signals[0]?.aborted).toBe(false)
    install.resolve()
    await screen.settle()
    expect(text()).toContain("Step 2 of 2: Pi tool settings")
    expect(text()).not.toContain("Installing npm:tool@1.0")
    await screen.keys("ctrl-c")
    expect(screen.outcomes).toEqual([{ _tag: "Interrupted" }])
    expect(screen.signals[0]?.aborted).toBe(true)
    next.resolve()
    await screen.settle()
    expect(screen.outcomes).toEqual([{ _tag: "Interrupted" }])
    expect(text()).not.toContain("Setup finished")
  })
})

describe("the setup interface, look", () => {
  test("a locale that is not UTF-8 gets ASCII glyphs only", async () => {
    const screen = await shown({
      width: 80,
      height: 24,
      env: { TERM: "xterm-256color", LANG: "C" },
    })
    await screen.keys("end", "enter")
    for (const line of screen.lines()) expect(line).toMatch(/^[\x20-\x7e]*$/)
    expect(screen.lines()[0]).toBe("HolyAgent  -  setup")
    expect(screen.lines().join("\n")).toContain("> Apply")
  })

  test("at 40 columns no line is cut off, the key hint wraps whole and the focus row fits", async () => {
    const screen = await shown({ width: 40, height: 20 })
    const lines = screen.lines()
    expect(lines[1]).toBe("↑/↓ or j/k focus   Enter select")
    expect(lines[2]).toBe("Esc cancel")
    expect(lines.some((line) => line.includes("❯ T3 Device Simulator"))).toBe(true)
    expect(lines.some((line) => line.includes("New threads in worktrees"))).toBe(true)
    for (const line of lines) expect(cells(line)).toBeLessThanOrEqual(40)
    await screen.keys("end", "enter")
    const review = screen.lines()
    expect(review.length).toBeLessThanOrEqual(20)
    expect(review.join("\n")).toContain("❯ Apply")
    expect(review.join("\n")).toContain("PgDn for more")
    for (const line of review) expect(cells(line)).toBeLessThanOrEqual(40)
  })
})
