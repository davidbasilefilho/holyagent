import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { baselineSetup, holyagentSetup } from "./conditions.ts"
import { CaptureFailed, HarnessFailed } from "./errors.ts"
import type { Finished, Harness, HarnessInput, HarnessOutcome } from "./harness.ts"
import {
  backoffDelay,
  type ConditionPlan,
  runRound,
  type RoundConfig,
  type RunnerDeps,
} from "./runner.ts"
import { readCapture, readManifest, runDirectory, writeManifest } from "./store.ts"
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
}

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
  const calls = new Map<string, number>()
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
    prepare: (_starter, workspace) => Effect.promise(() => mkdir(workspace, { recursive: true })),
    capture: ({ runId }) =>
      options.captureFails === true
        ? Effect.fail(new CaptureFailed({ detail: "no browser" }))
        : Effect.sync(() => {
            captured.push(runId)
            return aCapture(runId, "pass")
          }),
    sleep: (ms) => Effect.sync(() => void sleeps.push(ms)),
    now: () => new Date("2026-12-14T10:00:00Z"),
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
  }
  try {
    await use({ out, config, deps, sessions, sleeps, logs, captured })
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
  test("stops the round at that run, keeps finished runs, and continues from there on the next call", async () => {
    let limited = true
    await withRig(
      (input) =>
        input.setup.condition === "baseline" && limited
          ? { _tag: "PlanLimit", resetsAt: "2026-12-14T15:00:00.000Z", detail: "session limit" }
          : ok(input),
      async (rig) => {
        const first = await run(rig, { repeats: 2 })
        expect(first.finished).toEqual(["holyagent-web-r1"])
        expect(first.stopped).toEqual({
          reason: "plan-limit",
          runId: "baseline-web-r1",
          detail: "session limit",
          resetsAt: "2026-12-14T15:00:00.000Z",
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

  test("each run gets its own sandbox settings outside its workspace, and a cache inside the run", async () => {
    await withRig(
      (input) => ok(input),
      async (rig) => {
        await run(rig)
        expect(rig.sessions).toHaveLength(2)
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
          const cache = settings.sandbox.filesystem.allowWrite[0]
          expect(cache.startsWith(session.cwd.replace(/workspace$/, ""))).toBe(true)
          expect(session.env?.BUN_INSTALL_CACHE_DIR).toBe(cache)
          expect((await stat(cache)).isDirectory()).toBe(true)
        }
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
