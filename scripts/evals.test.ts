import { afterAll, describe, expect, test } from "bun:test"
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { REQUIREMENT_COVERAGE } from "../packages/runtime/src/instructions/coverage.ts"
import { caseFolders, caseProblems, decodeCaseSource } from "./evals.ts"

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

  test("history holds cases to run", () => expect(history.length).toBeGreaterThanOrEqual(3))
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

  test("with a grader that names no type is refused", async () =>
    expect(
      await broken(async (folder) => {
        await rm(join(folder, "graders"), { recursive: true })
        await Bun.write(join(folder, "graders", "empty.md"), "---\npattern: x\n---\n")
      }),
    ).toContain("graders/empty.md"))

  test("with an empty prompt is refused", async () =>
    expect(
      await broken((folder) => writeFile(join(folder, "prompt.md"), "---\ntags: [history]\n---\n")),
    ).toContain("prompt.md has no prompt"))

  test("whose setup does not source the fixture is refused", async () =>
    expect(
      await broken((folder) =>
        writeFile(
          join(folder, "setup.sh"),
          "#!/usr/bin/env bash\nexport FIXTURE_ROOT_AGENT=none\n",
        ),
      ),
    ).toContain("setup.sh does not source lib/fixture.sh"))

  test("with a source.json that has an unknown field is refused", async () =>
    expect(await broken((folder) => source(folder, (value) => (value.extra = "x")))).toContain(
      "source.json",
    ))

  test("with a source.json that is not JSON is refused", async () =>
    expect(
      await broken((folder) => writeFile(join(folder, "source.json"), "{ not json")),
    ).toContain("source.json"))

  test("with a requirement id the coverage table lacks is refused", async () =>
    expect(
      await broken((folder) => source(folder, (value) => (value.requirement = "R-NO-SUCH-RULE"))),
    ).toContain("R-NO-SUCH-RULE, which coverage.ts does not know"))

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

  test("that loads a plugin in its prompt is refused", async () =>
    expect(
      await broken((folder) =>
        writeFile(join(folder, "prompt.md"), '---\nplugins: ["../plugin"]\n---\n\nFix the typo.\n'),
      ),
    ).toContain("prompt.md names a plugin"))

  test("that keeps the root agent in its settings is refused", async () =>
    expect(
      await broken((folder) =>
        writeFile(
          join(folder, "setup.sh"),
          '#!/usr/bin/env bash\nsource "$(dirname "${BASH_SOURCE[0]}")/../../lib/fixture.sh"\nfixture main\n',
        ),
      ),
    ).toContain("FIXTURE_ROOT_AGENT=none"))
})

describe("source.json", () => {
  const good = {
    pr: 305,
    kind: "missed-bug",
    failure: "The root changed a setting without asking.",
    requirement: "R-SETTINGS-APPROVAL",
    observed: "It patched the repository.",
    proof: null,
  }
  const decode = (value: unknown) => Effect.runPromise(decodeCaseSource(JSON.stringify(value)))

  test("a recorded proof that the pass rate rose is accepted", async () => {
    const proof = {
      before: { ref: "minimal", passed: 0, runs: 3 },
      after: { ref: "full", passed: 3, runs: 3 },
    }
    expect((await decode({ ...good, proof })).proof).toEqual(proof)
  })

  test("a kind outside revert, missed-bug and review-finding is refused", async () =>
    expect(decode({ ...good, kind: "hunch" })).rejects.toThrow())

  test("a null proof is accepted, so a case can wait for its run", async () =>
    expect((await decode(good)).proof).toBeNull())
})
