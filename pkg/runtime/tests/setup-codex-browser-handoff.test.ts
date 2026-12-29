import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"

import type { Env } from "@holyagent/core/setup/environment.ts"
import { SetupFailure } from "@holyagent/core/setup/errors.ts"
import { Effect } from "effect"

import {
  CODEX_CHROME_STORE,
  type CodexBrowserHandoffOptions,
  type CodexBrowserOpen,
  detectCodexBrowserHandoff,
  openCodexBrowserHandoff,
} from "../src/setup/codex-browser-handoff.ts"
import { renderSetupResult, saveSetupResult } from "../src/setup/tui/result-file.ts"
import { fakeShell, scratch } from "./setup-fixture.ts"

const linux = { platform: "linux", cwd: "/fixture/project" } as const
const linuxEnv = { HOME: "/fixture/home", DISPLAY: ":0" }
const chrome = {
  id: "chrome",
  name: "Google Chrome",
  family: "chromium",
  executable: "/usr/bin/google-chrome",
} as const
const edge = {
  id: "edge",
  name: "Microsoft Edge",
  family: "chromium",
  executable: "/usr/bin/microsoft-edge",
} as const

const linuxDesktop = () =>
  fakeShell({
    commands: ["chatgpt"],
    respond: (line) =>
      line.startsWith("/usr/bin/dpkg-query ") ? { stdout: "installed 26.1109.1905-1" } : undefined,
  })

const simulatedBrowser = (fail = false) => {
  const calls: Array<{ command: string; args: ReadonlyArray<string>; cwd: string }> = []
  const open: CodexBrowserOpen = (command, args, { cwd }) =>
    Effect.suspend(() => {
      calls.push({ command, args, cwd })
      return fail ? Effect.fail(new SetupFailure({ message: "synthetic failure" })) : Effect.void
    })
  return { open, calls }
}

const detect = (
  shell: ReturnType<typeof fakeShell>,
  browsers: Parameters<typeof detectCodexBrowserHandoff>[1] = [chrome],
  env: Env = linuxEnv,
  options: CodexBrowserHandoffOptions = linux,
) =>
  Effect.runPromise(
    detectCodexBrowserHandoff(env, browsers, options).pipe(Effect.provide(shell.layer)),
  )

describe("official Codex desktop browser extension handoff", () => {
  test("the CLI or a bare command named chatgpt is insufficient evidence", async () => {
    const cliOnly = fakeShell({ commands: ["codex"] })
    expect(await detect(cliOnly)).toEqual({
      status: "unavailable",
      reason: "No supported local ChatGPT desktop installation was detected.",
    })
    expect(cliOnly.calls).toEqual([])
    const bare = fakeShell({ commands: ["chatgpt"], respond: () => ({ exitCode: 1 }) })
    expect(await detect(bare)).toMatchObject({ status: "unavailable" })
    expect(bare.calls.map(({ command }) => command)).toEqual([
      "/usr/bin/dpkg-query",
      "/usr/bin/rpm",
      "/usr/bin/pacman",
    ])
  })

  test.each([
    ["RPM", "/usr/bin/rpm", "chatgpt 26.1109.1905-1"],
    ["Arch", "/usr/bin/pacman", "chatgpt 26.1109.1905-1\n"],
  ])("recognizes the official %s package query", async (_, command, stdout) => {
    const shell = fakeShell({
      commands: ["chatgpt"],
      respond: (line) => (line.startsWith(`${command} `) ? { stdout } : { exitCode: 1 }),
    })
    expect(await detect(shell)).toMatchObject({
      status: "candidate",
      desktop: { version: "26.1109.1905-1" },
    })
  })

  test.each([
    ["headless", { HOME: linuxEnv.HOME }],
    ["cloud", { ...linuxEnv, CODEX_CAAS_SESSION_ID: "fixture" }],
    ["WSL", { ...linuxEnv, WSL_DISTRO_NAME: "Ubuntu" }],
    ["SSH", { ...linuxEnv, SSH_CONNECTION: "fixture" }],
    ["hosted automation", { ...linuxEnv, CI: "true" }],
  ])("does not offer or probe the desktop in %s", async (_, env) => {
    const shell = linuxDesktop()
    expect(await detect(shell, [chrome], env)).toMatchObject({ status: "unavailable" })
    expect(shell.calls).toEqual([])
  })

  test("distinguishes ChatGPT Classic on macOS from the app with the Codex bundle identity", async () => {
    const shell = fakeShell({
      commands: [],
      respond: (line) =>
        line.includes("CFBundleShortVersionString")
          ? { stdout: "26.1109.1905" }
          : { stdout: line.includes("/Codex.app/") ? "com.openai.codex" : "com.openai.chat" },
    })
    expect(await detect(shell, [edge], linuxEnv, { ...linux, platform: "darwin" })).toMatchObject({
      status: "candidate",
      desktop: { platform: "darwin", version: "26.1109.1905" },
      browsers: [{ id: "edge", name: "Microsoft Edge" }],
    })
    expect(shell.calls.map(({ command }) => command)).toEqual([
      "/usr/bin/plutil",
      "/usr/bin/plutil",
      "/usr/bin/plutil",
    ])
    expect(shell.calls[2]?.line).toContain("/Codex.app/Contents/Info.plist")
  })

  test("only an explicit offered selection can open a fixed official store", async () => {
    const shell = linuxDesktop()
    const offer = await detect(shell)
    if (offer.status !== "candidate") throw new Error("candidate was not detected")
    const changedStore = {
      ...offer,
      browsers: offer.browsers.map((choice) => ({
        ...choice,
        store: "https://unrelated.invalid/",
      })),
    } as unknown as typeof offer
    const browser = simulatedBrowser()
    const open = (choice: "chrome" | "edge" | undefined, env: Env = linuxEnv) =>
      Effect.runPromise(
        openCodexBrowserHandoff(env, changedStore, choice, { ...linux, open: browser.open }),
      )
    expect(await open(undefined)).toEqual({ ok: true, lines: [] })
    expect((await open("edge")).ok).toBe(false)
    expect((await open("chrome", { ...linuxEnv, CODEX_CAAS_SESSION_ID: "fixture" })).ok).toBe(false)
    expect(shell.calls).toHaveLength(1)
    const result = await open("chrome")
    expect(result.ok).toBe(true)
    expect(result.lines.join("\n")).toContain("pending in Google Chrome")
    expect(browser.calls).toEqual([
      {
        command: chrome.executable,
        args: [CODEX_CHROME_STORE],
        cwd: linuxEnv.HOME,
      },
    ])
  })

  test("the direct opener targets the exact profile and store without inheriting credentials and reports launch failures", async () => {
    const fixture = await scratch("holyagent-codex-handoff-")
    try {
      const executable = join(fixture.directory, "fixture browser.sh")
      const log = join(fixture.directory, "arguments")
      const env = { HOME: fixture.directory, DISPLAY: ":0", FIXTURE_API_TOKEN: "synthetic only" }
      const profileDirectory = join(fixture.directory, "Chromium data")
      await mkdir(join(profileDirectory, "Profile 2"), { recursive: true })
      await Bun.write(
        join(profileDirectory, "Local State"),
        JSON.stringify({ profile: { info_cache: { "Profile 2": {} } } }),
      )
      await writeFile(
        executable,
        '#!/bin/sh\n[ -z "${FIXTURE_API_TOKEN:-}" ] || exit 88\nprintf "%s\\n" "$#" "$@" > "${0%/*}/arguments"\n',
        { mode: 0o700 },
      )
      const offer = await detect(linuxDesktop(), [{ ...chrome, executable, profileDirectory }], env)
      const launch = () => Effect.runPromise(openCodexBrowserHandoff(env, offer, "chrome", linux))
      const result = await launch()
      expect(result.ok).toBe(true)
      for (let attempt = 0; attempt < 40 && !existsSync(log); attempt += 1) await Bun.sleep(10)
      expect(await readFile(log, "utf8")).toBe(
        `2\n--profile-directory=Profile 2\n${CODEX_CHROME_STORE}\n`,
      )
      const saved = await Effect.runPromise(saveSetupResult(result, false, env))
      if (saved.reportFile === undefined) throw new Error("expected a durable report")
      const summary = renderSetupResult(saved)
      const report = await Bun.file(saved.reportFile).text()
      for (const output of [summary, report]) {
        expect(output).toContain("pending in Google Chrome (Profile 2)")
        expect(output).toContain("Installation and connection are not verified")
      }
      await rm(executable)
      expect((await launch()).ok).toBe(false)
      await mkdir(executable)
      expect((await launch()).ok).toBe(false)
      await rm(executable, { recursive: true })
      await writeFile(executable, "#!/bin/sh\nexit 57\n", { mode: 0o700 })
      const failure = await Effect.runPromise(saveSetupResult(await launch(), false, env))
      if (failure.reportFile === undefined) throw new Error("expected a durable failure report")
      expect(failure.code).toBe(1)
      for (const output of [
        renderSetupResult(failure),
        await Bun.file(failure.reportFile).text(),
      ]) {
        expect(output).toContain("could not open the store in Google Chrome (Profile 2)")
        expect(output).not.toContain("pending in Google Chrome")
      }
    } finally {
      await fixture.remove()
    }
  })
})
