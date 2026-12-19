import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { collect, readState, toSeconds } from "./collect.ts"
import type { CollectOptions, Gh } from "./collect.ts"
import { SourceFailed } from "./errors.ts"
import { decodeBaseline, encodeBaseline } from "./schema.ts"

const REPO = "owner/name"
const PULLS = `repos/${REPO}/pulls`

let root = ""
let repository = ""
const shas: Record<string, string> = {}

const json = (value: unknown) => `${JSON.stringify(value)}\n`

const intent = (id: string, createdAt: string) => ({ id: `intent-${id}`, createdAt })

/** Commits `files` on a fresh branch of the temp repository and returns the commit's sha. */
const commitOn = async (
  branch: string,
  files: Record<string, string>,
  message: string,
  fresh = true,
) => {
  if (fresh) {
    await $`git -C ${repository} checkout --quiet --orphan ${branch}`.quiet()
    await $`git -C ${repository} rm -rf --quiet --ignore-unmatch .`.quiet().nothrow()
  }
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(repository, path)), { recursive: true })
    await writeFile(join(repository, path), text)
  }
  await $`git -C ${repository} add -A`.quiet()
  await $`git -C ${repository} -c user.name=Test -c user.email=test@example.com commit --quiet -m ${message}`.quiet()
  return (await $`git -C ${repository} rev-parse HEAD`.quiet().text()).trim()
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "history-collect-"))
  repository = join(root, "repository")
  await mkdir(repository)
  await $`git -C ${repository} init --quiet`.quiet()
  // The state branch: three Intents made in the window and one made before it, with the records the
  // collector reads. "a" recorded #1 and #2, "b" recorded nothing, "c" recorded only #4 (merged into
  // main, outside the rows), and "old" is from before the window but recorded #3.
  const directory = (slug: string) => `.holyagent/intents/${slug}`
  await commitOn(
    "state",
    {
      [`${directory("a-0001")}/intent.json`]: json(intent("a", "2026-12-01T09:00:00.500Z")),
      [`${directory("a-0001")}/pulls/p1.json`]: json({
        id: "pull-1",
        intentId: "intent-a",
        number: 1,
        branch: "feat/one",
        recordedAt: "2026-12-01T10:00:00.000Z",
        url: "https://example.test/1",
        created: true,
      }),
      [`${directory("a-0001")}/pulls/p2.json`]: json({
        id: "pull-2",
        intentId: "intent-a",
        number: 2,
        branch: "fix/two",
        recordedAt: "2026-12-04T10:00:00.000Z",
        url: "https://example.test/2",
        created: true,
      }),
      [`${directory("a-0001")}/assignments/r1.json`]: json({
        id: "assignment-1",
        intentId: "intent-a",
        roleTask: "Reviewer.code",
        state: "Succeeded",
      }),
      [`${directory("a-0001")}/assignments/r2.json`]: json({
        id: "assignment-2",
        intentId: "intent-a",
        roleTask: "Reviewer.test",
        state: "Succeeded",
      }),
      [`${directory("a-0001")}/assignments/w1.json`]: json({
        id: "assignment-3",
        intentId: "intent-a",
        roleTask: "Worker.implementation",
        state: "Succeeded",
      }),
      [`${directory("b-0002")}/intent.json`]: json(intent("b", "2026-12-02T09:00:00.000Z")),
      [`${directory("c-0003")}/intent.json`]: json(intent("c", "2026-12-03T09:00:00.000Z")),
      [`${directory("c-0003")}/pulls/p4.json`]: json({
        id: "pull-4",
        intentId: "intent-c",
        number: 4,
        branch: "feat/four",
        recordedAt: "2026-12-03T10:00:00.000Z",
        url: "https://example.test/4",
        created: true,
      }),
      [`${directory("old-0004")}/intent.json`]: json(intent("old", "2026-10-01T09:00:00.000Z")),
      [`${directory("old-0004")}/pulls/p3.json`]: json({
        id: "pull-3",
        intentId: "intent-old",
        number: 3,
        branch: "revert/one",
        recordedAt: "2026-12-05T10:00:00.000Z",
        url: "https://example.test/3",
        created: true,
      }),
    },
    "state",
  )
  // The base branch: one commit for #1, and the commit of #3, whose message carries the trailer.
  shas.one = await commitOn("dev", { "a.txt": "1" }, "feat: one")
  shas.three = await commitOn(
    "dev",
    { "a.txt": "3" },
    `revert: back out one\n\nThis reverts commit ${shas.one}.`,
    false,
  )
  await $`git -C ${repository} update-ref refs/remotes/origin/dev refs/heads/dev`.quiet()
  await $`git -C ${repository} update-ref refs/remotes/origin/holyagent/state refs/heads/state`.quiet()
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

const listed = (
  number: number,
  head: string,
  title: string,
  mergedAt: string | null,
  extra: { base?: string; mergeCommit?: string | null } = {},
) => ({
  number,
  title,
  body: null,
  created_at: "2026-12-01T09:00:00Z",
  merged_at: mergedAt,
  merge_commit_sha: extra.mergeCommit ?? null,
  base: { ref: extra.base ?? "dev" },
  head: { ref: head },
})

const commit = (sha: string, date: string, message: string, parents = 1) => ({
  sha,
  parents: Array.from({ length: parents }, () => ({ sha: "p" })),
  commit: { author: { date }, message },
})

const run = (name: string, conclusion: string | null, created: string) => ({
  name,
  conclusion,
  created_at: created,
})

/** What a fake GitHub answers: every call the collector may make for the fixture's pull requests. */
const responses = (): Record<string, unknown> => {
  const detail = (commits: number, files: number) => ({
    commits,
    changed_files: files,
    additions: 10,
    deletions: 2,
  })
  const calls = (number: number, head: string, extra: Record<string, unknown>) => ({
    [`${PULLS}/${number}/reviews?per_page=100`]: [],
    [`${PULLS}/${number}/comments?per_page=100`]: [],
    [`repos/${REPO}/actions/runs?event=pull_request&per_page=100&branch=${encodeURIComponent(head)}`]:
      [],
    ...extra,
  })
  return {
    [`${PULLS}?state=all&per_page=100`]: [
      listed(1, "feat/one", ":tada: feat(a): one", "2026-12-01T12:00:00Z", {
        mergeCommit: shas.one ?? null,
      }),
      listed(2, "fix/two", ":wrench: fix(a): two", "2026-12-04T12:00:00Z", {
        mergeCommit: "2".repeat(40),
      }),
      listed(3, "revert/one", ":broom: revert(a): back out one", "2026-12-05T12:00:00Z", {
        mergeCommit: shas.three ?? null,
      }),
      listed(4, "feat/four", ":tada: feat(b): four", "2026-12-02T12:00:00Z", { base: "main" }),
      listed(5, "feat/five", ":tada: feat(c): five", null),
      listed(6, "feat/six", ":tada: feat(c): six", "2026-12-06T12:00:00Z", { base: "fix/two" }),
      listed(7, "feat/old", ":tada: feat: before the window", "2026-11-01T12:00:00Z"),
    ],
    ...calls(1, "feat/one", {
      [`${PULLS}/1`]: detail(2, 2),
      [`${PULLS}/1/commits?per_page=100`]: [
        commit("a1".repeat(20), "2026-12-01T09:30:00Z", "work"),
        commit("a2".repeat(20), "2026-12-01T11:00:00Z", "more", 2),
      ],
      [`${PULLS}/1/files?per_page=100`]: [{ filename: "src/shared.ts" }, { filename: "dist/x.js" }],
      [`${PULLS}/1/reviews?per_page=100`]: [{ id: 1 }],
      [`${PULLS}/1/comments?per_page=100`]: [{ id: 1 }, { id: 2 }],
      [`repos/${REPO}/actions/runs?event=pull_request&per_page=100&branch=feat%2Fone`]: [
        run("Validation", "failure", "2026-12-01T10:00:00Z"),
        run("Validation", "success", "2026-12-01T11:30:00Z"),
        run("Validation", "cancelled", "2026-12-01T11:00:00Z"),
      ],
    }),
    ...calls(2, "fix/two", {
      [`${PULLS}/2`]: detail(1, 1),
      [`${PULLS}/2/commits?per_page=100`]: [
        commit("b1".repeat(20), "2026-12-04T11:00:00Z", "fix it"),
      ],
      [`${PULLS}/2/files?per_page=100`]: [{ filename: "src/shared.ts" }],
    }),
    ...calls(3, "revert/one", {
      [`${PULLS}/3`]: detail(1, 1),
      [`${PULLS}/3/commits?per_page=100`]: [
        commit("c1".repeat(20), "2026-12-05T11:00:00Z", "Revert"),
      ],
      [`${PULLS}/3/files?per_page=100`]: [{ filename: "src/shared.ts" }],
    }),
  }
}

const fakeGh = (answers: Record<string, unknown>): Gh => {
  const answer = (path: string): Effect.Effect<unknown, SourceFailed> =>
    path in answers
      ? Effect.succeed(answers[path])
      : Effect.fail(new SourceFailed({ source: path, detail: "the fixture has no answer" }))
  return {
    get: answer,
    list: (path) => answer(path).pipe(Effect.map((value) => value as unknown[])),
  }
}

const options = (): CollectOptions => ({
  repo: REPO,
  repository,
  since: "2026-11-26T00:00:00Z",
  base: "dev",
  cut: "2026-12-03T00:00:00Z",
  baseRef: "origin/dev",
  stateRef: "origin/holyagent/state",
  now: new Date("2026-12-31T00:00:00.900Z"),
})

describe("collect", () => {
  test("the rows carry what GitHub and the base's history say of the pull requests merged into the base", async () => {
    const baseline = await Effect.runPromise(collect(options(), fakeGh(responses())))
    expect(baseline.rows.map((row) => row.number)).toEqual([1, 2, 3])
    const [one, two, three] = baseline.rows
    expect(one).toMatchObject({
      title: ":tada: feat(a): one",
      titleType: "feat",
      firstCommitAt: "2026-12-01T09:30:00Z",
      mergeCommits: 1,
      files: ["src/shared.ts"],
      ciRuns: 2,
      ciFailed: 1,
      reviews: 1,
      reviewComments: 2,
      intentId: "intent-a",
      stacked: false,
    })
    expect(two).toMatchObject({ stacked: true, intentId: "intent-a", ciRuns: null, ciFailed: null })
    expect(three).toMatchObject({ intentId: "intent-old" })
  })

  test("a revert is found from the trailer in the base's commit and a fix from the files it shares", async () => {
    const baseline = await Effect.runPromise(collect(options(), fakeGh(responses())))
    const rows = new Map(baseline.rows.map((row) => [row.number, row]))
    expect(rows.get(3)?.revertOf).toBe(1)
    expect(rows.get(2)?.fixOf).toBe(1)
    expect(rows.get(1)?.fixOf).toBeNull()
    expect(baseline.aggregates.before.revert.events).toBe(1)
  })

  test("pull requests merged into another base are excluded and counted, and closed ones never count", async () => {
    const baseline = await Effect.runPromise(collect(options(), fakeGh(responses())))
    expect(baseline.excluded).toEqual({ main: 1, "fix/two": 1 })
  })

  test("Intents are counted by what the state branch records, and the review Assignments by role", async () => {
    const baseline = await Effect.runPromise(collect(options(), fakeGh(responses())))
    expect(baseline.intents).toEqual([
      {
        id: "intent-old",
        createdAt: "2026-10-01T09:00:00Z",
        recordedPulls: 1,
        reviewerAssignments: 0,
      },
      {
        id: "intent-a",
        createdAt: "2026-12-01T09:00:00Z",
        recordedPulls: 2,
        reviewerAssignments: 2,
      },
      {
        id: "intent-b",
        createdAt: "2026-12-02T09:00:00Z",
        recordedPulls: 0,
        reviewerAssignments: 0,
      },
      {
        id: "intent-c",
        createdAt: "2026-12-03T09:00:00Z",
        recordedPulls: 1,
        reviewerAssignments: 0,
      },
    ])
    expect(baseline.aggregates.intents).toEqual({
      created: 3,
      withRows: 1,
      withoutRecordedPr: 1,
      withPrsOutsideRows: 1,
    })
  })

  test("the collected baseline is what the strict decoder accepts", async () => {
    const baseline = await Effect.runPromise(collect(options(), fakeGh(responses())))
    const decoded = await Effect.runPromise(decodeBaseline("collected", encodeBaseline(baseline)))
    expect(decoded).toEqual(baseline)
    expect(baseline.collectedAt).toBe("2026-12-31T00:00:00Z")
    expect(baseline.source.base.commit).toBe(shas.three ?? "")
  })

  test("a state ref that does not resolve leaves the Intents unrecorded, never empty", async () => {
    const baseline = await Effect.runPromise(
      collect({ ...options(), stateRef: "origin/nowhere" }, fakeGh(responses())),
    )
    expect(baseline.intents).toBeNull()
    expect(baseline.source.state).toBeNull()
    expect(baseline.aggregates.intents).toBeNull()
    expect(baseline.rows.every((row) => row.intentId === null)).toBe(true)
  })

  test("a call GitHub fails stops the collection with the path it asked for", async () => {
    const answers = responses()
    delete answers[`${PULLS}/2`]
    const error = await Effect.runPromise(Effect.flip(collect(options(), fakeGh(answers))))
    expect(error.message).toContain(`${PULLS}/2`)
  })
})

describe("state branch", () => {
  test("every record is read in one pass, the working tree untouched", async () => {
    const state = await Effect.runPromise(readState(repository, "origin/holyagent/state"))
    expect(state.intents.map((entry) => entry.id).toSorted()).toEqual([
      "intent-a",
      "intent-b",
      "intent-c",
      "intent-old",
    ])
    expect(state.links).toHaveLength(4)
    expect(state.reviewers.get("intent-a")).toBe(2)
  })

  test("times lose their milliseconds", () => {
    expect(toSeconds("2026-12-01T09:00:00.500Z")).toBe("2026-12-01T09:00:00Z")
  })
})
