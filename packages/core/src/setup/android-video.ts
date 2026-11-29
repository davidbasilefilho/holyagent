import { constants } from "node:fs"
import { posix, win32 } from "node:path"

import { Effect, Option } from "effect"

import { fileSystem } from "../ports/filesystem.ts"
import { type Env, firstNonEmpty, homeDirectory } from "./environment.ts"
import { hint, present } from "./report.ts"
import { comparableToolPath, Shell, toolPathExclusions } from "./shell.ts"

/** Local evidence for the video prerequisite, not evidence of a running device stream. */
export interface AndroidVideoReport {
  readonly ready: boolean
  readonly lines: ReadonlyArray<string>
}

/** The working directory and platform whose local search paths can be inspected. */
export interface AndroidVideoOptions {
  readonly cwd: string
  readonly platform?: string
}

const unavailable = (reason: string): AndroidVideoReport => ({
  ready: false,
  lines: [
    hint(
      `Android emulator video: ${reason}. This check covers only the setup process. Use a trusted FFmpeg build with libx264 on the local T3 environment server's PATH or set SERVE_EMU_FFMPEG there. After a change, restart the T3 environment server and reopen the emulator in Device; setup did not inspect the server environment or verify streaming.`,
    ),
  ],
})

// T3 v0.1.12 and v0.1.13 and their pinned expo-device-hub 0.26.1 select
// SERVE_EMU_FFMPEG?.trim() || "ffmpeg". T3 checks a video encoder row, not a codec name.
const encoderArgs = ["-hide_banner", "-encoders"] as const
const libx264 = /^[ \t]*V[A-Z.]*[ \t]+libx264(?:[ \t]|\r?$)/m
const commandName = /^[a-z\d_][a-z\d_.-]*$/i
const outputLimit = 128 * 1024

/**
 * Check the same FFmpeg encoder prerequisite as T3 without starting a server, hub or emulator. Only
 * source the supplied process environment, not service files, and never launch an untrusted
 * override or PATH entry. A passing result proves the current executable advertises libx264.
 */
export const probeAndroidVideo = Effect.fn("probeAndroidVideo")(function* (
  env: Env,
  options: AndroidVideoOptions,
) {
  const platform = options.platform ?? process.platform
  if (platform !== "win32" && platform !== "linux" && platform !== "darwin")
    return unavailable("FFmpeg verification is unavailable on this platform")
  const windows = platform === "win32"
  const api = windows ? win32 : posix
  const envValue = (name: string) =>
    firstNonEmpty(
      env[name],
      windows ? env[Object.keys(env).find((key) => key.toUpperCase() === name) ?? name] : undefined,
    )
  const override = envValue("SERVE_EMU_FFMPEG")?.trim() ?? ""
  const source = override === "" ? "PATH" : "SERVE_EMU_FFMPEG"
  const requested = override || "ffmpeg"
  const home = (windows ? envValue("USERPROFILE") : undefined) ?? homeDirectory(env)
  const fs = yield* fileSystem
  const shell = yield* Shell
  const excluded = toolPathExclusions(api, options.cwd, { includeCheckout: true, home }, fs)
  if (excluded === undefined) return unavailable("checkout and home paths could not be verified")
  const normalize = (path: string) => comparableToolPath(api, api.normalize(path))
  const trusted = (path: string) =>
    !/\p{Cc}/u.test(path) &&
    (windows
      ? /^[a-z]:[\\/][^:]*$/i.test(normalize(path)) && api.extname(path).toLowerCase() === ".exe"
      : api.isAbsolute(path)) &&
    excluded.every((root) => {
      const relative = api.relative(normalize(root), normalize(path))
      return relative === ".." || relative.startsWith(`..${api.sep}`) || api.isAbsolute(relative)
    })
  const absolute = api.isAbsolute(requested)
  let candidate = requested
  if (!absolute) {
    if (!commandName.test(requested))
      return unavailable(
        "SERVE_EMU_FFMPEG is not an absolute local executable path or a single command name",
      )
    const searched = yield* shell.which(requested)
    if (Option.isNone(searched)) return unavailable(`FFmpeg was not found via ${source}`)
    const strict = yield* shell.which(requested, {
      strict: { cwd: options.cwd, platform, excludeCheckout: true },
    })
    // Do not claim that T3 can use a later binary if the first PATH entry would win.
    if (Option.isNone(strict) || normalize(searched.value) !== normalize(strict.value))
      return unavailable(
        `the first FFmpeg executable selected by ${source} is outside trusted lookup`,
      )
    candidate = searched.value
  }
  if (!trusted(candidate))
    return unavailable(`the executable selected by ${source} is not a trusted local executable`)
  const verified = yield* Effect.try(() => {
    const binary = fs.realpathSync(candidate)
    if (!trusted(binary) || !fs.statSync(binary).isFile()) return undefined
    fs.accessSync(binary, windows ? constants.F_OK : constants.X_OK)
    return binary
  }).pipe(Effect.option)
  const binary = Option.getOrUndefined(verified)
  if (binary === undefined)
    return unavailable(`the executable selected by ${source} could not be verified`)
  // Do not inherit FFREPORT (which can write a log without -report), preload variables, or PATH.
  const childEnv: Env = windows
    ? Object.fromEntries(
        Object.keys(env)
          .filter((key) => /^(?:systemroot|windir)$/i.test(key))
          .map((key) => [key, env[key]]),
      )
    : {}
  const encoders = yield* shell
    .run(binary, encoderArgs, {
      cwd: api.dirname(binary),
      env: childEnv,
      replaceEnv: true,
      stdin: "closed",
    })
    .pipe(Effect.timeoutOption("5 seconds"))
  if (Option.isNone(encoders)) return unavailable("the FFmpeg encoder check timed out")
  const { exitCode, stdout, stderr } = encoders.value
  if (exitCode !== 0 || stdout.length + stderr.length > outputLimit)
    return unavailable("FFmpeg could not report its encoders")
  if (!libx264.test(`${stdout}\n${stderr}`))
    return unavailable("FFmpeg did not report the libx264 video encoder")
  return {
    ready: true,
    lines: [
      present(
        `Android emulator video: FFmpeg at ${binary} (via ${source}) reports libx264 in this setup process. This does not verify the T3 environment server or streaming.`,
      ),
      hint(
        "After changing PATH or SERVE_EMU_FFMPEG, restart the local T3 environment server and reopen the emulator in Device.",
      ),
    ],
  } satisfies AndroidVideoReport
})
