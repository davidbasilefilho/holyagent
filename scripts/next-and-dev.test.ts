import { afterEach, expect, test } from "bun:test"

import { Effect } from "effect"

import { type Branches, decideMove, syncNextAndDev } from "./next-and-dev.ts"

const servers: Array<ReturnType<typeof Bun.serve>> = []
afterEach(async () => {
  for (const server of servers.splice(0)) await server.stop(true)
})

const sha = { main: "a".repeat(40), next: "b".repeat(40), dev: "c".repeat(40) }

test("moves a branch only to work that is its own", async () => {
  const cases: Array<[string, Branches["dev"], [string, string, string], boolean, string?]> = [
    [
      "a released version makes room for the one on dev",
      "ahead",
      ["0.5.1", "0.5.1", "0.5.2"],
      true,
      "next",
    ],
    ["dev is still the version after next", "ahead", ["0.5.0", "0.5.1", "0.5.2"], true],
    ["one version on both is one line of work", "ahead", ["0.5.0", "0.5.1", "0.5.1"], true, "next"],
    ["dev has nothing of its own", "behind", ["0.5.0", "0.5.1", "0.5.1"], true, "dev"],
    ["the release is not back in dev yet", "ahead", ["0.5.1", "0.5.1", "0.5.2"], false],
    ["each has work of its own", "diverged", ["0.5.1", "0.5.1", "0.5.2"], true],
    ["both are the same commit", "identical", ["0.5.1", "0.5.1", "0.5.1"], true],
  ]
  for (const [name, dev, [main, next, ahead], holdsMain, moved] of cases)
    expect(
      await Effect.runPromise(decideMove({ dev, holdsMain, versions: { main, next, dev: ahead } })),
      name,
    ).toBe(moved as "next" | "dev" | undefined)
})

/** GitHub right after 0.5.1 was released, with `dev` on 0.5.2, answering a move with `status`. */
const github = (status: number) => {
  const versions: Record<string, string> = {
    [sha.main]: "0.5.1",
    [sha.next]: "0.5.1",
    [sha.dev]: "0.5.2",
  }
  const moves: Array<unknown> = []
  const server = Bun.serve({
    port: 0,
    fetch: async (request) => {
      const { pathname, searchParams } = new URL(request.url)
      const path = pathname.replace("/repos/o/r", "")
      if (request.method === "PATCH") {
        moves.push([path, await request.json()])
        return Response.json({}, { status })
      }
      const branch = /^\/branches\/(main|next|dev)$/.exec(path)?.[1] as keyof typeof sha | undefined
      if (branch) return Response.json({ name: branch, commit: { sha: sha[branch], url: "x" } })
      if (path.startsWith("/compare/")) return Response.json({ status: "ahead", commits: [] })
      const version = versions[searchParams.get("ref") ?? ""]
      return Response.json({ content: btoa(JSON.stringify({ name: "holyagent", version })) })
    },
  })
  servers.push(server)
  return {
    moves,
    options: { repository: "o/r", token: "t", baseUrl: `http://127.0.0.1:${server.port}` },
  }
}

test("moves next to the exact commit of dev, never by force, and fails when GitHub refuses", async () => {
  const open = github(200)
  expect(await Effect.runPromise(syncNextAndDev(open.options))).toBe("next")
  expect(open.moves).toEqual([["/git/refs/heads/next", { sha: sha.dev, force: false }]])

  const moved = await Effect.runPromise(Effect.flip(syncNextAndDev(github(422).options)))
  expect(moved.message).toContain("HTTP 422")
})
