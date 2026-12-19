import { describe, expect, test } from "bun:test"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { sha256 } from "../benchmark/assets.ts"
import { stageOneArms } from "./arms.ts"
import { DEFAULT_METRICS, KEY_FILE, register, registrationPath, verify } from "./register.ts"
import { decodeRegistration } from "./schema.ts"
import { evalFiles, pluginFiles, type Repo, withRepo, withScratch } from "./testing.ts"

const DIST = "packages/integrations/claude/dist"
const PATH = registrationPath("demo")
const RESULTS = "benchmark/ablation/demo/results/scores.json"

/**
 * A repository with a plugin build and two cases, committed, and the registration of three arms
 * written but not committed.
 */
const registered = async (repo: Repo, scratch: string) => {
  await repo.write({ ...pluginFiles(), ...evalFiles() }, [`${DIST}/holyagent/scripts/holyagent`])
  await repo.commit("build and cases")
  return Effect.runPromise(
    register({
      repository: repo.dir,
      id: "demo",
      arms: stageOneArms("HEAD"),
      cases: [
        { path: "evals/root/small-fix-commit", cites: ["R-001", "R-002"] },
        { path: "evals/root/ask-license-choice" },
      ],
      repeats: 3,
      delta: 10,
      maxCostUsd: 5,
      scratch,
      seed: "test-seed",
    }),
  )
}

const check = (repo: Repo, scratch: string, extra: { readonly key?: boolean } = {}) =>
  Effect.runPromise(
    verify({
      repository: repo.dir,
      registration: PATH,
      armsDirectory: join(scratch, "arms"),
      ...(extra.key === false ? {} : { keyPath: join(scratch, KEY_FILE) }),
    }),
  )

const problemsOf = async (run: Promise<unknown>) => {
  const error = await run.then(
    () => undefined,
    (cause: unknown) =>
      cause as { readonly _tag?: string; readonly problems?: ReadonlyArray<string> },
  )
  expect(error?._tag).toBe("VerifyFailed")
  return (error?.problems ?? []).join("\n")
}

describe("a registration", () => {
  test("records the arm and case hashes, the metrics, the margin, the repeats and the prune unit", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        const done = await registered(repo, scratch)
        const text = await readFile(join(repo.dir, PATH), "utf8")
        const registration = await Effect.runPromise(decodeRegistration(PATH, text))
        expect(registration.arms.map((arm) => [arm.name, arm.filter, arm.hash])).toEqual(
          done.arms.map((arm) => [arm.name, arm.filter, arm.hash]),
        )
        expect(new Set(registration.arms.map((arm) => arm.hash)).size).toBe(3)
        expect(registration.arms.every((arm) => /^[0-9a-f]{40}$/.test(arm.commit))).toBe(true)
        expect(registration.arms.find((arm) => arm.name === "minimal")?.words).toBe(0)
        expect(registration.cases.map((entry) => [entry.path, entry.cites])).toEqual([
          ["evals/root/small-fix-commit", ["R-001", "R-002"]],
          ["evals/root/ask-license-choice", []],
        ])
        expect(new Set(registration.cases.map((entry) => entry.hash)).size).toBe(2)
        expect(registration).toMatchObject({
          baseline: "full",
          repeats: 3,
          delta: 10,
          pruneUnit: "requirement-id",
          tie: "keep",
          maxCostUsd: 5,
          model: null,
          judgeModel: null,
          metrics: DEFAULT_METRICS,
        })
        expect(registration.metrics).toMatchObject({
          speed: { id: "lead-time" },
          quality: { id: "revert-rate" },
          qualityCompanion: { id: "fix-follow-up-rate" },
          window: { cut: "2026-12-19T17:52Z", minimumPrs: 30 },
        })
        expect(registration.metrics.companions.map((metric) => metric.id)).toEqual([
          "prs-per-intent",
          "reviews-per-intent",
          "merge-commits-per-pr",
        ])
      }),
    )
  })

  test("holds the key's hash and neither the key nor a label, and the key stays outside the repository", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        const text = await readFile(join(repo.dir, PATH), "utf8")
        const key = await readFile(join(scratch, KEY_FILE), "utf8")
        expect(JSON.parse(text).keyHash).toBe(sha256(key))
        expect(text).not.toContain("test-seed")
        expect(text).not.toContain('"label"')
      }),
    )
  })

  test("is never rewritten", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        const again = await Effect.runPromise(
          Effect.flip(
            register({
              repository: repo.dir,
              id: "demo",
              arms: stageOneArms("HEAD"),
              cases: [{ path: "evals/root/small-fix-commit" }],
              repeats: 3,
              delta: 10,
              maxCostUsd: 5,
              scratch: join(scratch, "again"),
            }),
          ),
        )
        expect(again._tag).toBe("AblationUsage")
      }),
    )
  })

  test("refuses a case outside the evals folder, which the eval tool would not find", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await repo.write({ ...pluginFiles(), ...evalFiles(), "other/case/prompt.md": "x\n" })
        await repo.commit("build and cases")
        const refused = await Effect.runPromise(
          Effect.flip(
            register({
              repository: repo.dir,
              id: "demo",
              arms: stageOneArms("HEAD"),
              cases: [{ path: "other/case" }],
              repeats: 3,
              delta: 10,
              maxCostUsd: 5,
              scratch,
            }),
          ),
        )
        expect(refused._tag).toBe("AblationUsage")
      }),
    )
  })

  test("refuses a field it does not know and a baseline that is no arm", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        const text = await readFile(join(repo.dir, PATH), "utf8")
        const decode = (value: unknown) =>
          Effect.runPromise(Effect.flip(decodeRegistration(PATH, JSON.stringify(value))))
        expect((await decode({ ...JSON.parse(text), extra: 1 }))._tag).toBe("RecordInvalid")
        expect((await decode({ ...JSON.parse(text), baseline: "none" }))._tag).toBe("RecordInvalid")
      }),
    )
  })
})

describe("verifying a registration", () => {
  test("holds for a committed registration whose cases, arms and key are as registered", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        await repo.commit("register demo")
        expect(await check(repo, scratch)).toEqual({ id: "demo", arms: 3, cases: 2 })
      }),
    )
  })

  test("fails when the registration is not committed", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        expect(await problemsOf(check(repo, scratch))).toContain("not committed")
      }),
    )
  })

  test("fails when a case changed after it was registered", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        await repo.commit("register demo")
        await repo.write({ "evals/root/small-fix-commit/prompt.md": "Fix it differently.\n" })
        expect(await problemsOf(check(repo, scratch))).toContain(
          "case evals/root/small-fix-commit changed",
        )
      }),
    )
  })

  test("fails when the shared fixtures changed", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        await repo.commit("register demo")
        await repo.write({ "evals/lib/fixture.sh": "fixture() { echo changed; }\n" })
        expect(await problemsOf(check(repo, scratch))).toContain(
          "shared fixtures evals/lib changed",
        )
      }),
    )
  })

  test("fails when an arm folder about to run differs from the registered arm", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        await repo.commit("register demo")
        await writeFile(join(scratch, "arms", "full", "agents", "holyagent.md"), "edited\n")
        expect(await problemsOf(check(repo, scratch))).toContain("arm folder full differs")
      }),
    )
  })

  test("fails when an arm rebuilt from its registered commit hashes differently", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        const registration = JSON.parse(await readFile(join(repo.dir, PATH), "utf8"))
        registration.arms[0].hash = "0".repeat(64)
        await writeFile(join(repo.dir, PATH), `${JSON.stringify(registration, null, 2)}\n`)
        await repo.commit("register demo")
        expect(await problemsOf(check(repo, scratch))).toContain("arm full rebuilt from")
      }),
    )
  })

  test("fails when the key is not the registered one", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        await repo.commit("register demo")
        await writeFile(join(scratch, KEY_FILE), "{}\n")
        expect(await problemsOf(check(repo, scratch))).toContain("arm key does not hash")
      }),
    )
  })

  test("fails when the registration changed after the commit that added it", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        await repo.commit("register demo")
        const registration = JSON.parse(await readFile(join(repo.dir, PATH), "utf8"))
        registration.delta = 25
        await writeFile(join(repo.dir, PATH), `${JSON.stringify(registration, null, 2)}\n`)
        expect(await problemsOf(check(repo, scratch))).toContain("changed after commit")
      }),
    )
  })

  test("holds while the results are not committed, and when they are committed after the registration", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        await repo.commit("register demo")
        await repo.write({ [RESULTS]: "{}\n" })
        expect((await check(repo, scratch)).id).toBe("demo")
        await repo.commit("results")
        expect((await check(repo, scratch)).id).toBe("demo")
      }),
    )
  })

  test("fails when the registration commit is not an ancestor of the results commit", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await repo.write({ [RESULTS]: "{}\n" })
        await repo.commit("results first")
        await registered(repo, scratch)
        await repo.commit("register demo afterwards")
        expect(await problemsOf(check(repo, scratch))).toContain(
          "is not an ancestor of the results commit",
        )
      }),
    )
  })

  test("fails when the registration and the results are in one commit", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await registered(repo, scratch)
        await repo.write({ [RESULTS]: "{}\n" })
        await repo.commit("both at once")
        expect(await problemsOf(check(repo, scratch))).toContain("same commit")
      }),
    )
  })
})
