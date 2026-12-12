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

  test("keeps only the merged pull requests of the recently closed ones", async () => {
    const merged = { ...pull(2), state: "closed", merged_at: "2026-12-01T00:00:00Z" }
    const { api } = stub(() => ({ status: 200, body: [pull(1), merged] }))

    const pulls = await Effect.runPromise(api.mergedPulls("dev"))

    expect(pulls.map(({ number }) => number)).toEqual([2])
  })
})
