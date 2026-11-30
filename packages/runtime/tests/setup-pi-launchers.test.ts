import { expect, test } from "bun:test"
import { type Stats, writeFileSync } from "node:fs"
import { mkdir } from "node:fs/promises"
import { dirname, join, win32 } from "node:path"

import { Effect } from "effect"

import { FileSystem, nodeFileSystem } from "../../core/src/ports/filesystem.ts"
import {
  hasPiLauncher,
  PiProbeTransport,
  type PiProbeRequest,
  probePiHost,
  resolveT3PiProfile,
  runVerifiedPi,
} from "../../core/src/setup/pi-host.ts"
import type { Report } from "../../core/src/setup/report.ts"
import { setup } from "../../core/src/setup/steps.ts"
import { Shell, shellLive } from "../src/setup/shell.ts"
import { fakeShell, fixturePiProbe, scratch } from "./setup-fixture.ts"

const home = "C:\\Users\\Pi Test"
const checkout = "D:\\checkout"
const work = win32.join(checkout, "packages")
const transient = win32.join(
  home,
  "AppData",
  "Local",
  "Temp",
  "bunx-3218864598-holyagent@dev",
  "node_modules",
  ".bin",
)
const global = win32.join(home, ".bun", "bin")
const first = "C:\\first"
const second = "C:\\second"
const settings = win32.join(home, ".t3", "userdata", "settings.json")

const missing = () => Object.assign(new Error("not found"), { code: "ENOENT" })
const pi = (directory: string) => win32.join(directory, "pi.exe")

const simulatedWindows = ({
  launchers,
  incompatible,
  t3,
  aliases,
}: {
  readonly launchers: ReadonlyArray<string>
  readonly incompatible?: string
  readonly t3?: unknown
  readonly aliases?: Readonly<Record<string, string>>
}) => {
  const files = new Set<string>()
  const folders = new Set<string>()
  const addDirectory = (path: string) => {
    for (let name = path; ; name = win32.dirname(name)) {
      folders.add(name)
      if (name === win32.dirname(name)) break
    }
  }
  for (const item of [home, work]) addDirectory(item)
  for (const file of [
    ...launchers,
    win32.join(checkout, ".git"),
    ...(t3 === undefined ? [] : [settings]),
  ]) {
    files.add(file)
    addDirectory(win32.dirname(file))
  }
  const lookup = (path: string) => {
    if (!files.has(path) && !folders.has(path)) throw missing()
    return {
      isDirectory: () => folders.has(path),
      isFile: () => files.has(path),
      isSymbolicLink: () => false,
      size: 10,
    } as Stats
  }
  const fs = FileSystem.of({
    ...nodeFileSystem,
    lstatSync: ((path: string) => lookup(path)) as typeof nodeFileSystem.lstatSync,
    statSync: ((path: string) => lookup(path)) as typeof nodeFileSystem.statSync,
    stat: (async (path: string) => lookup(path)) as typeof nodeFileSystem.stat,
    accessSync: (path) => {
      lookup(String(path))
    },
    existsSync: (path) => files.has(String(path)) || folders.has(String(path)),
    realpathSync: ((path: string) => {
      lookup(path)
      return aliases?.[path] ?? path
    }) as typeof nodeFileSystem.realpathSync,
    readFile: (async (file: string) => {
      if (file !== settings || t3 === undefined) throw missing()
      return JSON.stringify(t3)
    }) as unknown as typeof nodeFileSystem.readFile,
  })
  const requests: PiProbeRequest[] = []
  const transport = PiProbeTransport.of({
    run: (request) =>
      Effect.sync(() => {
        requests.push(request)
        if (request.executable === incompatible && request.stdin !== undefined)
          return {
            exitCode: 1,
            stdout: "synthetic-stdout-never-print",
            stderr: "synthetic-stderr-never-print",
          }
        return {
          ...fixturePiProbe(request),
          ...(request.args[0] === "--version" ? { stdout: "1.6.0" } : {}),
        }
      }),
  })
  const env = {
    USERPROFILE: home,
    Path: [transient, first, second, win32.join(checkout, "scripts"), "."].join(";"),
    OPENAI_API_KEY: "synthetic-secret-never-pass",
    NODE_OPTIONS: "--require=synthetic-never-load",
  }
  const options = { cwd: work, platform: "win32" as const, t3Settings: settings }
  const probe = () =>
    Effect.runPromise(
      probePiHost(env, options).pipe(
        Effect.provideService(FileSystem, fs),
        Effect.provideService(PiProbeTransport, transport),
      ),
    )
  const installed = () =>
    Effect.runPromise(hasPiLauncher(env, options).pipe(Effect.provideService(FileSystem, fs)))
  return { installed, probe, requests }
}

test("skips the actual Windows bunx path pattern and finds a persistent global Bun launcher off PATH", async () => {
  const host = simulatedWindows({ launchers: [pi(transient), pi(global)] })
  expect(await host.installed()).toBe(true)
  expect(host.requests).toEqual([])
  const result = await host.probe()
  expect(result.path).toBe(pi(global))
  expect(result.notes.join(" ")).toContain("skipped a temporary package-runner")
  expect(result.notes.join(" ")).toContain("Bun global bin; CLI and RPC compatible")
  expect(host.requests.map(({ executable }) => executable)).toEqual(
    Array.from({ length: 3 }, () => pi(global)),
  )
  for (const { env } of host.requests) {
    expect(env).not.toHaveProperty("OPENAI_API_KEY")
    expect(env).not.toHaveProperty("NODE_OPTIONS")
    expect(env.Path).not.toContain("bunx-")
    expect(env.PI_CODING_AGENT_DIR).not.toBe(home)
  }
})

test("falls through incompatible persistent PATH launchers without exposing child text", async () => {
  const host = simulatedWindows({ launchers: [pi(first), pi(second)], incompatible: pi(first) })
  const result = await host.probe()
  expect(result.path).toBe(pi(second))
  expect(result.version).toBe("1.6.0")
  expect(result.notes.join(" ")).toContain("did not complete the isolated RPC/extension")
  expect(result.notes.join(" ")).not.toContain("never-print")
  expect(host.requests.map(({ executable }) => executable)).toEqual([
    pi(first),
    pi(first),
    pi(first),
    pi(second),
    pi(second),
    pi(second),
  ])
  expect(host.requests[0]?.cwd).not.toBe(host.requests[3]?.cwd)
})

test("never probes checkout or temporary aliases if they are the only candidates", async () => {
  const bad = win32.join(checkout, "bin", "pi.exe")
  const host = simulatedWindows({
    launchers: [pi(transient), pi(first), bad],
    aliases: { [pi(first)]: bad },
  })
  await expect(host.probe()).rejects.toThrow("temporary, project-local or unverified location")
  expect(host.requests).toEqual([])
})

test("explicit native T3 Pi Binary path is used exclusively and never falls back if bad", async () => {
  const override = "C:\\alternate install\\pi.exe"
  const t3 = {
    providerInstances: {
      pi: { driver: "pi", enabled: true, config: { binaryPath: override } },
      other: { driver: "pi", enabled: true, config: { binaryPath: pi(first) } },
    },
  }
  const good = simulatedWindows({ launchers: [pi(first), override], t3 })
  expect((await good.probe()).path).toBe(override)
  expect(good.requests.every(({ executable }) => executable === override)).toBe(true)
  const missing = simulatedWindows({ launchers: [pi(first)], t3 })
  await expect(missing.probe()).rejects.toThrow("no fallback was used")
  expect(missing.requests).toEqual([])
  const incompatible = simulatedWindows({
    launchers: [pi(first), override],
    t3,
    incompatible: override,
  })
  await expect(incompatible.probe()).rejects.toThrow(
    "Binary path was kept and no fallback was used",
  )
  expect(incompatible.requests.every(({ executable }) => executable === override)).toBe(true)
})

test("Pi package subprocess adapters preserve the verified dependency PATH and other install options", async () => {
  const windows = process.platform === "win32"
  const pathVariable = windows ? "Path" : "PATH"
  const trusted = windows ? "C:\\persistent" : "/persistent/bin"
  const inherited = windows ? "C:\\untrusted" : "/untrusted/bunx"
  const env = {
    [pathVariable]: inherited,
    ...(windows ? { PATH: "C:\\other-untrusted" } : {}),
    HOME: "/fixture",
    PI_INSTALL_FIXTURE: "keep",
  }
  const program =
    'process.stdout.write(JSON.stringify([Object.entries(process.env).find(([key])=>key.toUpperCase()==="PATH")?.[1],process.env.PI_INSTALL_FIXTURE,process.env.PI_CODING_AGENT_DIR]))'
  for (const layer of [Shell.live(env), shellLive(env)]) {
    const result = await Effect.runPromise(
      Effect.flatMap(Shell, (shell) =>
        runVerifiedPi(
          shell,
          env,
          { path: process.execPath, searchPath: trusted },
          ["--no-env-file", "-e", program],
          { cwd: process.cwd(), env: { PI_CODING_AGENT_DIR: "/fixture/pi" } },
        ),
      ).pipe(Effect.provide(layer)),
    )
    expect(result.exitCode).toBe(0)
    expect(JSON.parse(result.stdout)).toEqual([trusted, "keep", "/fixture/pi"])
  }
})

const t3Setup = async (
  run: (input: {
    readonly directory: string
    readonly t3: string
    readonly command: (
      dryRun: boolean,
      undo?: boolean,
      expectedT3PiProfile?: string,
    ) => Promise<Report>
    readonly calls: ReturnType<typeof fakeShell>["calls"]
  }) => Promise<void>,
  probe: { readonly supportsAgentDir?: boolean; readonly onHelp?: (t3: string) => void } = {},
) => {
  const fixture = await scratch("holyagent-t3-pi-profile-")
  try {
    const directory = fixture.directory
    const t3 = join(directory, "t3", "userdata", "settings.json")
    await mkdir(dirname(t3), { recursive: true })
    const shell = fakeShell({
      commands: ["bun", "pi", "node"],
      piProbe: (request) => {
        if (request.args[0] !== "--help") return undefined
        probe.onHelp?.(t3)
        return probe.supportsAgentDir === false
          ? undefined
          : { stdout: `${fixturePiProbe(request).stdout} --agent-dir` }
      },
    })
    const command = (dryRun: boolean, undo = false, expectedT3PiProfile?: string) =>
      Effect.runPromise(
        setup(
          {
            HOME: directory,
            USERPROFILE: directory,
            T3CODE_HOME: join(directory, "t3"),
            PI_CODING_AGENT_DIR: "ambient-profile",
          },
          {
            cwd: directory,
            scope: "user",
            target: "pi",
            subagentCacheTtl: "1h",
            skipCtx7: true,
            dryRun,
            undo,
            ...(expectedT3PiProfile === undefined ? {} : { expectedT3PiProfile }),
            form: { form: "headless", source: "flag", reason: "fixture" },
          },
        ).pipe(Effect.provide(shell.layer)),
      )
    await run({ directory, t3, command, calls: shell.calls })
  } finally {
    await fixture.remove()
  }
}

test("T3 --agent-dir targets one Pi profile in review, package apply, tool settings and undo", async () => {
  await t3Setup(async ({ directory, t3, command, calls }) => {
    const selected = join(directory, "selected profile")
    const provider = join(directory, "provider-profile")
    await Bun.write(
      t3,
      JSON.stringify({
        providerInstances: {
          pi: {
            driver: "pi",
            enabled: true,
            config: { launchArgs: `--no-skills --agent-dir '${selected}'` },
            environment: [
              { name: "PI_CODING_AGENT_DIR", value: provider },
              { name: "OPENAI_API_KEY", value: "synthetic-do-not-forward" },
            ],
          },
        },
      }),
    )
    const preview = await command(true)
    expect(preview).toMatchObject({
      ok: true,
      lines: expect.arrayContaining([expect.stringContaining(selected)]),
    })
    const selectedFile = join(selected, "pi-fff.json")
    const ambientFile = join(directory, "ambient-profile", "pi-fff.json")
    expect(await Bun.file(selectedFile).exists()).toBe(false)
    await Bun.write(selectedFile, JSON.stringify({ userSetting: "kept" }))
    expect(await command(false)).toMatchObject({ ok: true })
    const installs = calls.filter(({ args }) => args[0] === "install")
    expect(installs.length).toBeGreaterThan(0)
    for (const call of installs) {
      expect(call.env?.PI_CODING_AGENT_DIR).toBe(selected)
      expect(call.env).not.toHaveProperty("OPENAI_API_KEY")
    }
    expect(await Bun.file(selectedFile).json()).toMatchObject({
      userSetting: "kept",
      mode: "override",
    })
    expect(await Bun.file(ambientFile).exists()).toBe(false)
    expect(await Bun.file(join(provider, "pi-fff.json")).exists()).toBe(false)
    expect(await command(false, true)).toMatchObject({ ok: true })
    expect(await Bun.file(selectedFile).json()).toEqual({ userSetting: "kept" })
    expect(await Bun.file(ambientFile).exists()).toBe(false)
  })
})

test("T3 profile projection follows the last explicit environment value and never resolves secrets", async () => {
  await t3Setup(async ({ directory, t3, command }) => {
    const provider = join(directory, "provider-profile")
    const config = (environment: unknown, launchArgs?: string) =>
      Bun.write(
        t3,
        JSON.stringify({
          providerInstances: {
            pi: { driver: "pi", enabled: true, config: { launchArgs }, environment },
          },
        }),
      )
    const profile = () =>
      Effect.runPromise(
        resolveT3PiProfile(
          {
            HOME: directory,
            USERPROFILE: directory,
            PI_CODING_AGENT_DIR: join(directory, "ambient-profile"),
          },
          t3,
        ),
      )
    await config(
      [
        { name: "PI_CODING_AGENT_DIR", value: join(directory, "ignored-earlier") },
        { name: "PI_CODING_AGENT_DIR", value: provider },
      ],
      `--append-system-prompt 'mentions --agent-dir ${join(directory, "unrelated")}'`,
    )
    expect(await profile()).toEqual({ directory: provider, source: "T3 Pi provider environment" })
    expect((await command(true)).lines).toContain(
      `~ pi profile: ${provider} (T3 Pi provider environment)`,
    )
    await config([{ name: "PI_CODING_AGENT_DIR", value: "" }])
    expect((await profile())?.directory).toBe(join(directory, ".pi", "agent"))
    const opaque = "synthetic-do-not-expose"
    await config([{ name: "PI_CODING_AGENT_DIR", value: opaque, sensitive: true }])
    const rejected = await command(true)
    expect(rejected.ok).toBe(false)
    expect(rejected.lines.join(" ")).toContain("was not resolved")
    expect(rejected.lines.join(" ")).not.toContain(opaque)
  })
})

test("specific T3 launch flag uses the last separate path, rejects equals form and refuses review drift", async () => {
  await t3Setup(async ({ directory, t3, command, calls }) => {
    const first = join(directory, "prior")
    const last = join(directory, "last selection")
    const edit = (launchArgs: string) =>
      Bun.write(
        t3,
        JSON.stringify({
          providerInstances: { pi: { driver: "pi", enabled: true, config: { launchArgs } } },
        }),
      )
    await edit(`--agent-dir='${first}'`)
    const equals = await command(false)
    expect(equals.ok).toBe(false)
    expect(equals.lines.join(" ")).toContain("equals form")
    await edit(`--agent-dir "${first}" --agent-dir "${last}"`)
    expect((await command(true, false, last)).ok).toBe(true)
    await edit(`--agent-dir '${first}'`)
    const drift = await command(false, false, last)
    expect(drift.ok).toBe(false)
    expect(drift.lines.join(" ")).toContain("profile changed after review")
    expect(calls).toEqual([])
    for (const profile of [first, last])
      expect(await Bun.file(join(profile, "pi-fff.json")).exists()).toBe(false)
  })
})

test("workspace-relative T3 profile blocks preview, apply and undo without touching either profile", async () => {
  await t3Setup(async ({ directory, t3, command, calls }) => {
    const config = JSON.stringify({
      providerInstances: {
        pi: {
          driver: "pi",
          enabled: true,
          config: { launchArgs: "--agent-dir ./worktree-profile" },
        },
      },
    })
    await Bun.write(t3, config)
    for (const result of [await command(true), await command(false), await command(false, true)]) {
      expect(result).toMatchObject({
        ok: false,
        lines: expect.arrayContaining([expect.stringContaining("absolute directory")]),
      })
    }
    expect(calls).toEqual([])
    expect(await Bun.file(t3).text()).toBe(config)
    expect(await Bun.file(join(directory, "ambient-profile", "pi-fff.json")).exists()).toBe(false)
  })
})

test("T3 native home affects only home-dependent profiles and cannot disclose an opaque override", async () => {
  await t3Setup(async ({ directory, t3 }) => {
    const override = join(directory, "alternate-home")
    const absolute = join(directory, "selected")
    const name = process.platform === "win32" ? "USERPROFILE" : "HOME"
    const fixture = (environment: unknown, flag?: string) =>
      Bun.write(
        t3,
        JSON.stringify({
          providerInstances: {
            pi: {
              driver: "pi",
              enabled: true,
              environment,
              config: { launchArgs: flag },
            },
          },
        }),
      )
    const profile = (ambient?: string) =>
      Effect.runPromise(
        Effect.result(
          resolveT3PiProfile(
            {
              HOME: directory,
              USERPROFILE: directory,
              ...(ambient === undefined ? {} : { PI_CODING_AGENT_DIR: ambient }),
            },
            t3,
          ),
        ),
      )
    await fixture([{ name, value: override }])
    expect(await profile()).toMatchObject({
      _tag: "Success",
      success: { directory: join(override, ".pi", "agent") },
    })
    expect(await profile("~/custom")).toMatchObject({
      _tag: "Success",
      success: { directory: join(override, "custom") },
    })
    const opaque = "synthetic-hidden-home"
    const hidden = [{ name, value: opaque, sensitive: true }]
    await fixture(hidden)
    expect(await profile(absolute)).toMatchObject({ _tag: "Success", success: undefined })
    const rejected = await profile()
    expect(rejected).toMatchObject({
      _tag: "Failure",
      failure: { message: expect.stringContaining("verifiable native home") },
    })
    expect(JSON.stringify(rejected)).not.toContain(opaque)
    await fixture(hidden, `--agent-dir '${absolute}'`)
    expect(await profile()).toMatchObject({ _tag: "Success", success: { directory: absolute } })
  })
})

test("T3 launch profile needs support from the selected Pi before apply writes", async () => {
  await t3Setup(
    async ({ directory, t3, command, calls }) => {
      const selected = join(directory, "selected")
      await Bun.write(
        t3,
        JSON.stringify({
          providerInstances: {
            pi: {
              driver: "pi",
              enabled: true,
              config: { launchArgs: `--agent-dir '${selected}'` },
            },
          },
        }),
      )
      expect((await command(true)).ok).toBe(true)
      const apply = await command(false)
      expect(apply.ok).toBe(false)
      expect(apply.lines.join(" ")).toContain("--agent-dir")
      expect(calls.some(({ args }) => args[0] === "install")).toBe(false)
      expect(await Bun.file(join(selected, "pi-fff.json")).exists()).toBe(false)
    },
    { supportsAgentDir: false },
  )
})

test("T3 launch profile is rechecked after the compatibility probe before writes", async () => {
  const config = (path: string) =>
    JSON.stringify({
      providerInstances: {
        pi: {
          driver: "pi",
          enabled: true,
          config: { launchArgs: `--agent-dir '${path}'` },
        },
      },
    })
  const replacement = (directory: string) => join(directory, "after-probe")
  await t3Setup(
    async ({ directory, t3, command, calls }) => {
      const selected = join(directory, "selected")
      await Bun.write(t3, config(selected))
      const apply = await command(false, false, selected)
      expect(apply.ok).toBe(false)
      expect(apply.lines.join(" ")).toContain("changed during launcher verification")
      expect(calls.some(({ args }) => args[0] === "install")).toBe(false)
      for (const path of [selected, replacement(directory)])
        expect(await Bun.file(join(path, "pi-fff.json")).exists()).toBe(false)
    },
    { onHelp: (t3) => writeFileSync(t3, config(replacement(dirname(dirname(dirname(t3)))))) },
  )
})
