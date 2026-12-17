import { describe, expect, test } from "bun:test"

import { Effect, Exit } from "effect"

import {
  aggregate,
  decodeSummary,
  encodeSummary,
  losingCopies,
  merge,
  mergeAll,
  promptMeans,
  type Summary,
  tokenMix,
} from "../src/telemetry/v2/aggregate.ts"
import { buildSession, type BuildInput } from "../src/telemetry/v2/build.ts"
import { histogramTotal } from "../src/telemetry/v2/histogram.ts"
import type { Session } from "../src/telemetry/v2/session.ts"

const MACHINE_A = "aaaaaaaaaaaa"
const MACHINE_B = "bbbbbbbbbbbb"

const at = (day: number, seconds: number): string =>
  new Date(Date.parse("2026-09-01T00:00:00.000Z") + day * 86_400_000 + seconds * 1000).toISOString()

interface Shape {
  readonly id: string
  readonly machine: string
  readonly harness?: "claude" | "pi" | "codex"
  readonly day: number
  /** Prompts, each as `[seconds long, output tokens, steering messages]`. */
  readonly prompts: ReadonlyArray<readonly [number, number, number]>
  readonly collectedDay?: number
}

/** A session of the given prompts; every request is priced at one micro-dollar per token. */
const session = (shape: Shape): Session => {
  const events: Array<unknown> = []
  let clock = 0
  shape.prompts.forEach(([long, output, steering], index) => {
    events.push({ at: at(shape.day, clock), kind: "input", delivery: "idle" })
    for (let step = 0; step <= steering; step += 1) {
      if (step > 0)
        events.push({ at: at(shape.day, clock + step), kind: "input", delivery: "running" })
      events.push({
        at: at(shape.day, clock + step),
        kind: "request",
        id: `${index}-${step}`,
        model: shape.harness === "codex" ? "gpt-6.2" : "claude-opus-5-5",
        tokens: { uncachedInput: 100, cacheRead: 1000 * (step + 1), cacheWrite: 50, output },
        cacheWrite1h: 0,
        agent: false,
      })
    }
    events.push({ at: at(shape.day, clock + 1), kind: "toolStart", id: `t${index}`, tool: "Read" })
    events.push({ at: at(shape.day, clock + 2), kind: "toolEnd", id: `t${index}`, error: false })
    events.push({ at: at(shape.day, clock + long), kind: "stop" })
    clock += long + 600
  })
  const input: BuildInput = {
    harness: shape.harness ?? "claude",
    hostSessionId: shape.id,
    machine: shape.machine,
    environment: "local",
    os: "linux",
    versions: { holyagent: "0.5.1" },
    collectedAt: at(shape.collectedDay ?? shape.day + 2, 0),
    events,
    price: (event) => ({
      status: "priced",
      costMicros:
        event.tokens.uncachedInput +
        event.tokens.cacheRead +
        event.tokens.cacheWrite +
        event.tokens.output,
    }),
  }
  return Effect.runSync(buildSession(input))
}

const onA = [
  session({
    id: "s1",
    machine: MACHINE_A,
    day: 0,
    prompts: [
      [30, 500, 1],
      [12, 200, 0],
    ],
  }),
  session({ id: "s2", machine: MACHINE_A, harness: "pi", day: 3, prompts: [[400, 9000, 2]] }),
]
const onB = [
  session({ id: "s3", machine: MACHINE_B, harness: "codex", day: 5, prompts: [[5, 50, 0]] }),
  session({
    id: "s4",
    machine: MACHINE_B,
    day: 200,
    prompts: [
      [90, 1200, 0],
      [3, 10, 3],
    ],
  }),
]

const bytes = (summary: Summary): string => Effect.runSync(encodeSummary(summary))

describe("aggregate and merge", () => {
  test("merge(A, B) equals the summary of all sessions, byte for byte", () => {
    const a = aggregate(onA, { scope: "machine" })
    const b = aggregate(onB, { scope: "machine" })
    const merged = Effect.runSync(merge(a, b))
    const whole = aggregate([...onA, ...onB], { scope: "all" })
    expect(merged).toEqual(whole)
    expect(bytes(merged)).toBe(bytes(whole))
    expect(bytes(Effect.runSync(merge(b, a)))).toBe(bytes(whole))
  })

  test("sums are exact and histogram counts add up", () => {
    const whole = aggregate([...onA, ...onB], { scope: "all" })
    const sessions = [...onA, ...onB]
    const sum = (pick: (s: Session) => number) => sessions.reduce((t, s) => t + pick(s), 0)
    expect(whole.sessions.all).toBe(4)
    expect(whole.sessions.byHarness).toEqual({ claude: 2, pi: 1, codex: 1 })
    expect(whole.usage.output).toBe(sum((s) => s.usage.output))
    expect(whole.usage.costMicros).toBe(sum((s) => s.usage.costMicros))
    expect(whole.prompts.first.count).toBe(4)
    expect(whole.prompts.followUp.count).toBe(2)
    expect(whole.prompts.steering).toBe(6)
    expect(histogramTotal(whole.histograms.promptTokens)).toBe(6)
    expect(histogramTotal(whole.histograms.promptMs)).toBe(6)
    expect(whole.latency.prompt?.count).toBe(6)
    expect(whole.latency.prompt?.sumMs).toBe(sum((s) => s.latency.prompt?.sumMs ?? 0))
    expect(whole.latency.prompt?.maxMs).toBe(400_000)
    expect(whole.latency.toolByKind.read?.count).toBe(6)
    expect(whole.counts.toolCalls).toEqual({ read: 6 })
    expect(whole.byModel["gpt-6.2"]?.calls).toBe(1)
    expect(whole.period).toEqual({ from: onA[0]?.startedAt ?? "", to: onB[1]?.lastAt ?? "" })
  })

  test("days older than 90 days before the newest fold into before, in any merge order", () => {
    const whole = aggregate([...onA, ...onB], { scope: "all" })
    expect(Object.keys(whole.byDay)).toEqual(["2027-03-20"])
    expect(whole.before.prompts).toBe(4)
    expect(whole.before.usage.calls + (whole.byDay["2027-03-20"]?.usage.calls ?? 0)).toBe(
      whole.usage.calls,
    )
  })

  test("the mean tokens per prompt leaves steering out", () => {
    const one = session({
      id: "m",
      machine: MACHINE_A,
      day: 0,
      prompts: [
        [10, 100, 2],
        [10, 100, 0],
      ],
    })
    const summary = aggregate([one], { scope: "machine" })
    const means = promptMeans(summary)
    // Three requests in the steered prompt, one in the other: four requests over two prompts.
    expect(summary.prompts.steering).toBe(2)
    expect(means.all?.count).toBe(2)
    expect(means.all?.tokens.output).toBe((3 * 100 + 100) / 2)
    expect(means.all?.tokens.uncachedInput).toBe((3 * 100 + 100) / 2)
    expect(means.first?.tokens.cacheRead).toBe(1000 + 2000 + 3000)
    expect(means.followUp?.tokens.cacheRead).toBe(1000)
    expect(means.all?.total).toBe(
      one.usage.uncachedInput / 2 +
        one.usage.cacheRead / 2 +
        one.usage.cacheWrite / 2 +
        one.usage.output / 2,
    )
    const mix = tokenMix(summary.usage)
    expect(
      (mix?.uncachedInput ?? 0) +
        (mix?.cacheRead ?? 0) +
        (mix?.cacheWrite ?? 0) +
        (mix?.output ?? 0),
    ).toBeCloseTo(1)
  })

  test("a session two machines hold counts once, the later copy winning", () => {
    const early = session({ id: "dup", machine: MACHINE_A, day: 10, prompts: [[10, 100, 0]] })
    const late = session({
      id: "dup",
      machine: MACHINE_B,
      day: 10,
      prompts: [
        [10, 100, 0],
        [10, 700, 0],
      ],
    })
    expect(early.key).toBe(late.key)
    const whole = aggregate([early, late, ...onA], { scope: "all" })
    expect(whole.sessions.all).toBe(3)
    expect(whole.keys.find((entry) => entry.key === late.key)?.machine).toBe(MACHINE_B)
    expect(whole.usage.output).toBe(late.usage.output + onA[0]!.usage.output + onA[1]!.usage.output)

    const a = aggregate([early, ...onA], { scope: "machine" })
    const b = aggregate([late], { scope: "machine" })
    const overlap = Effect.runSyncExit(merge(a, b))
    expect(Exit.isFailure(overlap)).toBe(true)
    expect([...(losingCopies([a, b]).get(MACHINE_A) ?? [])]).toEqual([early.key])

    const rebuilt = Effect.runSync(
      mergeAll([a, b], (machine, without) =>
        Effect.succeed(
          aggregate(
            [early, ...onA].filter((s) => s.machine === machine && !without.has(s.key)),
            { scope: "machine", machines: [machine] },
          ),
        ),
      ),
    )
    expect(bytes(rebuilt)).toBe(bytes(whole))
  })

  test("a model or key named like an Object property adds up exactly", () => {
    const a = aggregate(onA, { scope: "machine" })
    const b = aggregate(onB, { scope: "machine" })
    const usage = onA[0]!.usage
    const named = (summary: Summary, name: string): Summary => ({
      ...summary,
      byModel: { ...summary.byModel, [name]: usage },
    })
    for (const name of ["constructor", "toString", "hasOwnProperty"]) {
      const left = named(a, name)
      const right = { ...b, byModel: { ...b.byModel, [name]: usage } }
      const merged = Effect.runSync(merge(left, right))
      expect(Object.hasOwn(merged.byModel, name)).toBe(true)
      expect(merged.byModel[name]).toEqual({
        calls: usage.calls * 2,
        uncachedInput: usage.uncachedInput * 2,
        cacheRead: usage.cacheRead * 2,
        cacheWrite: usage.cacheWrite * 2,
        cacheWrite1h: usage.cacheWrite1h * 2,
        output: usage.output * 2,
        costMicros: usage.costMicros * 2,
        pricedCalls: usage.pricedCalls * 2,
        partialCalls: usage.partialCalls * 2,
        unpricedCalls: usage.unpricedCalls * 2,
      })
      // Only on the right side, the sum is that side's own value.
      const alone = Effect.runSync(merge(a, right))
      expect(alone.byModel[name]).toEqual(usage)
    }
  })

  test("summary.json round-trips and refuses an extra key", () => {
    const whole = aggregate([...onA, ...onB], { scope: "all" })
    const text = bytes(whole)
    expect(Effect.runSync(decodeSummary(text))).toEqual(whole)
    const json = JSON.parse(text) as Record<string, unknown>
    const refused = Effect.runSyncExit(decodeSummary(JSON.stringify({ ...json, remote: "x" })))
    expect(Exit.isFailure(refused)).toBe(true)
  })
})
