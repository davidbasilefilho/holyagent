import { afterAll, describe, expect, test } from "bun:test"
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { REQUIREMENT_COVERAGE } from "../packages/runtime/src/instructions/coverage.ts"
import { caseFolders, caseProblems } from "./evals.ts"

const EVALS = join(import.meta.dir, "..", "evals")
const requirements = new Set(Object.keys(REQUIREMENT_COVERAGE["claude-5.5"]))

const problemsOf = (folder: string, history: boolean) =>
  Effect.runPromise(caseProblems(folder, { history, requirements }))

const root = await Effect.runPromise(caseFolders(join(EVALS, "root")))
const history = await Effect.runPromise(caseFolders(join(EVALS, "history")))

describe("the eval cases in the repository", () => {
  for (const slug of root)
    test(`root case ${slug} has the shape of a case`, async () =>
      expect(await problemsOf(join(EVALS, "root", slug), false)).toEqual([]))

  for (const slug of history)
    test(`history case ${slug} has the shape of a mined case`, async () =>
      expect(await problemsOf(join(EVALS, "history", slug), true)).toEqual([]))

  test("a case name is used once across root and history", () => {
    const names = [...root, ...history]
    expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([])
  })
})

describe("a case with a defect", () => {
  const work: string[] = []
  afterAll(() => Promise.all(work.map((folder) => rm(folder, { recursive: true, force: true }))))

  /** A copy of a good history case, changed by `change`, and the problems the check finds in it. */
  const broken = async (change: (folder: string) => Promise<void>) => {
    const parent = await mkdtemp(join(tmpdir(), "evals-shape-"))
    work.push(parent)
    const slug = history[0] ?? "missing-history-case"
    const folder = join(parent, slug)
    await cp(join(EVALS, "history", slug), folder, { recursive: true })
    await change(folder)
    return (await problemsOf(folder, true)).join("\n")
  }

  const source = async (folder: string, change: (value: Record<string, unknown>) => void) => {
    const path = join(folder, "source.json")
    const value = JSON.parse(await Bun.file(path).text()) as Record<string, unknown>
    change(value)
    await writeFile(path, JSON.stringify(value))
  }

  test("without a grader is refused", async () =>
    expect(await broken((folder) => rm(join(folder, "graders"), { recursive: true }))).toContain(
      "graders/ holds no grader",
    ))

  test("with a proof that does not raise the pass rate is refused", async () =>
    expect(
      await broken((folder) =>
        source(folder, (value) => {
          value.proof = {
            before: { ref: "minimal", passed: 2, runs: 3 },
            after: { ref: "full", passed: 2, runs: 3 },
          }
        }),
      ),
    ).toContain("source.json"))

  test("with a home path in its prompt is refused", async () =>
    expect(
      await broken((folder) =>
        writeFile(
          join(folder, "prompt.md"),
          "---\ntags: [history]\n---\n\nRead /home/dana/project/notes.md first.\n",
        ),
      ),
    ).toContain("prompt.md names a home or temporary path"))
})
