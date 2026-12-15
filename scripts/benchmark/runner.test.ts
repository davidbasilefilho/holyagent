import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { baselineSetup, holyagentSetup } from "./conditions.ts"
import { CaptureFailed, ExportFailed, HarnessFailed } from "./errors.ts"
import type { Finished, Harness, HarnessInput, HarnessOutcome } from "./harness.ts"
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
import {
  readCapture,
  readManifest,
  roundCacheDirectory,
  runDirectory,
  writeManifest,
} from "./store.ts"
import { aCapture, aManifest } from "./testing.ts"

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
  detail: undefined,
  ...overrides,
})

/** The session of a fake harness: the plugin it was given decides what it reports as loaded. */
const loadedFor = (input: HarnessInput) =>
  input.setup.condition === "holyagent" ? HOLYAGENT_LOADED : BASELINE_LOADED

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
  }
  try {
    await use({ out, config, deps, sessions, sleeps, logs, captured, prepared })
  } finally {
    await rm(out, { recursive: true, force: true })
  }
}

const ok = (input: HarnessInput) => finished({ loaded: loadedFor(input) })
const run = (rig: Rig, config: Partial<RoundConfig> = {}) =>
  Effect.runPromise(runRound({ ...rig.config, ...config }, rig.deps))
const exists = (path: string) => Bun.file(path).exists()

describe("a round", () => {
  test("runs HolyAgent and the baseline once each, serially, and records each cell", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        const outcome = await run(rig)
        expect(outcome).toEqual({
          finished: ["holyagent-web-r1", "baseline-web-r1"],
          skipped: [],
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

  test("each captured run is exported, and an export that fails is logged without stopping the round", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        const exported: Array<string> = []
        const outcome = await run({
          ...rig,
          deps: {
            ...rig.deps,
            exportRun: ({ round, runId }) =>
              runId.startsWith("baseline")
                ? Effect.fail(new ExportFailed({ detail: "over budget" }))
                : Effect.sync(() => void exported.push(`${round}/${runId}`)),
          },
        })
        expect(outcome.finished).toHaveLength(2)
        expect(outcome.stopped).toBeUndefined()
        expect(exported).toEqual(["r1/holyagent-web-r1"])
        expect(
          rig.logs.some((line) =>
            line.includes("baseline-web-r1: export did not run (over budget)"),
          ),
        ).toBe(true)
      },
    )
  })

  test("a run whose capture failed is still exported, so the export can be repeated later", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        const exported: Array<string> = []
        await run({
          ...rig,
          deps: {
            ...rig.deps,
            capture: () => Effect.fail(new CaptureFailed({ detail: "no browser" })),
            exportRun: ({ runId }) => Effect.sync(() => void exported.push(runId)),
          },
        })
        // The manifest exists once the run finished, so it is exported without a capture report.
        expect(exported).toEqual(["holyagent-web-r1", "baseline-web-r1"])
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
