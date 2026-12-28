import { describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { recordRun } from "../../packages/runtime/src/telemetry/record.ts"
import {
  baselineSetup,
  holyagentSetup,
  holyagentSonnetSetup,
  SONNET_SUBAGENTS,
} from "./conditions.ts"
import { CaptureFailed, type PreflightFailed } from "./errors.ts"
import { exportRound } from "./export.ts"
import type { Finished, Harness, HarnessInput, HarnessOutcome } from "./harness.ts"
import {
  type ConditionPlan,
  DEFAULT_MAX_WAIT_MINUTES,
  PLAN_LIMIT_MARGIN_MS,
  runRound,
  type RoundConfig,
  type RunnerDeps,
} from "./runner.ts"
import { decodeRoundTelemetry, type Manifest } from "./schema.ts"
import {
  readCapture,
  readRunTelemetry,
  ROUND_TELEMETRY_FILE,
  SESSION_FILE,
  TELEMETRY_DIR,
  readManifest,
  roundCacheDirectory,
  runDirectory,
  writeCapture,
  writeManifest,
} from "./store.ts"
import { readRunRecords } from "./telemetry.ts"
import { aCapture, aManifest, aMetrics, aTuiCapture } from "./testing.ts"
import { tui } from "./types/tui/spec.ts"

const HOLYAGENT_LOADED = { skills: ["holyagent:gui-design"], plugins: ["holyagent"], agents: [] }
const BASELINE_LOADED = {
  skills: ["frontend-design:frontend-design"],
  plugins: ["frontend-design"],
  agents: [],
}

const finished = (overrides: Partial<Finished> = {}): Finished => ({
  _tag: "Finished",
  status: "completed",
  exitCode: 0,
  turns: 30,
  tokens: { input: 1, output: 2, cacheCreation: 3, cacheRead: 4 },
  costUsd: 3.2,
  loaded: undefined,
  metrics: aMetrics(),
  phases: [],
  startedAtMs: undefined,
  detail: undefined,
  ...overrides,
})

/** The session of a fake harness: the plugin it was given decides what it reports as loaded. */
const loadedFor = (input: HarnessInput) =>
  input.setup.condition === "baseline" ? BASELINE_LOADED : HOLYAGENT_LOADED

const plans: ReadonlyArray<ConditionPlan> = [
  {
    condition: "holyagent",
    holyagent: { version: "0.5.0", commit: "a".repeat(40) },
    setup: holyagentSetup("/assets/holyagent"),
    frontendDesignHash: undefined,
  },
  {
    condition: "baseline",
    holyagent: "none",
    setup: baselineSetup("/assets/frontend-design"),
    frontendDesignHash: "d".repeat(64),
  },
]

interface Rig {
  readonly out: string
  readonly config: RoundConfig
  readonly deps: RunnerDeps
  readonly sessions: Array<HarnessInput>
  readonly sleeps: Array<number>
  readonly logs: Array<string>
  readonly captured: Array<string>
  readonly prepared: Array<{ readonly workspace: string; readonly cache: string }>
}

const START = Date.parse("2026-12-14T10:00:00Z")

/**
 * A round with a scripted harness: `script(input, call)` answers each session, `call` counting from
 * 1 for that run. The workspace is a folder the fake prepare makes, so a stale try shows.
 */
const withRig = async (
  script: (input: HarnessInput, call: number) => HarnessOutcome,
  use: (rig: Rig) => Promise<void>,
  options: { readonly backoff?: RoundConfig["backoff"]; readonly captureFails?: boolean } = {},
) => {
  const out = await mkdtemp(join(tmpdir(), "benchmark-runner-"))
  const sessions: Array<HarnessInput> = []
  const sleeps: Array<number> = []
  const logs: Array<string> = []
  const captured: Array<string> = []
  const prepared: Array<{ readonly workspace: string; readonly cache: string }> = []
  const calls = new Map<string, number>()
  let clock = START
  const harness: Harness = {
    name: "claude-code",
    version: Effect.succeed("2.1.346"),
    run: (input) =>
      Effect.sync(() => {
        sessions.push(input)
        const key = input.cwd
        const call = (calls.get(key) ?? 0) + 1
        calls.set(key, call)
        return script(input, call)
      }),
  }
  const deps: RunnerDeps = {
    harness,
    prepare: (_starter, workspace, cache) =>
      Effect.promise(() => mkdir(workspace, { recursive: true })).pipe(
        Effect.tap(() => Effect.sync(() => void prepared.push({ workspace, cache }))),
      ),
    capture: ({ runId }) =>
      options.captureFails === true
        ? Effect.fail(new CaptureFailed({ detail: "no browser" }))
        : Effect.sync(() => {
            captured.push(runId)
            return aCapture(runId, "pass")
          }),
    sleep: (ms) =>
      Effect.sync(() => {
        sleeps.push(ms)
        clock += ms
      }),
    now: () => new Date(clock),
    log: (line) => Effect.sync(() => void logs.push(line)),
  }
  const config: RoundConfig = {
    round: "r1",
    type: "web",
    model: "opus",
    effort: "high",
    repeats: 1,
    out,
    plans,
    prompt: { version: "tide-v1", text: "Design.", hash: "b".repeat(64) },
    starter: { version: "web-v1", dir: "/starter", hash: "c".repeat(64) },
    harnessVersion: "2.1.346",
    timeoutMs: 1000,
    toolchainDirs: ["/toolchain/bun/bin"],
    backoff: options.backoff ?? { maxAttempts: 4, baseMs: 100, maxMs: 1000 },
    maxWaitMs: DEFAULT_MAX_WAIT_MINUTES * 60_000,
    reuse: true,
    preflight: undefined,
  }
  try {
    await use({ out, config, deps, sessions, sleeps, logs, captured, prepared })
  } finally {
    await rm(out, { recursive: true, force: true })
  }
}

const ok = (input: HarnessInput) => finished({ loaded: loadedFor(input) })
const run = (rig: Rig, config: Partial<RoundConfig> = {}, deps: Partial<RunnerDeps> = {}) =>
  Effect.runPromise(runRound({ ...rig.config, ...config }, { ...rig.deps, ...deps }))
const exists = (path: string) => Bun.file(path).exists()

describe("a round", () => {
  test("a HolyAgent session starts in a set-up workspace, which is cleared after it; a baseline gets none", async () => {
    const seen: Array<{ condition: string; settings: unknown; exclude: string | undefined }> = []
    await withRig(
      (input) => {
        const file = join(input.cwd, ".claude", "settings.local.json")
        const exclude = join(input.cwd, ".git", "info", "exclude")
        seen.push({
          condition: input.setup.condition,
          settings: existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined,
          exclude: existsSync(exclude) ? readFileSync(exclude, "utf8") : undefined,
        })
        return ok(input)
      },
      async (rig) => {
        // A workspace that is a git repository, as the real prepare makes it.
        const deps: RunnerDeps = {
          ...rig.deps,
          prepare: (starter, workspace, cache) =>
            rig.deps
              .prepare(starter, workspace, cache)
              .pipe(
                Effect.tap(() =>
                  Effect.promise(() => mkdir(join(workspace, ".git", "info"), { recursive: true })),
                ),
              ),
        }
        await Effect.runPromise(runRound(rig.config, deps))
        expect(seen).toEqual([
          {
            condition: "holyagent",
            settings: holyagentSetup("/assets/holyagent").workspaceSettings,
            exclude: "/.claude/settings.local.json\n",
          },
          { condition: "baseline", settings: undefined, exclude: undefined },
        ])
        const workspace = join(runDirectory(rig.out, "r1", "holyagent-web-r1"), "workspace")
        expect(existsSync(join(workspace, ".claude"))).toBe(false)
      },
    )
  })

  test("runs two sessions at once when asked, and starts no more after a stop", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        let running = 0
        let most = 0
        const deps: RunnerDeps = {
          ...rig.deps,
          harness: {
            ...rig.deps.harness,
            run: (input) =>
              Effect.gen(function* () {
                running += 1
                most = Math.max(most, running)
                yield* Effect.sleep(20)
                running -= 1
                return input.setup.condition === "baseline" && input.cwd.includes("-r1")
                  ? { _tag: "PlanLimit" as const, detail: "limit", resetsAt: undefined }
                  : ok(input)
              }),
          },
        }
        const outcome = await run(rig, { repeats: 2, parallel: 2 }, deps)
        expect(most).toBe(2)
        expect(outcome.stopped).toMatchObject({ reason: "plan-limit", runId: "baseline-web-r1" })
        expect(outcome.finished).toContain("holyagent-web-r1")
        expect(outcome.finished).not.toContain("baseline-web-r2")
      },
    )
  })

  test("runs HolyAgent and the baseline once each, serially, and records each cell", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        const outcome = await run(rig)
        expect(outcome).toEqual({
          finished: ["holyagent-web-r1", "baseline-web-r1"],
          skipped: [],
          reused: [],
          stopped: undefined,
        })
        expect(rig.sessions.map((s) => s.setup.condition)).toEqual(["holyagent", "baseline"])
        const holyagent = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "holyagent-web-r1")),
        )
        expect(holyagent.cell).toEqual({
          holyagent: { version: "0.5.0", commit: "a".repeat(40) },
          harness: { name: "claude-code", version: "2.1.346" },
          model: "opus",
          effort: "high",
          type: "web",
          promptVersion: "tide-v1",
          starterVersion: "web-v1",
          repeat: 1,
        })
        expect(holyagent.hashes).toEqual({ prompt: "b".repeat(64), starter: "c".repeat(64) })
        expect(holyagent).toMatchObject({
          exit: { status: "completed", code: 0 },
          turns: 30,
          costUsd: 3.2,
          tokens: { input: 1, output: 2, cacheCreation: 3, cacheRead: 4 },
          loaded: HOLYAGENT_LOADED,
        })
        const baseline = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "baseline-web-r1")),
        )
        expect(baseline.cell.holyagent).toBe("none")
        expect(baseline.hashes.frontendDesign).toBe("d".repeat(64))
        expect(rig.captured).toEqual(["holyagent-web-r1", "baseline-web-r1"])
        expect(
          await Effect.runPromise(readCapture(runDirectory(rig.out, "r1", "baseline-web-r1"))),
        ).toBeDefined()
      },
    )
  })

  test("a finished run is skipped when the round is called again and its manifest is not rewritten", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await run(rig)
        const path = join(runDirectory(rig.out, "r1", "holyagent-web-r1"), "manifest.json")
        const before = await readFile(path, "utf8")
        const sessionsBefore = rig.sessions.length
        const again = await run(rig)
        expect(again).toEqual({
          finished: [],
          skipped: ["holyagent-web-r1", "baseline-web-r1"],
          reused: [],
          stopped: undefined,
        })
        expect(rig.sessions).toHaveLength(sessionsBefore)
        expect(await readFile(path, "utf8")).toBe(before)
        const error = await Effect.runPromise(
          Effect.flip(
            writeManifest(runDirectory(rig.out, "r1", "holyagent-web-r1"), aManifest("holyagent")),
          ),
        )
        expect(error._tag).toBe("RecordExists")
      },
    )
  })

  test("a failed or timed-out session is recorded and the round goes on", async () => {
    await withRig(
      (input) =>
        input.setup.condition === "holyagent"
          ? finished({
              status: "timed-out",
              exitCode: null,
              loaded: HOLYAGENT_LOADED,
              detail: "late",
            })
          : finished({ status: "failed", exitCode: 1, loaded: BASELINE_LOADED, detail: "boom" }),
      async (rig) => {
        const outcome = await run(rig)
        expect(outcome.finished).toHaveLength(2)
        expect(outcome.stopped).toBeUndefined()
        const stored = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "holyagent-web-r1")),
        )
        expect(stored.exit).toEqual({ status: "timed-out", code: null, detail: "late" })
      },
    )
  })
})

describe("rate limits", () => {
  test("a rate-limited session is retried after a doubling wait, from a fresh folder, and records every try", async () => {
    await withRig(
      (input, call) =>
        input.setup.condition === "holyagent" && call < 3
          ? { _tag: "RateLimited", retryAfterMs: undefined, detail: "429" }
          : ok(input),
      async (rig) => {
        const outcome = await run(rig)
        expect(outcome.stopped).toBeUndefined()
        expect(rig.sleeps).toEqual([100, 200])
        const manifest = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "holyagent-web-r1")),
        )
        expect(manifest.attempts.map((a) => a.outcome)).toEqual([
          "rate-limited",
          "rate-limited",
          "finished",
        ])
        expect(manifest.attempts.map((a) => a.backoffMs)).toEqual([100, 200, undefined])
        expect(rig.sessions.filter((s) => s.setup.condition === "holyagent")).toHaveLength(3)
      },
    )
  })

  test("a rate limit that outlasts the tries stops the round and leaves no record of that run", async () => {
    await withRig(
      (input) =>
        input.setup.condition === "holyagent"
          ? ok(input)
          : { _tag: "RateLimited", retryAfterMs: undefined, detail: "529 overloaded" },
      async (rig) => {
        const outcome = await run(rig)
        expect(outcome.finished).toEqual(["holyagent-web-r1"])
        expect(outcome.stopped).toMatchObject({ reason: "rate-limit", runId: "baseline-web-r1" })
        expect(rig.sleeps).toEqual([100, 200, 400])
        expect(await exists(runDirectory(rig.out, "r1", "baseline-web-r1"))).toBe(false)
      },
    )
  })
})

describe("a plan limit", () => {
  const RESET = "2026-12-14T15:00:00.000Z"
  const waitUntilReset = Date.parse(RESET) - START + PLAN_LIMIT_MARGIN_MS

  test("a stated reset within the maximum wait is waited out, logged and the same run resumed without a rerun", async () => {
    await withRig(
      (input, call) =>
        input.setup.condition === "baseline" && call === 1
          ? { _tag: "PlanLimit", resetsAt: RESET, detail: "session limit" }
          : ok(input),
      async (rig) => {
        const outcome = await run(rig)
        expect(outcome).toEqual({
          finished: ["holyagent-web-r1", "baseline-web-r1"],
          skipped: [],
          reused: [],
          stopped: undefined,
        })
        // One wait, until the reset and a margin past it; the next try starts from a fresh copy.
        expect(rig.sleeps).toEqual([waitUntilReset])
        expect(waitUntilReset).toBe((5 * 60 + 2) * 60_000)
        expect(
          rig.logs.some((line) => /baseline-web-r1: plan limit, waiting 302 min/.test(line)),
        ).toBe(true)
        expect(rig.sessions.filter((s) => s.setup.condition === "baseline")).toHaveLength(2)
        const manifest = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "baseline-web-r1")),
        )
        expect(manifest.attempts.map((a) => a.outcome)).toEqual(["plan-limit", "finished"])
        expect(manifest.attempts[0]?.backoffMs).toBe(waitUntilReset)
        expect(manifest.exit.status).toBe("completed")
      },
    )
  })

  test("a reset later than the maximum wait stops the round with the run unrecorded", async () => {
    await withRig(
      (input) =>
        input.setup.condition === "baseline"
          ? { _tag: "PlanLimit", resetsAt: RESET, detail: "session limit" }
          : ok(input),
      async (rig) => {
        const outcome = await run(rig, { maxWaitMs: waitUntilReset - 1 })
        expect(outcome.finished).toEqual(["holyagent-web-r1"])
        expect(outcome.stopped).toEqual({
          reason: "plan-limit",
          runId: "baseline-web-r1",
          detail: "session limit",
          resetsAt: RESET,
        })
        expect(rig.sleeps).toEqual([])
        expect(await exists(runDirectory(rig.out, "r1", "baseline-web-r1"))).toBe(false)
      },
    )
  })

  test("a limit that states no reset time stops the round and continues from there on the next call", async () => {
    let limited = true
    await withRig(
      (input) =>
        input.setup.condition === "baseline" && limited
          ? { _tag: "PlanLimit", resetsAt: undefined, detail: "session limit" }
          : ok(input),
      async (rig) => {
        const first = await run(rig, { repeats: 2 })
        expect(first.finished).toEqual(["holyagent-web-r1"])
        expect(first.stopped).toEqual({
          reason: "plan-limit",
          runId: "baseline-web-r1",
          detail: "session limit",
          resetsAt: undefined,
        })
        expect(rig.sleeps).toEqual([])
        expect(rig.sessions).toHaveLength(2)
        expect(await exists(runDirectory(rig.out, "r1", "baseline-web-r1"))).toBe(false)
        const kept = await readFile(
          join(runDirectory(rig.out, "r1", "holyagent-web-r1"), "manifest.json"),
          "utf8",
        )

        limited = false
        const second = await run(rig, { repeats: 2 })
        expect(second.skipped).toEqual(["holyagent-web-r1"])
        expect(second.finished).toEqual(["baseline-web-r1", "holyagent-web-r2", "baseline-web-r2"])
        expect(second.stopped).toBeUndefined()
        expect(
          await readFile(
            join(runDirectory(rig.out, "r1", "holyagent-web-r1"), "manifest.json"),
            "utf8",
          ),
        ).toBe(kept)
      },
    )
  })

  test("a limit that is still in force after its stated reset stops the round instead of waiting again", async () => {
    await withRig(
      (input) =>
        input.setup.condition === "baseline"
          ? { _tag: "PlanLimit", resetsAt: RESET, detail: "session limit" }
          : ok(input),
      async (rig) => {
        const outcome = await run(rig)
        expect(rig.sleeps).toEqual([waitUntilReset])
        expect(outcome.stopped).toMatchObject({ reason: "plan-limit", runId: "baseline-web-r1" })
      },
    )
  })
})

describe("isolation in a round", () => {
  test("a run that loaded the other condition's instructions is recorded as a violation and stops the round", async () => {
    await withRig(
      (input) =>
        finished({
          loaded: {
            ...loadedFor(input),
            skills: [...loadedFor(input).skills, "holyagent:methods"],
          },
        }),
      async (rig) => {
        const outcome = await run(rig)
        // The HolyAgent run is fine; the baseline loaded a HolyAgent skill.
        expect(outcome.finished).toEqual(["holyagent-web-r1", "baseline-web-r1"])
        expect(outcome.stopped).toMatchObject({
          reason: "isolation-violation",
          runId: "baseline-web-r1",
        })
        const stored = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "baseline-web-r1")),
        )
        expect(stored.exit.status).toBe("isolation-violation")
        expect(stored.exit.detail).toContain("holyagent:methods")
        expect(rig.captured).toEqual(["holyagent-web-r1"])
      },
    )
  })

  test("each run gets its own sandbox settings outside its workspace and a cache of its own, never the round's shared one", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await run(rig)
        expect(rig.sessions).toHaveLength(2)
        const shared = roundCacheDirectory(rig.out, "r1")
        for (const session of rig.sessions) {
          const runDir = session.cwd.replace(/workspace$/, "")
          // The settings sit in the run's folder, outside the workspace the agent can write.
          expect(session.settingsFile.startsWith(runDir)).toBe(true)
          expect(session.settingsFile.startsWith(session.cwd)).toBe(false)
          expect(await Bun.file(join(session.cwd, ".claude", "settings.json")).exists()).toBe(false)
          const settings = JSON.parse(await readFile(session.settingsFile, "utf8"))
          expect(settings.sandbox.enabled).toBe(true)
          expect(settings.sandbox.filesystem.allowRead).toEqual([
            "/toolchain/bun/bin",
            ...session.setup.pluginDirs,
          ])
          expect(settings.permissions.defaultMode).toBe("dontAsk")
          // The session writes one cache, inside its own run, and the shared one is not writable.
          const cache = join(runDir, "cache")
          expect(settings.sandbox.filesystem.allowWrite).toEqual([cache])
          expect(session.env?.BUN_INSTALL_CACHE_DIR).toBe(cache)
          expect(cache).not.toBe(shared)
          expect(JSON.stringify(settings)).not.toContain(shared)
          expect((await stat(cache)).isDirectory()).toBe(true)
        }
        // The runner's install before each session goes through the round's shared cache.
        expect(rig.prepared.map((p) => p.cache)).toEqual([shared, shared])
      },
    )
  })
})

describe("the Sonnet-builder arm in a round", () => {
  const arm: ConditionPlan = {
    condition: "holyagent-sonnet",
    holyagent: { version: "0.5.0", commit: "a".repeat(40) },
    setup: holyagentSonnetSetup("/assets/holyagent"),
    frontendDesignHash: undefined,
  }

  test("runs as its own condition with the forced subagent tier in its session, and the other conditions get none", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        const outcome = await run(rig, { plans: [plans[0]!, arm, plans[1]!] })
        expect(outcome.finished).toEqual([
          "holyagent-web-r1",
          "holyagent-sonnet-web-r1",
          "baseline-web-r1",
        ])
        const envOf = (condition: string) =>
          rig.sessions.find((session) => session.setup.condition === condition)?.env
        expect(envOf("holyagent-sonnet")).toMatchObject(SONNET_SUBAGENTS)
        expect(envOf("holyagent")).not.toHaveProperty("CLAUDE_CODE_SUBAGENT_MODEL")
        expect(envOf("baseline")).not.toHaveProperty("CLAUDE_CODE_SUBAGENT_MODEL_FORCE")
        const manifest = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "holyagent-sonnet-web-r1")),
        )
        expect(manifest.condition).toBe("holyagent-sonnet")
        expect(manifest.cell.holyagent).toEqual({ version: "0.5.0", commit: "a".repeat(40) })
        expect(manifest.hashes.frontendDesign).toBeUndefined()
      },
    )
  })
})

describe("metrics of a run", () => {
  test("a run whose metrics cannot be written is still recorded", async () => {
    await withRig(
      (input) =>
        finished({
          loaded: loadedFor(input),
          metrics: aMetrics({ costUsd: Number.NaN }),
        }),
      async (rig) => {
        const outcome = await run(rig)
        expect(outcome.finished).toHaveLength(2)
        expect(rig.logs.some((line) => line.includes("metrics not written"))).toBe(true)
        expect(
          await exists(join(runDirectory(rig.out, "r1", "holyagent-web-r1"), "manifest.json")),
        ).toBe(true)
      },
    )
  })
})

/**
 * Stores a finished baseline run of an earlier round (`r0`) the way a round would have: the cell
 * and hashes of the rig, a capture, and a workspace with a file, an install and a cache in it.
 */
const storeBaseline = async (
  rig: Rig,
  overrides: Partial<Manifest> = {},
  options: { readonly capture?: boolean; readonly round?: string } = {},
) => {
  const round = options.round ?? "r0"
  const dir = runDirectory(rig.out, round, "baseline-web-r1")
  const manifest = aManifest("baseline", { round, runId: "baseline-web-r1", ...overrides })
  await mkdir(join(dir, "workspace", "node_modules", "pkg"), { recursive: true })
  await mkdir(join(dir, "workspace", "out"), { recursive: true })
  await mkdir(join(dir, "cache"), { recursive: true })
  await writeFile(join(dir, "workspace", "out", "index.html"), "<p>stored</p>")
  await writeFile(join(dir, "workspace", "node_modules", "pkg", "index.js"), "big")
  await writeFile(join(dir, "cache", "blob"), "cache")
  await Effect.runPromise(writeManifest(dir, manifest))
  if (options.capture !== false)
    await Effect.runPromise(writeCapture(dir, aCapture("baseline-web-r1", "pass")))
  return { dir, manifest }
}

const LONG = 30 * 60_000

describe("reusing a stored baseline run", () => {
  test("a baseline whose cell is unchanged is taken from the earlier round and no session runs for it", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        const stored = await storeBaseline(rig)
        const outcome = await run(rig, { timeoutMs: LONG })
        expect(outcome).toEqual({
          finished: ["holyagent-web-r1"],
          skipped: [],
          reused: [{ runId: "baseline-web-r1", from: "r0" }],
          stopped: undefined,
        })
        expect(rig.sessions.map((s) => s.setup.condition)).toEqual(["holyagent"])
        const dir = runDirectory(rig.out, "r1", "baseline-web-r1")
        const manifest = await Effect.runPromise(readManifest(dir))
        expect(manifest).toMatchObject({
          round: "r1",
          runId: "baseline-web-r1",
          reusedFrom: { round: "r0", runId: "baseline-web-r1" },
          costUsd: stored.manifest.costUsd,
          startedAt: stored.manifest.startedAt,
        })
        expect(await readFile(join(dir, "workspace", "out", "index.html"), "utf8")).toBe(
          "<p>stored</p>",
        )
        expect(await Effect.runPromise(readCapture(dir))).toBeDefined()
        expect(await exists(join(dir, "workspace", "node_modules"))).toBe(false)
        expect(await exists(join(dir, "cache"))).toBe(false)
        // The new run is a new session's, never marked as reused.
        const fresh = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "holyagent-web-r1")),
        )
        expect(fresh.reusedFrom).toBeUndefined()
        // The stored run stays as it was.
        expect(await Effect.runPromise(readManifest(stored.dir))).toEqual(stored.manifest)
      },
    )
  })

  const changes: ReadonlyArray<readonly [string, Partial<RoundConfig>, string]> = [
    ["harness version", { harnessVersion: "2.1.347" }, "harness version 2.1.346 -> 2.1.347"],
    ["model", { model: "sonnet" }, "model opus -> sonnet"],
    ["effort", { effort: "xhigh" }, "effort high -> xhigh"],
    [
      "prompt",
      { prompt: { version: "tide-v2", text: "x", hash: "e".repeat(64) } },
      "prompt version tide-v1 -> tide-v2",
    ],
    [
      "brief set",
      {
        prompt: {
          version: "tide-v1",
          text: "Design.",
          hash: "b".repeat(64),
          briefs: { version: "visions-v3", hash: "e".repeat(64) },
        },
      },
      "briefs version none -> visions-v3",
    ],
    [
      "starter",
      { starter: { version: "web-v2", dir: "/starter", hash: "f".repeat(64) } },
      "starter version web-v1 -> web-v2",
    ],
    [
      "skill",
      {
        plans: [
          plans[0] as ConditionPlan,
          { ...(plans[1] as ConditionPlan), frontendDesignHash: "9".repeat(64) },
        ],
      },
      "skill hash",
    ],
  ]
  for (const [name, change, reason] of changes)
    test(`a changed ${name} runs the baseline again and says why`, async () => {
      await withRig(
        (input) => ok(input),
        async (rig) => {
          await storeBaseline(rig)
          const outcome = await run(rig, { timeoutMs: LONG, ...change })
          expect(outcome.reused).toEqual([])
          expect(rig.sessions.map((s) => s.setup.condition)).toEqual(["holyagent", "baseline"])
          expect(
            rig.logs.some(
              (line) => line.startsWith("baseline-web-r1: runs again") && line.includes(reason),
            ),
          ).toBe(true)
        },
      )
    })

  const unusable: ReadonlyArray<
    readonly [string, Partial<Manifest>, { capture?: boolean }, string]
  > = [
    ["timed out", { exit: { status: "timed-out", code: null } }, {}, "it timed-out"],
    ["failed", { exit: { status: "failed", code: 1 } }, {}, "it failed"],
    ["was never captured", {}, { capture: false }, "it was not captured"],
    [
      "ran longer than the new limit",
      {
        attempts: [
          {
            startedAt: "2026-12-14T10:00:00Z",
            endedAt: "2026-12-14T12:00:00Z",
            outcome: "finished",
          },
        ],
      },
      {},
      "it ran longer than the new time limit",
    ],
  ]
  for (const [name, overrides, options, reason] of unusable)
    test(`a stored baseline that ${name} is not reused`, async () => {
      await withRig(
        (input) => ok(input),
        async (rig) => {
          await storeBaseline(rig, overrides, options)
          const outcome = await run(rig, { timeoutMs: LONG })
          expect(outcome.reused).toEqual([])
          expect(rig.sessions.map((s) => s.setup.condition)).toEqual(["holyagent", "baseline"])
          expect(rig.logs.some((line) => line.includes(reason))).toBe(true)
        },
      )
    })

  test("a baseline of a round marked invalid is not reused", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await storeBaseline(rig)
        await writeFile(
          join(rig.out, "r0", "round.json"),
          JSON.stringify({ invalid: "the visions were lost" }),
        )
        const outcome = await run(rig, { timeoutMs: LONG })
        expect(outcome.reused).toEqual([])
        expect(rig.logs.some((line) => line.includes("round is marked invalid: the visions"))).toBe(
          true,
        )
      },
    )
  })
})

const writeFiles = (cwd: string, files: Record<string, string>) => {
  mkdirSync(cwd, { recursive: true })
  for (const [name, text] of Object.entries(files)) writeFileSync(join(cwd, name), text)
}

/** What a healthy preflight session leaves in its workspace. */
const HEALTHY = {
  "bun-version.txt": "1.4.4\n",
  "plugin-listing.txt": ".claude-plugin\nskills\n",
  "preflight.txt": "ok",
}

const linux = { model: "haiku", platform: "linux", which: (name: string) => `/usr/bin/${name}` }

/** The stream lines of a SessionStart hook that added `context`. */
const sessionStart = (context: string) =>
  JSON.stringify({
    type: "system",
    subtype: "hook_response",
    hook_event: "SessionStart",
    output: JSON.stringify({
      hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: context },
    }),
  })

/** The stream lines of a Skill call of `skill` and its result, an error when `error` is given. */
const skillCall = (skill: string, error?: string) => [
  JSON.stringify({
    type: "assistant",
    message: {
      content: [{ type: "tool_use", id: "toolu_1", name: "Skill", input: { skill } }],
    },
  }),
  JSON.stringify({
    type: "user",
    message: {
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_1",
          content: error ?? `Launching skill: ${skill}`,
          is_error: error !== undefined,
        },
      ],
    },
  }),
]

/**
 * The stream of a healthy preflight session: a quiet session start and the condition's skill
 * loaded.
 */
const healthyStream = (input: HarnessInput) => [sessionStart(""), ...skillCall(input.setup.skill)]

/**
 * A session script that answers the preflight session with `files` in its workspace and `stream` as
 * its stream, and every run as `ok`.
 */
const withPreflight =
  (
    files: Record<string, string>,
    overrides: Partial<Finished> = {},
    stream: (input: HarnessInput) => ReadonlyArray<string> = healthyStream,
  ) =>
  (input: HarnessInput) => {
    if (input.maxTurns === undefined) return ok(input)
    writeFiles(input.cwd, files)
    writeFileSync(input.sessionLog, `${stream(input).join("\n")}\n`)
    return finished({ loaded: loadedFor(input), turns: 2, costUsd: 0.04, ...overrides })
  }

const failure = async (rig: Rig, config: Partial<RoundConfig> = {}) => {
  const error = await Effect.runPromise(
    Effect.flip(runRound({ ...rig.config, ...config }, rig.deps)),
  )
  expect(error._tag).toBe("PreflightFailed")
  return error as PreflightFailed
}

describe("the preflight", () => {
  test("one short session per condition runs before any run, in the run's own sandbox settings", async () => {
    await withRig(withPreflight(HEALTHY), async (rig) => {
      const outcome = await run(rig, { preflight: linux })
      expect(outcome.finished).toEqual(["holyagent-web-r1", "baseline-web-r1"])
      expect(rig.sessions.map((s) => s.maxTurns !== undefined)).toEqual([true, true, false, false])
      const [probe] = rig.sessions
      expect(probe).toMatchObject({ model: "haiku", effort: undefined, maxTurns: 8 })
      expect(rig.logs.some((line) => line.includes("preflight holyagent: passed"))).toBe(true)
      // The same settings as the run's, apart from the cache the session may write.
      const settings = async (path: string) =>
        JSON.parse(await readFile(path, "utf8")) as {
          sandbox: { filesystem: { allowWrite: Array<string> } }
        }
      const probeSettings = await settings(rig.sessions[0]?.settingsFile ?? "")
      const runSettings = await settings(rig.sessions[2]?.settingsFile ?? "")
      probeSettings.sandbox.filesystem.allowWrite = []
      runSettings.sandbox.filesystem.allowWrite = []
      expect(probeSettings).toEqual(runSettings)
      expect(rig.sessions[0]?.setup).toEqual(rig.sessions[2]?.setup)
    })
  })

  test("denied tool calls, an unreadable plugin folder and a refused write each stop the round", async () => {
    await withRig(
      withPreflight(
        { "bun-version.txt": "1.4.4" },
        { metrics: aMetrics({ permissionDenials: { total: 1, byTool: { Write: 1 } } }) },
      ),
      async (rig) => {
        const { problems } = await failure(rig, { preflight: linux })
        expect(
          problems.some((problem) => problem.includes("tool calls were denied (Write x1)")),
        ).toBe(true)
        expect(problems.some((problem) => problem.includes("plugin folder cannot be read"))).toBe(
          true,
        )
        expect(problems.some((problem) => problem.includes("Write tool did not create"))).toBe(true)
      },
    )
  })

  test("a session that loaded the wrong condition or did not complete stops the round", async () => {
    await withRig(
      (input) => {
        if (input.maxTurns === undefined) return ok(input)
        writeFiles(input.cwd, HEALTHY)
        return finished({
          loaded: BASELINE_LOADED,
          status: "failed",
          exitCode: 1,
          detail: "no sandbox",
        })
      },
      async (rig) => {
        const { problems } = await failure(rig, { preflight: linux })
        expect(
          problems.some((problem) => problem.includes("did not complete (failed: no sandbox)")),
        ).toBe(true)
        expect(
          problems.some((problem) => problem.includes("the HolyAgent run loaded frontend-design")),
        ).toBe(true)
      },
    )
  })

  test("a session start that says HolyAgent's setup is not done stops the round", async () => {
    await withRig(
      withPreflight(HEALTHY, {}, (input) => [
        sessionStart(
          "holyagent: setup is incomplete (missing user settings keys). Load the holyagent:setup skill before the user's task.",
        ),
        ...skillCall(input.setup.skill),
      ]),
      async (rig) => {
        const { problems } = await failure(rig, { preflight: linux })
        expect(problems).toEqual([
          "the session started with HolyAgent's setup not done (holyagent: setup is incomplete (missing user settings keys)): a session must start set up, as a person who installed the condition has it",
        ])
      },
    )
  })

  test("a Skill call that failed, or none, stops the round, and the prompt names the condition's skill", async () => {
    await withRig(
      withPreflight(HEALTHY, {}, (input) =>
        input.setup.condition === "holyagent"
          ? [
              sessionStart(""),
              ...skillCall(input.setup.skill, "Permission to use Skill has been denied"),
            ]
          : [sessionStart("")],
      ),
      async (rig) => {
        const { problems } = await failure(rig, { preflight: linux })
        expect(problems).toEqual([
          "the Skill tool did not load holyagent:gui-design: Permission to use Skill has been denied",
        ])
        const prompt = await readFile(
          join(rig.out, "r1", "preflight", "holyagent", "prompt.md"),
          "utf8",
        )
        expect(prompt).toContain("With the Skill tool, load the skill holyagent:gui-design.")
      },
    )
    await withRig(
      withPreflight(HEALTHY, {}, () => [sessionStart("")]),
      async (rig) => {
        const { problems } = await failure(rig, { preflight: linux })
        expect(problems).toEqual([
          "the Skill tool did not load holyagent:gui-design: the session made no such call",
        ])
      },
    )
  })

  test("a machine without the sandbox's tools fails before any session starts", async () => {
    await withRig(withPreflight(HEALTHY), async (rig) => {
      const missing = await failure(rig, {
        preflight: { ...linux, which: (name) => (name === "socat" ? null : `/usr/bin/${name}`) },
      })
      expect(missing.problems).toEqual([
        "socat is not installed; the sandbox on Linux and WSL2 needs bubblewrap and socat",
      ])
      const windows = await failure(rig, { preflight: { ...linux, platform: "win32" } })
      expect(windows.problems[0]).toContain("native Windows has no sandbox")
      const nobun = await failure(rig, {
        preflight: { ...linux, which: (name) => (name === "bun" ? null : "/x") },
      })
      expect(nobun.problems[0]).toContain("bun is not on the PATH")
      expect(rig.sessions).toHaveLength(0)
    })
  })
})

describe("the preflight of a starter with the axe check", () => {
  const BROWSER = {
    env: { BENCHMARK_BROWSER: "/browsers/chromium/chrome" },
    readable: ["/browsers/chromium"],
  }
  const PASSED = "a11y check passed: 20 scans, no serious or critical violation in the axe gate\n"

  /** A starter folder whose package.json defines (or leaves out) the axe check. */
  const withStarter = async (
    scripts: Record<string, string>,
    use: (starter: RoundConfig["starter"]) => Promise<void>,
  ) => {
    const dir = await mkdtemp(join(tmpdir(), "benchmark-starter-"))
    try {
      await writeFile(join(dir, "package.json"), JSON.stringify({ scripts }))
      await use({ version: "web-v2", dir, hash: "c".repeat(64) })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  const settingsOf = async (path: string) =>
    JSON.parse(await readFile(path, "utf8")) as {
      sandbox: { filesystem: { allowRead: Array<string> } }
    }

  test("the probe installs the starter, runs the check in the sandbox with the browser readable, and so does every run", async () => {
    await withStarter(
      { "check:a11y": "bun run build && bun scripts/check-a11y.ts" },
      async (starter) => {
        await withRig(withPreflight({ ...HEALTHY, "a11y-check.txt": PASSED }), async (rig) => {
          const deps: RunnerDeps = { ...rig.deps, browser: () => BROWSER }
          await Effect.runPromise(runRound({ ...rig.config, starter, preflight: linux }, deps))
          const [probe] = rig.sessions
          expect(probe?.maxTurns).toBe(10)
          expect(await readFile(probe?.promptFile ?? "", "utf8")).toContain(
            "5. With the Bash tool, run: bun run check:a11y > a11y-check.txt 2>&1",
          )
          // The probe starts from an installed copy of the starter, through the round's shared cache.
          const workspace = join(rig.out, "r1", "preflight", "holyagent", "workspace")
          expect(rig.prepared[0]).toEqual({ workspace, cache: roundCacheDirectory(rig.out, "r1") })
          // The browser is named and opened for reading, in the probe and in the runs alike.
          const run = rig.sessions.find((session) => session.maxTurns === undefined)
          for (const session of [probe, run]) {
            expect(session?.env?.["BENCHMARK_BROWSER"]).toBe("/browsers/chromium/chrome")
            expect(
              (await settingsOf(session?.settingsFile ?? "")).sandbox.filesystem.allowRead,
            ).toContain("/browsers/chromium")
          }
        })
      },
    )
  })
})

describe("telemetry of a run", () => {
  /**
   * A HolyAgent session that runs hooks and CLI commands as the runtime would, from the working
   * directory it was given and an environment that holds the maintainer's home and plugin data
   * folder (`account`); a baseline session loads no HolyAgent, so it records nothing.
   */
  const recording = (account: string, seen: Array<string>) => (input: HarnessInput) => {
    if (input.setup.condition === "holyagent") {
      seen.push(...[".holyagent-telemetry"].filter((name) => existsSync(join(input.cwd, name))))
      const env = { HOME: account, CLAUDE_PLUGIN_DATA: join(account, "data"), ...input.env }
      for (const command of ["hook session-start", "hook session-start", "intent show"])
        Effect.runSync(
          recordRun({
            command,
            durationMs: command === "intent show" ? 40 : 10,
            exitCode: command === "intent show" ? 2 : 0,
            ...(command === "intent show" ? { errorTag: "InvalidDraft" } : {}),
            harness: "claude",
            env,
            cwd: input.cwd,
          }),
        )
    }
    return finished({
      loaded: loadedFor(input),
      startedAtMs: Date.now() - 1000,
      phases: [
        {
          vision: null,
          startMs: 0,
          endMs: 500,
          stream: { ...NO_SLICE, messages: 2 },
        },
        { vision: 1, startMs: 500, endMs: 5000, stream: { ...NO_SLICE, messages: 3 } },
      ],
    })
  }

  const NO_SLICE = {
    tokens: { input: 1, output: 2, cacheCreation: 3, cacheRead: 4 },
    messages: 0,
    subagentsSpawned: 0,
    denials: 0,
    idleGaps: 0,
    idleMs: 0,
  }

  const identified: ReadonlyArray<ConditionPlan> = plans.map((plan) =>
    plan.condition === "holyagent"
      ? {
          ...plan,
          build: {
            version: "0.5.0",
            commit: "a".repeat(40),
            ref: "dev",
            channel: "release",
            source: "packages/integrations/claude/dist/holyagent",
            pluginHash: "e".repeat(64),
          },
        }
      : plan,
  )

  test("a HolyAgent run records into a folder of its own run and never into the account's", async () => {
    const account = await mkdtemp(join(tmpdir(), "benchmark-account-"))
    await mkdir(join(account, "data", "telemetry", ".git"), { recursive: true })
    const seen: Array<string> = []
    try {
      await withRig(recording(account, seen), async (rig) => {
        await run(rig, { plans: identified })
        // The folder that opts the workspace in was there when the session started.
        expect(seen).toEqual([".holyagent-telemetry"])
        const dir = runDirectory(rig.out, "r1", "holyagent-web-r1")
        // After the session the records sit in the run's own folder, out of the workspace.
        expect(await exists(join(dir, "workspace", ".holyagent-telemetry"))).toBe(false)
        const records = await Effect.runPromise(readRunRecords(dir))
        expect(records.map(({ command }) => command)).toEqual([
          "hook session-start",
          "hook session-start",
          "intent show",
        ])
        expect((await readdir(join(dir, TELEMETRY_DIR))).toSorted()).toEqual([
          expect.stringMatching(/^[0-9a-f]{12}$/),
          "machine.json",
        ])
        // The account's telemetry repository and home were not written.
        expect(await readdir(join(account, "data", "telemetry"))).toEqual([".git"])
        expect(await readdir(account)).toEqual(["data"])
      })
    } finally {
      await rm(account, { recursive: true, force: true })
    }
  })

  test("the export carries the telemetry, its summary and the aggregates into the committed copy", async () => {
    const account = await mkdtemp(join(tmpdir(), "benchmark-account-"))
    const to = await mkdtemp(join(tmpdir(), "benchmark-export-"))
    try {
      await withRig(recording(account, []), async (rig) => {
        await run(rig, { plans: identified })
        await writeFile(join(runDirectory(rig.out, "r1", "holyagent-web-r1"), SESSION_FILE), "{}")
        const folders = await Effect.runPromise(exportRound(rig.out, "r1", to))
        expect(folders.map((folder) => folder.slice(to.length + 1)).toSorted()).toEqual([
          "r1/baseline",
          "r1/holyagent",
        ])
        const holyagent = join(to, "r1", "holyagent")
        for (const name of [
          "manifest.json",
          "metrics.json",
          "telemetry.json",
          join("telemetry", "machine.json"),
        ])
          expect(await exists(join(holyagent, name))).toBe(true)
        // The raw records and both summaries are in the copy; the transcript is not.
        const { id } = JSON.parse(
          await readFile(join(holyagent, "telemetry", "machine.json"), "utf8"),
        ) as { id: string }
        expect((await readdir(join(holyagent, "telemetry", id))).length).toBe(1)
        expect(await exists(join(holyagent, SESSION_FILE))).toBe(false)
        const summary = await Effect.runPromise(
          decodeRoundTelemetry("t", await readFile(join(to, "r1", ROUND_TELEMETRY_FILE), "utf8")),
        )
        expect(summary.total.recordedRuns).toBe(1)
        const copied = await Effect.runPromise(readRunTelemetry(holyagent))
        expect(copied?.holyagent).toMatchObject({ status: "recorded", records: 3 })
        expect(await exists(join(to, "r1", "baseline", "telemetry"))).toBe(false)
      })
    } finally {
      await rm(account, { recursive: true, force: true })
      await rm(to, { recursive: true, force: true })
    }
  })
})

describe("the vision briefs of a round", () => {
  const briefs = { version: "visions-v1", hash: "e".repeat(64) }
  const text = "Design.\n\n### Brief 1: Harbor\n\nCalm.\n\n### Brief 2: Ember\n\nWarm.\n"
  const prompt = { version: "tide-v2", text, hash: "a".repeat(64), briefs }

  test("both conditions get a byte-identical prompt that carries the briefs, and each manifest records which set it was", async () => {
    const given = new Map<string, Buffer>()
    await withRig(
      (input) => {
        given.set(input.setup.condition, readFileSync(input.promptFile))
        return ok(input)
      },
      async (rig) => {
        await run(rig, { prompt })
        expect([...given.keys()]).toEqual(["holyagent", "baseline"])
        const holyagent = given.get("holyagent") as Buffer
        const baseline = given.get("baseline") as Buffer
        expect(holyagent.equals(baseline)).toBe(true)
        expect(holyagent.toString("utf8")).toBe(text)
        for (const condition of ["holyagent", "baseline"]) {
          const manifest = await Effect.runPromise(
            readManifest(runDirectory(rig.out, "r1", `${condition}-web-r1`)),
          )
          expect(manifest.cell.briefsVersion).toBe("visions-v1")
          expect(manifest.hashes).toMatchObject({ prompt: "a".repeat(64), briefs: "e".repeat(64) })
        }
      },
    )
  })
})

describe("a round of another type", () => {
  const TUI_LOADED = { skills: ["holyagent:tui-design"], plugins: ["holyagent"], agents: [] }
  const tuiPlans: ReadonlyArray<ConditionPlan> = [
    { ...plans[0]!, setup: holyagentSetup("/assets/holyagent", tui.holyagentSkill) },
    { ...plans[1]!, setup: baselineSetup("/assets/frontend-design", tui.baselineSkill) },
  ]
  const tuiConfig: Partial<RoundConfig> = {
    type: "tui",
    plans: tuiPlans,
    prompt: { version: tui.promptVersion, text: "Design a terminal app.", hash: "b".repeat(64) },
    starter: { version: tui.starterVersion, dir: "/starter", hash: "c".repeat(64) },
    sandboxHosts: ["registry.example.test"],
  }
  const tuiDeps = (rig: Rig): RunnerDeps => ({
    ...rig.deps,
    capture: ({ runId }) =>
      Effect.sync(() => {
        rig.captured.push(runId)
        return aTuiCapture(runId, "pass")
      }),
  })
  const runTui = (rig: Rig, config: Partial<RoundConfig> = {}) =>
    Effect.runPromise(runRound({ ...rig.config, ...tuiConfig, ...config }, tuiDeps(rig)))
  const tuiLoaded = (input: HarnessInput) =>
    input.setup.condition === "holyagent" ? TUI_LOADED : BASELINE_LOADED

  test("names its runs for the type, records the cell and the terminal capture, and lets the extra hosts through the sandbox", async () => {
    await withRig(
      (input) => finished({ loaded: tuiLoaded(input) }),
      async (rig) => {
        const outcome = await runTui(rig)
        expect(outcome.finished).toEqual(["holyagent-tui-r1", "baseline-tui-r1"])
        expect(rig.captured).toEqual(["holyagent-tui-r1", "baseline-tui-r1"])
        const dir = runDirectory(rig.out, "r1", "holyagent-tui-r1")
        const manifest = await Effect.runPromise(readManifest(dir))
        expect(manifest.cell).toMatchObject({
          type: "tui",
          promptVersion: tui.promptVersion,
          starterVersion: "tui-v1",
        })
        const report = await Effect.runPromise(readCapture(dir))
        expect(report?.type).toBe("tui")
        expect(rig.sessions.map((session) => session.setup.skill)).toEqual([
          "holyagent:tui-design",
          "frontend-design:frontend-design",
        ])
        for (const session of rig.sessions) {
          const settings = JSON.parse(await readFile(session.settingsFile, "utf8")) as {
            sandbox: { network: { allowedDomains: Array<string> } }
          }
          expect(settings.sandbox.network.allowedDomains).toContain("registry.example.test")
          expect(settings.sandbox.network.allowedDomains).toContain("registry.npmjs.org")
        }
      },
    )
  })

  test("a round that already holds web runs refuses a terminal run, starts no session and writes nothing", async () => {
    await withRig(
      (input) => finished({ loaded: tuiLoaded(input) }),
      async (rig) => {
        await storeBaseline(rig, {}, { round: "r1" })
        const error = await Effect.runPromise(
          Effect.flip(runRound({ ...rig.config, ...tuiConfig, round: "r1" }, tuiDeps(rig))),
        )
        expect(error).toMatchObject({
          _tag: "RoundTypeMismatch",
          round: "r1",
          type: "tui",
          existing: ["web"],
        })
        expect(error.message).toContain("a round holds one type")
        expect(rig.sessions).toEqual([])
        expect(rig.captured).toEqual([])
        expect(await readdir(join(rig.out, "r1"))).toEqual(["baseline-web-r1"])
        // Another round name is fine, and a web run is refused the same way in a terminal round.
        const other = await runTui(rig, { round: "r2" })
        expect(other.finished).toEqual(["holyagent-tui-r1", "baseline-tui-r1"])
        const web = await Effect.runPromise(
          Effect.flip(runRound({ ...rig.config, round: "r2" }, rig.deps)),
        )
        expect(web).toMatchObject({ _tag: "RoundTypeMismatch", type: "web", existing: ["tui"] })
      },
    )
  })

  test("a stored web baseline is never reused for a terminal round, and a stored terminal one is", async () => {
    await withRig(
      (input) => finished({ loaded: tuiLoaded(input) }),
      async (rig) => {
        await storeBaseline(rig)
        const fresh = await runTui(rig, { round: "r1", timeoutMs: LONG })
        expect(fresh.reused).toEqual([])
        expect(fresh.finished).toEqual(["holyagent-tui-r1", "baseline-tui-r1"])
        // The terminal baseline of r1 is the one a later terminal round takes.
        const later = await runTui(rig, { round: "r2", timeoutMs: LONG })
        expect(later.reused).toEqual([{ runId: "baseline-tui-r1", from: "r1" }])
        expect(later.finished).toEqual(["holyagent-tui-r1"])
      },
    )
  })
})
