import { afterEach, describe, expect, test } from "bun:test"

import { chooseForm } from "@holyagent/core/setup/form.ts"

import { cells } from "../src/setup/tui/cells.ts"
import { capabilityOffers } from "../src/setup/tui/session.ts"
import { mount, type Mounted } from "./setup-tui-harness.ts"

let open: Mounted | undefined
const shown = async (options: Parameters<typeof mount>[0]) => {
  open = await mount(options)
  return open
}
afterEach(() => open?.destroy())

const NORMAL = chooseForm({ DISPLAY: ":0" }, undefined, "linux")
const OFFERS = capabilityOffers(NORMAL)

describe("the setup interface, capability rows", () => {
  test("Configure opens the browser-use menu", async () => {
    const initial = ["helium", "brave"]
    const screen = await shown({
      width: 84,
      height: 25,
      combined: true,
      t3: false,
      capabilities: OFFERS.filter(({ feature }) => feature === "browserUse" || feature === "todo"),
      browserIds: initial,
      browse: {
        state: "Fixture",
        profiles: [],
        browsers: [
          { id: "edge", name: "Microsoft Edge" },
          { id: "brave", name: "Brave" },
          { id: "helium", name: "Helium" },
        ],
      },
    })
    const row = () => screen.lines().find((line) => line.includes("Configure >"))
    const click = async (label: string) => {
      const lines = screen.lines()
      const y = lines.findIndex((line) => line.includes(label))
      expect(y).toBeGreaterThanOrEqual(0)
      const line = lines[y] ?? ""
      await screen.click(cells(line.slice(0, line.indexOf(label))), y)
    }
    const assertSubmenu = () => {
      expect(screen.lines()).toContain("BROWSER USE")
      expect(screen.lines()).toContain("❯ Disable browser-use")
      expect(screen.lines().join("\n")).toMatch(/\[ \] Microsoft Edge/)
      expect(screen.lines().join("\n")).toMatch(/\[x\] Brave/)
      expect(screen.lines().join("\n")).toMatch(/\[x\] Helium/)
    }
    expect(row()).toMatch(/^  browser-use {2,}Configure >$/)
    expect(screen.lines()).not.toContain("BROWSERS")

    await click("Configure >")
    assertSubmenu()
    await screen.keys("escape")
    expect(row()).toStartWith("❯ browser-use")
    await screen.keys("enter")
    assertSubmenu()
    await click("Back")
    expect(row()).toStartWith("❯ browser-use")
    await screen.keys("end", "enter")
    expect(screen.reviews[0]).toMatchObject({
      capabilities: { browserUse: true, todo: true },
      browseBrowserIds: initial,
    })
    expect(screen.applies).toEqual([])
  })

  test("Enter toggles the focused capability, and the review and apply get the switches", async () => {
    const screen = await shown({ width: 100, height: 50, capabilities: OFFERS })
    // The two T3 rows come first.
    await screen.keys("down", "down", "enter")
    expect(screen.lines().find((line) => line.startsWith("❯"))).toContain("subagents")
    expect(screen.lines().find((line) => line.startsWith("❯"))).toContain("[ ] disabled")
    await screen.keys("end", "enter")
    const [choices] = screen.reviews
    expect(choices?.capabilities["subagents"]).toBe(false)
    expect(choices?.capabilities["todo"]).toBe(true)
    const text = screen.lines().join("\n")
    expect(text).toContain("CAPABILITIES")
    expect(text).toContain("- subagents")
    expect(text).toContain("set to false (@tintinweb/pi-subagents removed)")
    expect(text).toContain("= todo")
  })
})
