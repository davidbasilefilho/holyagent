import { readdir, stat } from "node:fs/promises"
import { constants } from "node:os"
import { join } from "node:path"

import { homeDirectory } from "@holyagent/core/setup/environment.ts"
import { Duration, Effect, Option } from "effect"

import { Shell } from "../setup/shell.ts"

type Env = Readonly<Record<string, string | undefined>>

/** One browser the probe tried: where it came from, what was run and how it ended. */
export interface Attempt {
  /** Why the probe looked there: an environment variable, Playwright's install folder or PATH. */
  readonly source: string
  /** The executable that was run, or the folder or names that were searched when none was found. */
  readonly target: string
  readonly ok: boolean
  /** Why it did not work; absent for the one that did. */
  readonly reason?: string
}

/** What {@link detectRender} found: the browser that started, if any, and every attempt in order. */
export interface Detection {
  /** The first browser that started headless, or nothing when every attempt failed. */
  readonly launch?: {
    readonly executablePath: string
    readonly source: string
    /** Present when the browser is Playwright's own install, which Playwright finds itself. */
    readonly note?: string
  }
  readonly attempts: ReadonlyArray<Attempt>
}

/** Variables that name a browser executable, in the order they are tried. */
const EXECUTABLE_VARIABLES = [
  "CHROME_BIN",
  "CHROME_PATH",
  "GOOGLE_CHROME_BIN",
  "PUPPETEER_EXECUTABLE_PATH",
] as const

/** Names a Chromium-family browser has on PATH. */
const SYSTEM_NAMES = [
  "google-chrome",
  "google-chrome-stable",
  "chromium",
  "chromium-browser",
  "chrome",
  "microsoft-edge",
  "msedge",
] as const

/**
 * The most seconds one launch may take: a browser that has not printed an empty page by then is not
 * usable, whatever it is waiting for.
 */
export const LAUNCH_SECONDS = 20

/**
 * The arguments of one trial launch: Playwright's own defaults for a headless run (no sandbox,
 * which a container or sandboxed session cannot give a browser) with the page printed, so a launch
 * that starts but renders nothing still fails.
 */
const LAUNCH_ARGUMENTS = [
  "--headless",
  "--no-sandbox",
  "--disable-gpu",
  "--disable-dev-shm-usage",
  "--dump-dom",
  "about:blank",
] as const

/** Where a Playwright browser folder keeps its executable, by platform, newest layout first. */
const PLAYWRIGHT_EXECUTABLES: Readonly<
  Record<
    "linux" | "darwin" | "win32",
    Readonly<Record<"shell" | "chromium", ReadonlyArray<string>>>
  >
> = {
  linux: {
    shell: [
      "chrome-headless-shell-linux64/chrome-headless-shell",
      "chrome-linux/headless_shell",
      "chrome-linux64/headless_shell",
    ],
    chromium: ["chrome-linux64/chrome", "chrome-linux/chrome"],
  },
  darwin: {
    shell: [
      "chrome-headless-shell-mac-arm64/chrome-headless-shell",
      "chrome-headless-shell-mac-x64/chrome-headless-shell",
      "chrome-mac/headless_shell",
    ],
    chromium: [
      "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
      "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
      "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
    ],
  },
  win32: {
    shell: [
      "chrome-headless-shell-win64/chrome-headless-shell.exe",
      "chrome-win/headless_shell.exe",
    ],
    chromium: ["chrome-win64/chrome.exe", "chrome-win/chrome.exe"],
  },
}

/** Browsers installed by hand at their usual places, for a machine with none on PATH. */
const SYSTEM_PATHS: Readonly<Record<"linux" | "darwin" | "win32", ReadonlyArray<string>>> = {
  linux: [],
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ],
  win32: [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ],
}

const isFile = (path: string) =>
  Effect.tryPromise(() => stat(path)).pipe(
    Effect.map((found) => found.isFile()),
    Effect.orElseSucceed(() => false),
  )

const names = (folder: string) =>
  Effect.tryPromise(() => readdir(folder)).pipe(
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
  )

/** The platform the paths are for; `linux` stands for every other Unix. */
const platformOf = (platform: NodeJS.Platform): "linux" | "darwin" | "win32" =>
  platform === "darwin" || platform === "win32" ? platform : "linux"

/** Playwright's browser folders, the one the environment names first, then the default cache. */
const playwrightFolders = (env: Env, platform: "linux" | "darwin" | "win32") => {
  const home = homeDirectory(env)
  const named = env.PLAYWRIGHT_BROWSERS_PATH?.trim()
  const fallback =
    platform === "win32"
      ? join(env.LOCALAPPDATA ?? join(home, "AppData", "Local"), "ms-playwright")
      : platform === "darwin"
        ? join(home, "Library", "Caches", "ms-playwright")
        : join(home, ".cache", "ms-playwright")
  return [
    // "0" tells Playwright to keep browsers inside the package, which is no folder to scan here.
    ...(named === undefined || named === "" || named === "0"
      ? []
      : [{ source: "PLAYWRIGHT_BROWSERS_PATH", folder: named }]),
    { source: "Playwright's default browser cache", folder: fallback },
  ].filter((entry, index, all) => all.findIndex(({ folder }) => folder === entry.folder) === index)
}

/**
 * The Chromium executables of one Playwright browser folder, headless shell before the full
 * Chromium and the newest revision first in each (`chromium_headless_shell-1200`,
 * `chromium-1200`).
 */
const playwrightBrowsers = (folder: string, platform: "linux" | "darwin" | "win32") =>
  Effect.gen(function* () {
    const entries = yield* names(folder)
    const found: Array<string> = []
    for (const kind of ["shell", "chromium"] as const) {
      const prefix = kind === "shell" ? "chromium_headless_shell-" : "chromium-"
      const revisions = entries
        .filter((name) => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)))
        .toSorted((a, b) => Number(b.slice(prefix.length)) - Number(a.slice(prefix.length)))
      for (const revision of revisions)
        for (const relative of PLAYWRIGHT_EXECUTABLES[platform][kind]) {
          const path = join(folder, revision, relative)
          if (yield* isFile(path)) {
            found.push(path)
            break
          }
        }
    }
    return found
  })

/** The name of the signal that ended a process whose exit code is `128 + n`, when it is one. */
const signalName = (code: number) =>
  Object.entries(constants.signals).find(([, number]) => number === code - 128)?.[0]

/** The last non-empty line of a browser's stderr, cut short: the reason it printed for dying. */
const lastLine = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .findLast((line) => line !== "")
    ?.slice(0, 200)

/**
 * Starts the browser once, headless, on an empty page. A browser works when it exits 0 and prints
 * the page; otherwise the reason says how it ended: the signal that killed it (a Chrome that
 * `SIGABRT`s without its sandbox), its own exit code with the last line it wrote, a program that
 * could not start, or a launch that did not finish in `seconds`.
 */
/**
 * The most output kept from one launch: an empty page is far smaller, and a runaway program stops
 * filling memory.
 */
const MAX_LAUNCH_OUTPUT = 1024 * 1024

const tryLaunch = (executable: string, cwd: string, seconds: number) =>
  Effect.gen(function* () {
    const shell = yield* Shell
    const result = yield* shell
      .run(executable, LAUNCH_ARGUMENTS, {
        cwd,
        stdin: "closed",
        maxOutputBytes: MAX_LAUNCH_OUTPUT,
      })
      .pipe(Effect.timeoutOption(Duration.millis(seconds * 1000)))
    if (Option.isNone(result)) return `did not finish in ${seconds} seconds`
    const { exitCode, stdout, stderr, signal } = result.value
    if (exitCode === 0 && /<html/i.test(stdout)) return undefined
    const detail = lastLine(stderr)
    const suffix = detail === undefined ? "" : `: ${detail}`
    if (exitCode === 0) return `started but printed no page${suffix}`
    if (exitCode === 127) return `could not start${suffix}`
    const ended = signal ?? signalName(exitCode)
    return ended === undefined
      ? `exited with code ${exitCode}${suffix}`
      : `ended by ${ended}${suffix}`
  })

/**
 * Finds a Chromium-family browser that starts headless on this machine, trying in order the
 * executables the environment names (`CHROME_BIN`, `CHROME_PATH`, `GOOGLE_CHROME_BIN`,
 * `PUPPETEER_EXECUTABLE_PATH`), Playwright's own Chromium (the folder `PLAYWRIGHT_BROWSERS_PATH`
 * names, then Playwright's default cache) and the system's Chrome, Chromium and Edge. Each is
 * started once on an empty page, and the first that works is the launch; every attempt before it is
 * kept with the reason it failed, so a caller never has to guess which browser to try or declare
 * that none exists after one failure. Nothing is installed and nothing is changed.
 *
 * @example
 *   detectRender({ env: process.env, cwd: process.cwd() })
 */
export const detectRender = (options: {
  readonly env: Env
  readonly cwd: string
  readonly platform?: NodeJS.Platform
  /** The most seconds one launch may take; {@link LAUNCH_SECONDS} when absent. */
  readonly timeoutSeconds?: number
}): Effect.Effect<Detection, never, Shell> =>
  Effect.gen(function* () {
    const { env, cwd } = options
    const platform = platformOf(options.platform ?? process.platform)
    const shell = yield* Shell
    const attempts: Array<Attempt> = []
    const tried = new Set<string>()
    // A candidate is run once however many places name it; true means it started.
    const attempt = (source: string, executable: string) =>
      Effect.gen(function* () {
        if (tried.has(executable)) return false
        tried.add(executable)
        const reason = yield* tryLaunch(executable, cwd, options.timeoutSeconds ?? LAUNCH_SECONDS)
        attempts.push({
          source,
          target: executable,
          ok: reason === undefined,
          ...(reason === undefined ? {} : { reason }),
        })
        return reason === undefined
      })
    const failed = (source: string, target: string, reason: string) =>
      attempts.push({ source, target, ok: false, reason })
    const found = (source: string, executablePath: string, note?: string): Detection => ({
      launch: { executablePath, source, ...(note === undefined ? {} : { note }) },
      attempts,
    })

    for (const name of EXECUTABLE_VARIABLES) {
      const given = env[name]?.trim()
      if (given === undefined || given === "") continue
      if (!(yield* isFile(given))) {
        failed(`$${name}`, given, "no such file")
        continue
      }
      if (yield* attempt(`$${name}`, given)) return found(`$${name}`, given)
    }

    for (const { source, folder } of playwrightFolders(env, platform)) {
      const browsers = yield* playwrightBrowsers(folder, platform)
      if (browsers.length === 0) {
        failed(source, folder, "no Chromium or headless shell installed there")
        continue
      }
      for (const browser of browsers)
        if (yield* attempt(source, browser))
          return found(
            source,
            browser,
            "Playwright's own install: chromium.launch() with no executablePath finds it when the library's revision matches; otherwise pass executablePath",
          )
    }

    const onPath: Array<string> = []
    for (const name of SYSTEM_NAMES) {
      const path = Option.getOrUndefined(yield* shell.which(name))
      if (path !== undefined) onPath.push(path)
    }
    const known: Array<string> = []
    for (const path of SYSTEM_PATHS[platform]) if (yield* isFile(path)) known.push(path)
    if (onPath.length === 0 && known.length === 0)
      failed("system browsers", SYSTEM_NAMES.join(", "), "none on PATH or at the usual places")
    for (const path of [...onPath, ...known])
      if (yield* attempt("system browser", path)) return found("system browser", path)
    return { attempts }
  })
