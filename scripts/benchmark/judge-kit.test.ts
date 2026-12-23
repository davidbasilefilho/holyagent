import { afterEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { lstat, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { Deferred, Effect } from "effect"

import { PYPI_PACKAGE_VERSIONS } from "../../packages/core/src/config/pypi-packages.ts"
import {
  type LaunchHost,
  liveHost,
  type ProcessSpec,
} from "../../packages/runtime/src/pi/browser-launch.ts"
import { loadComposedPrompt } from "./briefs.ts"
import {
  blindRound,
  BLINDING_FILE,
  BROWSER_USE_RANGE,
  capFrame,
  capTrace,
  checkTools,
  compareVersions,
  copyTrace,
  findSites,
  INSTALL_COMMAND,
  inRange,
  JUDGE_MATERIALS_DIR,
  JUDGE_PROMPT_FILE,
  type JudgeKitHost,
  KIT_FILE,
  readKitCommit,
  MAX_FRAME_BYTES,
  MAX_FRAME_DIMENSION,
  type Outcome,
  runJudgeKit,
  toolEnvironment,
  toolHost,
  TRACE_DIR,
  type ToolHost,
} from "./judge-kit.ts"
import { aCapture, aGate, aManifest, anEvaluationText } from "./testing.ts"
import { typeSpec } from "./types/registry.ts"

const made: Array<string> = []
afterEach(async () => {
  for (const path of made.splice(0)) await rm(path, { recursive: true, force: true })
})

const folder = async () => {
  const dir = await mkdtemp(join(tmpdir(), "judge-kit-test-"))
  made.push(dir)
  return dir
}

const put = async (path: string, content: string | Uint8Array) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content)
}

/** An uncompressed 24-bit BMP with a gradient and `noise` of random jitter, which Bun.Image reads. */
const bitmap = (width: number, height: number, noise: number) => {
  const row = Math.ceil((width * 3) / 4) * 4
  const out = new Uint8Array(54 + row * height)
  const view = new DataView(out.buffer)
  out.set([0x42, 0x4d])
  view.setUint32(2, out.length, true)
  view.setUint32(10, 54, true)
  view.setUint32(14, 40, true)
  view.setInt32(18, width, true)
  view.setInt32(22, height, true)
  view.setUint16(26, 1, true)
  view.setUint16(28, 24, true)
  view.setUint32(34, row * height, true)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const at = 54 + y * row + x * 3
      const jitter = Math.floor(Math.random() * noise)
      out[at] = (x * 255) / width + jitter
      out[at + 1] = (y * 255) / height + jitter
      out[at + 2] = 128 + jitter
    }
  return out
}

/** A JPEG as the recorder writes it: a viewport at quality 80. */
const jpeg = (width: number, height: number, noise: number) =>
  new Bun.Image(bitmap(width, height, noise)).jpeg({ quality: 80 }).bytes()

const dimensions = async (path: string) => new Bun.Image(await Bun.file(path).bytes()).metadata()

describe("the browser-use range", () => {
  test("is the one of pypi-packages.json, and the install command names it", () => {
    expect(BROWSER_USE_RANGE).toBe(PYPI_PACKAGE_VERSIONS["browser-use"])
    expect(INSTALL_COMMAND).toBe(`uv tool install --python 3.11 'browser-use${BROWSER_USE_RANGE}'`)
  })

  test("holds a version from its minimum up to, not including, the next major", () => {
    expect(inRange("1.0.0", ">=1.0.0,<2.0.0")).toBe(true)
    expect(inRange("1.0.12", ">=1.0.0,<2.0.0")).toBe(true)
    expect(inRange("1.12.0", ">=1.0.0,<2.0.0")).toBe(true)
    expect(inRange("0.9.9", ">=1.0.0,<2.0.0")).toBe(false)
    expect(inRange("2.0.0", ">=1.0.0,<2.0.0")).toBe(false)
    expect(inRange("1.0.12", "~=1.0")).toBe(false)
  })

  test("compares versions by number, not by text", () => {
    expect(compareVersions("1.0.12", "1.0.9")).toBeGreaterThan(0)
    expect(compareVersions("3.9", "3.11")).toBeLessThan(0)
    expect(compareVersions("1.0", "1.0.0")).toBe(0)
  })
})

describe("the tool check", () => {
  const listing = (version: string, python: string) =>
    `browser-use v${version} [CPython ${python}]\n- browser-use\n- browser-use-tui\n`
  const reported = (version: string) => `browser-use ${version} (browser-harness 0.1.16)\n`

  const tools = (answers: { readonly uv?: Outcome; readonly version?: Outcome }): ToolHost => ({
    run: (argv) =>
      Effect.succeed(
        argv[0] === "uv"
          ? (answers.uv ?? { exitCode: 127, stdout: "", stderr: "not found" })
          : (answers.version ?? { exitCode: 127, stdout: "", stderr: "not found" }),
      ),
  })
  const ok = (stdout: string): Outcome => ({ exitCode: 0, stdout, stderr: "" })
  const check = (host: ToolHost) => Effect.runPromise(checkTools(host, {}).pipe(Effect.result))

  test("returns the exact versions of browser-use, its harness and Python", async () => {
    const result = await check(
      tools({ uv: ok(listing("1.0.12", "3.13.18")), version: ok(reported("1.0.12")) }),
    )
    expect(result).toMatchObject({
      _tag: "Success",
      success: { browserUse: "1.0.12", browserHarness: "0.1.16", python: "3.13.18" },
    })
  })

  test.each([
    ["uv is missing", { uv: { exitCode: 127, stdout: "", stderr: "" } }],
    ["browser-use is not a uv tool", { uv: ok("ruff v0.1.0 [CPython 3.12.1]\n") }],
    [
      "Python is older than 3.11",
      { uv: ok(listing("1.0.12", "3.10.14")), version: ok(reported("1.0.12")) },
    ],
    [
      "browser-use is older than the range",
      { uv: ok(listing("0.9.0", "3.13.1")), version: ok(reported("0.9.0")) },
    ],
    [
      "browser-use is at the next major",
      { uv: ok(listing("2.0.0", "3.13.1")), version: ok(reported("2.0.0")) },
    ],
    [
      "browser-use does not run",
      { uv: ok(listing("1.0.12", "3.13.1")), version: { exitCode: 1, stdout: "", stderr: "x" } },
    ],
  ])("fails naming the install command when %s", async (_name, answers) => {
    const result = await check(tools(answers))
    expect(result._tag).toBe("Failure")
    if (result._tag === "Failure") {
      expect(result.failure).toMatchObject({ _tag: "JudgeToolInvalid", fix: INSTALL_COMMAND })
      expect(result.failure.message).toContain("uv tool install")
    }
  })
})

describe("the tool environment", () => {
  test("keeps what uv and a process need and the judge settings, and drops provider keys and package-index settings", () => {
    const env = toolEnvironment({
      PATH: "/usr/bin",
      HOME: "/home/person",
      LC_ALL: "C",
      HTTPS_PROXY: "http://proxy",
      UV_TOOL_DIR: "/t",
      UV_TOOL_BIN_DIR: "/b",
      XDG_CONFIG_HOME: "/c",
      XDG_STATE_HOME: "/s",
      ANTHROPIC_API_KEY: "sk",
      GITHUB_TOKEN: "ghp",
      PYTHONPATH: "/p",
      UV_INDEX_URL: "https://i",
      UV_FIND_LINKS: "/l",
      PIP_INDEX_URL: "https://i",
      BH_REQUIRE_EXISTING_DAEMON: undefined,
    })
    expect(Object.keys(env).toSorted()).toEqual(
      [
        "ANONYMIZED_TELEMETRY",
        "BH_OWNER",
        "BH_RECORD",
        "BROWSER_USE_NO_UPDATE_CHECK",
        "HOME",
        "HTTPS_PROXY",
        "LC_ALL",
        "PATH",
        "UV_TOOL_BIN_DIR",
        "UV_TOOL_DIR",
        "XDG_CONFIG_HOME",
        "XDG_STATE_HOME",
      ].toSorted(),
    )
  })
})

describe("the live tools", () => {
  test("runs a program with exactly the given environment and standard input", async () => {
    const outcome = await Effect.runPromise(
      toolHost(10_000).run(
        ["sh", "-c", 'printf "%s:%s:" "$ONLY" "${HOME-unset}"; cat'],
        { ONLY: "yes" },
        "in",
      ),
    )
    expect(outcome).toEqual({ exitCode: 0, stdout: "yes:unset:in", stderr: "" })
  })

  test("a program that cannot start has exit code 127", async () => {
    const outcome = await Effect.runPromise(toolHost(10_000).run(["no-such-program-judge-kit"], {}))
    expect(outcome.exitCode).toBe(127)
  })

  test("kills a program that gives no answer in time, with what it started, instead of leaving it running", async () => {
    const dir = await folder()
    const pids = join(dir, "pids")
    const outcome = await Effect.runPromise(
      toolHost(300).run(
        ["sh", "-c", `sleep 60 & echo $! > "${pids}"; echo $$ >> "${pids}"; wait`],
        {
          PATH: process.env["PATH"] ?? "",
        },
      ),
    )
    expect(outcome.exitCode).toBe(124)
    expect(outcome.stderr).toContain("no answer within 300 ms")
    const [sleeper, shell] = (await Bun.file(pids).text()).trim().split("\n").map(Number)
    const alive = (pid: number) => {
      try {
        process.kill(pid, 0)
        return true
      } catch {
        return false
      }
    }
    for (let waited = 0; waited < 100 && (alive(sleeper!) || alive(shell!)); waited += 1)
      await Bun.sleep(20)
    expect(alive(shell!)).toBe(false)
    expect(alive(sleeper!)).toBe(false)
  })
})

/** A run folder of the runner's layout (`workspace/out`) or the committed copy's (`site`). */
const aRun = async (
  out: string,
  round: string,
  name: string,
  layout: "runner" | "committed",
  text: string,
) => {
  const dir = join(out, round, name)
  await put(
    join(dir, "manifest.json"),
    JSON.stringify(aManifest(name === "baseline" ? "baseline" : "holyagent")),
  )
  const site = layout === "runner" ? join(dir, "workspace", "out") : join(dir, "site")
  await put(join(site, "index.html"), `<h1>${text}</h1>`)
  await put(join(site, "vision", "1", "index.html"), `<h1>${text} 1</h1>`)
}

describe("finding the sites", () => {
  test("takes the build output of the runner's layout and the site of a committed copy", async () => {
    const out = await folder()
    await aRun(out, "r", "holyagent-web-r1", "runner", "a")
    await aRun(out, "c", "baseline", "committed", "b")
    expect(
      (await Effect.runPromise(findSites(out, "r"))).map((run) => [run.runId, run.site]),
    ).toEqual([["holyagent-web-r1", join(out, "r", "holyagent-web-r1", "workspace", "out")]])
    expect((await Effect.runPromise(findSites(out, "c"))).map((run) => run.site)).toEqual([
      join(out, "c", "baseline", "site"),
    ])
  })

  test("fails when the round has no built site", async () => {
    const out = await folder()
    await mkdir(join(out, "r", "judge"), { recursive: true })
    const result = await Effect.runPromise(findSites(out, "r").pipe(Effect.result))
    expect(result).toMatchObject({ _tag: "Failure", failure: { _tag: "JudgeKitFailed" } })
  })
})

describe("the blinding", () => {
  const runs = [
    { runId: "baseline", site: "/s/baseline" },
    { runId: "holyagent", site: "/s/holyagent" },
  ]
  const reverse = <T>(items: Array<T>) => items.toReversed()

  test("labels the runs in the order the shuffle gives and writes the labels for the root", async () => {
    const out = await folder()
    const { labelled } = await Effect.runPromise(blindRound(out, "r", runs, reverse))
    expect(labelled.map((entry) => [entry.label, entry.run.runId])).toEqual([
      ["A", "holyagent"],
      ["B", "baseline"],
    ])
    expect(await Bun.file(join(out, "r", BLINDING_FILE)).json()).toEqual({
      A: "holyagent",
      B: "baseline",
    })
  })

  test("keeps the labels of a kit that is started again, so the judge's labels stay true", async () => {
    const out = await folder()
    await Effect.runPromise(blindRound(out, "r", runs, reverse))
    const again = await Effect.runPromise(blindRound(out, "r", runs, (items) => items))
    expect(again.labelled.map((entry) => [entry.label, entry.run.runId])).toEqual([
      ["A", "holyagent"],
      ["B", "baseline"],
    ])
  })

  test("labels afresh when the runs are no longer the ones recorded", async () => {
    const out = await folder()
    await Effect.runPromise(blindRound(out, "r", runs, reverse))
    const [first] = runs
    const changed = await Effect.runPromise(blindRound(out, "r", [first!], (items) => items))
    expect(changed.labelled.map((entry) => entry.run.runId)).toEqual(["baseline"])
  })
})

describe("the frame cap", () => {
  test("shrinks a recorded viewport to the cap and leaves a frame that fits as it is", async () => {
    const dir = await folder()
    const big = join(dir, "big.jpg")
    const small = join(dir, "small.jpg")
    await put(big, await jpeg(1280, 800, 40))
    await put(small, await jpeg(200, 100, 0))
    const before = Bun.file(small).size
    await Effect.runPromise(Effect.all([capFrame(big), capFrame(small)]))
    const shrunk = await dimensions(big)
    expect(Math.max(shrunk.width, shrunk.height)).toBeLessThanOrEqual(MAX_FRAME_DIMENSION)
    expect(shrunk.format).toBe("jpeg")
    expect(Bun.file(big).size).toBeLessThanOrEqual(MAX_FRAME_BYTES)
    expect(Bun.file(small).size).toBe(before)
  })

  test("capping twice changes nothing more", async () => {
    const dir = await folder()
    const path = join(dir, "0001.jpg")
    await put(path, await jpeg(1280, 800, 40))
    await Effect.runPromise(capFrame(path))
    const once = await Bun.file(path).bytes()
    await Effect.runPromise(capFrame(path))
    expect(Buffer.from(await Bun.file(path).bytes()).equals(Buffer.from(once))).toBe(true)
  })

  test("leaves a symlinked frame and the file it points to as they are", async () => {
    const dir = await folder()
    const target = join(await folder(), "elsewhere.jpg")
    await put(target, await jpeg(1280, 800, 40))
    const before = await Bun.file(target).bytes()
    const link = join(dir, "recordings", "s", "0001.jpg")
    await mkdir(dirname(link), { recursive: true })
    await symlink(target, link)
    await Effect.runPromise(capFrame(link))
    expect((await lstat(link)).isSymbolicLink()).toBe(true)
    expect(Buffer.from(await Bun.file(target).bytes()).equals(Buffer.from(before))).toBe(true)
    const summary = await Effect.runPromise(capTrace(dir))
    expect(summary).toEqual({ frames: 0, bytes: 0, unreadable: [] })
    expect(Buffer.from(await Bun.file(target).bytes()).equals(Buffer.from(before))).toBe(true)
  })

  test("totals a trace's frames and bytes, and lists a frame that is no image without stopping", async () => {
    const dir = await folder()
    await put(join(dir, "recordings", "s", "0001.jpg"), await jpeg(1280, 800, 40))
    await put(join(dir, "recordings", "s", "0002.jpg"), "not an image")
    await put(join(dir, "recordings", "s", "events.jsonl"), "{}\n")
    const summary = await Effect.runPromise(capTrace(dir))
    expect(summary.frames).toBe(2)
    expect(summary.unreadable).toEqual(["recordings/s/0002.jpg"])
    expect(summary.bytes).toBe(
      Bun.file(join(dir, "recordings", "s", "0001.jpg")).size + "not an image".length + 3,
    )
  })
})

describe("the committed trace", () => {
  const trace = async () => {
    const out = await folder()
    const from = join(out, "judge", TRACE_DIR)
    await put(join(from, KIT_FILE), "{}\n")
    await put(join(from, "recordings", ".active-holyagent-1-judge"), "/home/person/trace")
    await put(join(from, "recordings", "session-1", "meta.json"), "{}")
    await put(join(from, "recordings", "session-1", "events.jsonl"), "{}\n")
    await put(join(from, "recordings", "session-1", "0001.jpg"), await jpeg(1280, 800, 40))
    await put(join(from, "agent_helpers.py"), "print('x')")
    return { from, to: join(out, "committed", TRACE_DIR) }
  }

  test("keeps the recordings and the kit file with capped frames, and no marker or other file", async () => {
    const { from, to } = await trace()
    await Effect.runPromise(copyTrace(from, to))
    expect((await readdir(to)).toSorted()).toEqual([KIT_FILE, "recordings"])
    expect((await readdir(join(to, "recordings"))).toSorted()).toEqual(["session-1"])
    expect((await readdir(join(to, "recordings", "session-1"))).toSorted()).toEqual([
      "0001.jpg",
      "events.jsonl",
      "meta.json",
    ])
    expect(Bun.file(join(to, "recordings", "session-1", "0001.jpg")).size).toBeLessThanOrEqual(
      MAX_FRAME_BYTES,
    )
  })

  test("copies no symlink, whether to a frame outside the trace or to a folder", async () => {
    const { from, to } = await trace()
    const outside = await folder()
    await put(join(outside, "secret.jpg"), await jpeg(200, 100, 0))
    await put(join(outside, "session-2", "events.jsonl"), "{}\n")
    await symlink(join(outside, "secret.jpg"), join(from, "recordings", "session-1", "0002.jpg"))
    await symlink(join(outside, "session-2"), join(from, "recordings", "session-2"))
    await Effect.runPromise(copyTrace(from, to))
    expect((await readdir(join(to, "recordings"))).toSorted()).toEqual(["session-1"])
    expect((await readdir(join(to, "recordings", "session-1"))).toSorted()).toEqual([
      "0001.jpg",
      "events.jsonl",
      "meta.json",
    ])
  })

  test("fails over the size budget, naming it", async () => {
    const { from, to } = await trace()
    const result = await Effect.runPromise(copyTrace(from, to, 1_000).pipe(Effect.result))
    expect(result).toMatchObject({ _tag: "Failure", failure: { _tag: "BenchmarkUsage" } })
    if (result._tag === "Failure") expect(result.failure.message).toContain("budget")
  })

  test("does nothing for a round with no trace", async () => {
    const out = await folder()
    await Effect.runPromise(copyTrace(join(out, "none"), join(out, "to")))
    expect(existsSync(join(out, "to"))).toBe(false)
  })
})

describe("running the kit", () => {
  const OK_TOOLS = {
    list: "browser-use v1.0.12 [CPython 3.13.18]\n",
    version: "browser-use 1.0.12 (browser-harness 0.1.16)\n",
  }

  interface Machine {
    readonly host: JudgeKitHost
    /** What the kit did to the machine, in order. */
    readonly events: Array<string>
    /** Every line the kit printed. */
    readonly lines: Array<string>
    /** The environments the browser-use daemon was started and stopped with. */
    readonly daemonEnv: Array<Readonly<Record<string, string>>>
    /** The environment of each tool call, by its command line. */
    readonly calls: Map<string, Readonly<Record<string, string>>>
    /** The processes the launcher started, Chromium among them. */
    readonly spawned: Array<ProcessSpec>
    /** What the kit wrote to its standard error. */
    readonly warnings: Array<string>
    /** Ends the run the way a termination signal does. */
    readonly stop: () => void
  }

  const machine = (tools: { list?: Outcome; reload?: Outcome } = {}): Machine => {
    const events: Array<string> = []
    const lines: Array<string> = []
    const daemonEnv: Array<Readonly<Record<string, string>>> = []
    const calls = new Map<string, Readonly<Record<string, string>>>()
    const spawned: Array<ProcessSpec> = []
    const warnings: Array<string> = []
    const signalled = Deferred.makeUnsafe<number>()
    const launch: LaunchHost = {
      ...liveHost,
      root: false,
      spawn: (spec) =>
        Effect.sync(() => {
          spawned.push(spec)
          events.push("spawn chromium")
          return {
            exited: Effect.never,
            stop: Effect.sync(() => void events.push("stop chromium")),
          }
        }),
      devToolsPort: () => Effect.succeed(41_234),
      answers: () => Effect.succeed(true),
      signals: Effect.succeed(Deferred.await(signalled)),
    }
    const run: ToolHost["run"] = (argv, env) =>
      Effect.sync(() => {
        const name = argv.join(" ")
        events.push(name)
        calls.set(name, env)
        if (name === "uv tool list --show-python")
          return tools.list ?? { exitCode: 0, stdout: OK_TOOLS.list, stderr: "" }
        if (name === "browser-use --version")
          return { exitCode: 0, stdout: OK_TOOLS.version, stderr: "" }
        daemonEnv.push(env)
        if (name === "browser-use --reload" && tools.reload !== undefined) return tools.reload
        return { exitCode: 0, stdout: "", stderr: "" }
      })
    return {
      host: {
        launch,
        tools: { run },
        print: (line) => Effect.sync(() => void lines.push(line)),
        warn: (line) => Effect.sync(() => void warnings.push(line)),
      },
      events,
      lines,
      daemonEnv,
      calls,
      spawned,
      warnings,
      stop: () => void Deferred.doneUnsafe(signalled, Effect.succeed(143)),
    }
  }

  const ready = async (kit: Machine) => {
    for (let waited = 0; waited < 200; waited += 1) {
      if (kit.lines.some((line) => line.startsWith("stop with"))) return
      await Bun.sleep(10)
    }
    throw new Error(`the kit never got ready; it printed ${JSON.stringify(kit.lines)}`)
  }

  const exported = (lines: ReadonlyArray<string>) =>
    Object.fromEntries(
      lines
        .filter((line) => line.startsWith("export "))
        .map((line) => /^export (\w+)='(.*)'$/.exec(line))
        .map((match) => [match?.[1], match?.[2]]),
    ) as Record<string, string>

  const round = async () => {
    const out = await folder()
    await aRun(out, "r", "holyagent-web-r1", "runner", "first")
    await aRun(out, "r", "baseline-web-r1", "runner", "second")
    for (const runId of ["holyagent-web-r1", "baseline-web-r1"])
      await put(join(out, "r", runId, "capture.json"), JSON.stringify(aCapture(runId, "pass")))
    // What the judge leaves before the kit stops, from which the kit composes the report.
    await put(join(out, "r", "judge", "scores.json"), anEvaluationText({ A: 600, B: 800 }))
    await put(join(out, "r", "judge", "notes.md"), NOTES)
    return out
  }

  const NOTES = "judge-report: B holds up better.\n\nVerdict B\n"

  test("composes the report when it stops: the tool line, the means, the trace it kept and the notes", async () => {
    const out = await round()
    const kit = machine()
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)
    const judge = join(out, "r", "judge")
    const recording = join(judge, TRACE_DIR, "recordings", "session-1")
    await put(join(recording, "0001.jpg"), await jpeg(1280, 800, 40))
    await put(join(recording, "events.jsonl"), "{}\n")
    // Left beside the recordings by the judge: not part of the recorded trace.
    await put(join(judge, TRACE_DIR, "scratch.jpg"), await jpeg(32, 32, 0))
    kit.stop()
    expect(await finished).toBe(0)

    const report = await Bun.file(join(judge, "report.md")).text()
    const bytes = [
      join(judge, TRACE_DIR, KIT_FILE),
      ...["0001.jpg", "events.jsonl"].map((name) => join(recording, name)),
    ]
      .map((path) => Bun.file(path).size)
      .reduce((sum, size) => sum + size, 0)
    expect(report).toStartWith(
      "tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.13.18",
    )
    expect(report).toContain("Build A: mean 600 of 1000\nBuild B: mean 800 of 1000")
    expect(report).toContain(`Trace: 1 frames, ${bytes} bytes`)
    expect(report).toEndWith(NOTES)
    expect(kit.warnings).toEqual([])
    expect(kit.lines).toContain(`report: ${join(judge, "report.md")}`)
  })

  test("warns and leaves a report that is there when the judge wrote no notes", async () => {
    const out = await round()
    const judge = join(out, "r", "judge")
    await rm(join(judge, "notes.md"))
    await put(join(judge, "report.md"), "# by hand\n")
    const kit = machine()
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)
    kit.stop()
    expect(await finished).toBe(0)
    expect(kit.warnings).toEqual([
      `judge/report.md was not composed: ${join(judge, "notes.md")} is missing or empty`,
    ])
    expect(await Bun.file(join(judge, "report.md")).text()).toBe("# by hand\n")
  })

  const options = (out: string) => ({
    round: "r",
    out,
    env: {
      HOME: "/home/person",
      PATH: "/usr/bin",
      ANTHROPIC_API_KEY: "sk-secret",
      PYTHONPATH: "/elsewhere",
      UV_INDEX_URL: "https://index.invalid/simple",
      PIP_INDEX_URL: "https://index.invalid/simple",
      UV_TOOL_DIR: "/home/person/tools",
      UV_TOOL_BIN_DIR: "/home/person/bin",
      XDG_CONFIG_HOME: "/home/person/.config",
    },
    chromium: "/opt/chromium",
    shuffle: <T>(items: Array<T>) => items,
  })

  test("serves the labelled sites on 127.0.0.1, prints the documented environment and cleans up on a signal", async () => {
    const out = await round()
    const kit = machine()
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)

    const sites = kit.lines.filter((line) => /^ {2}[AB] http/.test(line))
    expect(sites.map((line) => line.trim().split(" ")[0])).toEqual(["A", "B"])
    const urls = sites.map((line) => line.trim().split(" ")[1]!)
    for (const url of urls) expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/)
    expect(await (await fetch(urls[0]!)).text()).toContain("<h1>second</h1>")
    expect(await (await fetch(`${urls[1]}vision/1`)).text()).toContain("<h1>first 1</h1>")
    expect((await fetch(`${urls[0]}..%2f..%2fmanifest.json`)).status).toBe(404)

    const environment = exported(kit.lines)
    expect(environment).toMatchObject({
      BU_CDP_URL: "http://127.0.0.1:41234",
      BH_REQUIRE_EXISTING_DAEMON: "1",
      BH_RECORD: "1",
      BH_AGENT_WORKSPACE: join(out, "r", "judge", TRACE_DIR),
      ANONYMIZED_TELEMETRY: "false",
      BROWSER_USE_NO_UPDATE_CHECK: "1",
    })
    expect(environment["BU_NAME"]).toBe("holyagent-41234")
    // The state of browser-use is in the run's temporary directory, never the person's own.
    expect(environment["BH_HOME"]).toContain("holyagent-browser-")
    expect(
      kit.lines.some((line) => line.includes("browser-use 1.0.12 (browser-harness 0.1.16)")),
    ).toBe(true)
    // The judge reads no manifest: nothing printed names a run or its condition.
    expect(kit.lines.filter((line) => /holyagent-web|baseline-web/.test(line))).toEqual([])
    expect(await Bun.file(join(out, "r", BLINDING_FILE)).json()).toEqual({
      A: "baseline-web-r1",
      B: "holyagent-web-r1",
    })

    const profile = environment["BH_HOME"]!
    expect(existsSync(profile)).toBe(true)
    kit.stop()
    expect(await finished).toBe(0)

    // The daemon attached before the kit printed, and was stopped before Chromium.
    expect(kit.events.filter((event) => event.startsWith("browser-use"))).toEqual([
      "browser-use --version",
      "browser-use",
      "browser-use --reload",
    ])
    expect(kit.events.indexOf("browser-use --reload")).toBeLessThan(
      kit.events.indexOf("stop chromium"),
    )
    expect(existsSync(profile)).toBe(false)
    await expect(fetch(urls[0]!)).rejects.toThrow()
    expect(await Bun.file(join(out, "r", "judge", TRACE_DIR, KIT_FILE)).json()).toMatchObject({
      browserUse: "1.0.12",
      browserHarness: "0.1.16",
      python: "3.13.18",
      range: BROWSER_USE_RANGE,
    })
  })

  test("writes the judge prompt and each site's capture without run id or dates, with its captures, and prints where", async () => {
    const out = await round()
    const bare = aCapture("baseline-web-r1", "pass")
    const seen = {
      ...aCapture("holyagent-web-r1", "fail"),
      gates: {
        ...aCapture("holyagent-web-r1", "fail").gates,
        build: aGate("fail", ["error in /bench/r/holyagent-web-r1/workspace/app/page.tsx"]),
      },
    }
    for (const report of [bare, seen]) {
      const dir = join(out, "r", report.runId)
      await put(join(dir, "capture.json"), JSON.stringify(report))
      await put(join(dir, "captures", "vision-1-375.png"), `shot of ${report.runId}`)
    }
    const kit = machine()
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)
    kit.stop()
    await finished

    const folder = join(out, "r", JUDGE_MATERIALS_DIR)
    const spec = typeSpec("web")
    const composed = await Effect.runPromise(
      loadComposedPrompt(spec.judgePromptVersion, spec.briefsVersion),
    )
    expect(await Bun.file(join(folder, JUDGE_PROMPT_FILE)).text()).toBe(
      `${composed.text.trimEnd()}\n`,
    )
    // `shuffle` keeps the order, so A is the first run by name: baseline-web-r1.
    for (const [label, report] of [
      ["A", bare],
      ["B", seen],
    ] as const) {
      const dir = join(folder, "materials", label)
      const text = await Bun.file(join(dir, "capture.json")).text()
      for (const field of ["runId", "startedAt", "endedAt"]) expect(text).not.toContain(field)
      expect(text).not.toContain(report.runId)
      expect(text).not.toContain("2026-12-14")
      expect(JSON.parse(text)).toMatchObject({ schemaVersion: 1, video: report.video })
      expect(await Bun.file(join(dir, "captures", "vision-1-375.png")).text()).toBe(
        `shot of ${report.runId}`,
      )
    }
    expect(await Bun.file(join(folder, "materials", "B", "capture.json")).text()).toContain(
      "error in /bench/r/B/workspace/app/page.tsx",
    )
    expect(kit.lines).toContain(`judge prompt: ${join(folder, JUDGE_PROMPT_FILE)}`)
    for (const label of ["A", "B"])
      expect(kit.lines).toContain(`  ${label} ${join(folder, "materials", label)}`)
    // Nothing printed names a run, so the judge's lines stay blind.
    expect(kit.lines.filter((line) => /holyagent-web|baseline-web/.test(line))).toEqual([])
  })

  test("gives no site a video when one has none, as a reused baseline does", async () => {
    const out = await round()
    const { video: _video, ...reused } = aCapture("baseline-web-r1", "pass")
    const filmed = aCapture("holyagent-web-r1", "pass")
    for (const report of [reused, filmed])
      await put(join(out, "r", report.runId, "capture.json"), JSON.stringify(report))
    await put(join(out, "r", filmed.runId, filmed.video ?? "missing"), "video")
    const kit = machine()
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)
    kit.stop()
    await finished
    const site = join(out, "r", JUDGE_MATERIALS_DIR, "materials", "B")
    expect(await Bun.file(join(site, "capture.json")).json()).not.toHaveProperty("video")
    expect(await Bun.file(join(site, filmed.video ?? "missing")).exists()).toBe(false)
  })

  test("warns about a site with no capture.json and writes the rest of its materials", async () => {
    const out = await round()
    await rm(join(out, "r", "holyagent-web-r1", "capture.json"))
    await put(join(out, "r", "holyagent-web-r1", "captures", "vision-1-375.png"), "shot")
    const kit = machine()
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)
    kit.stop()
    await finished
    expect(kit.warnings).toEqual(["site B has no capture.json, so the judge gets none for it"])
    expect(existsSync(join(out, "r", JUDGE_MATERIALS_DIR, JUDGE_PROMPT_FILE))).toBe(true)
    expect(existsSync(join(out, "r", JUDGE_MATERIALS_DIR, "materials", "B", "capture.json"))).toBe(
      false,
    )
    expect(
      existsSync(
        join(out, "r", JUDGE_MATERIALS_DIR, "materials", "B", "captures", "vision-1-375.png"),
      ),
    ).toBe(true)
  })

  test("records the commit it runs from beside the tool versions, and reads it back", async () => {
    const out = await round()
    const kit = machine()
    const commit = "0123456789abcdef0123456789abcdef01234567"
    const finished = Effect.runPromise(runJudgeKit(kit.host, { ...options(out), commit }))
    await ready(kit)
    kit.stop()
    await finished
    const trace = join(out, "r", "judge", TRACE_DIR)
    expect(await Bun.file(join(trace, KIT_FILE)).json()).toMatchObject({ commit })
    expect(await Effect.runPromise(readKitCommit(trace))).toBe(commit)
    expect(kit.lines.some((line) => line.includes("@ 0123456"))).toBe(true)
  })

  test("reads no commit from a kit that recorded none", async () => {
    expect(await Effect.runPromise(readKitCommit(join(tmpdir(), "no-such-trace-folder")))).toBe(
      undefined,
    )
  })

  test("starts browser-use with the allowlisted environment, so no provider key reaches it, and attaches it to the kit's Chromium", async () => {
    const out = await round()
    const kit = machine()
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)
    kit.stop()
    await finished
    const [attach] = kit.daemonEnv
    expect(attach).toMatchObject({
      BU_CDP_URL: "http://127.0.0.1:41234",
      HOME: "/home/person",
      ANONYMIZED_TELEMETRY: "false",
      BROWSER_USE_NO_UPDATE_CHECK: "1",
    })
    expect(attach).not.toHaveProperty("ANTHROPIC_API_KEY")
    expect(attach).not.toHaveProperty("BH_REQUIRE_EXISTING_DAEMON")
  })

  test("caps the frames the judge left, after the browser has stopped", async () => {
    const out = await round()
    const kit = machine()
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)
    const frame = join(out, "r", "judge", TRACE_DIR, "recordings", "session-1", "0001.jpg")
    await put(frame, await jpeg(1280, 800, 40))
    kit.stop()
    await finished
    expect(Bun.file(frame).size).toBeLessThanOrEqual(MAX_FRAME_BYTES)
    expect(kit.lines.some((line) => line.startsWith("trace: 1 frames"))).toBe(true)
  })

  test("runs the version checks with the allowlisted environment, so no provider key or package-index setting reaches them", async () => {
    const out = await round()
    const kit = machine()
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)
    kit.stop()
    await finished
    for (const name of ["uv tool list --show-python", "browser-use --version"]) {
      const env = kit.calls.get(name)
      expect(env).toBeDefined()
      expect(env).toMatchObject({
        PATH: "/usr/bin",
        HOME: "/home/person",
        // uv looks its tools up through these, so they stay.
        UV_TOOL_DIR: "/home/person/tools",
        UV_TOOL_BIN_DIR: "/home/person/bin",
        XDG_CONFIG_HOME: "/home/person/.config",
        BH_RECORD: "1",
        ANONYMIZED_TELEMETRY: "false",
      })
      for (const leaked of ["ANTHROPIC_API_KEY", "PYTHONPATH", "UV_INDEX_URL", "PIP_INDEX_URL"])
        expect(env).not.toHaveProperty(leaked)
    }
  })

  test("starts Chromium with the allowlisted environment, so no provider key reaches the browser", async () => {
    const out = await round()
    const kit = machine()
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)
    kit.stop()
    await finished
    const [chromium] = kit.spawned
    expect(chromium?.command).toBe("/opt/chromium")
    expect(chromium?.env).toMatchObject({ PATH: "/usr/bin", HOME: "/home/person" })
    for (const leaked of ["ANTHROPIC_API_KEY", "PYTHONPATH", "UV_INDEX_URL", "PIP_INDEX_URL"])
      expect(chromium?.env).not.toHaveProperty(leaked)
  })

  test("reports on stderr a daemon that cannot be reloaded when the kit stops", async () => {
    const out = await round()
    const kit = machine({ reload: { exitCode: 1, stdout: "", stderr: "daemon is stuck\n" } })
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)
    expect(kit.warnings).toEqual([])
    kit.stop()
    expect(await finished).toBe(0)
    expect(kit.warnings).toHaveLength(1)
    expect(kit.warnings[0]).toContain("daemon is stuck")
    expect(kit.warnings[0]).toContain("browser-use --reload")
  })

  test("does not serve a file behind a symlink out of the site root", async () => {
    const out = await round()
    const outside = join(await folder(), "secret.txt")
    await put(outside, "do not serve")
    await put(join(dirname(outside), "leaked", "index.html"), "<h1>outside</h1>")
    const site = join(out, "r", "baseline-web-r1", "workspace", "out")
    await symlink(outside, join(site, "secret.txt"))
    await symlink(join(dirname(outside), "leaked"), join(site, "leaked"))
    await symlink(join(site, "vision"), join(site, "inside"))
    const kit = machine()
    const finished = Effect.runPromise(runJudgeKit(kit.host, options(out)))
    await ready(kit)
    const url = kit.lines
      .filter((line) => /^ {2}A http/.test(line))
      .map((line) => line.trim().split(" ")[1]!)[0]!
    expect((await fetch(`${url}secret.txt`)).status).toBe(404)
    expect((await fetch(`${url}leaked/`)).status).toBe(404)
    expect((await fetch(`${url}leaked`)).status).toBe(404)
    // A link that stays inside the root still serves.
    expect(await (await fetch(`${url}inside/1`)).text()).toContain("<h1>second 1</h1>")
    kit.stop()
    await finished
  })

  test("starts no browser and serves nothing when a tool is missing, and names the install command", async () => {
    const out = await round()
    const kit = machine({ list: { exitCode: 127, stdout: "", stderr: "" } })
    const result = await Effect.runPromise(runJudgeKit(kit.host, options(out)).pipe(Effect.result))
    expect(result).toMatchObject({ _tag: "Failure", failure: { _tag: "JudgeToolInvalid" } })
    if (result._tag === "Failure") expect(result.failure.message).toContain(INSTALL_COMMAND)
    expect(kit.events).not.toContain("spawn chromium")
    expect(kit.lines).toEqual([])
  })

  test("fails with the fix when the machine has no Chromium", async () => {
    const out = await round()
    const kit = machine()
    const result = await Effect.runPromise(
      runJudgeKit(kit.host, { ...options(out), chromium: undefined }).pipe(Effect.result),
    )
    expect(result).toMatchObject({ _tag: "Failure", failure: { _tag: "BrowserLaunchFailed" } })
    expect(kit.events).not.toContain("browser-use")
  })
})
