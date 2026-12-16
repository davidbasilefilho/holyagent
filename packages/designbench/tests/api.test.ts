import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { createApp } from "../src/server/app.ts"
import type { RequestContext } from "../src/server/context.ts"
import { openDb } from "../src/server/d1.ts"
import type { WorkerEnv } from "../src/server/env.ts"
import type { SessionUser } from "../src/server/guard.ts"
import { scoreKey, noteKey } from "../src/shared/evaluation.ts"
import { migratedD1 } from "./d1.ts"

const ORIGIN = "https://designbench.test"
const SCORE_BODY = {
  round: "2026-12-web-2",
  condition: "holyagent",
  runId: "holyagent-web-r1",
  vision: 2,
  criterion: "layout",
  stars: 4,
}
const SCORE_ID = scoreKey("davidbasilefilho", "2026-12-web-2", "holyagent", 2, "layout")
const NOTE_ID = noteKey("davidbasilefilho", "2026-12-web-2", "holyagent", 2, "n-abc12345")
const NOTE_BODY = {
  round: "2026-12-web-2",
  condition: "holyagent",
  runId: "holyagent-web-r1",
  vision: 2,
  note: {
    id: "n-abc12345",
    element: "The dial hour numerals",
    criterion: "layout",
    note: "The 12 collides with the now badge.",
    widths: [375],
    region: { x: 12, y: 40, width: 120, height: 48 },
    pattern: "decorative-type",
    about: { evaluator: "blinded-judge-2026-12-15", criterion: "layout", quote: "covers the 12" },
  },
}

const GITHUB = {
  DESIGNBENCH_GITHUB_CLIENT_ID: "client-id",
  DESIGNBENCH_GITHUB_CLIENT_SECRET: "client-secret",
}

/** An app over a migrated database whose session is whatever the test says it is. */
const setup = async (options: { user?: SessionUser | null; env?: Partial<WorkerEnv> } = {}) => {
  const binding = await migratedD1()
  const env: WorkerEnv = { DB: binding, ...GITHUB, ...options.env }
  const context: RequestContext = {
    env,
    db: openDb(binding),
    ports: { env, sessionUser: () => Effect.succeed(options.user ?? null) },
    authHandler: null,
  }
  const app = createApp(() => Effect.succeed(context))
  const call = (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string | undefined> = {},
  ) =>
    app.fetch(
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: Object.fromEntries(
          Object.entries({
            "content-type": "application/json",
            origin: ORIGIN,
            ...headers,
          }).filter((entry): entry is [string, string] => entry[1] !== undefined),
        ),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    )
  return { app, binding, call }
}

const maintainer: SessionUser = {
  name: "David",
  githubLogin: "DavidBasileFilho",
  githubId: "39467981",
}
const stranger: SessionUser = { name: "Someone", githubLogin: "someone-else", githubId: "7" }

describe("reads need no login", () => {
  test("scores, notes and the session answer without a session", async () => {
    const { call } = await setup()
    for (const path of ["/api/scores", "/api/notes", "/api/export/2026-12-web-2"]) {
      const response = await call("GET", path)
      expect(response.status).toBe(200)
    }
    const session = await call("GET", "/api/session")
    expect(await session.json()).toEqual({
      configured: true,
      allowedLogin: "davidbasilefilho",
      user: null,
      canEvaluate: false,
    })
  })
})

describe("every write goes through the one check", () => {
  test("is refused while the GitHub credentials are missing, even for the maintainer", async () => {
    const { call } = await setup({
      user: maintainer,
      env: { DESIGNBENCH_GITHUB_CLIENT_ID: undefined, DESIGNBENCH_GITHUB_CLIENT_SECRET: "" },
    })
    for (const [method, path, body] of [
      ["PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY],
      ["DELETE", `/api/scores/${SCORE_ID}`, undefined],
      ["PUT", `/api/notes/${NOTE_ID}`, NOTE_BODY],
      ["DELETE", `/api/notes/${NOTE_ID}`, undefined],
    ] as const) {
      const response = await call(method, path, body)
      expect(response.status).toBe(403)
      expect((await response.json()).error).toBe("auth-not-configured")
    }
  })

  test("is refused without a session (401) and for another GitHub login (403)", async () => {
    const signedOut = await setup({ user: null })
    const first = await signedOut.call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY)
    expect(first.status).toBe(401)
    expect((await first.json()).error).toBe("signed-out")

    const other = await setup({ user: stranger })
    const second = await other.call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY)
    expect(second.status).toBe(403)
    expect((await second.json()).error).toBe("not-maintainer")
    expect(await (await other.call("GET", "/api/scores")).json()).toEqual([])
  })

  test("is refused when another site sends it", async () => {
    const { call } = await setup({ user: maintainer })
    const response = await call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY, {
      origin: "https://evil.example",
    })
    expect(response.status).toBe(403)
    expect((await response.json()).error).toBe("cross-origin")
  })

  test("needs the allowed GitHub id as well as the login: a renamed login alone does not write", async () => {
    const impostor: SessionUser = { ...maintainer, githubId: "1234" }
    const { call } = await setup({ user: impostor })
    const response = await call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY)
    expect(response.status).toBe(403)
    expect((await response.json()).error).toBe("not-maintainer")
    const missing = await setup({ user: { name: "David", githubLogin: "DavidBasileFilho" } })
    expect((await missing.call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY)).status).toBe(403)
    const session = await call("GET", "/api/session")
    expect((await session.json()).canEvaluate).toBe(false)
  })

  test("names the allowed login and id with variables", async () => {
    const { call } = await setup({
      user: stranger,
      env: { DESIGNBENCH_ALLOWED_LOGIN: "Someone-Else", DESIGNBENCH_ALLOWED_GITHUB_ID: "7" },
    })
    const id = scoreKey("someone-else", "2026-12-web-2", "holyagent", 2, "layout")
    const response = await call("PUT", `/api/scores/${id}`, SCORE_BODY)
    expect(response.status).toBe(200)
  })

  test("is refused unless it names this site: Origin must match, or Sec-Fetch-Site be same-origin or none", async () => {
    const { call } = await setup({ user: maintainer })
    const put = (headers: Record<string, string | undefined>) =>
      call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY, headers)
    expect((await put({ origin: undefined })).status).toBe(403)
    expect((await put({ origin: undefined, "sec-fetch-site": "cross-site" })).status).toBe(403)
    expect((await put({ origin: undefined, "sec-fetch-site": "same-site" })).status).toBe(403)
    expect(
      (await put({ origin: "https://evil.example", "sec-fetch-site": "same-origin" })).status,
    ).toBe(403)
    expect((await put({ origin: undefined, "sec-fetch-site": "same-origin" })).status).toBe(200)
    expect((await put({ origin: undefined, "sec-fetch-site": "none" })).status).toBe(200)
    expect((await put({})).status).toBe(200)
  })

  test("covers every route that is not a read: none is reachable without the check", async () => {
    const { app, call } = await setup({ user: null })
    const writes = app.routes.filter(
      (route) =>
        route.method !== "GET" && route.method !== "HEAD" && !route.path.startsWith("/api/auth/"),
    )
    expect(writes.length).toBeGreaterThanOrEqual(4)
    for (const route of writes) {
      const path = route.path.replace(":id", "x").replace(":round", "x")
      const response = await call(route.method, path, SCORE_BODY)
      expect([401, 403]).toContain(response.status)
    }
  })
})

describe("unknown routes", () => {
  test("answer 404, not 500, whatever the method", async () => {
    const { call } = await setup({ user: maintainer })
    for (const [method, path] of [
      ["GET", "/api/nothing"],
      ["GET", "/api/scores/x/y"],
      ["PATCH", "/api/scores/x"],
      ["POST", "/api/scores"],
    ] as const) {
      const response = await call(method, path)
      expect(response.status).toBe(404)
      expect((await response.json()).error).toBe("not-found")
    }
  })
})

describe("the maintainer's evaluator writes", () => {
  test("a star rating is stored as 0 to 1000 and replaced in place", async () => {
    const { call } = await setup({ user: maintainer })
    const put = await call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY)
    expect(put.status).toBe(200)
    expect(await put.json()).toMatchObject({
      id: SCORE_ID,
      evaluator: "davidbasilefilho",
      score: 800,
    })
    await call("PUT", `/api/scores/${SCORE_ID}`, { ...SCORE_BODY, stars: 2.5 })
    const rows = await (await call("GET", "/api/scores")).json()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: SCORE_ID, score: 500, vision: 2, criterion: "layout" })
  })

  test("refuses a rating the dev schema does not allow, an unknown field and a foreign key", async () => {
    const { call } = await setup({ user: maintainer })
    for (const stars of [5.5, -1, 3.3]) {
      expect((await call("PUT", `/api/scores/${SCORE_ID}`, { ...SCORE_BODY, stars })).status).toBe(
        400,
      )
    }
    expect(
      (await call("PUT", `/api/scores/${SCORE_ID}`, { ...SCORE_BODY, criterion: "taste" })).status,
    ).toBe(400)
    expect(
      (await call("PUT", `/api/scores/${SCORE_ID}`, { ...SCORE_BODY, vision: 6 })).status,
    ).toBe(400)
    expect((await call("PUT", `/api/scores/${SCORE_ID}`, { ...SCORE_BODY, extra: 1 })).status).toBe(
      400,
    )
    expect((await call("PUT", "/api/scores/not-the-key", SCORE_BODY)).status).toBe(400)
    expect(await (await call("GET", "/api/scores")).json()).toEqual([])
  })

  test("a note keeps its element, region, pattern tag and the point of the critique it answers", async () => {
    const { call } = await setup({ user: maintainer })
    const put = await call("PUT", `/api/notes/${NOTE_ID}`, NOTE_BODY)
    expect(put.status).toBe(200)
    const [row] = await (await call("GET", "/api/notes")).json()
    expect(row).toMatchObject({
      id: NOTE_ID,
      noteId: "n-abc12345",
      criterion: "layout",
      element: "The dial hour numerals",
      widths: [375],
      region: { x: 12, y: 40, width: 120, height: 48 },
      pattern: "decorative-type",
      about: { evaluator: "blinded-judge-2026-12-15", criterion: "layout", quote: "covers the 12" },
    })
  })

  test("refuses a note the dev schema refuses: a region with two widths, a reply that answers nothing", async () => {
    const { call } = await setup({ user: maintainer })
    const twoWidths = { ...NOTE_BODY, note: { ...NOTE_BODY.note, widths: [375, 768] } }
    expect((await call("PUT", `/api/notes/${NOTE_ID}`, twoWidths)).status).toBe(400)
    const emptyReply = { ...NOTE_BODY, note: { ...NOTE_BODY.note, about: { evaluator: "judge" } } }
    expect((await call("PUT", `/api/notes/${NOTE_ID}`, emptyReply)).status).toBe(400)
    const nameless = { ...NOTE_BODY, note: { ...NOTE_BODY.note, id: undefined } }
    expect((await call("PUT", `/api/notes/${NOTE_ID}`, nameless)).status).toBe(400)
  })

  test("removes what it wrote and says so when nothing is there", async () => {
    const { call } = await setup({ user: maintainer })
    await call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY)
    await call("PUT", `/api/notes/${NOTE_ID}`, NOTE_BODY)
    expect((await call("DELETE", `/api/scores/${SCORE_ID}`)).status).toBe(200)
    expect((await call("DELETE", `/api/scores/${SCORE_ID}`)).status).toBe(404)
    expect((await call("DELETE", `/api/notes/${NOTE_ID}`)).status).toBe(200)
    expect(await (await call("GET", "/api/notes")).json()).toEqual([])
  })
})
