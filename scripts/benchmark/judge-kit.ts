/**
 * The judge kit (docs/maintain/benchmark.md, "The judge's browser"): serves the blinded sites of a
 * round, starts one isolated headless Chromium and prints the environment the blind judge drives
 * them with through the browser-use CLI, which leaves a trace of its actions in the round's
 * `judge/trace`. The judge's own scoring is unchanged: the kit only gives it hands and eyes it can
 * replay. When the kit stops it composes the round's `judge/report.md` from the judge's notes.
 */
import { lstatSync, realpathSync } from "node:fs"
import { cp, lstat, readdir } from "node:fs/promises"
import { join, resolve, sep } from "node:path"

import { Console, Effect, Result, Schema } from "effect"

import { CHROMIUM_FIX } from "../../packages/core/src/config/capabilities.ts"
import { PYPI_PACKAGE_VERSIONS } from "../../packages/core/src/config/pypi-packages.ts"
import { spawnProcess } from "../../packages/core/src/platform/index.ts"
import { findChromium } from "../../packages/core/src/setup/chromium.ts"
import {
  type ChromiumRun,
  type LaunchHost,
  reachesServer,
  serverEnvironment,
  stopGroup,
  withChromium,
} from "../../packages/runtime/src/pi/browser-launch.ts"
import { loadComposedPrompt } from "./briefs.ts"
import {
  BenchmarkFile,
  BenchmarkUsage,
  JudgeKitFailed,
  JudgeToolInvalid,
  RecordInvalid,
} from "./errors.ts"
import { writeReport } from "./report.ts"
import type { CaptureReport } from "./schema.ts"
import {
  CAPTURE_FILE,
  ensureDirectory,
  pathExists,
  readCapture,
  readManifest,
  readTextIfExists,
  removePath,
  WORKSPACE_DIR,
} from "./store.ts"
import { typeSpec } from "./types/registry.ts"

/** The folder of a round's `judge/` folder that holds the browser-use trace. */
export const TRACE_DIR = "trace"

/** The file of the trace folder that records which tools made it. */
export const KIT_FILE = "kit.json"

/** The file of the round folder that maps each label to the run behind it, for the root only. */
export const BLINDING_FILE = "blinding.json"

/** The browser-use range of `pypi-packages.json`, the one declaration the kit checks against. */
export const BROWSER_USE_RANGE = PYPI_PACKAGE_VERSIONS["browser-use"]

/** The oldest Python browser-use runs on (its `requires-python`). */
export const MINIMUM_PYTHON: readonly [number, number] = [3, 11]

/** The command that installs browser-use at its range, isolated from every project and from pip. */
export const INSTALL_COMMAND = `uv tool install --python ${MINIMUM_PYTHON.join(".")} 'browser-use${BROWSER_USE_RANGE}'`

/**
 * The longest side of a stored frame, in pixels. The recorder writes the full viewport as a JPEG of
 * quality 80 with no way to ask for less, so {@link capFrame} shrinks the frames after the judge.
 */
export const MAX_FRAME_DIMENSION = 480

/** The largest a stored frame may be, in bytes; a bigger one is re-encoded at lower quality. */
export const MAX_FRAME_BYTES = 24_000

/** The JPEG qualities {@link capFrame} tries in turn until the frame fits {@link MAX_FRAME_BYTES}. */
export const FRAME_QUALITIES: ReadonlyArray<number> = [55, 35]

/** The most a round's committed trace may weigh, in bytes: export refuses a bigger one. */
export const TRACE_BUDGET_BYTES = 8 * 1024 * 1024

/** The variables that make browser-use record the judge's actions and send nothing out. */
const JUDGE_SETTINGS = {
  BH_RECORD: "1",
  BH_OWNER: "judge",
  ANONYMIZED_TELEMETRY: "false",
  BROWSER_USE_NO_UPDATE_CHECK: "1",
} as const

/** How long a tool may take to answer, in milliseconds, before the kit ends it. */
export const TOOL_TIMEOUT_MS = 120_000

/**
 * The part of an environment that the browser-use server of `holyagent browser-server` gets
 * (`SERVER_ENVIRONMENT_ALLOWLIST` and every `LC_*`, names matched without regard to case), plus the
 * names `also` accepts. Provider keys, `PYTHONPATH`, `UV_INDEX*` and `PIP_*` stay behind.
 */
const allowlisted = (
  env: Readonly<Record<string, string | undefined>>,
  also: (upperName: string) => boolean = () => false,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => {
      const upper = entry[0].toUpperCase()
      return entry[1] !== undefined && (reachesServer(entry[0]) || also(upper))
    }),
  )

/**
 * The environment the kit starts its Chromium with: the allowlisted part of the process's own, the
 * same one the browser-use server gets.
 */
export const browserEnvironment = (env: Readonly<Record<string, string | undefined>>) =>
  allowlisted(env)

/**
 * The environment of the tool checks (`uv tool list`, `browser-use --version`): the allowlisted
 * part of the process's own and the judge settings. `UV_TOOL_DIR`, `UV_TOOL_BIN_DIR` and the
 * `XDG_*` folders stay too, since uv finds the tools it installed through them; no provider key,
 * `PYTHONPATH`, `UV_INDEX*` or `PIP_*` reaches these programs.
 */
export const toolEnvironment = (
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> => ({
  ...allowlisted(
    env,
    (name) => name === "UV_TOOL_DIR" || name === "UV_TOOL_BIN_DIR" || name.startsWith("XDG_"),
  ),
  ...JUDGE_SETTINGS,
})

// --- tool versions -------------------------------------------------------------------------

const KitRecord = Schema.Struct({ commit: Schema.optionalKey(Schema.String) })

/**
 * The commit a round's judge kit recorded in `<trace>/kit.json`, or `undefined` when the round was
 * judged by a kit that recorded none (or the folder is not there).
 */
export const readKitCommit = (trace: string) =>
  Effect.tryPromise(() => Bun.file(join(trace, KIT_FILE)).text()).pipe(
    Effect.flatMap(
      Schema.decodeUnknownEffect(Schema.fromJsonString(KitRecord), { onExcessProperty: "ignore" }),
    ),
    Effect.map((record) => record.commit),
    Effect.orElseSucceed(() => undefined),
  )

/** What the kit found installed: the exact versions the judge writes in its report. */
export interface ToolVersions {
  /** The version of browser-use, for example `1.0.12`. */
  readonly browserUse: string
  /** The version of browser-harness it runs on, for example `0.1.16`. */
  readonly browserHarness: string
  /** The Python of the tool's own environment, for example `3.13.18`. */
  readonly python: string
}

/** The line that names the browser tool of a round, as the kit prints it and the report says it. */
export const toolLine = (
  { browserUse, browserHarness, python }: ToolVersions,
  range: string = BROWSER_USE_RANGE,
) =>
  `tool: browser-use ${browserUse} (browser-harness ${browserHarness}) on CPython ${python}, range ${range}`

/** What a finished process left. */
export interface Outcome {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/**
 * Runs the programs of the judge's tooling; {@link liveTools} is the real one and a test passes a
 * fake, so that no browser-use is started to test the kit.
 */
export interface ToolHost {
  /**
   * Runs a program with exactly this environment and, when given, this text on its standard input.
   * A program that cannot start has exit code 127.
   */
  readonly run: (
    argv: ReadonlyArray<string>,
    env: Readonly<Record<string, string>>,
    stdin?: string,
  ) => Effect.Effect<Outcome>
}

/**
 * A {@link ToolHost} that runs each program as a process group of its own with no shell, and ends
 * the whole group when the program gives no answer within `timeoutMs` (exit code 124), so a tool
 * that hangs is not left running. The Bun Shell cannot end a process, so this starts it directly.
 */
export const toolHost = (timeoutMs: number): ToolHost => ({
  run: (argv, env, stdin) =>
    Effect.gen(function* () {
      const started = yield* Effect.try({
        try: () =>
          spawnProcess({
            cmd: argv,
            env,
            stdin: stdin === undefined ? "ignore" : new TextEncoder().encode(stdin),
            stdout: "pipe",
            stderr: "pipe",
            detached: true,
            windowsHide: true,
          }),
        catch: (cause) => (cause instanceof Error ? cause.message : String(cause)),
      }).pipe(Effect.result)
      if (Result.isFailure(started)) return { exitCode: 127, stdout: "", stderr: started.failure }
      const child = started.success
      const answer = yield* Effect.promise(() =>
        Promise.all([
          child.exited,
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
        ]),
      ).pipe(Effect.timeoutOption(timeoutMs))
      if (answer._tag === "None") {
        yield* stopGroup(child)
        return { exitCode: 124, stdout: "", stderr: `no answer within ${timeoutMs} ms` }
      }
      const [exitCode, stdout, stderr] = answer.value
      return { exitCode, stdout, stderr }
    }),
})

/** The real {@link ToolHost}, which ends a program that does not answer in {@link TOOL_TIMEOUT_MS}. */
export const liveTools: ToolHost = toolHost(TOOL_TIMEOUT_MS)

const numbers = (version: string) => version.split(".").map((part) => Number.parseInt(part, 10))

/** Compares dotted versions part by part, missing parts as 0: negative when `a` is the older. */
export const compareVersions = (a: string, b: string): number => {
  const [left, right] = [numbers(a), numbers(b)]
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0)
    if (difference !== 0) return difference
  }
  return 0
}

const RANGE = /^>=(\d+(?:\.\d+)*),<(\d+(?:\.\d+)*)$/

/**
 * Whether a version is inside a range written as `pypi-packages.json` writes them
 * (`>=1.0.0,<2.0.0`). A range of any other shape holds no version.
 */
export const inRange = (version: string, range: string): boolean => {
  const [, minimum, above] = RANGE.exec(range) ?? []
  return (
    minimum !== undefined &&
    above !== undefined &&
    compareVersions(version, minimum) >= 0 &&
    compareVersions(version, above) < 0
  )
}

const toolInvalid = (detail: string) => new JudgeToolInvalid({ detail, fix: INSTALL_COMMAND })

/**
 * Checks what the judge's browser needs and returns the exact versions found: uv with browser-use
 * installed as a uv tool, on a Python of {@link MINIMUM_PYTHON} or newer, at a version inside
 * {@link BROWSER_USE_RANGE}. Fails with {@link JudgeToolInvalid}, which names the install command.
 */
export const checkTools = (host: ToolHost, env: Readonly<Record<string, string>>) =>
  Effect.gen(function* () {
    const listed = yield* host.run(["uv", "tool", "list", "--show-python"], env)
    if (listed.exitCode !== 0)
      return yield* toolInvalid(
        "uv is missing or does not run (`uv tool list` failed; get uv from https://docs.astral.sh/uv/ first)",
      )
    const entry = listed.stdout.match(/^browser-use v(\S+) \[\S+ (\d+(?:\.\d+)*)\]/m)
    if (entry?.[1] === undefined || entry[2] === undefined)
      return yield* toolInvalid("browser-use is not installed as a uv tool")
    const python = entry[2]
    if (compareVersions(python, MINIMUM_PYTHON.join(".")) < 0)
      return yield* toolInvalid(
        `browser-use runs on Python ${python}, and the kit needs ${MINIMUM_PYTHON.join(".")} or newer`,
      )
    const reported = yield* host.run(["browser-use", "--version"], env)
    const line = reported.stdout.match(/^browser-use (\S+) \(browser-harness (\S+)\)/m)
    if (reported.exitCode !== 0 || line?.[1] === undefined || line[2] === undefined)
      return yield* toolInvalid(
        "browser-use does not run or reports no version (browser-use --version)",
      )
    if (!inRange(line[1], BROWSER_USE_RANGE))
      return yield* toolInvalid(
        `browser-use ${line[1]} is installed, and the kit needs a version in ${BROWSER_USE_RANGE}`,
      )
    return { browserUse: line[1], browserHarness: line[2], python } satisfies ToolVersions
  })

// --- sites and blinding --------------------------------------------------------------------

/** A run's static site, the folder a browser opens. */
export interface RunSite {
  readonly runId: string
  readonly site: string
}

/**
 * The runs of a round that have a static site to open, by run id. Both layouts serve: the runner's
 * (`<out>/<round>/<run>/workspace/<build output>`) and the committed copy (`<run>/site`), where a
 * run's folder is named for its condition. The type decides whether a build is a site; a round of a
 * type whose output a browser does not open fails.
 */
export const findSites = (out: string, round: string) =>
  Effect.gen(function* () {
    const roundDir = join(out, round)
    const names = yield* Effect.tryPromise({
      try: () => readdir(roundDir, { withFileTypes: true }),
      catch: (cause) => new BenchmarkFile({ path: roundDir, cause }),
    })
    const found: Array<RunSite> = []
    for (const name of names.filter((entry) => entry.isDirectory()).map((entry) => entry.name)) {
      const dir = join(roundDir, name)
      if (!(yield* pathExists(join(dir, "manifest.json")))) continue
      const { cell } = yield* readManifest(dir)
      const { output } = typeSpec(cell.type)
      if (!output.site)
        return yield* new JudgeKitFailed({
          detail: `${round} is a ${cell.type} round, and the judge kit serves only sites a browser opens`,
        })
      const committed = join(dir, "site")
      const site = (yield* pathExists(committed))
        ? committed
        : join(dir, WORKSPACE_DIR, output.directory)
      if (yield* pathExists(join(site, "index.html"))) found.push({ runId: name, site })
    }
    if (found.length === 0)
      return yield* new JudgeKitFailed({ detail: `${roundDir} has no run with a built site` })
    return found.toSorted((a, b) => a.runId.localeCompare(b.runId))
  })

const Blinding = Schema.Record(Schema.String, Schema.String)

/** Labels each run `A`, `B`, ... in a random order; `labels` maps the label to the run id. */
export const blind = (runs: ReadonlyArray<RunSite>, shuffle: <T>(items: Array<T>) => Array<T>) =>
  shuffle([...runs]).map((run, index) => ({ label: String.fromCharCode(65 + index), run }))

/** A Fisher-Yates shuffle with the system's randomness. */
export const shuffled = <T>(items: Array<T>): Array<T> => {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const other = Math.floor(
      (crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32) * (index + 1),
    )
    ;[items[index], items[other]] = [items[other]!, items[index]!]
  }
  return items
}

/**
 * The labelled runs of a round. A `blinding.json` that names exactly these runs is kept, so a kit
 * that is started again (a judge pass that was interrupted) gives every run the label the judge
 * already knows it by; otherwise the runs are labelled at random and the file is written.
 */
export const blindRound = (
  out: string,
  round: string,
  runs: ReadonlyArray<RunSite>,
  shuffle: <T>(items: Array<T>) => Array<T> = shuffled,
) =>
  Effect.gen(function* () {
    const path = join(out, round, BLINDING_FILE)
    const stored = yield* Effect.tryPromise(() => Bun.file(path).text()).pipe(
      Effect.flatMap(
        Schema.decodeUnknownEffect(Schema.fromJsonString(Blinding), {
          onExcessProperty: "error",
        }),
      ),
      Effect.option,
    )
    const known = stored._tag === "Some" ? stored.value : {}
    const same =
      Object.keys(known).length === runs.length &&
      runs.every((run) => Object.values(known).includes(run.runId))
    const labelled = same
      ? Object.entries(known)
          .toSorted(([a], [b]) => a.localeCompare(b))
          .map(([label, runId]) => ({ label, run: runs.find((run) => run.runId === runId)! }))
      : blind(runs, shuffle)
    if (!same)
      yield* Effect.tryPromise({
        try: () =>
          Bun.write(
            path,
            `${JSON.stringify(Object.fromEntries(labelled.map((entry) => [entry.label, entry.run.runId])), null, 2)}\n`,
          ),
        catch: (cause) => new BenchmarkFile({ path, cause }),
      })
    return { labelled, path }
  })

// The real path of a file when it exists and lies in `base`, a real path itself; else undefined.
const realPathInside = (base: string, path: string) => {
  const real = Effect.runSync(
    Effect.try(() => realpathSync(path)).pipe(Effect.orElseSucceed(() => undefined)),
  )
  return real !== undefined && (real === base || real.startsWith(base + sep)) ? real : undefined
}

// The static server of one site: a port the system picks, on 127.0.0.1 only, files below `root`.
const serveSite = (root: string) =>
  Effect.acquireRelease(
    Effect.try({
      try: () => {
        // Compared with real paths, so a symlink that leads out of the root serves nothing.
        const base = realpathSync(root)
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
            const file = candidates
              .map((path) => realPathInside(base, path))
              .flatMap((path) => (path === undefined ? [] : [Bun.file(path)]))
              .find((entry) => entry.size > 0)
            return file === undefined
              ? new Response("not found", { status: 404 })
              : new Response(file)
          },
        })
      },
      catch: (cause) => new JudgeKitFailed({ detail: `cannot serve ${root}: ${String(cause)}` }),
    }),
    (server) => Effect.promise(() => server.stop(true)),
  )

// --- environment ---------------------------------------------------------------------------

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`

/**
 * The variables the judge sets on every browser-use call: the kit's Chromium (`BU_CDP_URL`, with a
 * daemon name and state folders of the run, so nothing is written to the person's own), the
 * recorder on and its folder, telemetry and the update check off, and `BH_REQUIRE_EXISTING_DAEMON`,
 * which makes a call fail instead of starting a browser or attaching to the person's Chrome.
 */
export const judgeEnvironment = (
  port: number,
  folders: ChromiumRun["folders"],
  trace: string,
): Record<string, string> => ({
  ...serverEnvironment({}, port, folders),
  ...JUDGE_SETTINGS,
  BH_AGENT_WORKSPACE: trace,
  BH_REQUIRE_EXISTING_DAEMON: "1",
})

// --- trace ---------------------------------------------------------------------------------

const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new BenchmarkFile({ path, cause }) })

// Whether a path is a regular file itself: a symlink is not, however it ends.
const isRegularFile = (path: string) =>
  io(path, () => lstat(path)).pipe(Effect.map((stats) => stats.isFile()))

/**
 * Shrinks one recorded frame to the cap: at most {@link MAX_FRAME_DIMENSION} pixels on its longest
 * side and {@link MAX_FRAME_BYTES}, re-encoded as a JPEG at the first of {@link FRAME_QUALITIES}
 * that fits (the last one when none does). A frame that is within the cap is left as it is, so
 * capping twice changes nothing, and anything that is not a regular file (a symlink, which would
 * make the write land on its target) is left alone.
 */
export const capFrame = (path: string) =>
  Effect.gen(function* () {
    if (!(yield* isRegularFile(path))) return
    const bytes = yield* io(path, () => Bun.file(path).bytes())
    const { width, height } = yield* io(path, () => new Bun.Image(bytes).metadata())
    if (Math.max(width, height) <= MAX_FRAME_DIMENSION && bytes.length <= MAX_FRAME_BYTES) return
    let shrunk: Uint8Array = bytes
    for (const quality of FRAME_QUALITIES) {
      shrunk = yield* io(path, () =>
        new Bun.Image(bytes)
          .resize(MAX_FRAME_DIMENSION, MAX_FRAME_DIMENSION, {
            fit: "inside",
            withoutEnlargement: true,
          })
          .jpeg({ quality })
          .bytes(),
      )
      if (shrunk.length <= MAX_FRAME_BYTES) break
    }
    yield* io(path, () => Bun.write(path, shrunk))
  })

/** What a trace weighs: its frames, its bytes in all, and the frames that could not be read. */
export interface TraceSummary {
  readonly frames: number
  readonly bytes: number
  readonly unreadable: ReadonlyArray<string>
}

/**
 * Caps every frame of a trace folder (`recordings/<name>/NNNN.jpg`) with {@link capFrame} and
 * totals what is there. A frame that cannot be decoded stays as it is and is listed; what is not a
 * regular file (a symlink) is neither capped nor counted.
 */
export const capTrace = (trace: string) =>
  Effect.gen(function* () {
    const files = yield* io(trace, () =>
      Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: trace, onlyFiles: true })),
    )
    const unreadable: Array<string> = []
    let frames = 0
    let bytes = 0
    for (const file of files.toSorted()) {
      const path = join(trace, file)
      if (!(yield* isRegularFile(path).pipe(Effect.orElseSucceed(() => false)))) continue
      if (file.endsWith(".jpg")) {
        frames += 1
        const capped = yield* capFrame(path).pipe(
          Effect.as(true),
          Effect.orElseSucceed(() => false),
        )
        if (!capped) unreadable.push(file)
      }
      bytes += Bun.file(path).size
    }
    return { frames, bytes, unreadable } satisfies TraceSummary
  })

/**
 * Counts what the committed copy keeps of a trace ({@link keepInTrace}): the recorded frames and
 * the bytes of the files, a symlink and anything the judge left beside the recordings excluded.
 */
export const measureTrace = (trace: string) =>
  Effect.gen(function* () {
    const files = yield* io(trace, () =>
      Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: trace, onlyFiles: true })),
    )
    let frames = 0
    let bytes = 0
    for (const file of files) {
      const path = join(trace, file)
      if (!keepInTrace(trace, path) || !(yield* isRegularFile(path))) continue
      if (file.endsWith(".jpg")) frames += 1
      bytes += Bun.file(path).size
    }
    return { frames, bytes }
  })

/** The files of a trace the committed copy keeps: what a recording folder holds, and the kit file. */
export const keepInTrace = (trace: string, source: string): boolean => {
  const inside = source.slice(trace.length + 1)
  if (inside === "" || inside === KIT_FILE || inside === "recordings") return true
  const parts = inside.split(sep)
  return (
    parts[0] === "recordings" &&
    parts.length <= 3 &&
    !parts.some((part) => part.startsWith(".")) &&
    (parts.length < 3 || /^(?:events\.jsonl|meta\.json|\d+\.jpg)$/.test(parts[2] ?? ""))
  )
}

// Whether `cp` may copy a path: a folder or a regular file, never a symlink or anything else that
// would carry a file from outside the trace into the committed copy.
const copiesPlainly = (path: string) => {
  const stats = lstatSync(path, { throwIfNoEntry: false })
  return stats !== undefined && (stats.isDirectory() || stats.isFile())
}

const describeSize = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MiB`

/**
 * Copies a round's trace into its committed copy: the recordings (events, metadata and frames, and
 * none of the recorder's marker files, which hold paths of the machine, and no symlink) and the kit
 * file, with every frame capped. Fails with {@link BenchmarkUsage} when the copy passes `budget`,
 * by default {@link TRACE_BUDGET_BYTES}. Nothing happens when the round has no trace.
 */
export const copyTrace = (from: string, to: string, budget: number = TRACE_BUDGET_BYTES) =>
  Effect.gen(function* () {
    if (!(yield* pathExists(from))) return
    yield* removePath(to)
    yield* ensureDirectory(to)
    yield* io(to, () =>
      cp(from, to, {
        recursive: true,
        filter: (path) => keepInTrace(from, path) && copiesPlainly(path),
      }),
    )
    const summary = yield* capTrace(to)
    if (summary.bytes > budget)
      return yield* new BenchmarkUsage({
        detail: `the judge trace of ${from} weighs ${describeSize(summary.bytes)} after capping its ${summary.frames} frames, over the ${describeSize(budget)} budget: have the judge record fewer actions, or keep the trace out of the committed round`,
      })
  })

// --- the judge's report --------------------------------------------------------------------

/** The whole of `kit.json`, as {@link runJudgeKit} writes it. */
const KitTools = Schema.Struct({
  browserUse: Schema.String,
  browserHarness: Schema.String,
  python: Schema.String,
  commit: Schema.optionalKey(Schema.String),
  range: Schema.String,
  frame: Schema.Struct({
    maxDimension: Schema.Number,
    maxBytes: Schema.Number,
    qualities: Schema.Array(Schema.Number),
  }),
})

// The tool line and size of a trace; none for a round the judge drove without the kit.
const traceFacts = (trace: string) =>
  Effect.gen(function* () {
    const path = join(trace, KIT_FILE)
    const text = yield* readTextIfExists(path)
    if (text === undefined) return undefined
    const kit = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(KitTools), {
      onExcessProperty: "error",
    })(text).pipe(Effect.mapError((error) => new RecordInvalid({ path, detail: error.message })))
    return { toolLine: toolLine(kit, kit.range), ...(yield* measureTrace(trace)) }
  })

/**
 * Composes a round's `<judge>/report.md` (`report.ts`), with the tool line and trace figures when
 * the judge folder holds the kit's trace, and gives its path. The kit calls it when it stops and
 * the `report` command calls it for a round of any type.
 */
export const composeJudgeReport = (judge: string) =>
  traceFacts(join(judge, TRACE_DIR)).pipe(Effect.flatMap((facts) => writeReport(judge, facts)))

// --- the judge's folder --------------------------------------------------------------------

/** The folder of a round's folder that holds what the judge may read: its prompt and the materials. */
export const JUDGE_MATERIALS_DIR = "judge-materials"

/** The file of {@link JUDGE_MATERIALS_DIR} that holds the judge prompt of the round's type. */
export const JUDGE_PROMPT_FILE = "prompt.md"

/** The fields of a capture report that name or date a run, which the judge must not read. */
const RUN_IDENTIFYING_FIELDS: ReadonlyArray<string> = ["runId", "startedAt", "endedAt"]

/**
 * A run's `capture.json` as the judge may read it: without the fields that name or date the run
 * (`runId`, `startedAt` and `endedAt`), and with each place the run id was written into a gate's
 * text (a path of the build, say) replaced by the run's label. The gates, pictures and axe scans
 * stay as the capture stored them, the video's path only when `video` says the judge gets one.
 */
export const blindedCapture = (report: CaptureReport, label: string, video = true) => {
  const kept = Object.fromEntries(
    Object.entries(report).filter(
      ([field]) => !RUN_IDENTIFYING_FIELDS.includes(field) && (video || field !== "video"),
    ),
  )
  return `${JSON.stringify(kept, null, 2).replaceAll(report.runId, label)}\n`
}

/** What {@link writeJudgeMaterials} wrote. */
export interface JudgeMaterials {
  /** The judge prompt of the round's type, composed with the briefs the runs followed. */
  readonly prompt: string
  /** Each label's folder: `capture.json` (blinded) and `captures/`. */
  readonly materials: ReadonlyArray<{ readonly label: string; readonly dir: string }>
  /** The labels of the runs that stored no `capture.json`, so the judge has none for them. */
  readonly withoutCapture: ReadonlyArray<string>
}

/**
 * Writes what the judge may read to `<out>/<round>/judge-materials/`: `prompt.md`, the judge prompt
 * of the round's type (what `main.ts prompt --judge` prints), and `materials/<label>/` with each
 * run's `capture.json` as {@link blindedCapture} gives it and its `captures/` folder, so the root
 * copies nothing by hand and no run id or date reaches the judge. The videos are given only when
 * every run has one: a baseline reused from a committed round has none, so a video on the others
 * alone would tell the judge which sites are the baselines. The folder is made afresh, so a kit
 * that is started again leaves no file of an older pass.
 */
export const writeJudgeMaterials = (
  out: string,
  round: string,
  labelled: ReadonlyArray<{ readonly label: string; readonly run: RunSite }>,
) =>
  Effect.gen(function* () {
    const base = resolve(out)
    const folder = join(base, round, JUDGE_MATERIALS_DIR)
    const [first] = labelled
    if (first === undefined) return yield* new JudgeKitFailed({ detail: `${round} has no run` })
    const { cell } = yield* readManifest(join(base, round, first.run.runId))
    const spec = typeSpec(cell.type)
    const composed = yield* loadComposedPrompt(spec.judgePromptVersion, spec.briefsVersion)
    yield* removePath(folder)
    yield* ensureDirectory(join(folder, "materials"))
    const prompt = join(folder, JUDGE_PROMPT_FILE)
    yield* io(prompt, () => Bun.write(prompt, `${composed.text.trimEnd()}\n`))
    const materials: Array<{ label: string; dir: string }> = []
    const withoutCapture: Array<string> = []
    const stored = yield* Effect.forEach(labelled, ({ label, run }) => {
      const source = join(base, round, run.runId)
      return readCapture(source).pipe(Effect.map((report) => ({ label, source, report })))
    })
    const filmed = stored.every(({ report }) => report?.video !== undefined)
    for (const { label, source, report } of stored) {
      const dir = join(folder, "materials", label)
      yield* ensureDirectory(dir)
      if (report === undefined) withoutCapture.push(label)
      else {
        const file = join(dir, CAPTURE_FILE)
        yield* io(file, () => Bun.write(file, blindedCapture(report, label, filmed)))
      }
      const captures = join(source, "captures")
      if (yield* pathExists(captures))
        yield* io(dir, () =>
          cp(captures, join(dir, "captures"), { recursive: true, filter: copiesPlainly }),
        )
      if (!filmed && report?.video !== undefined) yield* removePath(join(dir, report.video))
      materials.push({ label, dir })
    }
    return { prompt, materials, withoutCapture } satisfies JudgeMaterials
  })

// --- the kit -------------------------------------------------------------------------------

/** What one run of the kit needs. */
export interface JudgeKitOptions {
  /** The round's id. */
  readonly round: string
  /** The folder that holds the round's folder. */
  readonly out: string
  /** The environment of this process. */
  readonly env: Readonly<Record<string, string | undefined>>
  /** The Chromium executable, or `undefined` when the machine has none. */
  readonly chromium: string | undefined
  /** The shuffle that orders the labels. */
  readonly shuffle?: <T>(items: Array<T>) => Array<T>
  /** The commit of this repository the kit runs from, recorded in `kit.json` and printed. */
  readonly commit?: string
}

/** What the kit does to the machine, for a test to replace. */
export interface JudgeKitHost {
  readonly launch: LaunchHost
  readonly tools: ToolHost
  /** Shows one line to the person who started the kit. */
  readonly print: (line: string) => Effect.Effect<void>
  /** Shows one line on the standard error of the person who started the kit. */
  readonly warn: (line: string) => Effect.Effect<void>
}

/** The real machine for {@link runJudgeKit}; `launch` is the host of the Chromium. */
export const liveKitHost = (launch: LaunchHost): JudgeKitHost => ({
  launch,
  tools: liveTools,
  print: (line) => Console.log(line),
  warn: (line) => Console.error(line),
})

/** The Chromium the kit starts: the benchmark's own setting, else the one `findChromium` finds. */
export const chromiumFor = (env: Readonly<Record<string, string | undefined>>) =>
  env["BENCHMARK_BROWSER"] !== undefined && env["BENCHMARK_BROWSER"] !== ""
    ? env["BENCHMARK_BROWSER"]
    : findChromium(env)

/**
 * Runs the judge kit for one round until a termination signal arrives, and returns the exit code (0
 * for a requested stop). In order: the tools are checked and their exact versions found; each run's
 * site is served on a port of 127.0.0.1 and given a label, and the judge's prompt and the blinded
 * materials of each run are written ({@link writeJudgeMaterials}); Chromium starts headless on a
 * temporary profile; a browser-use daemon attaches to it, so the judge's calls reuse that daemon
 * and cannot start or find another browser; then the sites, the prompt and materials, the versions
 * and the environment are printed. Whatever ends the run, the daemon, Chromium, the sites and the
 * profile are stopped in reverse order, and then the frames of the trace are capped. A kit that was
 * ready then writes the round's `judge/report.md` (`report.ts`), and warns when it cannot.
 */
export const runJudgeKit = (host: JudgeKitHost, options: JudgeKitOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      const received = yield* host.launch.signals
      let ready = false
      const run = Effect.gen(function* () {
        const versions = yield* checkTools(host.tools, toolEnvironment(options.env))
        const runs = yield* findSites(options.out, options.round)
        const { labelled, path: blinding } = yield* blindRound(
          options.out,
          options.round,
          runs,
          options.shuffle,
        )
        const judged = yield* writeJudgeMaterials(options.out, options.round, labelled)
        for (const label of judged.withoutCapture)
          yield* host.warn(`site ${label} has no capture.json, so the judge gets none for it`)
        const judge = join(resolve(options.out), options.round, "judge")
        const trace = join(judge, TRACE_DIR)
        yield* ensureDirectory(trace)
        yield* io(join(trace, KIT_FILE), () =>
          Bun.write(
            join(trace, KIT_FILE),
            `${JSON.stringify({ ...versions, ...(options.commit === undefined ? {} : { commit: options.commit }), range: BROWSER_USE_RANGE, frame: { maxDimension: MAX_FRAME_DIMENSION, maxBytes: MAX_FRAME_BYTES, qualities: FRAME_QUALITIES } }, null, 2)}\n`,
          ),
        )
        const report = composeJudgeReport(judge).pipe(
          Effect.flatMap((path) => host.print(`report: ${path}`)),
          Effect.catch((error) => host.warn(`judge/report.md was not composed: ${error.message}`)),
        )
        // Released after the browser and its daemon, which write frames until they are stopped.
        yield* Effect.acquireRelease(Effect.void, () =>
          capTrace(trace).pipe(
            Effect.flatMap((summary) =>
              host.print(
                `trace: ${summary.frames} frames, ${describeSize(summary.bytes)} of the ${describeSize(TRACE_BUDGET_BYTES)} budget${summary.unreadable.length === 0 ? "" : `; unreadable frames: ${summary.unreadable.join(", ")}`}`,
              ),
            ),
            Effect.ignore,
            // A kit that never printed its lines had no judge, so it composes nothing.
            Effect.andThen(Effect.suspend(() => (ready ? report : Effect.void))),
          ),
        )
        const sites: Array<{ label: string; url: string }> = []
        for (const { label, run: site } of labelled) {
          const server = yield* serveSite(resolve(site.site))
          sites.push({ label, url: `http://127.0.0.1:${server.port}/` })
        }
        return yield* withChromium(
          host.launch,
          {
            env: browserEnvironment(options.env),
            chromium: options.chromium,
            chromiumFix: CHROMIUM_FIX,
          },
          ({ port, folders, inherited, chromium }) =>
            Effect.gen(function* () {
              const environment = judgeEnvironment(port, folders, trace)
              // The daemon is started without the fail-closed variable, which only a call after
              // this one may set; its own environment is the allowlisted one of the MCP server.
              const daemonEnv = {
                ...serverEnvironment(inherited, port, folders),
                ...JUDGE_SETTINGS,
                BH_AGENT_WORKSPACE: trace,
              }
              yield* Effect.acquireRelease(
                host.tools.run(["browser-use"], daemonEnv, "print(page_info())\n").pipe(
                  Effect.filterOrFail(
                    (outcome) => outcome.exitCode === 0,
                    (outcome) =>
                      new JudgeKitFailed({
                        detail: `browser-use could not attach to the kit's Chromium: ${outcome.stderr.trim()}`,
                      }),
                  ),
                ),
                () =>
                  host.tools
                    .run(["browser-use", "--reload"], daemonEnv)
                    .pipe(
                      Effect.flatMap((outcome) =>
                        outcome.exitCode === 0
                          ? Effect.void
                          : host.warn(
                              `browser-use --reload failed with code ${outcome.exitCode}, so its daemon may still be running: ${outcome.stderr.trim()}`,
                            ),
                      ),
                    ),
              )
              for (const line of [
                `judge kit for ${options.round}${options.commit === undefined ? "" : ` @ ${options.commit.slice(0, 7)}`}`,
                toolLine(versions),
                "blinded sites, one server each on 127.0.0.1:",
                ...sites.map((site) => `  ${site.label} ${site.url}`),
                `judge prompt: ${judged.prompt}`,
                "materials of each site, a capture.json with no run id or date and its captures/:",
                ...judged.materials.map((entry) => `  ${entry.label} ${entry.dir}`),
                "judge environment, set on every `browser-use <<'PY' ... PY` call:",
                ...Object.entries(environment).map(
                  ([name, value]) => `export ${name}=${quote(value)}`,
                ),
                "the lines above are the judge's: its tool line, sites, prompt, materials and environment",
                `frames are capped at ${MAX_FRAME_DIMENSION} px and ${MAX_FRAME_BYTES} bytes when the kit stops; the trace budget is ${describeSize(TRACE_BUDGET_BYTES)}`,
                `for the root only: the labels map to runs in ${blinding}`,
                "stop with Ctrl-C or SIGTERM: the daemon, Chromium, sites and profile are removed, then the frames are capped and judge/report.md is composed from judge/notes.md and judge/scores.json",
              ])
                yield* host.print(line)
              ready = true
              return yield* chromium.exited.pipe(
                Effect.flatMap((code) =>
                  Effect.fail(
                    new JudgeKitFailed({
                      detail: `Chromium exited with code ${code} while the judge kit was running`,
                    }),
                  ),
                ),
              )
            }),
        )
      })
      return yield* Effect.raceFirst(run, received.pipe(Effect.map((code) => (ready ? 0 : code))))
    }),
  )
