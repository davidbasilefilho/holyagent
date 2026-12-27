import { describe, expect, test } from "bun:test"
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { findChromium, PREINSTALLED_BROWSERS } from "@holyagent/core/setup/chromium.ts"

// A file system of a few paths, written with `/`: `exists` and `list` answer from it for a path in
// either separator, so the fixture is the same on every host.
const slashed = (path: string) => path.replaceAll("\\", "/")
const machine = (files: ReadonlyArray<string>) => ({
  exists: (path: string) => files.includes(slashed(path)),
  list: (folder: string) => [
    ...new Set(
      files
        .filter((file) => file.startsWith(`${slashed(folder)}/`))
        .map((file) => file.slice(folder.length + 1).split("/")[0] ?? ""),
    ),
  ],
})

// No command is on the PATH unless a test says so, so that the host's own PATH never decides.
const find = (
  env: Record<string, string>,
  files: ReadonlyArray<string>,
  platform: string = "linux",
  which: (command: string) => string | undefined = () => undefined,
) => findChromium(env, platform, machine(files).exists, machine(files).list, which)

describe("the Chromium a machine provides for the headless browser", () => {
  test("is the chromium entry of the preinstalled browsers folder when it exists", () => {
    expect(find({}, [`${PREINSTALLED_BROWSERS}/chromium`])).toBe(
      `${PREINSTALLED_BROWSERS}/chromium`,
    )
  })

  test("else the newest chromium build in it, by its revision and not its name", () => {
    const files = [
      `${PREINSTALLED_BROWSERS}/chromium-999/chrome-linux64/chrome`,
      `${PREINSTALLED_BROWSERS}/chromium-1243/chrome-linux64/chrome`,
      `${PREINSTALLED_BROWSERS}/chromium_headless_shell-1300/chrome-linux/headless_shell`,
    ]
    expect(find({}, files)).toBe(`${PREINSTALLED_BROWSERS}/chromium-1243/chrome-linux64/chrome`)
  })

  test("finds the executable where Playwright puts it on each platform", () => {
    expect(
      find(
        {},
        [`${PREINSTALLED_BROWSERS}/chromium-1/chrome-mac/Chromium.app/Contents/MacOS/Chromium`],
        "darwin",
      ),
    ).toBe(`${PREINSTALLED_BROWSERS}/chromium-1/chrome-mac/Chromium.app/Contents/MacOS/Chromium`)
    expect(find({}, [`${PREINSTALLED_BROWSERS}/chromium-1/chrome-win/chrome.exe`], "win32")).toBe(
      "\\opt\\pw-browsers\\chromium-1\\chrome-win\\chrome.exe",
    )
  })

  test("PLAYWRIGHT_BROWSERS_PATH names the only folder looked in, and 0 or empty leave the default", () => {
    const files = ["/custom/chromium", `${PREINSTALLED_BROWSERS}/chromium`]
    expect(find({ PLAYWRIGHT_BROWSERS_PATH: "/custom" }, files)).toBe("/custom/chromium")
    expect(find({ PLAYWRIGHT_BROWSERS_PATH: "/elsewhere" }, files)).toBeUndefined()
    expect(find({ PLAYWRIGHT_BROWSERS_PATH: "0" }, files)).toBe(`${PREINSTALLED_BROWSERS}/chromium`)
    expect(find({ PLAYWRIGHT_BROWSERS_PATH: "" }, files)).toBe(`${PREINSTALLED_BROWSERS}/chromium`)
  })

  test("a configured path that does not exist is no Chromium, and no other one stands in for it", () => {
    const files = [`${PREINSTALLED_BROWSERS}/chromium`]
    expect(find({ HOLYAGENT_CHROMIUM_PATH: "/mine/gone" }, files)).toBeUndefined()
    expect(find({ PLAYWRIGHT_MCP_EXECUTABLE_PATH: "/old/gone" }, files)).toBeUndefined()
  })

  test("the PATH lookup reads the environment it is given", () => {
    const folder = mkdtempSync(join(tmpdir(), "holyagent-chromium-"))
    try {
      const name = process.platform === "win32" ? "fake-chromium.cmd" : "fake-chromium"
      const file = join(folder, name)
      writeFileSync(file, "")
      chmodSync(file, 0o755)
      const env = { HOLYAGENT_CHROMIUM_PATH: "fake-chromium", PATH: folder }
      expect(findChromium(env, process.platform)).toBe(file)
      expect(findChromium({ ...env, PATH: join(folder, "elsewhere") })).toBeUndefined()
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
