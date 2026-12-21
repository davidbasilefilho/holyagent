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
  WORKSPACE_SETTINGS,
} from "./conditions.ts"
import { CaptureFailed, HarnessFailed, type PreflightFailed } from "./errors.ts"
import { exportRound } from "./export.ts"
import type { Finished, Harness, HarnessInput, HarnessOutcome } from "./harness.ts"
import { decodeMetrics } from "./metrics.ts"
import {
  backoffDelay,
  type ConditionPlan,
  DEFAULT_MAX_WAIT_MINUTES,
  DEFAULT_TIMEOUT_MINUTES,
  PLAN_LIMIT_MARGIN_MS,
  planLimitWait,
  runRound,
  type RoundConfig,
  type RunnerDeps,
} from "./runner.ts"
import { decodeRoundTelemetry, type Manifest, type RenderEnvironment } from "./schema.ts"
import {
  METRICS_FILE,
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
import { readRunRecords, roundTelemetry } from "./telemetry.ts"
import { aCapture, aManifest, aMetrics, aTuiCapture } from "./testing.ts"
import { tui } from "./types/tui/spec.ts"

const HOLYAGENT_LOADED = { skills: ["holyagent:web-design"], plugins: ["holyagent"], agents: [] }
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

  test("each run starts from a fresh copy and reads the one versioned prompt", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await run(rig, { repeats: 2 })
        const cwds = rig.sessions.map((s) => s.cwd)
        expect(new Set(cwds).size).toBe(4)
        expect(rig.sessions.map((s) => s.model)).toEqual(["opus", "opus", "opus", "opus"])
        for (const session of rig.sessions) {
          expect(await readFile(session.promptFile, "utf8")).toBe("Design.")
          expect(session.timeoutMs).toBe(1000)
        }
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

  test("a capture that cannot run leaves the manifest and the round intact", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        const outcome = await run(rig)
        expect(outcome.finished).toHaveLength(2)
        const dir = runDirectory(rig.out, "r1", "holyagent-web-r1")
        expect(await exists(join(dir, "manifest.json"))).toBe(true)
        expect(await exists(join(dir, "capture.json"))).toBe(false)
        expect(rig.logs.some((line) => line.includes("capture did not run"))).toBe(true)
      },
      { captureFails: true },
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

  test("a wait is never shorter than what the service asked and never longer than the cap", () => {
    const backoff = { maxAttempts: 5, baseMs: 100, maxMs: 1000 }
    expect(backoffDelay(backoff, 1, undefined)).toBe(100)
    expect(backoffDelay(backoff, 3, undefined)).toBe(400)
    expect(backoffDelay(backoff, 6, undefined)).toBe(1000)
    expect(backoffDelay(backoff, 1, 5000)).toBe(5000)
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

  test("a wait does not use up the rate-limit tries", async () => {
    await withRig(
      (input, call) =>
        input.setup.condition === "holyagent"
          ? call === 1
            ? { _tag: "PlanLimit", resetsAt: RESET, detail: "session limit" }
            : call === 2
              ? { _tag: "RateLimited", retryAfterMs: undefined, detail: "429" }
              : ok(input)
          : ok(input),
      async (rig) => {
        const outcome = await run(rig, { backoff: { maxAttempts: 2, baseMs: 100, maxMs: 1000 } })
        expect(outcome.stopped).toBeUndefined()
        expect(rig.sleeps).toEqual([waitUntilReset, 100])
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

  test("a reset exactly at the maximum wait is waited for", async () => {
    await withRig(
      (input, call) =>
        input.setup.condition === "baseline" && call === 1
          ? { _tag: "PlanLimit", resetsAt: RESET, detail: "session limit" }
          : ok(input),
      async (rig) => {
        const outcome = await run(rig, { maxWaitMs: waitUntilReset })
        expect(outcome.stopped).toBeUndefined()
        expect(rig.sleeps).toEqual([waitUntilReset])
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

  test("the wait is the time to the reset plus the margin, and nothing usable gives no wait", () => {
    const now = new Date(START)
    expect(planLimitWait(RESET, now)).toBe(waitUntilReset)
    // A reset already past waits only the margin.
    expect(planLimitWait("2026-12-14T09:00:00.000Z", now)).toBe(PLAN_LIMIT_MARGIN_MS)
    expect(planLimitWait(undefined, now)).toBeUndefined()
    expect(planLimitWait("tomorrow", now)).toBeUndefined()
    expect(DEFAULT_MAX_WAIT_MINUTES * 60_000).toBeGreaterThanOrEqual(
      5 * 3_600_000 + PLAN_LIMIT_MARGIN_MS,
    )
  })
})

describe("the session time limit", () => {
  test("defaults to 90 minutes and is recorded in each run's manifest, the same for both conditions", async () => {
    expect(DEFAULT_TIMEOUT_MINUTES).toBe(90)
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await run(rig, { timeoutMs: DEFAULT_TIMEOUT_MINUTES * 60_000 })
        expect(rig.sessions.map((s) => s.timeoutMs)).toEqual([5_400_000, 5_400_000])
        for (const id of ["holyagent-web-r1", "baseline-web-r1"]) {
          const manifest = await Effect.runPromise(readManifest(runDirectory(rig.out, "r1", id)))
          expect(manifest.timeoutMs).toBe(5_400_000)
        }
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

  test("a session that reports nothing about what it loaded cannot be accepted", async () => {
    await withRig(
      () => finished({ loaded: undefined }),
      async (rig) => {
        const outcome = await run(rig)
        expect(outcome.stopped?.reason).toBe("isolation-violation")
        expect(outcome.finished).toEqual(["holyagent-web-r1"])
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

  test("the shared cache survives a retried try", async () => {
    await withRig(
      (input, call) =>
        call === 1 && input.setup.condition === "holyagent"
          ? { _tag: "RateLimited", retryAfterMs: undefined, detail: "429" }
          : ok(input),
      async (rig) => {
        const cache = roundCacheDirectory(rig.out, "r1")
        await mkdir(cache, { recursive: true })
        await Bun.write(join(cache, "package"), "downloaded once")
        await run(rig)
        expect(await readFile(join(cache, "package"), "utf8")).toBe("downloaded once")
        expect(new Set(rig.prepared.map((p) => p.cache))).toEqual(new Set([cache]))
        expect(rig.prepared).toHaveLength(3)
      },
    )
  })

  test("each session is given only its own condition's plugin folder", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await run(rig)
        const dirs = Object.fromEntries(
          rig.sessions.map((s) => [s.setup.condition, s.setup.pluginDirs]),
        )
        expect(dirs).toEqual({
          holyagent: ["/assets/holyagent"],
          baseline: ["/assets/frontend-design"],
        })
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

  test("is never taken from an earlier round, as a HolyAgent run is not", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await run(rig, { plans: [arm] })
        const again = await run(rig, { round: "r2", plans: [arm] })
        expect(again.reused).toEqual([])
        expect(rig.sessions).toHaveLength(2)
      },
    )
  })
})

describe("what a run records of its measurements", () => {
  const environment: RenderEnvironment = {
    source: "playwright",
    executable: "~/.cache/ms-playwright/chromium/chrome",
    version: "136.0.7103.25",
    headless: "launched",
  }

  test("each manifest holds the render environment, probed once per run, and a session gets a folder for its subagent transcripts", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        let probes = 0
        await run(rig, {}, { render: () => Effect.sync(() => ((probes += 1), environment)) })
        expect(probes).toBe(2)
        for (const id of ["holyagent-web-r1", "baseline-web-r1"]) {
          const manifest = await Effect.runPromise(readManifest(runDirectory(rig.out, "r1", id)))
          expect(manifest.render).toEqual(environment)
        }
        expect(rig.sessions.map((session) => session.subagentsDirectory)).toEqual([
          join(runDirectory(rig.out, "r1", "holyagent-web-r1"), "subagents"),
          join(runDirectory(rig.out, "r1", "baseline-web-r1"), "subagents"),
        ])
      },
    )
  })

  test("a failed headless launch is recorded and does not stop the run", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        const failed: RenderEnvironment = {
          source: "none",
          executable: null,
          version: null,
          headless: "failed",
          detail: "no browser",
        }
        const outcome = await run(rig, {}, { render: () => Effect.succeed(failed) })
        expect(outcome.finished).toHaveLength(2)
        const manifest = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "holyagent-web-r1")),
        )
        expect(manifest.render).toMatchObject({ headless: "failed", detail: "no browser" })
      },
    )
  })

  test("a run whose subagents left no transcript is flagged in the round's log", async () => {
    await withRig(
      (input) =>
        finished({
          loaded: loadedFor(input),
          metrics: aMetrics({
            subagents: {
              spawned: 3,
              completed: 3,
              failed: 0,
              stopped: 0,
              unfinished: 0,
              byType: {},
            },
            transcripts: { used: 1, missing: 2 },
          }),
        }),
      async (rig) => {
        await run(rig)
        expect(
          rig.logs.filter((line) => line.includes("2 of 3 subagents left no transcript to copy")),
        ).toHaveLength(2)
      },
    )
  })
})

describe("harness failures", () => {
  test("a harness that cannot start fails the round without writing a record", async () => {
    await withRig(
      () => finished(),
      async (rig) => {
        const failing: RunnerDeps = {
          ...rig.deps,
          harness: {
            ...rig.deps.harness,
            run: () => Effect.fail(new HarnessFailed({ detail: "no claude" })),
          },
        }
        const error = await Effect.runPromise(Effect.flip(runRound(rig.config, failing)))
        expect(error._tag).toBe("HarnessFailed")
        expect(
          await exists(join(runDirectory(rig.out, "r1", "holyagent-web-r1"), "manifest.json")),
        ).toBe(false)
      },
    )
  })
})

describe("metrics of a run", () => {
  test("each finished run gets its metrics.json, with its run id, before its manifest", async () => {
    await withRig(
      (input) =>
        finished({
          loaded: loadedFor(input),
          metrics: aMetrics({
            models: {
              "claude-opus": { input: 1, output: 2, cacheCreation: 3, cacheRead: 4, costUsd: 2.5 },
              "claude-haiku": { input: 5, output: 6, cacheCreation: 7, cacheRead: 8, costUsd: 0.7 },
            },
            tokens: { input: 6, output: 8, cacheCreation: 10, cacheRead: 12 },
          }),
          tokens: { input: 6, output: 8, cacheCreation: 10, cacheRead: 12 },
        }),
      async (rig) => {
        await run(rig)
        for (const runId of ["holyagent-web-r1", "baseline-web-r1"]) {
          const dir = runDirectory(rig.out, "r1", runId)
          const metrics = await Effect.runPromise(
            decodeMetrics("m", await readFile(join(dir, METRICS_FILE), "utf8")),
          )
          expect(metrics.runId).toBe(runId)
          expect(Object.keys(metrics.models).toSorted()).toEqual(["claude-haiku", "claude-opus"])
          const manifest = await Effect.runPromise(readManifest(dir))
          // The manifest counts every model, as the metrics do.
          expect(manifest.tokens).toEqual(metrics.tokens)
        }
      },
    )
  })

  test("a run whose session lost agents or was denied tools is flagged in the round's log", async () => {
    await withRig(
      (input) =>
        finished({
          loaded: loadedFor(input),
          metrics: aMetrics({
            subagents: {
              spawned: 3,
              completed: 1,
              failed: 0,
              stopped: 0,
              unfinished: 2,
              byType: {},
            },
            permissionDenials: { total: 2, byTool: { Write: 2 } },
          }),
        }),
      async (rig) => {
        await run(rig)
        expect(
          rig.logs.filter((line) => line.includes("2 of 3 subagents never reported an end")),
        ).toHaveLength(2)
        expect(rig.logs.some((line) => line.includes("2 tool calls were denied (Write)"))).toBe(
          true,
        )
      },
    )
  })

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

  test("a reused run is left alone when the round is called again", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await storeBaseline(rig)
        await run(rig, { timeoutMs: LONG })
        const again = await run(rig, { timeoutMs: LONG })
        expect(again).toEqual({
          finished: [],
          skipped: ["holyagent-web-r1", "baseline-web-r1"],
          reused: [],
          stopped: undefined,
        })
      },
    )
  })

  test("--no-reuse runs the baseline again", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await storeBaseline(rig)
        const outcome = await run(rig, { timeoutMs: LONG, reuse: false })
        expect(outcome.reused).toEqual([])
        expect(rig.sessions.map((s) => s.setup.condition)).toEqual(["holyagent", "baseline"])
        const manifest = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "baseline-web-r1")),
        )
        expect(manifest.reusedFrom).toBeUndefined()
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

  test("the newest of several matching runs is the one reused, and each repeat is matched on its own", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await storeBaseline(rig, { endedAt: "2026-12-14T10:20:00Z" }, { round: "r0" })
        await storeBaseline(
          rig,
          { endedAt: "2026-12-14T11:20:00Z", startedAt: "2026-12-14T11:00:00Z", costUsd: 9 },
          { round: "r00" },
        )
        const outcome = await run(rig, { timeoutMs: LONG, repeats: 2 })
        expect(outcome.reused).toEqual([{ runId: "baseline-web-r1", from: "r00" }])
        // Repeat 2 has nothing stored, so it runs.
        expect(outcome.finished).toEqual([
          "holyagent-web-r1",
          "holyagent-web-r2",
          "baseline-web-r2",
        ])
        const manifest = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "baseline-web-r1")),
        )
        expect(manifest.costUsd).toBe(9)
      },
    )
  })

  test("a HolyAgent run is never reused, even from the same commit", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        const dir = runDirectory(rig.out, "r0", "holyagent-web-r1")
        await Effect.runPromise(
          writeManifest(dir, aManifest("holyagent", { round: "r0", runId: "holyagent-web-r1" })),
        )
        await run(rig, { timeoutMs: LONG })
        expect(rig.sessions.map((s) => s.setup.condition)).toContain("holyagent")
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

  test("a run is not started when bun did not run inside the sandbox, and the error says what to fix", async () => {
    await withRig(withPreflight({ ...HEALTHY, "bun-version.txt": "" }), async (rig) => {
      const error = await failure(rig, { preflight: linux })
      expect(error.message).toContain("preflight failed for the holyagent condition")
      expect(error.message).toContain("bun did not run inside the sandbox")
      expect(rig.sessions.every((s) => s.maxTurns !== undefined)).toBe(true)
      expect(
        await exists(join(runDirectory(rig.out, "r1", "holyagent-web-r1"), "manifest.json")),
      ).toBe(false)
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

  test("the probe starts set up as a run does, and its workspace is cleared after it", async () => {
    const probed: Array<string> = []
    await withRig(
      (input) => {
        if (input.maxTurns !== undefined && existsSync(join(input.cwd, WORKSPACE_SETTINGS)))
          probed.push(input.setup.condition)
        return withPreflight(HEALTHY)(input)
      },
      async (rig) => {
        await run(rig, { preflight: linux })
        expect(probed).toEqual(["holyagent"])
        const workspace = join(rig.out, "r1", "preflight", "holyagent", "workspace")
        expect(existsSync(join(workspace, ".claude"))).toBe(false)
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
          "the Skill tool did not load holyagent:web-design: Permission to use Skill has been denied",
        ])
        const prompt = await readFile(
          join(rig.out, "r1", "preflight", "holyagent", "prompt.md"),
          "utf8",
        )
        expect(prompt).toContain("With the Skill tool, load the skill holyagent:web-design.")
      },
    )
    await withRig(
      withPreflight(HEALTHY, {}, () => [sessionStart("")]),
      async (rig) => {
        const { problems } = await failure(rig, { preflight: linux })
        expect(problems).toEqual([
          "the Skill tool did not load holyagent:web-design: the session made no such call",
        ])
      },
    )
  })

  test("a plan limit in the preflight stops the round with its reset time", async () => {
    await withRig(
      (input) =>
        input.maxTurns === undefined
          ? ok(input)
          : { _tag: "PlanLimit", resetsAt: "2026-12-14T15:00:00Z", detail: "session limit" },
      async (rig) => {
        const { problems } = await failure(rig, { preflight: linux })
        expect(problems[0]).toContain("usage limit is reached (resets 2026-12-14T15:00:00Z)")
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

  test("only a condition with something to run is probed, and a passed probe is not repeated", async () => {
    await withRig(
      (input, call) =>
        input.maxTurns === undefined && input.setup.condition === "holyagent" && call === 1
          ? { _tag: "PlanLimit", resetsAt: undefined, detail: "weekly limit" }
          : withPreflight(HEALTHY)(input),
      async (rig) => {
        await storeBaseline(rig)
        const first = await run(rig, { preflight: linux, timeoutMs: LONG })
        expect(first.stopped?.reason).toBe("plan-limit")
        // The baseline is reused, so only HolyAgent was probed, and then run.
        expect(
          rig.sessions.map(
            (s) => `${s.setup.condition}:${s.maxTurns === undefined ? "run" : "probe"}`,
          ),
        ).toEqual(["holyagent:probe", "holyagent:run"])
        const again = await run(rig, { preflight: linux, timeoutMs: LONG })
        expect(again.finished).toContain("holyagent-web-r1")
        expect(rig.sessions.filter((s) => s.maxTurns !== undefined)).toHaveLength(1)
        expect(rig.logs.some((line) => line.includes("passed earlier in this round"))).toBe(true)
      },
    )
  })

  test("a finished round is not probed again", async () => {
    await withRig(withPreflight(HEALTHY), async (rig) => {
      await run(rig)
      const before = rig.sessions.length
      await run(rig, { preflight: linux })
      expect(rig.sessions).toHaveLength(before)
    })
  })

  test("--skip-preflight starts the runs with no probe", async () => {
    await withRig(withPreflight({}), async (rig) => {
      await run(rig, { preflight: undefined })
      expect(rig.sessions.every((s) => s.maxTurns === undefined)).toBe(true)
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

  test("a check that did not pass in the sandbox stops the round and says what it printed", async () => {
    await withStarter({ "check:a11y": "x" }, async (starter) => {
      await withRig(
        withPreflight({
          ...HEALTHY,
          "a11y-check.txt": "a11y check could not run: no browser: set BENCHMARK_BROWSER\n",
        }),
        async (rig) => {
          const { problems } = await failure(rig, { starter, preflight: linux })
          expect(problems).toHaveLength(1)
          expect(problems[0]).toContain("bun run check:a11y did not pass inside the sandbox")
          expect(problems[0]).toContain("a11y check could not run: no browser")
        },
      )
    })
    await withStarter({ "check:a11y": "x" }, async (starter) => {
      await withRig(withPreflight(HEALTHY), async (rig) => {
        const { problems } = await failure(rig, { starter, preflight: linux })
        expect(problems[0]).toContain("it left no output")
      })
    })
  })

  test("a starter with no such script gets the four-step probe, no install and no browser", async () => {
    await withStarter({ build: "x" }, async (starter) => {
      await withRig(withPreflight(HEALTHY), async (rig) => {
        const deps: RunnerDeps = { ...rig.deps, browser: () => BROWSER }
        await Effect.runPromise(runRound({ ...rig.config, starter, preflight: linux }, deps))
        const [probe] = rig.sessions
        expect(probe?.maxTurns).toBe(8)
        expect(await readFile(probe?.promptFile ?? "", "utf8")).not.toContain("check:a11y")
        expect(rig.prepared.map((entry) => entry.workspace)).not.toContain(
          join(rig.out, "r1", "preflight", "holyagent", "workspace"),
        )
        expect(probe?.env?.["BENCHMARK_BROWSER"]).toBeUndefined()
      })
    })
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
          "events",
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

  test("each run record carries its telemetry beside its metrics: HolyAgent summary, build and iterations", async () => {
    const account = await mkdtemp(join(tmpdir(), "benchmark-account-"))
    try {
      await withRig(recording(account, []), async (rig) => {
        await run(rig, { plans: identified })
        const telemetry = await Effect.runPromise(
          readRunTelemetry(runDirectory(rig.out, "r1", "holyagent-web-r1")),
        )
        expect(telemetry).toMatchObject({
          runId: "holyagent-web-r1",
          condition: "holyagent",
          build: { version: "0.5.0", commit: "a".repeat(40), channel: "release", ref: "dev" },
          stream: { turns: 30, tokens: { input: 1, output: 2, cacheCreation: 3, cacheRead: 4 } },
          holyagent: {
            status: "recorded",
            records: 3,
            total: { count: 3, failures: 1, totalMs: 60 },
            hooks: { "hook session-start": { count: 2, failures: 0, totalMs: 20 } },
            commands: { "intent show": { count: 1, failures: 1, p50Ms: 40, p95Ms: 40 } },
            failuresByError: { InvalidDraft: 1 },
          },
        })
        // The records all came after the first stretch began, within the second's window.
        expect(telemetry?.iterations.map(({ vision }) => vision)).toEqual([null, 1])
        const [before, first] = telemetry?.iterations ?? []
        expect(before?.holyagent?.records).toBe(0)
        expect(first?.holyagent?.records).toBe(3)
        expect(first?.stream.messages).toBe(3)
      })
    } finally {
      await rm(account, { recursive: true, force: true })
    }
  })

  test("the baseline run has the stream part only and says it has no HolyAgent telemetry", async () => {
    const account = await mkdtemp(join(tmpdir(), "benchmark-account-"))
    try {
      await withRig(recording(account, []), async (rig) => {
        await run(rig, { plans: identified })
        const dir = runDirectory(rig.out, "r1", "baseline-web-r1")
        const telemetry = await Effect.runPromise(readRunTelemetry(dir))
        expect(telemetry).toMatchObject({
          condition: "baseline",
          build: null,
          stream: { turns: 30 },
          holyagent: { status: "none" },
        })
        expect(telemetry?.holyagent).toHaveProperty("reason")
        expect(telemetry?.iterations.every(({ holyagent }) => holyagent === null)).toBe(true)
        // No folder opted the baseline workspace in, and nothing was collected for it.
        expect(await exists(join(dir, TELEMETRY_DIR))).toBe(false)
        expect(await exists(join(dir, "workspace", ".holyagent-telemetry"))).toBe(false)
      })
    } finally {
      await rm(account, { recursive: true, force: true })
    }
  })

  test("a finished round derives its summary from the runs: per category, condition and round", async () => {
    const account = await mkdtemp(join(tmpdir(), "benchmark-account-"))
    try {
      await withRig(recording(account, []), async (rig) => {
        await run(rig, { plans: identified, repeats: 2 })
        const summary = await Effect.runPromise(
          decodeRoundTelemetry(
            "t",
            await readFile(join(rig.out, "r1", ROUND_TELEMETRY_FILE), "utf8"),
          ),
        )
        expect(summary.runs.map(({ runId, status }) => `${runId}:${status}`)).toEqual([
          "baseline-web-r1:none",
          "baseline-web-r2:none",
          "holyagent-web-r1:recorded",
          "holyagent-web-r2:recorded",
        ])
        expect(
          summary.categories.map(({ category, condition }) => `${category}/${condition}`),
        ).toEqual(["web/baseline", "web/holyagent"])
        const holyagent = summary.conditions.find(({ condition }) => condition === "holyagent")
        expect(holyagent).toMatchObject({
          runs: 2,
          withTelemetry: 2,
          missing: 0,
          recordedRuns: 2,
          holyagent: { records: 6, total: { failures: 2 }, failuresByError: { InvalidDraft: 2 } },
        })
        expect(holyagent?.iterations.map(({ vision, runs }) => ({ vision, runs }))).toEqual([
          { vision: null, runs: 2 },
          { vision: 1, runs: 2 },
        ])
        expect(summary.total).toMatchObject({ runs: 4, withTelemetry: 4, recordedRuns: 2 })
        expect(summary.total.stream.turns).toBe(120)
        // The baseline adds its stream and no HolyAgent records.
        const baseline = summary.conditions.find(({ condition }) => condition === "baseline")
        expect(baseline).toMatchObject({ recordedRuns: 0, holyagent: { records: 0 } })
      })
    } finally {
      await rm(account, { recursive: true, force: true })
    }
  })

  test("a run recorded before telemetry existed is missing, never estimated", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await run(rig)
        const dir = runDirectory(rig.out, "r1", "baseline-web-r1")
        await rm(join(dir, "telemetry.json"))
        const summary = await Effect.runPromise(roundTelemetry(rig.out, "r1"))
        expect(summary.runs.find(({ runId }) => runId === "baseline-web-r1")?.status).toBe(
          "missing",
        )
        const baseline = summary.conditions.find(({ condition }) => condition === "baseline")
        expect(baseline).toMatchObject({ runs: 1, withTelemetry: 0, missing: 1 })
        expect(baseline?.stream).toMatchObject({ turns: 0, costUsd: null })
        expect(baseline?.iterations).toEqual([])
      },
    )
  })

  test("a HolyAgent session that left no records is warned about in the log", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await run(rig)
        expect(rig.logs.some((line) => line.includes("no HolyAgent telemetry was recorded"))).toBe(
          true,
        )
      },
    )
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
        expect((await readdir(join(holyagent, "telemetry", "events"))).length).toBe(1)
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

  test("a round without briefs records none, as the rounds before them did", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await run(rig)
        const manifest = await Effect.runPromise(
          readManifest(runDirectory(rig.out, "r1", "holyagent-web-r1")),
        )
        expect(manifest.cell).not.toHaveProperty("briefsVersion")
        expect(manifest.hashes).not.toHaveProperty("briefs")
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

  test("the preflight loads the type's design skill", async () => {
    await withRig(
      (input) => {
        if (input.maxTurns === undefined) return finished({ loaded: tuiLoaded(input) })
        writeFiles(input.cwd, HEALTHY)
        writeFileSync(input.sessionLog, `${healthyStream(input).join("\n")}\n`)
        return finished({ loaded: tuiLoaded(input), turns: 2, costUsd: 0.04 })
      },
      async (rig) => {
        const outcome = await runTui(rig, { preflight: linux })
        expect(outcome.finished).toEqual(["holyagent-tui-r1", "baseline-tui-r1"])
        const prompt = await readFile(
          join(rig.out, "r1", "preflight", "holyagent", "prompt.md"),
          "utf8",
        )
        expect(prompt).toContain("With the Skill tool, load the skill holyagent:tui-design.")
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
