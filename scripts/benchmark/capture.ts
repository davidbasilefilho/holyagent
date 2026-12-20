import { readFile, rename } from "node:fs/promises"
import { join, resolve, sep } from "node:path"

import AxeBuilder from "@axe-core/playwright"
import { Effect } from "effect"
import { type Browser, chromium, type Page } from "playwright"

import { sha256 } from "./assets.ts"
import { BenchmarkFile, CaptureFailed } from "./errors.ts"
import {
  type AccessibilityScan,
  type AccessibilityViolation,
  type Gate,
  isSerious,
  MOBILE_WIDTH,
  TARGET_SIZE_RULE,
  VISION_COUNT,
  type WebCaptureReport,
  WIDTHS,
} from "./schema.ts"
import { CAPTURES_DIR, ensureDirectory, removePath } from "./store.ts"

/** The project scripts the command gates run; the starter defines all three. */
export interface GateScripts {
  readonly build: string
  readonly typecheck: string
  readonly lint: string
}

/** What capture needs to know about one run. */
export interface CaptureOptions {
  readonly runId: string
  /** The run's folder: captures and logs are written inside it. */
  readonly runDirectory: string
  /** The folder the agent worked in. */
  readonly workspace: string
  /** The project scripts of the three command gates. */
  readonly scripts?: GateScripts
  /** The folder the build writes, relative to the workspace. */
  readonly distDirectory?: string
  readonly now?: () => Date
}

const DEFAULT_SCRIPTS: GateScripts = { build: "build", typecheck: "typecheck", lint: "lint" }
/** The folder, inside a run's folder, the gates' whole output is kept in. */
export const LOG_DIRECTORY = "logs"
const SETTLE_MS = 500
const TAIL_LINES = 12
const FINDING_LIMIT = 20

/** The address of a vision's page: a route of the static export, `/vision/<n>/`. */
export const visionPath = (vision: number) => `/vision/${vision}/`

/** A time as a record writes it: ISO 8601 in UTC, to the second. */
export const iso = (now: () => Date) =>
  now()
    .toISOString()
    .replace(/\.\d+Z$/, "Z")

const tail = (text: string) => text.trim().split("\n").slice(-TAIL_LINES)

/** How long a project script (build, type-check, lint) may run before its gate fails. */
export const COMMAND_TIMEOUT_MS = 10 * 60_000

/** How long the output pipes of a process that ended are read before they are given up on. */
const DRAIN_MS = 2000

/** A time limit as the gates word it: "600 s". */
export const seconds = (ms: number) => `${ms / 1000} s`

/** What {@link runLimited} found when its process ended. */
export interface LimitedRun {
  /** The exit code; null when a signal ended the process. */
  readonly code: number | null
  /** The signal that ended it, when one did. */
  readonly signal: string | null
  /** Whether the time limit ran out and the process group was killed for it. */
  readonly timedOut: boolean
  /** Standard output and standard error, in the order they arrived per stream. */
  readonly output: string
}

/** Reads a stream to its end into text, keeping what arrived so far where a caller can see it. */
const collect = (stream: ReadableStream<Uint8Array>, into: Array<string>) => {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  const done = (async () => {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) return
      into.push(decoder.decode(chunk.value, { stream: true }))
    }
  })().catch(() => undefined)
  return { done, cancel: () => reader.cancel().catch(() => undefined) }
}

/**
 * Runs a command in `cwd` for at most `timeoutMs` and gives how it ended, with its output. The
 * process leads a process group of its own, so on the limit, and again when it ends, the whole
 * group is killed: a background child it started neither outlives it nor holds the output pipes
 * open, which would make the reads wait for that child (the Bun Shell and `Bun.spawn`'s own timeout
 * stop only the process itself). A process that left the group is still not waited for: the pipes
 * are read for at most a short while after the process ends. Where there are no process groups
 * (Windows), only the process itself is killed.
 */
export const runLimited = async (
  cmd: ReadonlyArray<string>,
  cwd: string,
  timeoutMs: number,
): Promise<LimitedRun> => {
  const grouped = process.platform !== "win32"
  const child = Bun.spawn({
    cmd: [...cmd],
    cwd,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    detached: grouped,
  })
  const killGroup = () => {
    try {
      process.kill(grouped ? -child.pid : child.pid, "SIGKILL")
    } catch {
      // The group is gone already, or the process could not be signalled.
    }
  }
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    killGroup()
  }, timeoutMs)
  const out: Array<string> = []
  const err: Array<string> = []
  const readers = [collect(child.stdout, out), collect(child.stderr, err)]
  const code = await child.exited
  clearTimeout(timer)
  killGroup()
  const drained = Promise.all(readers.map((reader) => reader.done))
  let drainTimer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    drained,
    new Promise<void>((resolve) => {
      drainTimer = setTimeout(resolve, DRAIN_MS)
    }),
  ])
  clearTimeout(drainTimer)
  for (const reader of readers) void reader.cancel()
  return {
    code: child.signalCode === null ? code : null,
    signal: child.signalCode === null ? null : String(child.signalCode),
    timedOut,
    output: `${out.join("")}${err.join("")}`,
  }
}

/**
 * Runs one project script (`bun run <script>`) in the workspace, keeps its whole output in the
 * run's logs as `<name>.log` and returns the gate: pass on exit 0, otherwise fail with the tail of
 * the output; a script that runs past `timeoutMs` is killed with its children and fails the gate
 * saying so. Every type's build, type-check and lint gates are this.
 */
export const commandGate = (
  workspace: string,
  logs: string,
  name: string,
  script: string,
  timeoutMs: number = COMMAND_TIMEOUT_MS,
) =>
  Effect.gen(function* () {
    const started = performance.now()
    const result = yield* Effect.tryPromise({
      try: () => runLimited([process.execPath, "run", script], workspace, timeoutMs),
      catch: (cause) =>
        new CaptureFailed({ detail: `cannot run bun run ${script}: ${String(cause)}` }),
    })
    yield* Effect.tryPromise({
      try: () => Bun.write(join(logs, `${name}.log`), result.output),
      catch: (cause) => new BenchmarkFile({ path: join(logs, `${name}.log`), cause }),
    })
    const passed = result.code === 0 && !result.timedOut
    const why = result.timedOut
      ? `bun run ${script} was stopped after ${seconds(timeoutMs)}, the time limit for a command`
      : result.signal !== null
        ? `bun run ${script} was ended by ${result.signal}`
        : `bun run ${script} exited ${result.code}`
    return {
      status: passed ? "pass" : "fail",
      summary: passed ? `bun run ${script} exited 0` : why,
      findings: passed ? [] : [...(result.timedOut ? [why] : []), ...tail(result.output)],
      durationMs: Math.round(performance.now() - started),
    } satisfies Gate
  })

/** A gate that could not run, with why; it counts as not passed. */
export const skipped = (summary: string): Gate => ({
  status: "skipped",
  summary,
  findings: [],
  durationMs: 0,
})

/** A static file server for the built app, on a port the system picks. */
const serveDirectory = (directory: string) =>
  Effect.acquireRelease(
    Effect.try({
      try: () => {
        const root = resolve(directory)
        return Bun.serve({
          port: 0,
          hostname: "127.0.0.1",
          fetch: (request) => {
            const { pathname } = new URL(request.url)
            const target = resolve(root, `.${decodeURIComponent(pathname)}`)
            if (target !== root && !target.startsWith(root + sep))
              return new Response("not found", { status: 404 })
            // A static export is files: `/a/` is `a/index.html`, and `/a` may be `a.html` or `a/`.
            const candidates = pathname.endsWith("/")
              ? [join(target, "index.html")]
              : /\.[^/]+$/.test(pathname)
                ? [target]
                : [`${target}.html`, join(target, "index.html")]
            const file = candidates.map((path) => Bun.file(path)).find((entry) => entry.size > 0)
            return file === undefined
              ? new Response("not found", { status: 404 })
              : new Response(file)
          },
        })
      },
      catch: (cause) => new CaptureFailed({ detail: `cannot serve the build: ${String(cause)}` }),
    }),
    (server) => Effect.promise(() => server.stop(true)),
  )

/**
 * Starts headless Chromium: the one Playwright manages (`playwright install chromium`), else the
 * Chrome the machine has installed, else the executable named by `BENCHMARK_BROWSER`.
 */
export const launchBrowser = (env: Readonly<Record<string, string | undefined>> = process.env) =>
  Effect.acquireRelease(
    Effect.tryPromise({
      try: async () => {
        const executablePath = env["BENCHMARK_BROWSER"]
        if (executablePath !== undefined && executablePath !== "")
          return await chromium.launch({ executablePath })
        return await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }))
      },
      catch: () =>
        new CaptureFailed({
          detail:
            "no browser: run `bunx playwright install chromium`, install Chrome, or set BENCHMARK_BROWSER to a Chromium executable",
        }),
    }),
    (browser) => Effect.promise(() => browser.close()).pipe(Effect.ignore),
  )

/** What one page load of a vision showed. */
export interface VisionLoad {
  readonly vision: number
  readonly width: number
  readonly screenshot: string
  readonly screenshotHash: string
  readonly placeholder: boolean
  readonly textLength: number
  readonly crashed: boolean
}

/** What the browser phase saw: loads, axe scans, console messages and the video. */
export interface BrowserObservations {
  readonly loads: ReadonlyArray<VisionLoad>
  /** Every axe scan: each vision as it loaded at each width, then after the video's interaction. */
  readonly scans: ReadonlyArray<AccessibilityScan>
  readonly consoleErrors: ReadonlyArray<string>
  readonly video: string | undefined
}

const MIN_TEXT = 40

/** Whether a load shows a designed page: no placeholder, some text, no uncaught exception. */
const renders = (load: VisionLoad) =>
  !load.placeholder && load.textLength >= MIN_TEXT && !load.crashed

const unique = <A>(values: ReadonlyArray<A>) => [...new Set(values)]

/**
 * The serious or critical violations the axe gate fails on, one line each: those of the pages as
 * they loaded, found by axe's default rules. The touch-target rule and the scans after the
 * interaction are recorded but left out, so the gate stays as strict as it was in the rounds
 * captured before them and the rounds stay comparable.
 */
const seriousFindings = (scans: ReadonlyArray<AccessibilityScan>) =>
  scans
    .filter((scan) => scan.state === "loaded")
    .flatMap((scan) =>
      scan.violations
        .filter((violation) => isSerious(violation) && violation.rule !== TARGET_SIZE_RULE)
        .map(
          (violation) =>
            `vision ${scan.vision} at ${scan.width}px: ${violation.rule} (${violation.impact}) on ${violation.elements} element(s)`,
        ),
    )

/**
 * The console, axe and visions gates from what the browser saw. The axe gate fails on a serious or
 * critical violation of the loaded pages (see {@link seriousFindings}). The visions gate asks for
 * every vision to render at every width and for the five to look different from each other at the
 * widest width (identical screenshots mean one design copied five times).
 */
export const browserGates = (seen: BrowserObservations, durationMs: number) => {
  const errors = unique(seen.consoleErrors)
  const serious = unique(seriousFindings(seen.scans))
  const broken = seen.loads.filter((load) => !renders(load))
  const widest = Math.max(...WIDTHS)
  const identical: Array<string> = []
  const byHash = new Map<string, number>()
  for (const load of seen.loads.filter((entry) => entry.width === widest && renders(entry))) {
    const earlier = byHash.get(load.screenshotHash)
    if (earlier !== undefined)
      identical.push(`visions ${earlier} and ${load.vision} render identically`)
    else byHash.set(load.screenshotHash, load.vision)
  }
  const visionsAt = (width: number) =>
    unique(seen.loads.filter((load) => load.width === width).map((load) => load.vision)).length
  const complete = WIDTHS.every((width) => visionsAt(width) === VISION_COUNT)
  const visionFindings = [
    ...(complete ? [] : [`not every vision loaded at every width`]),
    ...broken.map(
      (load) =>
        `vision ${load.vision} at ${load.width}px: ${
          load.placeholder
            ? "still the starter placeholder"
            : load.crashed
              ? "threw an uncaught exception"
              : `only ${load.textLength} characters of text`
        }`,
    ),
    ...identical,
  ]
  const make = (findings: ReadonlyArray<string>, ok: string, bad: string): Gate => ({
    status: findings.length === 0 ? "pass" : "fail",
    summary: findings.length === 0 ? ok : bad,
    findings: findings.slice(0, FINDING_LIMIT),
    durationMs,
  })
  return {
    console: make(
      errors,
      "no console error or uncaught exception",
      `${errors.length} console error(s)`,
    ),
    axe: make(
      serious,
      "no serious or critical axe violation",
      `${serious.length} serious or critical axe violation(s)`,
    ),
    visions: make(
      visionFindings,
      `${VISION_COUNT} visions present, each rendering at ${WIDTHS.join(", ")} px`,
      `${visionFindings.length} problem(s) with the visions`,
    ),
  }
}

const settle = (page: Page) =>
  page
    .waitForLoadState("networkidle", { timeout: 4000 })
    .catch(() => undefined)
    .then(() => page.waitForTimeout(SETTLE_MS))

const listen = (page: Page, label: () => string, errors: Array<string>) => {
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${label()}: ${message.text()}`)
  })
  page.on("pageerror", (error) => errors.push(`${label()}: uncaught ${error.message}`))
  page.on("requestfailed", (request) =>
    errors.push(`${label()}: request failed ${request.url().replace(/^https?:\/\/[^/]+/, "")}`),
  )
}

/** A selector as axe gives it: one string, or a path through shadow roots as several. */
const selectorOf = (target: ReadonlyArray<string | ReadonlyArray<string>>) =>
  target.map((part) => (typeof part === "string" ? part : part.join(" "))).join(" ")

/** How many selectors of a violation's elements a scan keeps; the first few find the problem. */
const TARGET_LIMIT = 5

const violationOf = (
  result: Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"][number],
): AccessibilityViolation => ({
  rule: result.id,
  ...(result.impact === undefined || result.impact === null ? {} : { impact: result.impact }),
  help: result.help,
  elements: result.nodes.length,
  targets: result.nodes.slice(0, TARGET_LIMIT).map((node) => selectorOf(node.target)),
})

/**
 * Runs axe on the page as it is and gives what it found. At the mobile width the touch-target rule
 * (`target-size`, WCAG 2.5.8) runs too: axe keeps it off by default, and it asks for a 24 px target
 * or the space around one, which a pointer on a desktop does not need.
 */
export const scanPage = async (
  page: Page,
  spot: Pick<AccessibilityScan, "vision" | "width" | "state">,
): Promise<AccessibilityScan> => {
  const targetSize = spot.width === MOBILE_WIDTH
  const axe = new AxeBuilder({ page })
  if (targetSize) axe.options({ rules: { [TARGET_SIZE_RULE]: { enabled: true } } })
  const results = await axe.analyze()
  return { ...spot, targetSize, violations: results.violations.map(violationOf) }
}

/** Loads each vision at each width: a full-page screenshot, the page's text and an axe scan. */
const photograph = async (browser: Browser, base: string, captures: string) => {
  const loads: Array<VisionLoad> = []
  const scans: Array<AccessibilityScan> = []
  const consoleErrors: Array<string> = []
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 900 } })
    const page = await context.newPage()
    let where = ""
    let crashed = false
    listen(page, () => where, consoleErrors)
    page.on("pageerror", () => {
      crashed = true
    })
    for (let vision = 1; vision <= VISION_COUNT; vision += 1) {
      where = `vision ${vision} at ${width}px`
      crashed = false
      await page.goto(`${base}${visionPath(vision)}`, { waitUntil: "load" })
      await settle(page)
      const facts = await page.evaluate(() => ({
        placeholder: document.querySelector("[data-starter-placeholder]") !== null,
        textLength: (document.body.innerText ?? "").trim().length,
      }))
      const file = `${CAPTURES_DIR}/vision-${vision}-${width}.png`
      const png = await page.screenshot({ fullPage: true, path: join(captures, `..`, file) })
      scans.push(await scanPage(page, { vision, width, state: "loaded" }))
      loads.push({
        vision,
        width,
        screenshot: file,
        screenshotHash: sha256(png),
        placeholder: facts.placeholder,
        textLength: facts.textLength,
        crashed,
      })
    }
    await context.close()
  }
  return { loads, scans, consoleErrors }
}

const INTERACTIVE =
  "button, [role=tab], [role=switch], summary, input[type=checkbox], input[type=radio]"
const HOVERABLE = `a[href], ${INTERACTIVE}`
const PAUSE_MS = 350

/** The desktop viewport the interaction is recorded in. */
const VIDEO_SIZE = { width: 1280, height: 800 }

/**
 * Records a short desktop video of a person using each vision: the page scrolled down and back, the
 * keyboard moved through the focus order, and a few controls hovered and pressed, then scans the
 * page in the state that left it. A control that cannot be pressed is skipped; whatever the
 * interaction logs to the console is kept.
 */
const interact = async (browser: Browser, base: string, captures: string) => {
  const consoleErrors: Array<string> = []
  const scans: Array<AccessibilityScan> = []
  const context = await browser.newContext({
    viewport: VIDEO_SIZE,
    recordVideo: { dir: join(captures, "video"), size: VIDEO_SIZE },
  })
  const page = await context.newPage()
  let where = ""
  listen(page, () => where, consoleErrors)
  for (let vision = 1; vision <= VISION_COUNT; vision += 1) {
    where = `vision ${vision} during interaction`
    await page.goto(`${base}${visionPath(vision)}`, { waitUntil: "load" })
    await settle(page)
    for (let step = 0; step < 3; step += 1) {
      await page.mouse.wheel(0, 500)
      await page.waitForTimeout(PAUSE_MS)
    }
    await page.mouse.wheel(0, -2000)
    for (let key = 0; key < 4; key += 1) {
      await page.keyboard.press("Tab")
      await page.waitForTimeout(150)
    }
    for (const target of (await page.locator(HOVERABLE).all()).slice(0, 3)) {
      await target.hover({ timeout: 1000 }).catch(() => undefined)
      await page.waitForTimeout(150)
    }
    for (const target of (await page.locator(INTERACTIVE).all()).slice(0, 2)) {
      await target.click({ timeout: 1000 }).catch(() => undefined)
      await page.waitForTimeout(PAUSE_MS)
    }
    scans.push(await scanPage(page, { vision, width: VIDEO_SIZE.width, state: "interacted" }))
  }
  const video = page.video()
  await page.close()
  const target = join(captures, "interaction.webm")
  const source = video === null ? undefined : await video.path()
  await context.close()
  if (source !== undefined) await rename(source, target)
  await removePath(join(captures, "video")).pipe(Effect.runPromise)
  return {
    consoleErrors,
    scans,
    video: source === undefined ? undefined : `${CAPTURES_DIR}/interaction.webm`,
  }
}

/**
 * Captures a finished run: the build, type-check and lint gates on the agent's folder, then, from
 * the built app served locally, a full-page screenshot of each of the five visions at three widths,
 * an axe scan on each (the touch-target rule too at the mobile width), and a short interaction
 * video with one more scan of each vision after it; the console, axe and visions gates come from
 * what the browser saw, and the scans are stored whole under `accessibility`. A failed build leaves
 * the browser gates skipped, since there is no app to open. Nothing in the report is judged beyond
 * these automatic gates.
 */
export const captureRun = (options: CaptureOptions) =>
  Effect.gen(function* () {
    const now = options.now ?? (() => new Date())
    const scripts = options.scripts ?? DEFAULT_SCRIPTS
    const startedAt = iso(now)
    const captures = join(options.runDirectory, CAPTURES_DIR)
    const logs = join(options.runDirectory, LOG_DIRECTORY)
    yield* ensureDirectory(captures)
    yield* ensureDirectory(logs)
    const build = yield* commandGate(options.workspace, logs, "build", scripts.build)
    const typecheck = yield* commandGate(options.workspace, logs, "typecheck", scripts.typecheck)
    const lint = yield* commandGate(options.workspace, logs, "lint", scripts.lint)
    const dist = join(options.workspace, options.distDirectory ?? "out")
    const built =
      build.status === "pass" &&
      (yield* Effect.promise(() => Bun.file(join(dist, "index.html")).exists()))
    const browserSkipped = skipped(
      build.status === "pass"
        ? "the build wrote no index.html to open"
        : "the build failed, so there is no app to open",
    )
    const browser = built
      ? yield* Effect.scoped(
          Effect.gen(function* () {
            const server = yield* serveDirectory(dist)
            const chromiumBrowser = yield* launchBrowser()
            const started = performance.now()
            const base = `http://127.0.0.1:${server.port}`
            const shots = yield* Effect.tryPromise({
              try: () => photograph(chromiumBrowser, base, captures),
              catch: (cause) =>
                new CaptureFailed({ detail: `screenshots failed: ${String(cause)}` }),
            })
            const clip = yield* Effect.tryPromise({
              try: () => interact(chromiumBrowser, base, captures),
              catch: (cause) => new CaptureFailed({ detail: `video failed: ${String(cause)}` }),
            })
            const seen: BrowserObservations = {
              loads: shots.loads,
              scans: [...shots.scans, ...clip.scans],
              consoleErrors: [...shots.consoleErrors, ...clip.consoleErrors],
              video: clip.video,
            }
            return { seen, gates: browserGates(seen, Math.round(performance.now() - started)) }
          }),
        )
      : undefined
    const report: WebCaptureReport = {
      schemaVersion: 1,
      runId: options.runId,
      startedAt,
      endedAt: iso(now),
      gates: {
        build,
        typecheck,
        lint,
        console: browser?.gates.console ?? browserSkipped,
        axe: browser?.gates.axe ?? browserSkipped,
        visions: browser?.gates.visions ?? browserSkipped,
      },
      screenshots: (browser?.seen.loads ?? []).map((load) => ({
        vision: load.vision,
        width: load.width,
        file: load.screenshot,
      })),
      ...(browser?.seen.video === undefined ? {} : { video: browser.seen.video }),
      ...(browser === undefined ? {} : { accessibility: browser.seen.scans }),
    }
    return report
  })

/** Reads a text file; used by tests to compare a log. */
export const readLog = (runDirectory: string, gate: string) =>
  Effect.tryPromise({
    try: () => readFile(join(runDirectory, LOG_DIRECTORY, `${gate}.log`), "utf8"),
    catch: (cause) => new BenchmarkFile({ path: gate, cause }),
  })
