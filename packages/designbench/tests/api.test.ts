import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { criterionScore, decodeEvaluation } from "../../../scripts/benchmark/scores.ts"
import { recordCollaborator, resolveAccess, RECHECK_MS } from "../src/server/access.ts"
import { createApp } from "../src/server/app.ts"
import type { RequestContext } from "../src/server/context.ts"
import { openDb } from "../src/server/d1.ts"
import type { WorkerEnv } from "../src/server/env.ts"
import { editNote, putNote } from "../src/server/evaluations.ts"
import type { SessionUser } from "../src/server/guard.ts"
import type { LiveMessage } from "../src/server/live.ts"
import { AUTOMATIC_RULE, noteKey, scoreKey, statusKey } from "../src/shared/evaluation.ts"
import { GROUP_IDS, HUMAN_GROUP_IDS } from "../src/shared/groups.ts"
import { CRITERION_IDS } from "../src/shared/rubric.ts"
import { migratedD1 } from "./d1.ts"

const ORIGIN = "https://designbench.test"
const MAINTAINER_ID = "39467981"
const SCORE_BODY = {
  round: "2026-12-web-2",
  condition: "holyagent",
  runId: "holyagent-web-r1",
  vision: 2,
  criterion: "look",
  stars: 4,
}
const SCORE_ID = scoreKey(MAINTAINER_ID, "2026-12-web-2", "holyagent", 2, "look")
const NOTE_ID = noteKey(MAINTAINER_ID, "2026-12-web-2", "holyagent", 2, "n-abc12345")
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

/**
 * An app over a migrated database whose session is whatever the test says it is. Access is decided
 * by the real rule over the database's collaborator checks; no GitHub token is stored, so a check
 * past its age is asked again and comes back as no access.
 */
const setup = async (
  options: { user?: SessionUser | null; env?: Partial<WorkerEnv>; now?: () => number } = {},
) => {
  const binding = await migratedD1()
  const env: WorkerEnv = { DB: binding, ...GITHUB, ...options.env }
  const db = openDb(binding)
  const published: Array<LiveMessage> = []
  const context: RequestContext = {
    env,
    db,
    ports: {
      env,
      sessionUser: () => Effect.succeed(options.user ?? null),
      access: (user) =>
        resolveAccess(user, {
          env,
          db,
          token: () => Effect.succeed(null),
          ...(options.now === undefined ? {} : { now: options.now }),
        }),
    },
    authHandler: null,
    publish: (message) => Effect.sync(() => void published.push(message)),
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
  return { app, binding, db, call, published }
}

const maintainer: SessionUser = {
  name: "David",
  githubLogin: "DavidBasileFilho",
  githubId: "39467981",
}
const stranger: SessionUser = { name: "Someone", githubLogin: "someone-else", githubId: "7" }
const collaborator: SessionUser = { name: "Ana", githubLogin: "Ana-Dev", githubId: "4242" }

describe("reads need no login", () => {
  test("scores, notes, statuses and the session answer without a session", async () => {
    const { call } = await setup()
    for (const path of ["/api/scores", "/api/notes", "/api/statuses"]) {
      const response = await call("GET", path)
      expect(response.status).toBe(200)
    }
    const session = await call("GET", "/api/session")
    expect(await session.json()).toEqual({
      configured: true,
      allowedLogin: "davidbasilefilho",
      allowedGithubId: MAINTAINER_ID,
      repository: "davidbasilefilho/holyagent",
      minPermission: AUTOMATIC_RULE,
      user: null,
      role: "reader",
      canEvaluate: false,
    })
  })

  test("the export is a read too, and says what is missing while nothing is scored", async () => {
    const { call } = await setup()
    const response = await call("GET", "/api/export/2026-12-web-2")
    expect(response.status).toBe(409)
    expect((await response.json()).error).toBe("incomplete")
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
      ["PATCH", `/api/notes/${NOTE_ID}`, { note: "New words." }],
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
    expect((await second.json()).error).toBe("not-collaborator")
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
    expect((await response.json()).error).toBe("not-collaborator")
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
    const id = scoreKey("7", "2026-12-web-2", "holyagent", 2, "look")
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
      evaluator: MAINTAINER_ID,
      writer: "davidbasilefilho",
      score: 800,
    })
    await call("PUT", `/api/scores/${SCORE_ID}`, { ...SCORE_BODY, stars: 2.5 })
    const rows = await (await call("GET", "/api/scores")).json()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      id: SCORE_ID,
      score: 500,
      vision: 2,
      criterion: "look",
    })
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

  test("edits the words of a note and keeps its element, scope and position", async () => {
    const { call, published } = await setup({ user: maintainer })
    await call("PUT", `/api/notes/${NOTE_ID}`, NOTE_BODY)
    const [before] = await (await call("GET", "/api/notes")).json()
    const edit = await call("PATCH", `/api/notes/${NOTE_ID}`, {
      note: "The 12 hides behind the badge.",
    })
    expect(edit.status).toBe(200)
    const [after] = await (await call("GET", "/api/notes")).json()
    expect(after).toMatchObject({
      ...before,
      note: "The 12 hides behind the badge.",
      updatedAt: expect.any(Number),
    })
    expect(after.createdAt).toBe(before.createdAt)
    expect(published.at(-1)).toEqual({ topic: "notes", op: "put", id: NOTE_ID })
  })

  test("refuses an edit that is empty or carries anything but the words, and one for a note that is not there", async () => {
    const { call } = await setup({ user: maintainer })
    await call("PUT", `/api/notes/${NOTE_ID}`, NOTE_BODY)
    expect((await call("PATCH", `/api/notes/${NOTE_ID}`, { note: "" })).status).toBe(400)
    expect((await call("PATCH", `/api/notes/${NOTE_ID}`, {})).status).toBe(400)
    const moved = { note: "Moved.", region: { x: 0, y: 0, width: 1, height: 1 } }
    expect((await call("PATCH", `/api/notes/${NOTE_ID}`, moved)).status).toBe(400)
    const other = noteKey(MAINTAINER_ID, "2026-12-web-2", "holyagent", 2, "n-nothere")
    expect((await call("PATCH", `/api/notes/${other}`, { note: "Hello." })).status).toBe(404)
    const [row] = await (await call("GET", "/api/notes")).json()
    expect(row.note).toBe("The 12 collides with the now badge.")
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

describe("collaborators of the repository", () => {
  const ANA_ID = scoreKey("4242", "2026-12-web-2", "holyagent", 2, "look")

  /** Stores Ana's user and a session of hers, the way a sign-in would. */
  const signedIn = (binding: Awaited<ReturnType<typeof migratedD1>>) => {
    const now = Date.now()
    binding.sqlite.exec(
      `INSERT INTO user (id, name, email, email_verified, github_login, github_id, created_at, updated_at)
       VALUES ('user-ana', 'Ana', 'ana@example.test', 1, 'Ana-Dev', '4242', ${now}, ${now})`,
    )
    binding.sqlite.exec(
      `INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id)
       VALUES ('s-ana', ${now + 3_600_000}, 'token-ana', ${now}, ${now}, 'user-ana')`,
    )
  }
  const sessionsOf = (binding: Awaited<ReturnType<typeof migratedD1>>) =>
    (binding.sqlite.query("SELECT count(*) AS n FROM session").get() as { n: number }).n

  test("a recorded maintain collaborator writes under their GitHub id, the score records their login, and the session says so", async () => {
    const { call, db } = await setup({ user: collaborator })
    await Effect.runPromise(recordCollaborator(db, "4242", "Ana-Dev", "maintain", Date.now()))
    const response = await call("PUT", `/api/scores/${ANA_ID}`, SCORE_BODY)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      id: ANA_ID,
      evaluator: "4242",
      writer: "ana-dev",
      score: 800,
    })
    expect(await (await call("GET", "/api/scores")).json()).toMatchObject([
      { id: ANA_ID, evaluator: "4242", writer: "ana-dev" },
    ])
    const session = await (await call("GET", "/api/session")).json()
    expect(session).toMatchObject({
      role: "collaborator",
      canEvaluate: true,
      user: { login: "Ana-Dev", githubId: "4242" },
    })
  })

  test("writes only under their own id, never the maintainer's nor under their login", async () => {
    const { call, db } = await setup({ user: collaborator })
    await Effect.runPromise(recordCollaborator(db, "4242", "Ana-Dev", "admin", Date.now()))
    expect((await call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY)).status).toBe(400)
    const byLogin = scoreKey("ana-dev", "2026-12-web-2", "holyagent", 2, "look")
    expect((await call("PUT", `/api/scores/${byLogin}`, SCORE_BODY)).status).toBe(400)
  })

  test("edits only their own notes, never another evaluator's", async () => {
    const { call, db } = await setup({ user: collaborator })
    await Effect.runPromise(recordCollaborator(db, "4242", "Ana-Dev", "push", Date.now()))
    await Effect.runPromise(putNote(db, MAINTAINER_ID, NOTE_ID, NOTE_BODY))
    const response = await call("PATCH", `/api/notes/${NOTE_ID}`, { note: "Not mine." })
    expect(response.status).toBe(404)
    const refused = await Effect.runPromise(
      Effect.flip(editNote(db, "4242", NOTE_ID, { note: "Not mine either." })),
    )
    expect(refused._tag).toBe("NotFound")
    const [row] = await (await call("GET", "/api/notes")).json()
    expect(row.note).toBe("The 12 collides with the now badge.")
  })

  test("by default a recorded push collaborator writes", async () => {
    const { call, db } = await setup({ user: collaborator })
    await Effect.runPromise(recordCollaborator(db, "4242", "Ana-Dev", "push", Date.now()))
    expect((await call("PUT", `/api/scores/${ANA_ID}`, SCORE_BODY)).status).toBe(200)
  })

  test("a Worker that names maintain refuses a push collaborator, says so, and drops every session at once", async () => {
    const { call, db, binding } = await setup({
      user: collaborator,
      env: { DESIGNBENCH_MIN_PERMISSION: "maintain" },
    })
    signedIn(binding)
    await Effect.runPromise(recordCollaborator(db, "4242", "Ana-Dev", "push", Date.now()))
    expect(sessionsOf(binding)).toBe(1)
    const refused = await call("PUT", `/api/scores/${ANA_ID}`, SCORE_BODY)
    expect(refused.status).toBe(403)
    const body = await refused.json()
    expect(body.error).toBe("not-collaborator")
    expect(body.detail).toContain("maintain access")
    expect(sessionsOf(binding)).toBe(0)
    expect(binding.sqlite.query("SELECT count(*) AS n FROM user").get()).toEqual({ n: 0 })
    expect(binding.sqlite.query("SELECT count(*) AS n FROM collaborators").get()).toEqual({ n: 0 })
    expect(await (await call("GET", "/api/scores")).json()).toEqual([])
    expect((await (await call("GET", "/api/session")).json()).minPermission).toBe("maintain")
  })

  test("without a named minimum the refusal and the session name the owner rule", async () => {
    const { call } = await setup({ user: stranger })
    const refused = await call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY)
    expect((await refused.json()).detail).toContain(AUTOMATIC_RULE)
  })

  test("a check older than a minute is asked again; access gone means no write and no session", async () => {
    expect(RECHECK_MS).toBe(60_000)
    const checkedAt = Date.now()
    const fresh = await setup({ user: collaborator, now: () => checkedAt + RECHECK_MS - 1 })
    await Effect.runPromise(recordCollaborator(fresh.db, "4242", "Ana-Dev", "maintain", checkedAt))
    expect((await fresh.call("PUT", `/api/scores/${ANA_ID}`, SCORE_BODY)).status).toBe(200)

    const stale = await setup({ user: collaborator, now: () => checkedAt + RECHECK_MS + 1 })
    signedIn(stale.binding)
    await Effect.runPromise(recordCollaborator(stale.db, "4242", "Ana-Dev", "maintain", checkedAt))
    expect((await stale.call("PUT", `/api/scores/${ANA_ID}`, SCORE_BODY)).status).toBe(403)
    expect(sessionsOf(stale.binding)).toBe(0)
    // The account that lost its access is forgotten, so the next request does not even ask.
    expect((await (await stale.call("GET", "/api/session")).json()).role).toBe("reader")
  })

  test("a reader's export names the maintainer, and a login names the account that wrote under it", async () => {
    const { call, db } = await setup({ user: collaborator })
    await Effect.runPromise(recordCollaborator(db, "4242", "Ana-Dev", "maintain", Date.now()))
    await call("PUT", `/api/scores/${ANA_ID}`, SCORE_BODY)
    const byLogin = await call("GET", "/api/export/2026-12-web-2?evaluator=Ana-Dev")
    expect(byLogin.status).toBe(409)
    expect((await byLogin.json()).detail).toContain("gaps")
    const byDefault = await call("GET", "/api/export/2026-12-web-2")
    expect((await byDefault.json()).detail).toBe(
      `${MAINTAINER_ID} has scored nothing in 2026-12-web-2`,
    )
  })
})

describe("the order of groups and the statuses", () => {
  test("a group is refused until every one before it is scored, stars and comparison both", async () => {
    const { call } = await setup({ user: maintainer })
    const second = GROUP_IDS[1] ?? ""
    const id = scoreKey(MAINTAINER_ID, "2026-12-web-2", "holyagent", 2, second)
    const early = await call("PUT", `/api/scores/${id}`, { ...SCORE_BODY, criterion: second })
    expect(early.status).toBe(409)
    expect((await early.json()).error).toBe("out-of-order")
    // Stars alone leave the first group unfinished: it has no comparison with the baseline yet.
    expect((await call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY)).status).toBe(200)
    expect(
      (await call("PUT", `/api/scores/${id}`, { ...SCORE_BODY, criterion: second })).status,
    ).toBe(409)
    expect(
      (await call("PUT", `/api/scores/${SCORE_ID}`, { ...SCORE_BODY, versus: "better" })).status,
    ).toBe(200)
    expect(
      (await call("PUT", `/api/scores/${id}`, { ...SCORE_BODY, criterion: second })).status,
    ).toBe(200)
  })

  test("a comparison with the baseline is stored with the group's stars and kept when the stars change", async () => {
    const { call } = await setup({ user: maintainer })
    const put = await call("PUT", `/api/scores/${SCORE_ID}`, { ...SCORE_BODY, versus: "worse" })
    expect(put.status).toBe(200)
    expect(await put.json()).toMatchObject({ criterion: "look", score: 800, versus: "worse" })
    const restarred = await call("PUT", `/api/scores/${SCORE_ID}`, { ...SCORE_BODY, stars: 2 })
    expect(await restarred.json()).toMatchObject({ score: 400, versus: "worse" })
    const [row] = await (await call("GET", "/api/scores")).json()
    expect(row).toMatchObject({ score: 400, versus: "worse" })
    expect(
      (await call("PUT", `/api/scores/${SCORE_ID}`, { ...SCORE_BODY, versus: "same" })).status,
    ).toBe(400)
  })

  test("a score is written for a group, not for one of the judge's criteria", async () => {
    const { call } = await setup({ user: maintainer })
    const id = scoreKey(MAINTAINER_ID, "2026-12-web-2", "holyagent", 2, "contrast")
    const refused = await call("PUT", `/api/scores/${id}`, { ...SCORE_BODY, criterion: "contrast" })
    expect(refused.status).toBe(400)
  })

  test("a vision is marked to revisit at any time, and evaluated only once every group is scored", async () => {
    const { call } = await setup({ user: maintainer })
    const id = statusKey(MAINTAINER_ID, "2026-12-web-2", "holyagent", 2)
    const body = {
      round: "2026-12-web-2",
      condition: "holyagent",
      runId: "holyagent-web-r1",
      vision: 2,
    }
    const done = await call("PUT", `/api/statuses/${id}`, { ...body, status: "done" })
    expect(done.status).toBe(409)
    expect((await done.json()).error).toBe("incomplete")
    expect((await call("PUT", `/api/statuses/${id}`, { ...body, status: "revisit" })).status).toBe(
      200,
    )
    expect(await (await call("GET", "/api/statuses")).json()).toMatchObject([
      { id, status: "revisit", vision: 2 },
    ])
    expect((await call("DELETE", `/api/statuses/${id}`)).status).toBe(200)
    expect(await (await call("GET", "/api/statuses")).json()).toEqual([])
  })

  test("every stored change is told to the open pages, and a refused one is not", async () => {
    const { call, published } = await setup({ user: maintainer })
    await call("PUT", `/api/scores/${SCORE_ID}`, SCORE_BODY)
    await call("PUT", `/api/notes/${NOTE_ID}`, NOTE_BODY)
    await call("PUT", `/api/scores/${SCORE_ID}`, { ...SCORE_BODY, stars: 9 })
    expect(published).toEqual([
      { topic: "scores", op: "put", id: SCORE_ID },
      { topic: "notes", op: "put", id: NOTE_ID },
    ])
  })
})

describe("a terminal round's evaluation", () => {
  const ROUND = "2026-12-tui-1"
  const RUN = "holyagent-tui-r1"
  const NOTE = {
    id: "n-term0001",
    element: "Timeline hours",
    criterion: "layout",
    note: "The last hours hide behind the footer.",
    sizes: ["80x24"],
    region: { x: 19.2, y: 20, width: 96, height: 60 },
  }
  const noteBody = (note: object) => ({
    round: ROUND,
    condition: "holyagent",
    runId: RUN,
    vision: 1,
    note,
  })
  const noteId = (id: string) => noteKey(MAINTAINER_ID, ROUND, "holyagent", 1, id)

  /** Scores every group of every vision of one run of a round, in order, each against the baseline. */
  const scoreRun = async (
    call: Awaited<ReturnType<typeof setup>>["call"],
    round: string,
    runId: string,
  ) => {
    for (const vision of [1, 2, 3, 4, 5])
      for (const criterion of HUMAN_GROUP_IDS) {
        const id = scoreKey(MAINTAINER_ID, round, "holyagent", vision, criterion)
        const put = await call("PUT", `/api/scores/${id}`, {
          round,
          condition: "holyagent",
          runId,
          vision,
          criterion,
          stars: 3.5,
          versus: "better",
        })
        expect(put.status).toBe(200)
      }
  }

  test("a note keeps the terminal size it is on, with its region", async () => {
    const { call } = await setup({ user: maintainer })
    const put = await call("PUT", `/api/notes/${noteId(NOTE.id)}`, noteBody(NOTE))
    expect(put.status).toBe(200)
    expect(await put.json()).toMatchObject({ sizes: ["80x24"], region: NOTE.region })
    const [row] = await (await call("GET", "/api/notes")).json()
    expect(row).toMatchObject({ noteId: NOTE.id, sizes: ["80x24"], region: NOTE.region })
    expect(row.widths).toBeUndefined()
  })

  test("a note names terminal sizes or web widths, and a region needs the one size it is drawn on", async () => {
    const { call } = await setup({ user: maintainer })
    const both = noteBody({ ...NOTE, widths: [375] })
    expect((await call("PUT", `/api/notes/${noteId(NOTE.id)}`, both)).status).toBe(400)
    const twoSizes = noteBody({ ...NOTE, sizes: ["80x24", "120x40"] })
    expect((await call("PUT", `/api/notes/${noteId(NOTE.id)}`, twoSizes)).status).toBe(400)
    const everySize = { ...NOTE, sizes: undefined, region: undefined }
    expect((await call("PUT", `/api/notes/${noteId(NOTE.id)}`, noteBody(everySize))).status).toBe(
      200,
    )
  })

  test("is exported as a human evaluation of the terminal rubric that the benchmark decodes, sizes included", async () => {
    const { call } = await setup({ user: maintainer })
    await scoreRun(call, ROUND, RUN)
    await call("PUT", `/api/notes/${noteId(NOTE.id)}`, noteBody(NOTE))
    const response = await call("GET", `/api/export/${ROUND}`)
    expect(response.status).toBe(200)
    const exported = await response.json()
    const decoded = await Effect.runPromise(
      decodeEvaluation("human/export.json", JSON.stringify(exported.evaluation)),
    )
    expect(decoded).toMatchObject({
      category: "tui",
      rubric: "tui-v1",
      evaluator: { kind: "human" },
    })
    expect(decoded.runs.map((run) => run.runId)).toEqual([RUN])
    expect(decoded.runs[0]?.visions[0]?.groups?.feel).toEqual({ score: 700, versus: "better" })
    expect(criterionScore(decoded.runs[0]!.visions[0]!, "motion")).toBe(700)
    expect(decoded.runs[0]?.visions[0]?.elementNotes).toEqual([
      expect.objectContaining({
        id: NOTE.id,
        element: "Timeline hours",
        sizes: ["80x24"],
        region: NOTE.region,
      }),
    ])
  }, 30_000)

  test("a web round is still exported as web-v1 with its widths", async () => {
    const { call } = await setup({ user: maintainer })
    await scoreRun(call, "2026-12-web-2", "holyagent-web-r1")
    await call("PUT", `/api/notes/${NOTE_ID}`, NOTE_BODY)
    const exported = await (await call("GET", "/api/export/2026-12-web-2")).json()
    const decoded = await Effect.runPromise(
      decodeEvaluation("human/export.json", JSON.stringify(exported.evaluation)),
    )
    expect(decoded).toMatchObject({ category: "web", rubric: "web-v1" })
    expect(decoded.runs[0]?.visions[1]?.elementNotes[0]).toMatchObject({
      widths: [375],
      region: { x: 12, y: 40, width: 120, height: 48 },
    })
  }, 30_000)

  test("scoring out of order names the group still to score", async () => {
    const { call } = await setup({ user: maintainer })
    const body = {
      round: ROUND,
      condition: "holyagent",
      runId: RUN,
      vision: 1,
      stars: 3,
      versus: "equal",
    }
    // The first group is scored; the third is refused until the second is.
    const first = scoreKey(MAINTAINER_ID, ROUND, "holyagent", 1, "look")
    expect((await call("PUT", `/api/scores/${first}`, { ...body, criterion: "look" })).status).toBe(
      200,
    )
    const id = scoreKey(MAINTAINER_ID, ROUND, "holyagent", 1, "adapts")
    const early = await call("PUT", `/api/scores/${id}`, { ...body, criterion: "adapts" })
    expect(early.status).toBe(409)
    expect((await early.json()).detail).toBe("score Layout first: groups are scored in order")
  })
})

describe("the groups a person scores, stored and exported", () => {
  const ROUND = "2026-12-web-2"
  const scoreAll = async (
    call: Awaited<ReturnType<typeof setup>>["call"],
    runId: string,
    versusOf: (group: string) => string | undefined = () => "equal",
  ) => {
    for (const vision of [1, 2, 3, 4, 5])
      for (const criterion of HUMAN_GROUP_IDS) {
        const id = scoreKey(MAINTAINER_ID, ROUND, "holyagent", vision, criterion)
        const versus = versusOf(criterion)
        const put = await call("PUT", `/api/scores/${id}`, {
          round: ROUND,
          condition: "holyagent",
          runId,
          vision,
          criterion,
          stars: 4,
          ...(versus === undefined ? {} : { versus }),
        })
        // A group without a comparison leaves the ones after it refused, which the test expects.
        if (versus !== undefined) expect(put.status).toBe(200)
      }
  }

  test("an export carries the groups with their comparison, and each criterion the score of its group", async () => {
    const { call } = await setup({ user: maintainer })
    await scoreAll(call, "holyagent-web-r1", (group) => (group === "feel" ? "worse" : "better"))
    const exported = await (await call("GET", `/api/export/${ROUND}`)).json()
    const decoded = await Effect.runPromise(
      decodeEvaluation("human/export.json", JSON.stringify(exported.evaluation)),
    )
    const vision = decoded.runs[0]?.visions[2]
    expect(vision?.groups).toEqual({
      look: { score: 800, versus: "better" },
      arrangement: { score: 800, versus: "better" },
      adapts: { score: 800, versus: "better" },
      feel: { score: 800, versus: "worse" },
    })
    // The person never sees the brief: none of its criteria is in the file, and they are no 0.
    expect(CRITERION_IDS.map((id) => criterionScore(vision!, id))).toEqual(
      CRITERION_IDS.map((id) => (id === "brief-fit" || id === "distinctness" ? undefined : 800)),
    )
  }, 30_000)

  test("an export leaves out a score stored under the Brief", async () => {
    const { call, binding } = await setup({ user: maintainer })
    await scoreAll(call, "holyagent-web-r1")
    binding.sqlite.exec(
      `INSERT INTO human_scores (id, evaluator, round, run_id, condition, vision, criterion, score, versus, writer, updated_at)
       VALUES ('${scoreKey(MAINTAINER_ID, ROUND, "holyagent", 1, "brief")}', '${MAINTAINER_ID}', '${ROUND}', 'holyagent-web-r1', 'holyagent', 1, 'brief', 200, 'worse', 'davidbasilefilho', ${Date.now()})`,
    )
    const response = await call("GET", `/api/export/${ROUND}`)
    expect(response.status).toBe(200)
    const vision = (await response.json()).evaluation.runs[0].visions[0]
    expect(Object.keys(vision.groups)).toEqual(["look", "arrangement", "adapts", "feel"])
    expect(vision.criteria["brief-fit"]).toBeUndefined()
  }, 30_000)

  test("an export is refused while a group still lacks its comparison, naming how many scores are missing", async () => {
    const { call } = await setup({ user: maintainer })
    await scoreAll(call, "holyagent-web-r1", (group) => (group === "feel" ? undefined : "equal"))
    const response = await call("GET", `/api/export/${ROUND}`)
    expect(response.status).toBe(409)
    expect((await response.json()).detail).toBe(
      "the evaluation has gaps: holyagent-web-r1 lacks 5 of 20 scores",
    )
  }, 30_000)

  test.each(["all", "arrangement"])(
    "a note on %s is kept with it, and exported",
    async (criterion) => {
      const { call } = await setup({ user: maintainer })
      const put = await call("PUT", `/api/notes/${NOTE_ID}`, {
        ...NOTE_BODY,
        note: { ...NOTE_BODY.note, criterion, about: undefined },
      })
      expect(put.status).toBe(200)
      expect((await (await call("GET", "/api/notes")).json())[0]).toMatchObject({
        criterion,
      })
      await scoreAll(call, "holyagent-web-r1")
      const exported = await (await call("GET", `/api/export/${ROUND}`)).json()
      expect(exported.evaluation.runs[0].visions[1].elementNotes[0].criterion).toBe(criterion)
    },
    30_000,
  )

  test("scores saved before groups stay readable and a run of them still exports by criterion", async () => {
    const { call, binding } = await setup({ user: maintainer })
    const now = Date.now()
    for (const vision of [1, 2, 3, 4, 5])
      for (const criterion of CRITERION_IDS)
        binding.sqlite.exec(
          `INSERT INTO human_scores (id, evaluator, round, run_id, condition, vision, criterion, score, writer, updated_at)
           VALUES ('${scoreKey(MAINTAINER_ID, ROUND, "baseline", vision, criterion)}', '${MAINTAINER_ID}', '${ROUND}', 'baseline-web-r1', 'baseline', ${vision}, '${criterion}', 600, 'davidbasilefilho', ${now})`,
        )
    const rows = await (await call("GET", "/api/scores")).json()
    expect(rows).toHaveLength(75)
    expect(rows[0]).toMatchObject({ condition: "baseline", score: 600 })
    expect(rows[0].versus).toBeUndefined()
    await scoreAll(call, "holyagent-web-r1")
    const exported = await (await call("GET", `/api/export/${ROUND}`)).json()
    const decoded = await Effect.runPromise(
      decodeEvaluation("human/export.json", JSON.stringify(exported.evaluation)),
    )
    const byRun = Object.fromEntries(decoded.runs.map((run) => [run.runId, run]))
    expect(byRun["baseline-web-r1"]?.visions[0]?.groups).toBeUndefined()
    expect(criterionScore(byRun["baseline-web-r1"]!.visions[0]!, "motion")).toBe(600)
    expect(byRun["holyagent-web-r1"]?.visions[0]?.groups?.feel?.score).toBe(800)
  }, 30_000)

  test("a vision is evaluated once its four groups have their stars and comparison", async () => {
    const { call } = await setup({ user: maintainer })
    const id = statusKey(MAINTAINER_ID, ROUND, "holyagent", 2)
    const body = { round: ROUND, condition: "holyagent", runId: "holyagent-web-r1", vision: 2 }
    for (const criterion of HUMAN_GROUP_IDS) {
      const score = scoreKey(MAINTAINER_ID, ROUND, "holyagent", 2, criterion)
      await call("PUT", `/api/scores/${score}`, { ...SCORE_BODY, criterion, versus: "equal" })
    }
    expect((await call("PUT", `/api/statuses/${id}`, { ...body, status: "done" })).status).toBe(200)
  })

  test("a score saved under the Brief does not count toward a vision being evaluated", async () => {
    const { call, binding } = await setup({ user: maintainer })
    const id = statusKey(MAINTAINER_ID, ROUND, "holyagent", 2)
    const body = { round: ROUND, condition: "holyagent", runId: "holyagent-web-r1", vision: 2 }
    binding.sqlite.exec(
      `INSERT INTO human_scores (id, evaluator, round, run_id, condition, vision, criterion, score, versus, writer, updated_at)
       VALUES ('${scoreKey(MAINTAINER_ID, ROUND, "holyagent", 2, "brief")}', '${MAINTAINER_ID}', '${ROUND}', 'holyagent-web-r1', 'holyagent', 2, 'brief', 800, 'better', 'davidbasilefilho', ${Date.now()})`,
    )
    for (const criterion of ["look", "arrangement", "adapts"]) {
      const score = scoreKey(MAINTAINER_ID, ROUND, "holyagent", 2, criterion)
      await call("PUT", `/api/scores/${score}`, { ...SCORE_BODY, criterion, versus: "equal" })
    }
    const early = await call("PUT", `/api/statuses/${id}`, { ...body, status: "done" })
    expect(early.status).toBe(409)
    expect((await early.json()).detail).toBe("1 of 4 groups are still unscored")
    const feel = scoreKey(MAINTAINER_ID, ROUND, "holyagent", 2, "feel")
    await call("PUT", `/api/scores/${feel}`, { ...SCORE_BODY, criterion: "feel", versus: "equal" })
    expect((await call("PUT", `/api/statuses/${id}`, { ...body, status: "done" })).status).toBe(200)
  })

  test("a score under the Brief does not stop a person from clearing their last group", async () => {
    const { call, binding } = await setup({ user: maintainer })
    binding.sqlite.exec(
      `INSERT INTO human_scores (id, evaluator, round, run_id, condition, vision, criterion, score, versus, writer, updated_at)
       VALUES ('${scoreKey(MAINTAINER_ID, ROUND, "holyagent", 2, "brief")}', '${MAINTAINER_ID}', '${ROUND}', 'holyagent-web-r1', 'holyagent', 2, 'brief', 800, 'better', 'davidbasilefilho', ${Date.now()})`,
    )
    for (const criterion of HUMAN_GROUP_IDS) {
      const score = scoreKey(MAINTAINER_ID, ROUND, "holyagent", 2, criterion)
      await call("PUT", `/api/scores/${score}`, { ...SCORE_BODY, criterion, versus: "equal" })
    }
    const feel = scoreKey(MAINTAINER_ID, ROUND, "holyagent", 2, "feel")
    expect((await call("DELETE", `/api/scores/${feel}`)).status).toBe(200)
  })

  test("only the last scored group can be cleared, so no gap opens", async () => {
    const { call } = await setup({ user: maintainer })
    for (const criterion of ["look", "arrangement"]) {
      const score = scoreKey(MAINTAINER_ID, ROUND, "holyagent", 2, criterion)
      await call("PUT", `/api/scores/${score}`, { ...SCORE_BODY, criterion, versus: "equal" })
    }
    const first = scoreKey(MAINTAINER_ID, ROUND, "holyagent", 2, "look")
    const second = scoreKey(MAINTAINER_ID, ROUND, "holyagent", 2, "arrangement")
    expect((await call("DELETE", `/api/scores/${first}`)).status).toBe(409)
    expect((await call("DELETE", `/api/scores/${second}`)).status).toBe(200)
    expect((await call("DELETE", `/api/scores/${first}`)).status).toBe(200)
  })
})
