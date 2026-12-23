import { afterEach, describe, expect, test } from "bun:test"

import { requestGitHub } from "./github-request.ts"

const servers: Array<{ stop: (force?: boolean) => unknown }> = []
afterEach(async () => {
  for (const server of servers.splice(0)) await server.stop(true)
})

/** A local stand-in for api.github.com: its address and the requests it got. */
const stub = (answer: (path: string) => Response | Promise<Response>) => {
  const seen: Array<{ method: string; path: string; headers: Headers; body: string }> = []
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname, search } = new URL(request.url)
      const { method, headers } = request
      seen.push({ method, path: `${pathname}${search}`, headers, body: await request.text() })
      return answer(pathname)
    },
  })
  servers.push(server)
  return { baseUrl: `http://127.0.0.1:${server.port}`, seen }
}

describe("requestGitHub", () => {
  test("reads below the repository with the token as a bearer header and no body", async () => {
    const { baseUrl, seen } = stub(() => Response.json({ ok: true }))
    const response = await requestGitHub("o/r", "/pulls?state=open", { token: "secret", baseUrl })
    expect(await response.json()).toEqual({ ok: true })
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ method: "GET", path: "/repos/o/r/pulls?state=open", body: "" })
    expect(seen[0]?.headers.get("authorization")).toBe("Bearer secret")
    expect(seen[0]?.headers.get("accept")).toBe("application/vnd.github+json")
    expect(seen[0]?.headers.get("x-github-api-version")).toBe("2022-11-28")
  })

  test("sends a body as JSON with the method asked for", async () => {
    const { baseUrl, seen } = stub(() => new Response(null, { status: 201 }))
    const options = { token: "secret", baseUrl, method: "POST", body: { body: "hi" } }
    await requestGitHub("o/r", "/issues/1/comments", options)
    expect(seen[0]).toMatchObject({ method: "POST", body: '{"body":"hi"}' })
    expect(seen[0]?.headers.get("content-type")).toBe("application/json")
  })

  test("is anonymous without a token, an empty one included", async () => {
    const { baseUrl, seen } = stub(() => new Response())
    for (const token of [undefined, ""]) await requestGitHub("o/r", "", { token, baseUrl })
    expect(seen.map(({ headers }) => headers.has("authorization"))).toEqual([false, false])
  })

  test("returns an answer that is not a success for the caller to name", async () => {
    const { baseUrl } = stub(() => new Response("gone", { status: 404 }))
    expect((await requestGitHub("o/r", "/x", { token: "secret", baseUrl })).status).toBe(404)
  })

  test("rejects a redirect unless the caller follows it", async () => {
    const { baseUrl, seen } = stub((path) =>
      path === "/repos/o/r" ? Response.redirect("/moved", 301) : new Response("here"),
    )
    const options = { token: "secret", baseUrl }
    await expect(requestGitHub("o/r", "", options)).rejects.toThrow()
    expect(seen.map(({ path }) => path)).toEqual(["/repos/o/r"])
    const followed = await requestGitHub("o/r", "", { ...options, redirect: "follow" })
    expect(await followed.text()).toBe("here")
  })

  test("rejects when no answer comes within the timeout", async () => {
    const { baseUrl } = stub(() => new Promise<Response>(() => {}))
    await expect(
      requestGitHub("o/r", "", { token: "secret", baseUrl, timeout: 50 }),
    ).rejects.toThrow()
  })
})
