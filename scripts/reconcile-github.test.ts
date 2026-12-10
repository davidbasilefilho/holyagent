import { afterEach, describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { makeGitHub } from "./reconcile-github.ts"

interface Seen {
  readonly method: string
  readonly path: string
  readonly authorization: string | null
  readonly body: string
}

const servers: Array<{ stop: () => void }> = []
afterEach(() => {
  for (const server of servers.splice(0)) server.stop()
})

/** A local stand-in for api.github.com that records each request and answers from `routes`. */
const stub = (routes: (seen: Seen) => { status: number; body: unknown } | undefined) => {
  const seen: Seen[] = []
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
      const entry: Seen = {
        method: request.method,
        path: `${url.pathname}${url.search}`,
        authorization: request.headers.get("authorization"),
        body: await request.text(),
      }
      seen.push(entry)
      const answer = routes(entry) ?? { status: 404, body: { message: "Not Found" } }
      return Response.json(answer.body, { status: answer.status })
    },
  })
  servers.push(server)
  const api = makeGitHub({
    repository: "o/r",
    token: "secret-token",
    baseUrl: `http://127.0.0.1:${server.port}`,
  })
  return { api, seen }
}

const pull = (number: number) => ({
  number,
  state: "open",
  merged_at: null,
  merge_commit_sha: null,
  html_url: `https://github.com/o/r/pull/${number}`,
  user: { login: "someone" },
  head: { ref: `b${number}`, sha: "a".repeat(40), repo: { id: 1, full_name: "o/r" } },
  base: { ref: "dev", sha: "b".repeat(40), repo: { id: 1, full_name: "o/r" } },
})

describe("the GitHub client", () => {
  test("sends the token only as a bearer header and reads every page of open pull requests", async () => {
    const { api, seen } = stub(({ path }) => {
      if (path.endsWith("&page=1"))
        return { status: 200, body: Array.from({ length: 100 }, (_, i) => pull(i + 1)) }
      if (path.endsWith("&page=2")) return { status: 200, body: [pull(101)] }
      return undefined
    })

    const pulls = await Effect.runPromise(api.openPulls("dev"))

    expect(pulls).toHaveLength(101)
    expect(seen.map(({ path }) => path)).toEqual([
      "/repos/o/r/pulls?state=open&base=dev&per_page=100&page=1",
      "/repos/o/r/pulls?state=open&base=dev&per_page=100&page=2",
    ])
    expect(new Set(seen.map(({ authorization }) => authorization))).toEqual(
      new Set(["Bearer secret-token"]),
    )
    expect(seen.map(({ path }) => path).join("")).not.toContain("secret-token")
  })

  test("turns a failed request into an error that names the request and GitHub's message", async () => {
    const { api } = stub(() => ({ status: 403, body: { message: "Resource not accessible" } }))

    const error = await Effect.runPromise(Effect.flip(api.pull(5)))

    expect(error.status).toBe(403)
    expect(error.message).toContain("GET /pulls/5 failed: Resource not accessible")
  })

  test("refuses data that is not a pull request", async () => {
    const { api } = stub(() => ({ status: 200, body: { number: "five" } }))

    const error = await Effect.runPromise(Effect.flip(api.pull(5)))

    expect(error.message).toContain("unexpected data")
  })

  test("reads the required checks, their pinned apps and the merge methods from the branch rules", async () => {
    const { api, seen } = stub(() => ({
      status: 200,
      body: [
        { type: "deletion" },
        {
          type: "pull_request",
          parameters: { allowed_merge_methods: ["squash"], required_approving_review_count: 0 },
        },
        {
          type: "required_status_checks",
          parameters: {
            strict_required_status_checks_policy: false,
            required_status_checks: [
              { context: "check", integration_id: 15368 },
              { context: "version" },
            ],
          },
        },
        {
          type: "pull_request",
          parameters: { allowed_merge_methods: ["merge", "squash"] },
        },
      ],
    }))

    const rules = await Effect.runPromise(api.rules("dev"))

    expect(rules.checks).toEqual([
      { context: "check", integrationId: 15368 },
      { context: "version" },
    ])
    // Two rules restrict the method: only what both allow remains.
    expect(rules.mergeMethods).toEqual(["squash"])
    expect(seen[0]?.path).toBe("/repos/o/r/rules/branches/dev?per_page=100")
  })

  test("pins a merge to the head it checked and reports a refusal as an outcome", async () => {
    const answers = [
      { status: 200, body: { merged: true, sha: "c".repeat(40), message: "Merged" } },
      {
        status: 405,
        body: { message: "Base branch was modified. Review and try the merge again." },
      },
      { status: 409, body: { message: "Head branch was modified." } },
    ]
    const { api, seen } = stub(() => answers.shift())
    const request = { sha: "a".repeat(40), method: "merge", title: "t" } as const

    const merged = await Effect.runPromise(api.merge(7, request))
    const modified = await Effect.runPromise(api.merge(7, request))
    const moved = await Effect.runPromise(api.merge(7, request))

    expect(merged).toEqual({ merged: true, sha: "c".repeat(40) })
    expect(modified).toMatchObject({ merged: false, status: 405 })
    expect(moved).toMatchObject({ merged: false, status: 409 })
    expect(JSON.parse(seen[0]?.body ?? "{}")).toEqual({
      sha: "a".repeat(40),
      merge_method: "merge",
      commit_title: "t",
    })
    expect(seen[0]).toMatchObject({ method: "PUT", path: "/repos/o/r/pulls/7/merge" })
  })

  test("a server error on merge is an error, not an outcome", async () => {
    const { api } = stub(() => ({ status: 500, body: { message: "boom" } }))

    const error = await Effect.runPromise(
      Effect.flip(api.merge(7, { sha: "a".repeat(40), method: "merge", title: "t" })),
    )

    expect(error.status).toBe(500)
  })

  test("opens a pull request that is not a draft, and lists a branch's pull requests by owner:branch", async () => {
    const { api, seen } = stub(({ method }) =>
      method === "POST" ? { status: 201, body: pull(9) } : { status: 200, body: [pull(9)] },
    )

    await Effect.runPromise(
      api.createPull({ head: "reconcile/main-x", base: "dev", title: "t", body: "b" }),
    )
    await Effect.runPromise(api.pullsFromBranch("reconcile/main-x", "dev"))

    expect(JSON.parse(seen[0]?.body ?? "{}")).toMatchObject({
      head: "reconcile/main-x",
      base: "dev",
      draft: false,
    })
    expect(seen[1]?.path).toContain("head=o%3Areconcile%2Fmain-x")
    expect(seen[1]?.path).toContain("state=all")
  })

  test("keeps only the merged pull requests of the recently closed ones", async () => {
    const merged = { ...pull(2), state: "closed", merged_at: "2026-12-01T00:00:00Z" }
    const { api } = stub(() => ({ status: 200, body: [pull(1), merged] }))

    const pulls = await Effect.runPromise(api.mergedPulls("dev"))

    expect(pulls.map(({ number }) => number)).toEqual([2])
  })
})
