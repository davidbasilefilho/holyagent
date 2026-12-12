import { describe, expect, test } from "bun:test"

import { $ } from "bun"
import { Cause, Effect, Exit, Schema } from "effect"

import {
  confirmDevHead,
  confirmProtectedDev,
  type DevReleaseState,
  type DevReleaseStep,
  planDevRelease,
  reconcileDevRelease,
  runLocal,
  RecoveryError,
  verifyWhilePending,
  verifyOriginalDevRun,
} from "./dev-prerelease-recovery.ts"
import { DevPublicationError } from "./verify-dev-publication.ts"

const commit = "a".repeat(40)
const other = "b".repeat(40)
const repo = "davidbasilefilho/holyagent"
const version = "0.4.0-dev.2026-11-27.20-54-33.gaaaaaaa"
const target = { commit, version, sha256: "c".repeat(64) }
const tag = { tagCommit: commit }
const release = { tag_name: `holyagent-${version}`, draft: false, prerelease: true, assets: [] }
const asset = { name: `holyagent-${version}.tgz`, digest: `sha256:${target.sha256}` }
const done = { ...tag, release: { ...release, assets: [asset] } }

describe("idempotent GitHub dev prerelease recovery", () => {
  test("only missing exact records are written, including when resuming after a tag or release", async () => {
    for (const [initial, expected] of [
      [{}, ["tag", "release", "asset"]],
      [tag, ["release", "asset"]],
      [{ ...tag, release }, ["asset"]],
      [done, []],
    ] as const) {
      const writes: DevReleaseStep[] = []
      let state: DevReleaseState = initial
      const run = reconcileDevRelease(target, {
        observe: Effect.sync(() => state),
        confirmCurrentDev: Effect.void,
        write: (step) =>
          Effect.sync(() => {
            writes.push(step)
            state = step === "tag" ? tag : step === "release" ? { ...tag, release } : done
          }),
      })
      await Effect.runPromise(run)
      expect(writes).toEqual([...expected])
      expect(state).toEqual(done)
      await Effect.runPromise(run)
      expect(writes).toEqual([...expected])
    }
  })

  test("rejects conflicting tags, draft / stable releases and absent or differing asset digests", async () => {
    for (const state of [
      { tagCommit: other },
      { release },
      { ...tag, release: { ...release, tag_name: "holyagent-0.4.0" } },
      { ...tag, release: { ...release, draft: true } },
      { ...tag, release: { ...release, prerelease: false } },
      { ...tag, release: { ...release, assets: [{ ...asset, digest: null }] } },
      { ...tag, release: { ...release, assets: [{ ...asset, digest: `sha256:${other}` }] } },
      { ...tag, release: { ...release, assets: [asset, asset] } },
    ]) {
      const calls: string[] = []
      const result = await Effect.runPromiseExit(
        reconcileDevRelease(target, {
          observe: Effect.succeed(state),
          confirmCurrentDev: Effect.void,
          write: (step) =>
            Effect.sync(() => {
              calls.push(step)
            }),
        }),
      )
      expect(Exit.isFailure(result)).toBe(true)
      expect(calls).toEqual([])
    }
  })

  test("an exact concurrent completion is accepted, an unrelated or unchanged result is not", async () => {
    for (const next of [done, { tagCommit: other }, { ...tag, release }]) {
      let state: DevReleaseState = { ...tag, release }
      let writes = 0
      const result = await Effect.runPromiseExit(
        reconcileDevRelease(target, {
          observe: Effect.sync(() => state),
          confirmCurrentDev: Effect.void,
          write: () =>
            Effect.sync(() => {
              state = next
              writes++
            }).pipe(
              Effect.andThen(Effect.fail(new RecoveryError({ detail: "concurrent upload" }))),
            ),
        }),
      )
      expect(Exit.isSuccess(result)).toBe(next === done)
      expect(writes).toBe(1)
    }
  })

  test("rechecks live protected dev before each write and never overwrites after it moves", async () => {
    let state: DevReleaseState = {}
    const writes: string[] = []
    const result = await Effect.runPromiseExit(
      reconcileDevRelease(target, {
        observe: Effect.sync(() => state),
        confirmCurrentDev: Effect.suspend(() =>
          writes.length === 0
            ? Effect.void
            : Effect.fail(new RecoveryError({ detail: "The protected dev head moved" })),
        ),
        write: (step) =>
          Effect.sync(() => {
            state = tag
            writes.push(step)
          }),
      }),
    )
    expect(Exit.isFailure(result)).toBe(true)
    expect(writes).toEqual(["tag"])
    expect(await Effect.runPromise(planDevRelease(target, state))).toBe("release")
  })
})

describe("the protected dev head while the run reconciles its prerelease", () => {
  const compared: string[] = []
  const confirm = (
    head: Effect.Effect<string, RecoveryError>,
    ahead: Effect.Effect<boolean, RecoveryError> = Effect.succeed(true),
  ) =>
    confirmDevHead(commit, head, (candidate) => {
      compared.push(candidate)
      return ahead
    })
  const moved = (exit: Exit.Exit<void, RecoveryError>) =>
    expect(exit).toMatchObject({
      _tag: "Failure",
      cause: {
        reasons: [{ error: { _tag: "RecoveryError", detail: "The protected dev head moved" } }],
      },
    })

  test("accepts the run's own commit without a comparison", async () => {
    compared.length = 0
    await Effect.runPromise(confirm(Effect.succeed(commit)))
    expect(compared).toEqual([])
  })

  test("accepts a newer head that landed during the publication, which its own run publishes next", async () => {
    compared.length = 0
    await Effect.runPromise(confirm(Effect.succeed(other)))
    expect(compared).toEqual([other])
  })

  test("rejects a head that is not a descendant, cannot be compared or is not a commit", async () => {
    for (const exit of [
      await Effect.runPromiseExit(confirm(Effect.succeed(other), Effect.succeed(false))),
      await Effect.runPromiseExit(
        confirm(Effect.succeed(other), Effect.fail(new RecoveryError({ detail: "HTTP 404" }))),
      ),
    ])
      moved(exit)
    compared.length = 0
    moved(await Effect.runPromiseExit(confirm(Effect.succeed("not-a-sha"))))
    expect(compared).toEqual([])
    expect(
      await Effect.runPromiseExit(
        confirm(Effect.fail(new RecoveryError({ detail: "Could not read GitHub evidence" }))),
      ),
    ).toMatchObject({
      _tag: "Failure",
      cause: { reasons: [{ error: { detail: "Could not read GitHub evidence" } }] },
    })
  })

  test("records the prerelease of a run whose head moved to a descendant, and stops when it diverges", async () => {
    let state: DevReleaseState = {}
    const writes: string[] = []
    const io = (head: Effect.Effect<string, RecoveryError>, ahead: boolean) => ({
      observe: Effect.sync(() => state),
      confirmCurrentDev: confirm(head, Effect.succeed(ahead)),
      write: (step: Exclude<DevReleaseStep, "done">) =>
        Effect.sync(() => {
          writes.push(step)
          state = step === "tag" ? tag : step === "release" ? { ...tag, release } : done
        }),
    })
    await Effect.runPromise(reconcileDevRelease(target, io(Effect.succeed(other), true)))
    expect(writes).toEqual(["tag", "release", "asset"])
    expect(state).toEqual(done)

    state = {}
    writes.length = 0
    const diverged = await Effect.runPromiseExit(
      reconcileDevRelease(target, io(Effect.succeed(other), false)),
    )
    moved(diverged)
    expect(writes).toEqual([])
    expect(state).toEqual({})
  })
})

describe("the protected dev head as GitHub reports it", () => {
  const head = (sha: string, isProtected = true) => ({
    name: "dev",
    protected: isProtected,
    commit: { sha },
  })
  // A reader that answers the repository paths it was given and records every path it was asked.
  const github = (answers: Record<string, unknown>) => {
    const paths: string[] = []
    const read: Parameters<typeof confirmProtectedDev>[1] = (path, schema) => {
      paths.push(path)
      return path in answers
        ? Schema.decodeUnknownEffect(schema, { onExcessProperty: "error" })(answers[path]).pipe(
            Effect.mapError(() => new RecoveryError({ detail: "Invalid GitHub evidence" })),
          )
        : Effect.fail(new RecoveryError({ detail: `Could not read GitHub evidence at ${path}` }))
    }
    return { paths, read }
  }
  const compare = `compare/${commit}...${other}`

  test("compares the run's commit with the head, in that direction, only when the head moved", async () => {
    const own = github({ "branches/dev": head(commit) })
    await Effect.runPromise(confirmProtectedDev(commit, own.read))
    expect(own.paths).toEqual(["branches/dev"])

    const ahead = github({ "branches/dev": head(other), [compare]: { status: "ahead" } })
    await Effect.runPromise(confirmProtectedDev(commit, ahead.read))
    expect(ahead.paths).toEqual(["branches/dev", compare])
  })

  test("accepts only a head that GitHub reports as ahead of the run's commit", async () => {
    for (const status of ["diverged", "behind", "identical"]) {
      const result = await Effect.runPromiseExit(
        confirmProtectedDev(
          commit,
          github({ "branches/dev": head(other), [compare]: { status } }).read,
        ),
      )
      expect(result).toMatchObject({
        _tag: "Failure",
        cause: {
          reasons: [{ error: { _tag: "RecoveryError", detail: "The protected dev head moved" } }],
        },
      })
    }
    // The comparison is unreadable, or the head is not a protected dev branch.
    for (const answers of [
      { "branches/dev": head(other) },
      { "branches/dev": head(commit, false) },
    ])
      expect(
        Exit.isFailure(
          await Effect.runPromiseExit(confirmProtectedDev(commit, github(answers).read)),
        ),
      ).toBe(true)
  })
})

describe("the historical dev publication is bound to its first, signed attempt", () => {
  const identity = { runId: 19, attempt: 1 }
  const repository = { full_name: repo }
  const run = {
    id: identity.runId,
    run_attempt: identity.attempt,
    head_sha: commit,
    head_branch: "dev",
    path: ".github/workflows/dev.yml",
    event: "push",
    status: "completed",
    conclusion: "failure",
    repository,
    head_repository: repository,
  }
  const rows = ["check", "windows", "macos", "installers"].map((job) => ({
    name: `validation / ${job}`,
    head_sha: commit,
    status: "completed",
    conclusion: "success",
  }))
  const publish = {
    name: "publish",
    head_sha: commit,
    status: "completed",
    conclusion: "failure",
  }
  const jobs = { total_count: 5, jobs: [...rows, publish] }

  test("authorizes a late publication after independently verified provenance and validation", async () => {
    expect(
      await Effect.runPromise(verifyOriginalDevRun(commit, identity, run, jobs)),
    ).toBeUndefined()
  })

  test("cannot use later attempts, wrong workflows, branches, repositories or commits", async () => {
    for (const changed of [
      { id: 20 },
      { run_attempt: 2 },
      { head_sha: other },
      { head_branch: "main" },
      { path: ".github/workflows/pr.yml" },
      // The retired caller of the previous layout no longer publishes.
      { path: ".github/workflows/publish.yml" },
      { path: ".github/workflows/stable.yml" },
      { event: "pull_request" },
      { head_repository: { full_name: "another/holyagent" } },
      { status: "in_progress" },
      { conclusion: "cancelled" },
    ]) {
      expect(
        Exit.isFailure(
          await Effect.runPromiseExit(
            verifyOriginalDevRun(commit, identity, { ...run, ...changed }, jobs),
          ),
        ),
      ).toBe(true)
    }
  })

  test("no skipped, duplicated, failed validation, wrong SHA or incomplete job list is accepted", async () => {
    for (const changedJobs of [
      { total_count: 7, jobs: jobs.jobs },
      { total_count: 4, jobs: rows },
      { total_count: 6, jobs: [...jobs.jobs, publish] },
      { total_count: 5, jobs: [...rows, { ...publish, conclusion: "skipped" }] },
      ...["failure", "skipped", null].map((conclusion) => ({
        total_count: 5,
        jobs: [
          ...rows.map((row) => (row.name.endsWith("windows") ? { ...row, conclusion } : row)),
          publish,
        ],
      })),
      { total_count: 5, jobs: [...rows, { ...publish, head_sha: other }] },
    ]) {
      expect(
        Exit.isFailure(
          await Effect.runPromiseExit(verifyOriginalDevRun(commit, identity, run, changedJobs)),
        ),
      ).toBe(true)
    }
  })
})

describe("local command failures", () => {
  test("keep the command output so a rejected GitHub write is diagnosable", async () => {
    const script =
      'console.log(\'{"message":"Validation Failed"}\'); console.error("gh: HTTP 422"); process.exit(1)'
    const exit = await Effect.runPromiseExit(
      runLocal($`${process.execPath} -e ${script}`, "Cannot create the exact immutable dev tag"),
    )
    const error = Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined
    expect(error).toBeInstanceOf(RecoveryError)
    expect(error).toMatchObject({
      detail: expect.stringMatching(
        /^Cannot create the exact immutable dev tag: .*HTTP 422[\s\S]*Validation Failed/,
      ),
    })
  })
})

describe("waiting for a fresh publication", () => {
  const pending = new DevPublicationError({
    detail: "Exact npm tarball is not served yet",
    pending: true,
  })
  const hard = new DevPublicationError({
    detail: "Exact npm tarball lookup failed: HTTP 403",
    pending: false,
  })
  /** A verification that fails with each given error in turn, then succeeds. */
  const sequence = (failures: ReadonlyArray<DevPublicationError>) => {
    let calls = 0
    const verify = Effect.suspend(() => {
      const failure = failures[calls++]
      return failure ? Effect.fail(failure) : Effect.succeed("verified")
    })
    return { verify, calls: () => calls }
  }

  test("reads again while npm has not served the publication yet, then accepts it", async () => {
    const { verify, calls } = sequence([pending, pending])
    let waits = 0
    const wait = Effect.sync(() => {
      waits++
    })
    const result = await Effect.runPromise(verifyWhilePending(verify, wait, 4))
    expect(result).toMatchObject({ _tag: "Success", success: "verified" })
    expect({ calls: calls(), waits }).toEqual({ calls: 3, waits: 2 })
  })

  test("stops at once on a hard failure and keeps it", async () => {
    const { verify, calls } = sequence([pending, hard, pending])
    const result = await Effect.runPromise(verifyWhilePending(verify, Effect.void, 4))
    expect(result).toMatchObject({ _tag: "Failure", failure: hard })
    expect(calls()).toBe(2)
  })

  test("gives up after the bounded window and reports the publication as still pending", async () => {
    const { verify, calls } = sequence([pending, pending, pending, pending, pending])
    const result = await Effect.runPromise(verifyWhilePending(verify, Effect.void, 3))
    expect(result).toMatchObject({ _tag: "Failure", failure: pending })
    expect(calls()).toBe(3)
  })
})
