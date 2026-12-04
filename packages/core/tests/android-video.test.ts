import { expect, test } from "bun:test"
import { win32 } from "node:path"

import { Effect, Fiber, Layer, Option } from "effect"
import { TestClock } from "effect/testing"

import { FileSystem, nodeFileSystem } from "../src/ports/filesystem.ts"
import { probeAndroidVideo } from "../src/setup/android-video.ts"
import { type Env } from "../src/setup/environment.ts"
import { Shell } from "../src/setup/shell.ts"

const home = "C:\\Users\\Fixture"
const cwd = "D:\\Repo\\nested"
const native = "C:\\Program Files\\FFmpeg\\bin\\ffmpeg.exe"
const custom = "D:\\Tools\\Media Runtime\\custom.exe"
const projectTool = "D:\\Repo\\tools\\ffmpeg.exe"
const realEncoder = "Encoders:\r\n V....D libx264              libx264 H.264 / AVC\r\n"
const fakeMissing = () => Object.assign(new Error("fixture path not found"), { code: "ENOENT" })

const fixture = (
  options: {
    readonly env?: Env
    readonly first?: string | null
    readonly strict?: string | null
    readonly resolved?: string
    readonly output?: string
    readonly stderr?: string
    readonly exitCode?: number
    readonly never?: boolean
    readonly missing?: boolean
  } = {},
) => {
  const calls: ReadonlyArray<unknown>[] = []
  const lookups: ReadonlyArray<unknown>[] = []
  const env: Env = { USERPROFILE: home, SystemRoot: "C:\\Windows", ...options.env }
  const lookup = Layer.succeed(
    Shell,
    Shell.of({
      which: (command, whichOptions) =>
        Effect.sync(() => {
          lookups.push([command, whichOptions?.strict])
          const configured = whichOptions?.strict === undefined ? options.first : options.strict
          return Option.fromNullishOr(configured === undefined ? native : configured)
        }),
      run: (...args) =>
        Effect.suspend(() => {
          calls.push(args)
          return options.never
            ? Effect.never
            : Effect.succeed({
                exitCode: options.exitCode ?? 0,
                stdout: options.output ?? realEncoder,
                stderr: options.stderr ?? "",
              })
        }),
    }),
  )
  const fs = Layer.succeed(
    FileSystem,
    FileSystem.of({
      ...nodeFileSystem,
      realpathSync: ((path: string) => {
        if (path.startsWith("/")) throw fakeMissing()
        if (options.missing && (path === native || path === custom)) throw fakeMissing()
        return path === native || path === custom ? (options.resolved ?? path) : path
      }) as typeof nodeFileSystem.realpathSync,
      lstatSync: ((path: string) => {
        if (path === "D:\\Repo\\.git")
          return {
            isDirectory: () => false,
            isFile: () => true,
            isSymbolicLink: () => false,
            size: 64,
          }
        throw fakeMissing()
      }) as unknown as typeof nodeFileSystem.lstatSync,
      statSync: (() => ({ isFile: () => true })) as unknown as typeof nodeFileSystem.statSync,
      accessSync: () => {},
    }),
  )
  return {
    calls,
    lookups,
    effect: probeAndroidVideo(env, {
      cwd,
      platform: "win32",
    }).pipe(Effect.provide(lookup), Effect.provide(fs)),
  }
}

test("advertises the exact libx264 encoder from the first trusted Windows PATH result", async () => {
  const example = fixture({
    env: {
      HOME: "/c/Users/Fixture",
      FFREPORT: "fixture.log",
      FIXTURE_CREDENTIAL: "synthetic",
    },
  })
  const result = await Effect.runPromise(example.effect)
  expect(result.ready).toBe(true)
  expect(result.lines.join(" ")).toContain("does not verify the T3 environment server or streaming")
  expect(example.lookups).toEqual([
    ["ffmpeg", undefined],
    ["ffmpeg", { cwd, platform: "win32", excludeCheckout: true }],
  ])
  expect(example.calls).toEqual([
    [
      native,
      ["-hide_banner", "-encoders"],
      {
        cwd: win32.dirname(native),
        env: { SystemRoot: "C:\\Windows" },
        replaceEnv: true,
        stdin: "closed",
      },
    ],
  ])
})

test("a Windows override wins without asking PATH and uses a physical executable", async () => {
  const example = fixture({ env: { serve_emu_ffmpeg: `  ${custom}  ` }, resolved: native })
  const result = await Effect.runPromise(example.effect)
  expect(result.lines.join(" ")).toContain("via SERVE_EMU_FFMPEG")
  expect(result.ready).toBe(true)
  expect(example.lookups).toEqual([])
  expect(example.calls[0]?.[0]).toBe(native)
})

test("single-command overrides stay authoritative and whitespace alone matches upstream PATH fallback", async () => {
  const explicit = fixture({ env: { SERVE_EMU_FFMPEG: "ffmpeg-custom.exe" } })
  expect((await Effect.runPromise(explicit.effect)).ready).toBe(true)
  expect(explicit.lookups.every(([command]) => command === "ffmpeg-custom.exe")).toBe(true)
  const blank = fixture({ env: { SERVE_EMU_FFMPEG: " \t " } })
  expect((await Effect.runPromise(blank.effect)).ready).toBe(true)
  expect(blank.lookups[0]?.[0]).toBe("ffmpeg")
})

test.each([
  { env: { SERVE_EMU_FFMPEG: "C:ffmpeg.exe" } },
  { env: { SERVE_EMU_FFMPEG: "..\\tools\\ffmpeg.exe" } },
  { env: { SERVE_EMU_FFMPEG: "\\\\server\\share\\ffmpeg.exe" } },
  { env: { SERVE_EMU_FFMPEG: "C:\\Tools\\ffmpeg.cmd" } },
  { env: { SERVE_EMU_FFMPEG: "C:\\Tools\\media:ffmpeg.exe" } },
  { env: { SERVE_EMU_FFMPEG: projectTool } },
  { env: { SERVE_EMU_FFMPEG: custom }, missing: true },
  { env: { SERVE_EMU_FFMPEG: custom }, resolved: projectTool },
])("does not launch an unsafe or unresolved override %# or fall back to PATH", async (settings) => {
  const example = fixture(settings)
  const result = await Effect.runPromise(example.effect)
  expect(result.ready).toBe(false)
  expect(result.lines.join(" ")).toContain("restart the T3 environment server")
  expect(example.lookups).toEqual([])
  expect(example.calls).toEqual([])
})

test("does not fall through an unsafe earlier native PATH entry to a later working FFmpeg", async () => {
  const example = fixture({ first: projectTool, strict: native })
  expect((await Effect.runPromise(example.effect)).ready).toBe(false)
  expect(example.calls).toEqual([])
})

test.each([
  " V..... h264                  H.264 / AVC (libx264 decoder)\r\n",
  " V....D libx264rgb            libx264 RGB\r\n",
  " A..... libx264               not a video encoder\r\n",
  "  configuration: --enable-libx264\r\n",
  "",
])("does not confuse libx264 with codec names, a build flag or RGB variants %#", async (output) => {
  const example = fixture({ output })
  const result = await Effect.runPromise(example.effect)
  expect(result.ready).toBe(false)
  expect(result.lines.join(" ")).toContain("did not report the libx264 video encoder")
})

test("missing, nonzero, oversized or timed-out discovery never report readiness", async () => {
  const missing = fixture({ first: null })
  expect((await Effect.runPromise(missing.effect)).ready).toBe(false)
  expect(missing.calls).toEqual([])
  const failed = fixture({ exitCode: 1, stderr: "synthetic private diagnostic" })
  const failure = await Effect.runPromise(failed.effect)
  expect(failure.ready).toBe(false)
  expect(failure.lines.join(" ")).not.toContain("private diagnostic")
  const oversized = fixture({ output: realEncoder + "x".repeat(128 * 1024) })
  expect((await Effect.runPromise(oversized.effect)).ready).toBe(false)
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const running = yield* Effect.forkChild(fixture({ never: true }).effect)
      yield* TestClock.adjust("6 seconds")
      return yield* Fiber.join(running)
    }).pipe(Effect.provide(TestClock.layer())),
  )
  expect(result.ready).toBe(false)
  expect(result.lines.join(" ")).toContain("timed out")
})
