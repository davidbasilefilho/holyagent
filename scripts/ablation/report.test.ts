import { describe, expect, test } from "bun:test"
import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { makeKey, seal } from "./blind.ts"
import { DEFAULT_METRICS } from "./register.ts"
import { renderReport, report } from "./report.ts"
import {
  encodeRegistration,
  encodeScores,
  type Registration,
  type ScoreRow,
  type Scores,
} from "./schema.ts"
import { withScratch } from "./testing.ts"

const HASH = "a".repeat(64)
const COMMIT = "b".repeat(40)
const arm = (
  name: string,
  filter: "full" | "domain-only" | "minimal",
  words: number,
  without?: string,
) => ({
  name,
  ref: "main",
  commit: COMMIT,
  filter,
  hash: HASH,
  words,
  ...(without === undefined ? {} : { without }),
})

const registration: Registration = {
  schemaVersion: 1,
  id: "demo",
  arms: [
    arm("full", "full", 1000),
    arm("domain-only", "domain-only", 400),
    arm("minimal", "minimal", 0),
    arm("no-r1", "full", 990, "R-001"),
    arm("no-r2", "full", 990, "R-002"),
    arm("no-r3", "full", 990, "R-003"),
  ],
  baseline: "full",
  cases: [
    { path: "evals/root/alpha", hash: HASH, cites: ["R-001", "R-002"] },
    { path: "evals/root/beta", hash: HASH, cites: ["R-002"] },
  ],
  support: { path: "evals/lib", hash: HASH },
  model: null,
  judgeModel: null,
  repeats: 3,
  maxCostUsd: 5,
  metrics: DEFAULT_METRICS,
  delta: 10,
  pruneUnit: "requirement-id",
  tie: "keep",
  keyHash: HASH,
}

const key = makeKey(
  registration.arms.map((entry) => entry.name),
  "report-seed",
)
const labelOf = (name: string) => key.labels.find((entry) => entry.arm === name)?.label ?? ""

/** Three runs of each case of an arm: `passes` of them pass. */
const rowsOf = (
  name: string,
  passes: { readonly alpha: number; readonly beta: number },
): ScoreRow[] =>
  (["alpha", "beta"] as const).flatMap((id) =>
    [1, 2, 3].map((repeat) => ({
      label: labelOf(name),
      case: id,
      repeat,
      passed: repeat <= passes[id],
      score: repeat <= passes[id] ? 1 : 0,
      costUsd: 0.5,
      turns: 10,
    })),
  )

const scores: Scores = {
  schemaVersion: 1,
  runs: [
    ...rowsOf("full", { alpha: 3, beta: 3 }),
    ...rowsOf("domain-only", { alpha: 3, beta: 3 }),
    ...rowsOf("minimal", { alpha: 1, beta: 0 }),
    ...rowsOf("no-r1", { alpha: 3, beta: 3 }),
    ...rowsOf("no-r2", { alpha: 3, beta: 2 }),
    ...rowsOf("no-r3", { alpha: 0, beta: 0 }),
  ],
}

const lineOf = (text: string, start: string) =>
  text.split("\n").find((line) => line.startsWith(start)) ?? ""

describe("the report", () => {
  test("stays blind without the key: labels only, and no arm name or word count", () => {
    const text = renderReport({ registration, scores })
    for (const name of registration.arms.map((entry) => entry.name))
      expect(text).not.toContain(name)
    expect(text).not.toContain("## Words")
    expect(text).toContain("| A |")
    expect(text).toContain("sealed")
  })

  test("names the arms once the key is open and reads the first stage's tiers", () => {
    const text = renderReport({ registration, scores, key })
    expect(text).toContain(`| minimal (${labelOf("minimal")}) |`)
    expect(lineOf(text, "| root (full against domain-only)")).toContain("| 0.0 | candidate |")
    expect(lineOf(text, "| domain (domain-only against minimal)")).toContain("| keep |")
  })

  test("gives the prune verdict of each leave-one-out arm by the registered rule", () => {
    const text = renderReport({ registration, scores, key })
    expect(lineOf(text, "| R-001 |")).toBe("| R-001 | 0.0 | 10 | prune | harmless |")
    // R-002 is cited by two cases; the one that lost a third of its runs decides.
    expect(lineOf(text, "| R-002 |")).toBe("| R-002 | 33.3 | 10 | keep | dropped |")
    expect(lineOf(text, "| R-003 |")).toBe("| R-003 | not recorded | 10 | keep | uncited |")
  })

  test("lists the registered metrics and says they are not measured from the runs", () => {
    const text = renderReport({ registration, scores })
    expect(text).toContain("- speed: lead-time,")
    expect(text).toContain("- quality companion: fix-follow-up-rate,")
    expect(text).toContain("- window: from 2026-12-19T17:52Z, read at 30 or more pull requests")
  })

  test("is the same bytes on every rerun, from the same files", async () => {
    expect(renderReport({ registration, scores, key })).toBe(
      renderReport({ registration, scores, key }),
    )
    await withScratch(async (repository) => {
      const folder = join(repository, "benchmark", "ablation", "demo")
      await mkdir(join(folder, "results"), { recursive: true })
      const sealed = await Effect.runPromise(seal(key))
      const registered = { ...registration, keyHash: sealed.hash }
      await Bun.write(
        join(folder, "registration.json"),
        await Effect.runPromise(encodeRegistration("r", registered)),
      )
      await Bun.write(
        join(folder, "results", "scores.json"),
        await Effect.runPromise(encodeScores("s", scores)),
      )
      await Bun.write(join(repository, "key.json"), sealed.text)
      const path = "benchmark/ablation/demo/registration.json"
      const keyPath = join(repository, "key.json")
      const first = await Effect.runPromise(report({ repository, registration: path, keyPath }))
      const bytes = await readFile(first.path, "utf8")
      const second = await Effect.runPromise(report({ repository, registration: path, keyPath }))
      expect(second.path).toBe(first.path)
      expect(await readFile(second.path, "utf8")).toBe(bytes)
      expect(bytes).toBe(renderReport({ registration: registered, scores, key }))
      // Without the key the same files give the blind report.
      const blind = await Effect.runPromise(report({ repository, registration: path }))
      expect(await readFile(blind.path, "utf8")).toBe(
        renderReport({ registration: registered, scores }),
      )
    })
  })

  test("needs the scores before it opens the key, and refuses a key that is not the registered one", async () => {
    await withScratch(async (repository) => {
      const folder = join(repository, "benchmark", "ablation", "demo")
      const sealed = await Effect.runPromise(seal(key))
      const path = "benchmark/ablation/demo/registration.json"
      await Bun.write(
        join(folder, "registration.json"),
        await Effect.runPromise(encodeRegistration("r", { ...registration, keyHash: sealed.hash })),
      )
      await Bun.write(join(repository, "key.json"), sealed.text)
      const keyPath = join(repository, "key.json")
      const early = await Effect.runPromise(
        Effect.flip(report({ repository, registration: path, keyPath })),
      )
      expect(early._tag).toBe("AblationUsage")
      await Bun.write(
        join(folder, "results", "scores.json"),
        await Effect.runPromise(encodeScores("s", scores)),
      )
      const other = await Effect.runPromise(seal(makeKey(["x", "y"], "other")))
      await Bun.write(keyPath, other.text)
      const wrong = await Effect.runPromise(
        Effect.flip(report({ repository, registration: path, keyPath })),
      )
      expect(wrong._tag).toBe("KeyRefused")
    })
  })
})
