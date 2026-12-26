import { afterEach, describe, expect, test } from "bun:test"
import { mkdtempSync as createTemp, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
  type Artifact,
  artifactName,
  decideReuse,
  type Jobs,
  LookupError,
  main,
  makeValidationRuns,
  mergeArtifactName,
  readMerge,
  readTree,
  recordStep,
  REQUIRED_JOBS,
  type Run,
  reuseStep,
  type ValidationRuns,
  VALIDATION_WORKFLOW,
} from "./validated-tree.ts"

// Refuse fixtures under an existing repository, even when the system temp directory is overridden.
const mkdtempSync = (prefix: string) => {
  const dir = createTemp(prefix)
  const probe = Bun.spawnSync(["git", "-C", dir, "rev-parse", "--show-toplevel"], {
    stdout: "pipe",
    stderr: "pipe",
  })
  if (probe.exitCode !== 128) {
    rmSync(dir, { recursive: true, force: true })
    throw new Error("Fixture temp directory is inside a Git repository or Git is unavailable")
  }
  return dir
}

const dirs: string[] = []
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), "validated-tree-"))
  dirs.push(dir)
  return dir
}
const servers: Array<{ stop: () => void }> = []
afterEach(() => {
  for (const server of servers.splice(0)) server.stop()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const REPOSITORY = 7
const OTHER = 8
const TREE = "a".repeat(40)

const artifact = (id: number, extra: Partial<Artifact> = {}): Artifact => ({
  name: artifactName(TREE),
  expired: false,
  workflow_run: { id },
  ...extra,
})
const run = (id: number, extra: Record<string, unknown> = {}): Run => ({
  id,
  path: VALIDATION_WORKFLOW,
  event: "pull_request",
  status: "completed",
  conclusion: "success",
  repository: { id: REPOSITORY },
  head_repository: { id: REPOSITORY },
  ...extra,
})
const job = (name: string, conclusion: string | null = "success", status = "completed") => ({
  name,
  status,
  conclusion,
})
const greenJobs = (): Jobs["jobs"] => [
  ...REQUIRED_JOBS.map((name) => job(name)),
  // Jobs the rule does not require, in any state.
  job("preview-evidence repo=7 pr=1", "success"),
  job("version", "skipped"),
]
const jobs = (list: Jobs["jobs"] = greenJobs()): Jobs => ({ total_count: list.length, jobs: list })

interface World {
  artifacts?: ReadonlyArray<Artifact> | "error"
  runs?: Record<number, Run | "error">
  jobs?: Record<number, Jobs | "error">
}

/** A GitHub that answers from `world` and records what was asked. */
const github = (world: World) => {
  const asked: string[] = []
  const failure = (what: string) => new LookupError({ detail: `${what} failed` })
  const api: ValidationRuns = {
    artifacts: (name) => {
      asked.push(`artifacts ${name}`)
      return world.artifacts === undefined
        ? Effect.succeed([])
        : world.artifacts === "error"
          ? Effect.fail(failure("artifacts"))
          : Effect.succeed(world.artifacts)
    },
    run: (id) => {
      asked.push(`run ${id}`)
      const found = world.runs?.[id]
      return found === undefined || found === "error"
        ? Effect.fail(failure(`run ${id}`))
        : Effect.succeed(found)
    },
    jobs: (id) => {
      asked.push(`jobs ${id}`)
      const found = world.jobs?.[id]
      return found === undefined || found === "error"
        ? Effect.fail(failure(`jobs ${id}`))
        : Effect.succeed(found)
    },
  }
  return { api, asked }
}

const decide = (world: World, tree = TREE) => {
  const { api, asked } = github(world)
  return { decision: Effect.runSync(decideReuse(api, REPOSITORY, tree)), asked }
}

/** A world with one artifact whose run passed in every way. */
const passing = (over: World = {}): World => ({
  artifacts: [artifact(11)],
  runs: { 11: run(11) },
  jobs: { 11: jobs() },
  ...over,
})

describe("decideReuse", () => {
  test("reuses the tree of a completed same-repository pull request run with every required job green", () => {
    const { decision, asked } = decide(passing())
    expect(decision).toEqual({ reuse: true, reason: `run 11 validated tree ${TREE}`, run: 11 })
    expect(asked).toEqual([`artifacts ${artifactName(TREE)}`, "run 11", "jobs 11"])
  })

  test("falls back when no run recorded the tree", () => {
    const { decision, asked } = decide({ artifacts: [] })
    expect(decision.reuse).toBe(false)
    expect(decision.reason).toContain("no run recorded tree")
    expect(asked).toEqual([`artifacts ${artifactName(TREE)}`])
  })

  test.each([
    ["an expired artifact", artifact(11, { expired: true })],
    ["an artifact of another name", artifact(11, { name: artifactName("b".repeat(40)) })],
    ["an artifact without a run", artifact(11, { workflow_run: null })],
  ])("falls back on %s, without asking about its run", (_, entry) => {
    const { decision, asked } = decide(passing({ artifacts: [entry] }))
    expect(decision.reuse).toBe(false)
    expect(asked).toEqual([`artifacts ${artifactName(TREE)}`])
  })

  test.each(["cancelled", "failure", "timed_out", "skipped", null])(
    "falls back on a run that concluded %s",
    (conclusion) => {
      const { decision } = decide(passing({ runs: { 11: run(11, { conclusion }) } }))
      expect(decision.reuse).toBe(false)
      expect(decision.reason).toContain(`run 11 concluded ${conclusion ?? "unknown"}`)
    },
  )

  test("falls back on a run that has not completed", () => {
    const { decision } = decide(
      passing({ runs: { 11: run(11, { status: "in_progress", conclusion: null }) } }),
    )
    expect(decision.reuse).toBe(false)
    expect(decision.reason).toContain("has not completed")
  })

  test.each([
    ["a fork", { head_repository: { id: OTHER } }],
    ["a deleted fork", { head_repository: null }],
    ["a run without a head repository", { head_repository: undefined }],
  ])("falls back on %s", (_, over) => {
    const { decision, asked } = decide(passing({ runs: { 11: run(11, over) } }))
    expect(decision.reuse).toBe(false)
    expect(decision.reason).toContain("fork or a deleted repository")
    expect(asked).not.toContain("jobs 11")
  })

  test("falls back on a run of another repository", () => {
    const { decision } = decide(passing({ runs: { 11: run(11, { repository: { id: OTHER } }) } }))
    expect(decision.reuse).toBe(false)
    expect(decision.reason).toContain("another repository")
  })

  test.each([
    ["another workflow file", ".github/workflows/lookalike.yml"],
    ["a workflow with a longer name", ".github/workflows/validation.yml.bak"],
    ["the workflow in another folder", "workflows/validation.yml"],
    ["a workflow with a ref suffix", ".github/workflows/validation.yml@refs/heads/other"],
    ["a different case", ".github/workflows/Validation.yml"],
    ["an empty path", ""],
    ["no path", null],
    ["a missing path", undefined],
  ])("falls back on a run of %s, without asking about its jobs", (_, path) => {
    const { decision, asked } = decide(passing({ runs: { 11: run(11, { path }) } }))
    expect(decision.reuse).toBe(false)
    expect(decision.reason).toContain("not .github/workflows/validation.yml")
    expect(asked).not.toContain("jobs 11")
  })

  test("falls back when GitHub answers for a different run", () => {
    const { decision } = decide(passing({ runs: { 11: run(12) } }))
    expect(decision.reuse).toBe(false)
    expect(decision.reason).toContain("instead of run 11")
  })

  test.each(["push", "workflow_dispatch", "pull_request_target", "schedule", "workflow_call"])(
    "falls back on a run for a %s event",
    (event) => {
      const { decision } = decide(passing({ runs: { 11: run(11, { event }) } }))
      expect(decision.reuse).toBe(false)
      expect(decision.reason).toContain(`ran for a ${event} event`)
    },
  )

  test.each(REQUIRED_JOBS)("falls back when the run has no %s job", (name) => {
    const { decision } = decide(
      passing({ jobs: { 11: jobs(greenJobs().filter((entry) => entry.name !== name)) } }),
    )
    expect(decision.reuse).toBe(false)
    expect(decision.reason).toContain(`has no ${name} job`)
  })

  test.each(REQUIRED_JOBS)("falls back when %s did not succeed", (name) => {
    for (const [conclusion, status] of [
      ["failure", "completed"],
      ["cancelled", "completed"],
      ["skipped", "completed"],
      [null, "in_progress"],
    ] as const) {
      const list = greenJobs().map((entry) =>
        entry.name === name ? job(name, conclusion, status) : entry,
      )
      const { decision } = decide(passing({ jobs: { 11: jobs(list) } }))
      expect(decision.reuse, `${name} ${conclusion}`).toBe(false)
      expect(decision.reason).toContain(`job ${name} concluded ${conclusion ?? status}`)
    }
  })

  test("falls back when GitHub lists only some of the jobs", () => {
    const { decision } = decide(passing({ jobs: { 11: { ...jobs(), total_count: 200 } } }))
    expect(decision.reuse).toBe(false)
    expect(decision.reason).toContain("of 200 jobs")
  })

  test.each([
    ["the artifacts", { artifacts: "error" } as World],
    ["the run", passing({ runs: { 11: "error" } })],
    ["the jobs", passing({ jobs: { 11: "error" } })],
  ])("falls back, without failing, when GitHub cannot answer for %s", (_, world) => {
    const { decision } = decide(world)
    expect(decision.reuse).toBe(false)
    expect(decision.reason).toContain("the lookup failed")
  })

  test("falls back, without asking GitHub, on something that is not a tree id", () => {
    for (const tree of ["", "HEAD", "A".repeat(40), "a".repeat(39), `${TREE}\n`]) {
      const { decision, asked } = decide(passing(), tree)
      expect(decision.reuse, tree).toBe(false)
      expect(decision.reason).toContain("is not a tree id")
      expect(asked).toEqual([])
    }
  })

  test("reuses a later run when the newer ones cannot vouch for the tree", () => {
    const { decision, asked } = decide({
      artifacts: [artifact(13), artifact(12), artifact(11)],
      runs: {
        13: run(13, { conclusion: "cancelled" }),
        12: run(12, { head_repository: { id: OTHER } }),
        11: run(11),
      },
      jobs: { 11: jobs() },
    })
    expect(decision).toMatchObject({ reuse: true, run: 11 })
    expect(asked).toEqual([
      `artifacts ${artifactName(TREE)}`,
      "run 13",
      "run 12",
      "run 11",
      "jobs 11",
    ])
  })
})

describe("decideReuse for an edit of a pull request's text", () => {
  const merge = { base: "b".repeat(40), head: "c".repeat(40) }
  const tested = passing({ artifacts: [artifact(11, { name: mergeArtifactName(merge) })] })

  test("reuses a run of the same merge, which nothing but an edit asks for", () => {
    const { api, asked } = github(tested)
    expect(Effect.runSync(decideReuse(api, REPOSITORY, TREE, merge)).run).toBe(11)
    expect(asked.slice(0, 2)).toEqual([
      `artifacts ${artifactName(TREE)}`,
      `artifacts ${mergeArtifactName(merge)}`,
    ])
    expect(decide(tested).decision.reuse).toBe(false)
  })

  test("validates in full when that run failed, or tested another base", () => {
    const failed = { ...tested, runs: { 11: run(11, { conclusion: "failure" }) } }
    expect(Effect.runSync(decideReuse(github(failed).api, REPOSITORY, TREE, merge)).reuse).toBe(
      false,
    )
    const moved = { ...merge, base: "d".repeat(40) }
    expect(Effect.runSync(decideReuse(github(tested).api, REPOSITORY, TREE, moved)).reuse).toBe(
      false,
    )
  })
})

describe("the GitHub client", () => {
  interface Seen {
    readonly path: string
    readonly authorization: string | null
  }
  const stub = (answer: (seen: Seen) => { status: number; body: unknown } | undefined) => {
    const seen: Seen[] = []
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        const url = new URL(request.url)
        const entry = {
          path: `${url.pathname}${url.search}`,
          authorization: request.headers.get("authorization"),
        }
        seen.push(entry)
        const reply = answer(entry) ?? { status: 404, body: { message: "Not Found" } }
        return Response.json(reply.body, { status: reply.status })
      },
    })
    servers.push(server)
    const api = makeValidationRuns({
      repository: "o/r",
      token: "secret-token",
      baseUrl: `http://127.0.0.1:${server.port}`,
    })
    return { api, seen }
  }

  test("reads the artifacts, the run and the latest jobs with the token only in the header", async () => {
    const { api, seen } = stub(({ path }) => {
      if (path.startsWith("/repos/o/r/actions/artifacts"))
        return { status: 200, body: { total_count: 1, artifacts: [artifact(11)] } }
      if (path === "/repos/o/r/actions/runs/11") return { status: 200, body: run(11) }
      if (path.startsWith("/repos/o/r/actions/runs/11/jobs")) return { status: 200, body: jobs() }
      return undefined
    })
    const name = artifactName(TREE)
    expect(await Effect.runPromise(api.artifacts(name))).toEqual([artifact(11)])
    expect((await Effect.runPromise(api.run(11))).id).toBe(11)
    expect((await Effect.runPromise(api.jobs(11))).jobs).toHaveLength(greenJobs().length)
    expect(seen.map(({ path }) => path)).toEqual([
      `/repos/o/r/actions/artifacts?name=${name}&per_page=100`,
      "/repos/o/r/actions/runs/11",
      "/repos/o/r/actions/runs/11/jobs?filter=latest&per_page=100",
    ])
    expect(new Set(seen.map(({ authorization }) => authorization))).toEqual(
      new Set(["Bearer secret-token"]),
    )
    expect(seen.map(({ path }) => path).join("")).not.toContain("secret-token")
  })

  test("a failed request is an error that names the request", async () => {
    const { api } = stub(() => ({ status: 403, body: { message: "Resource not accessible" } }))
    const error = await Effect.runPromise(Effect.flip(api.run(5)))
    expect(error.message).toBe("GET /actions/runs/5 failed with HTTP 403")
  })

  test("reads the workflow path of a run and refuses a path that is not text", async () => {
    const { api } = stub(({ path }) =>
      path.endsWith("/runs/5")
        ? { status: 200, body: run(5) }
        : { status: 200, body: { ...run(6), path: 6 } },
    )
    expect((await Effect.runPromise(api.run(5))).path).toBe(VALIDATION_WORKFLOW)
    expect((await Effect.runPromise(Effect.flip(api.run(6)))).message).toContain("unexpected data")
  })

  test("an unreachable GitHub is an error", async () => {
    const api = makeValidationRuns({
      repository: "o/r",
      token: "t",
      fetch: () => Promise.reject(new Error("offline")),
    })
    const error = await Effect.runPromise(Effect.flip(api.artifacts(artifactName(TREE))))
    expect(error.message).toContain("could not reach GitHub")
  })
})

describe("the steps", () => {
  const output = () => join(scratch(), "output")

  test("reuse writes reuse=true beside the output the step already has", async () => {
    const file = output()
    writeFileSync(file, "earlier=1\n")
    const { api } = github(passing())
    await Effect.runPromise(
      reuseStep({ repositoryId: REPOSITORY, api, output: file, tree: Effect.succeed(TREE) }),
    )
    expect(readFileSync(file, "utf8")).toBe("earlier=1\nreuse=true\n")
  })

  test.each([
    ["nothing recorded the tree", {}],
    ["GitHub fails", { artifacts: "error" } as World],
    ["a run was cancelled", passing({ runs: { 11: run(11, { conclusion: "cancelled" }) } })],
  ])("reuse writes reuse=false when %s", async (_, world) => {
    const file = output()
    const { api } = github(world)
    await Effect.runPromise(
      reuseStep({ repositoryId: REPOSITORY, api, output: file, tree: Effect.succeed(TREE) }),
    )
    expect(readFileSync(file, "utf8")).toBe("reuse=false\n")
  })

  test("reuse writes reuse=false when the tree cannot be read", async () => {
    const file = output()
    const { api, asked } = github(passing())
    await Effect.runPromise(
      reuseStep({
        repositoryId: REPOSITORY,
        api,
        output: file,
        tree: Effect.fail(new LookupError({ detail: "no repository" })),
      }),
    )
    expect(readFileSync(file, "utf8")).toBe("reuse=false\n")
    expect(asked).toEqual([])
  })

  test("record writes the tree to the file and the artifact names to the output", async () => {
    const dir = scratch()
    const record = (merge?: { base: string; head: string }) =>
      Effect.runPromise(
        recordStep(
          join(dir, "tree.txt"),
          join(dir, "output"),
          Effect.succeed(TREE),
          Effect.succeed(merge),
        ),
      )
    await record()
    expect(readFileSync(join(dir, "tree.txt"), "utf8")).toBe(`${TREE}\n`)
    expect(readFileSync(join(dir, "output"), "utf8")).toBe(`name=validated-tree-${TREE}\n`)
    await record({ base: "1", head: "2" })
    expect(readFileSync(join(dir, "output"), "utf8")).toEndWith("\nmerge=validated-merge-1-2\n")
  })

  test("record fails when the tree cannot be read, so the job does not upload a wrong record", async () => {
    const dir = scratch()
    const error = await Effect.runPromise(
      Effect.flip(
        recordStep(
          join(dir, "tree.txt"),
          join(dir, "output"),
          Effect.fail(new LookupError({ detail: "no repository" })),
          Effect.succeed(undefined),
        ),
      ),
    )
    expect(error.message).toBe("no repository")
  })

  test("the reuse command without a token or repository validates in full instead of failing", async () => {
    const file = output()
    await Effect.runPromise(
      main(["reuse"], { GITHUB_REPOSITORY: "o/r", REPOSITORY_ID: "7", GITHUB_OUTPUT: file }),
    )
    expect(readFileSync(file, "utf8")).toBe("reuse=false\n")
    await Effect.runPromise(
      main(["reuse"], {
        GH_TOKEN: "t",
        REPOSITORY_ID: "x",
        GITHUB_REPOSITORY: "o",
        GITHUB_OUTPUT: file,
      }),
    )
    expect(readFileSync(file, "utf8")).toBe("reuse=false\nreuse=false\n")
  })
})

describe("readTree", () => {
  const git = (cwd: string, ...args: string[]) =>
    Bun.spawnSync(
      [
        "git",
        "-c",
        "user.name=test",
        "-c",
        "user.email=test@example.com",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd, stdout: "pipe", stderr: "pipe" },
    )

  test("reads the tree of the checked out commit, not the commit or the working directory", async () => {
    const dir = scratch()
    git(dir, "init", "--quiet")
    writeFileSync(join(dir, "file.txt"), "one\n")
    git(dir, "add", "file.txt")
    git(dir, "commit", "--quiet", "-m", "one")
    writeFileSync(join(dir, "file.txt"), "two, not committed\n")
    const expected = git(dir, "rev-parse", "HEAD^{tree}").stdout.toString().trim()
    expect(expected).toMatch(/^[a-f0-9]{40}$/)
    expect(await Effect.runPromise(readTree(dir))).toBe(expected)
  })

  test("readMerge reads both parents of a merge, in a checkout of that one commit too", async () => {
    const dir = scratch()
    const id = () => git(dir, "rev-parse", "HEAD").stdout.toString().trim()
    git(dir, "init", "--quiet")
    git(dir, "commit", "--quiet", "--allow-empty", "-m", "base")
    git(dir, "checkout", "--quiet", "-b", "work")
    git(dir, "commit", "--quiet", "--allow-empty", "-m", "head")
    const head = id()
    expect(await Effect.runPromise(readMerge(dir))).toBeUndefined()
    git(dir, "checkout", "--quiet", "--detach", "HEAD^")
    const base = id()
    git(dir, "merge", "--quiet", "--no-ff", "-m", "merge", head)
    const shallow = scratch()
    git(shallow, "clone", "--quiet", "--depth=1", `file://${dir}`, "one")
    for (const cwd of [dir, join(shallow, "one")])
      expect(await Effect.runPromise(readMerge(cwd))).toEqual({ base, head })
  })

  test("fails outside a repository", async () => {
    const error = await Effect.runPromise(Effect.flip(readTree(scratch())))
    expect(error.message).toBe("Cannot read the tree of the checked out commit")
  })
})
