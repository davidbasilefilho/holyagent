import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { join, win32 } from "node:path"

import { Effect, Layer, Option } from "effect"

import { FileSystem, nodeFileSystem } from "../../core/src/ports/filesystem.ts"
import { doctor } from "../src/setup/doctor.ts"
import {
  INSTALL_COMMANDS,
  lookupSearchTool,
  searchToolLines,
  setupToolLine,
} from "../src/setup/search-tools.ts"
import { Shell } from "../src/setup/shell.ts"
import { setup } from "../src/setup/steps.ts"
import { fakeShell, scratch, writeCompleteSettings } from "./setup-fixture.ts"

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-search-tools-")
  home = made.directory
  remove = made.remove
  await writeCompleteSettings(join(home, ".claude"))
})
afterEach(() => remove())

const runDoctor = (
  shell: ReturnType<typeof fakeShell>,
  env: Record<string, string> = {},
  fix = false,
) =>
  Effect.runPromise(
    doctor({ HOME: home, DISPLAY: ":0", ...env }, { fix, cwd: home }).pipe(
      Effect.provide(shell.layer),
    ),
  )

const runSetup = (
  shell: ReturnType<typeof fakeShell>,
  extra: { env?: Record<string, string>; undo?: boolean } = {},
) =>
  Effect.runPromise(
    setup(
      { HOME: home, ...extra.env },
      {
        scope: "user",
        cwd: home,
        subagentCacheTtl: "1h",
        dryRun: false,
        skipCtx7: true,
        undo: extra.undo ?? false,
      },
    ).pipe(Effect.provide(shell.layer)),
  )

/** The lines that name rg or fd, whatever their marker. */
const searchLines = (lines: ReadonlyArray<string>) =>
  lines.filter((line) => /^(?:ok {3}|= |~ |FAIL )(?:rg|fd): /.test(line))

/** Every platform and its install command appears in the line. */
const expectInstallCommands = (line: string | undefined, tool: "rg" | "fd") => {
  if (process.platform === "win32") {
    const id = tool === "rg" ? "BurntSushi.ripgrep.MSVC" : "sharkdp.fd"
    expect(line).toContain(`winget install --exact --id ${id} --scope user`)
    expect(line).not.toContain("sudo")
    expect(line).toContain("open a new terminal")
    return
  }
  for (const [platform, ...commands] of INSTALL_COMMANDS) {
    expect(line).toContain(platform)
    for (const command of commands) expect(line).toContain(command)
  }
  expect(line).toContain("open a new terminal")
}

describe("holyagent doctor, rg and fd", () => {
  test("report each as ok with its path, and fd found as fdfind counts", async () => {
    const both = await runDoctor(fakeShell({ commands: ["bun", "ctx7", "rg", "fd"] }))
    expect(searchLines(both.lines)).toEqual(["ok   rg: /fake/bin/rg", "ok   fd: /fake/bin/fd"])
    const debian = await runDoctor(fakeShell({ commands: ["bun", "ctx7", "rg", "fdfind"] }))
    expect(searchLines(debian.lines)).toEqual([
      "ok   rg: /fake/bin/rg",
      "ok   fd: /fake/bin/fdfind",
    ])
    expect(both.ok && debian.ok).toBe(true)
  })

  test("a missing tool is a warning that names what stops and the install commands, not a failure", async () => {
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const report = await runDoctor(shell)
    expect(report.ok).toBe(true)
    const [rg, fd] = searchLines(report.lines)
    expect(rg).toStartWith("~ rg: rg not found on PATH")
    expect(fd).toStartWith("~ fd: fd or fdfind not found on PATH")
    expect(rg).toContain("`holyagent-cli rg`")
    expect(fd).toContain("`holyagent-cli fd`")
    expectInstallCommands(rg, "rg")
    expectInstallCommands(fd, "fd")
    expect(
      report.lines.some((line) => line.startsWith("FAIL rg") || line.startsWith("FAIL fd")),
    ).toBe(false)
  })

  test("only the missing tool warns, and --fix installs neither", async () => {
    const shell = fakeShell({ commands: ["bun", "ctx7", "rg"] })
    const report = await runDoctor(shell, {}, true)
    expect(searchLines(report.lines).map((line) => line.slice(0, 8))).toEqual([
      "ok   rg:",
      "~ fd: fd",
    ])
    expect(shell.calls).toEqual([])
  })

  test("Pi skips shell search diagnostics and standalone shell consumers keep them", async () => {
    const pi = await runDoctor(fakeShell({ commands: ["bun", "ctx7", "rg"] }), {
      HOLYAGENT_HOST: "pi",
    })
    expect(pi.lines.some((line) => line.startsWith("FAIL pi: not found on PATH"))).toBe(true)
    expect(searchLines(pi.lines)).toEqual([])
    const claude = await runDoctor(fakeShell({ commands: ["bun", "ctx7", "pi", "rg"] }), {
      HOLYAGENT_HOST: "claude",
    })
    expect(searchLines(claude.lines).map((line) => line.slice(0, 8))).toEqual([
      "ok   rg:",
      "~ fd: fd",
    ])
    const cloud = await runDoctor(fakeShell({ commands: ["bun"] }), {
      CLAUDE_CODE_REMOTE: "true",
    })
    expect(searchLines(cloud.lines)).toHaveLength(2)
  })
})

describe("holyagent setup, rg and fd", () => {
  test("report each as found with its path, before the settings lines", async () => {
    const report = await runSetup(fakeShell({ commands: ["bun", "rg", "fdfind"] }))
    expect(report.ok).toBe(true)
    expect(searchLines(report.lines)).toEqual([
      "= rg: found at /fake/bin/rg",
      "= fd: found at /fake/bin/fdfind",
    ])
    const settingsAt = report.lines.findIndex((line) => line.includes("settings.json"))
    expect(report.lines.indexOf("= rg: found at /fake/bin/rg")).toBeLessThan(settingsAt)
  })

  test("a missing tool is a hint with the install commands, runs nothing and keeps the report ok", async () => {
    const shell = fakeShell({ commands: ["bun"] })
    const report = await runSetup(shell)
    expect(report.ok).toBe(true)
    const [rg, fd] = searchLines(report.lines)
    expect(rg).toStartWith("~ rg: rg not found on PATH")
    expect(fd).toStartWith("~ fd: fd or fdfind not found on PATH")
    expect(rg).toContain("`holyagent-cli rg`")
    expect(fd).toContain("`holyagent-cli fd`")
    expectInstallCommands(rg, "rg")
    expectInstallCommands(fd, "fd")
    expect(shell.calls).toEqual([])
  })

  test("a Pi host skips standalone search diagnostics, and --undo does too", async () => {
    const pi = await runSetup(fakeShell({ commands: ["bun", "rg", "fd"] }), {
      env: { HOLYAGENT_HOST: "pi" },
    })
    expect(searchLines(pi.lines)).toEqual([])
    const undone = await runSetup(fakeShell({ commands: ["bun", "rg", "fd"] }), { undo: true })
    expect(searchLines(undone.lines)).toEqual([])
  })
})

describe("Windows standalone search resolution", () => {
  const env = { USERPROFILE: "C:\\Users\\Fixture", PATH: "C:\\trusted" }
  const cwd = "C:\\projects\\checkout"
  const mise = "C:\\trusted\\mise.exe"
  const install = win32.join(
    env.USERPROFILE,
    "mise",
    "installs",
    "aqua-burnt-sushi-ripgrep",
    "16.0.0",
  )
  const bin = win32.join(install, ".mise-bins", "rg.exe")
  const native = win32.join(install, "rg.exe")
  const fixture = (
    options: {
      readonly onPath?: string
      readonly rejected?: boolean
      readonly noMise?: boolean
      readonly badInventory?: boolean
      readonly resolved?: string
    } = {},
  ) => {
    const calls: ReadonlyArray<string>[] = []
    const shell = Layer.succeed(
      Shell,
      Shell.of({
        which: (command, whichOptions) =>
          Effect.succeed(
            command === "mise" && options.noMise !== true
              ? Option.some(mise)
              : command === "rg" && whichOptions?.directory === install
                ? Option.some(native)
                : command === "rg" && options.onPath !== undefined
                  ? Option.some(options.onPath)
                  : command === "rg" && options.rejected && whichOptions?.strict === undefined
                    ? Option.some(win32.join(cwd, "rg.cmd"))
                    : Option.none(),
          ),
        run: (command, args, runOptions) =>
          Effect.sync(() => {
            calls.push(args)
            expect(command).toBe(mise)
            expect(runOptions.cwd).toBe(env.USERPROFILE)
            expect(runOptions.env).toEqual({
              MISE_OFFLINE: "1",
              MISE_AUTO_INSTALL: "0",
              MISE_NOT_FOUND_AUTO_INSTALL: "0",
            })
            return {
              exitCode: 0,
              stderr: "",
              stdout: options.badInventory
                ? "not JSON"
                : args.includes("ls")
                  ? JSON.stringify([
                      { version: "16.0.0", install_path: install, installed: true, active: false },
                    ])
                  : JSON.stringify([{ name: "rg.exe", path: bin, symlink: true }]),
            }
          }),
      }),
    )
    const fs = Layer.succeed(
      FileSystem,
      FileSystem.of({
        ...nodeFileSystem,
        lstatSync: (() => {
          throw Object.assign(new Error("missing"), { code: "ENOENT" })
        }) as typeof nodeFileSystem.lstatSync,
        realpathSync: ((path: string) =>
          path === bin ? (options.resolved ?? native) : path) as typeof nodeFileSystem.realpathSync,
      }),
    )
    return {
      calls,
      run: (tool: "rg" | "fd" = "rg") =>
        Effect.runPromise(
          lookupSearchTool(env, cwd, tool, "win32").pipe(Effect.provide(shell), Effect.provide(fs)),
        ),
      lines: () =>
        Effect.runPromise(
          searchToolLines(env, cwd, setupToolLine, "win32").pipe(
            Effect.provide(shell),
            Effect.provide(fs),
          ),
        ),
    }
  }

  test("reuses a native executable on PATH before an installed mise copy", async () => {
    const path = "C:\\trusted\\rg.exe"
    const example = fixture({ onPath: path })
    expect(await example.run()).toEqual({ kind: "path", path })
    expect(example.calls).toEqual([])
  })

  test("reuses the actual installed executable without activating mise or changing PATH", async () => {
    const example = fixture()
    expect(await example.run()).toEqual({ kind: "mise", path: native })
    expect(example.calls).toEqual([
      ["--no-config", "ls", "--installed", "--json", "aqua:BurntSushi/ripgrep"],
      ["--no-config", "bin-paths", "--json", "aqua:BurntSushi/ripgrep@16.0.0"],
    ])
  })

  test("a repository-local path or an unverified mise target is not launched", async () => {
    const rejected = fixture({ rejected: true, noMise: true })
    expect(await rejected.run()).toEqual({ kind: "path-rejected" })
    expect((await rejected.lines())[0]).toContain(
      "put a native rg.exe in a trusted absolute directory",
    )
    expect(rejected.calls).toEqual([])
    expect(await fixture({ badInventory: true }).run()).toEqual({ kind: "mise-unverified" })
    expect(await fixture({ resolved: win32.join(cwd, "rg.exe") }).run()).toEqual({
      kind: "mise-unverified",
    })
  })

  test("missing advice names each matching user-scope Windows package", async () => {
    const [rg, fd] = await fixture({ noMise: true }).lines()
    expect(rg).toContain("winget install --exact --id BurntSushi.ripgrep.MSVC --scope user")
    expect(fd).toContain("winget install --exact --id sharkdp.fd --scope user")
    expect(rg).not.toContain("sharkdp.fd")
    expect(fd).not.toContain("sudo")
  })
})
