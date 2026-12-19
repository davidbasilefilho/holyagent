import { describe, expect, test } from "bun:test"
import { mkdir, readdir, readFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import { Effect } from "effect"

import { stageOneArms } from "./arms.ts"
import { KEY_FILE, register, registrationPath } from "./register.ts"
import { evalCommand, type Launch, rowsOf, run } from "./run.ts"
import { decodeEvalOutput, decodeScores } from "./schema.ts"
import { evalFiles, pluginFiles, type Repo, withRepo, withScratch } from "./testing.ts"

const PATH = registrationPath("demo")
const FIXTURE = join(import.meta.dir, "fixtures", "eval-result.json")
const CASES = ["small-fix-commit", "ask-license-choice"]

const setup = async (repo: Repo, scratch: string, extra: { readonly model?: string } = {}) => {
  await repo.write({ ...pluginFiles(), ...evalFiles() })
  await repo.commit("build and cases")
  const done = await Effect.runPromise(
    register({
      repository: repo.dir,
      id: "demo",
      arms: stageOneArms("HEAD"),
      cases: CASES.map((name) => ({ path: `evals/root/${name}` })),
      repeats: 3,
      delta: 10,
      maxCostUsd: 7,
      scratch,
      seed: "test-seed",
      ...extra,
    }),
  )
  await repo.commit("register demo")
  return done
}

/**
 * A runner that stands in for the eval tool: it records each launch and writes the fixture where
 * `--json` says.
 */
const fakeRunner =
  (launches: Array<Launch & { readonly files: ReadonlyArray<string> }>, exit = 0) =>
  (launch: Launch) =>
    Effect.promise(async () => {
      const folder = launch.command[3] ?? ""
      launches.push({
        ...launch,
        files: (await readdir(folder, { recursive: true })).toSorted(),
      })
      const target = launch.command[launch.command.indexOf("--json") + 1] ?? ""
      await mkdir(dirname(target), { recursive: true })
      await Bun.write(target, Bun.file(FIXTURE))
      return exit
    })

describe("the eval tool's output", () => {
  test("the committed fixture decodes although it carries fields the ablation does not read", async () => {
    const output = await Effect.runPromise(
      decodeEvalOutput(FIXTURE, await readFile(FIXTURE, "utf8")),
    )
    expect(output.cases.map((entry) => [entry.name, entry.runs.length])).toEqual([
      ["small-fix-commit", 3],
      ["ask-license-choice", 3],
    ])
  })

  test("a result with no cases, or a run with neither a verdict nor a score, is refused", async () => {
    const decode = (text: string) =>
      Effect.runPromise(Effect.flip(decodeEvalOutput("raw.json", text)))
    expect((await decode(JSON.stringify({ results: [] })))._tag).toBe("RecordInvalid")
    expect(
      (await decode(JSON.stringify({ cases: [{ name: "a", runs: [{ turns: 3 }] }] })))._tag,
    ).toBe("RecordInvalid")
  })

  test("a run passes on its verdict, or on a full score when there is none, and cost and turns are kept when given", async () => {
    const output = await Effect.runPromise(
      decodeEvalOutput(FIXTURE, await readFile(FIXTURE, "utf8")),
    )
    const rows = await Effect.runPromise(rowsOf("A", output, CASES))
    const pick = (name: string) => rows.filter((row) => row.case === name)
    expect(pick("small-fix-commit").map((row) => row.passed)).toEqual([true, false, true])
    expect(pick("ask-license-choice").map((row) => row.passed)).toEqual([true, false, false])
    expect(pick("ask-license-choice").map((row) => row.costUsd)).toEqual([0.3, 0.31, null])
    expect(pick("ask-license-choice").map((row) => row.repeat)).toEqual([1, 2, 3])
  })

  test("a case the registration does not list, or a registered case with no run, is refused", async () => {
    const output = await Effect.runPromise(
      decodeEvalOutput(FIXTURE, await readFile(FIXTURE, "utf8")),
    )
    const flipped = (names: ReadonlyArray<string>) =>
      Effect.runPromise(Effect.flip(rowsOf("A", output, names)))
    expect((await flipped(["small-fix-commit"]))._tag).toBe("RecordInvalid")
    expect((await flipped([...CASES, "third-case"]))._tag).toBe("RecordInvalid")
  })
})

describe("running the arms", () => {
  test("lays each arm out under its label with the registered cases, and keeps only labelled scores", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await setup(repo, scratch)
        const launches: Array<Launch & { readonly files: ReadonlyArray<string> }> = []
        const done = await Effect.runPromise(
          run({
            repository: repo.dir,
            registration: PATH,
            scratch,
            runner: fakeRunner(launches),
            tmpdir: join(scratch, "e"),
          }),
        )
        expect(launches.map((launch) => launch.command[3]?.split("/").at(-1))).toEqual([
          "A",
          "B",
          "C",
        ])
        for (const launch of launches) {
          expect(launch.files).toContain(".claude-plugin/plugin.json")
          expect(launch.files).toContain("evals/lib/fixture.sh")
          expect(launch.files).toContain("evals/root/small-fix-commit/prompt.md")
          expect(launch.env.TMPDIR).toBe(join(scratch, "e"))
        }
        const text = await readFile(done.scoresPath, "utf8")
        const scores = await Effect.runPromise(decodeScores(done.scoresPath, text))
        expect(scores.runs).toHaveLength(18)
        expect([...new Set(scores.runs.map((row) => row.label))]).toEqual(["A", "B", "C"])
        for (const name of ["full", "domain-only", "minimal", "holyagent"])
          expect(text).not.toContain(name)
        // The raw output can name the plugin, so it stays in the scratch folder.
        expect((await readdir(join(scratch, "raw"))).toSorted()).toEqual([
          "A.json",
          "B.json",
          "C.json",
        ])
        expect(done.scoresPath.startsWith(repo.dir)).toBe(true)
      }),
    )
  })

  test("starts each arm with the registered repeats, cost ceiling and models", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        const done = await setup(repo, scratch, { model: "sonnet" })
        const command = evalCommand(
          { ...done.registration, judgeModel: "haiku" },
          "/arm",
          "/raw.json",
        )
        const after = (flag: string) => command[command.indexOf(flag) + 1]
        expect(after("--runs")).toBe("3")
        expect(after("--max-cost-usd")).toBe("7")
        expect(after("--model")).toBe("sonnet")
        expect(after("--judge-model")).toBe("haiku")
        expect(after("--ablation")).toBe("none")
        expect(command.slice(0, 4)).toEqual(["claude", "plugin", "eval", "/arm"])
      }),
    )
  })

  test("keeps nothing when the tool stops, and refuses to rerun a finished ablation", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await setup(repo, scratch)
        const options = {
          repository: repo.dir,
          registration: PATH,
          scratch,
          tmpdir: join(scratch, "e"),
        }
        const stopped = await Effect.runPromise(
          Effect.flip(run({ ...options, runner: fakeRunner([], 2) })),
        )
        expect(stopped._tag).toBe("RunFailed")
        expect(stopped.message).toContain("exit code 2")
        expect(
          await Bun.file(join(repo.dir, "benchmark/ablation/demo/results/scores.json")).exists(),
        ).toBe(false)
        await Effect.runPromise(run({ ...options, runner: fakeRunner([]) }))
        const again = await Effect.runPromise(
          Effect.flip(run({ ...options, runner: fakeRunner([]) })),
        )
        expect(again.message).toContain("never rerun")
      }),
    )
  })

  test("refuses to run when the registration no longer holds", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await setup(repo, scratch)
        await repo.write({ "evals/root/small-fix-commit/prompt.md": "changed\n" })
        const launches: Array<Launch & { readonly files: ReadonlyArray<string> }> = []
        const failed = await Effect.runPromise(
          Effect.flip(
            run({
              repository: repo.dir,
              registration: PATH,
              scratch,
              runner: fakeRunner(launches),
            }),
          ),
        )
        expect(failed._tag).toBe("VerifyFailed")
        expect(launches).toHaveLength(0)
      }),
    )
  })

  test("keeps the key in the scratch folder", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await setup(repo, scratch)
        expect(await Bun.file(join(scratch, KEY_FILE)).exists()).toBe(true)
        expect(await Bun.file(join(repo.dir, KEY_FILE)).exists()).toBe(false)
      }),
    )
  })
})
