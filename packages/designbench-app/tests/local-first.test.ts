import { Database } from "bun:sqlite"
import { describe, expect, test } from "bun:test"

import { createBrowserWASQLitePersistence } from "@tanstack/browser-db-sqlite-persistence"
import { QueryClient } from "@tanstack/react-query"

import { createApiClient, WriteFailed } from "../src/db/api.ts"
import { createCollections } from "../src/db/collections.ts"
import type { RoundRow } from "../src/shared/data.ts"
import { scoreKey } from "../src/shared/evaluation.ts"
import type { NoteRow, ScoreRow } from "../src/shared/evaluation.ts"

/** The browser database handle of the persistence package, over `bun:sqlite` instead of OPFS. */
const memoryDatabase = () => {
  const sqlite = new Database(":memory:")
  return {
    execute: async <T>(sql: string, params: ReadonlyArray<unknown> = []) =>
      sqlite.query(sql).all(...(params as Array<never>)) as ReadonlyArray<T>,
    close: () => sqlite.close(),
  }
}

const round = (id: string): RoundRow => ({
  id,
  type: "web",
  invalid: null,
  verdict: "baseline",
  verdictSource: "margin",
  margin: 25,
  judge: { kind: "judge", id: "judge" },
  scores: { baseline: 800, holyagent: 640 },
  gates: { baseline: null, holyagent: null },
  holyagent: null,
  judgeKit: null,
  origins: [],
  startedAt: "2026-12-15T00:00:00Z",
  contentHash: "x",
})

/** A fetch that serves the static JSON and the API from tables the test controls. */
const site = (state: {
  rounds: Array<RoundRow>
  scores: Array<ScoreRow>
  notes?: Array<NoteRow>
  refuse?: { status: number; error: string }
  offline?: boolean
  hold?: boolean
}) => {
  const requests: Array<string> = []
  const respond = async (input: string, init?: RequestInit): Promise<Response> => {
    requests.push(
      `${init?.method ?? "GET"} ${input}${typeof init?.body === "string" ? ` ${init.body}` : ""}`,
    )
    if (state.offline) throw new TypeError("offline")
    if (state.hold) return new Promise<Response>(() => {})
    if (input === "/data/rounds.json") return Response.json(state.rounds)
    if (input.startsWith("/data/")) return Response.json([])
    if (input === "/api/notes") return Response.json(state.notes ?? [])
    if (input === "/api/scores" && (init?.method ?? "GET") === "GET")
      return Response.json(state.scores)
    if ((init?.method ?? "GET") === "GET") return Response.json({})
    if (state.refuse !== undefined)
      return Response.json(
        { error: state.refuse.error, detail: "refused" },
        { status: state.refuse.status },
      )
    const body = JSON.parse(init?.body as string) as { stars: number } & Omit<ScoreRow, "score">
    if (init?.method === "PUT") {
      const id = decodeURIComponent(input.replace("/api/scores/", ""))
      state.scores = [
        ...state.scores.filter((row) => row.id !== id),
        {
          ...body,
          id,
          evaluator: "39467981",
          writer: "davidbasilefilho",
          score: body.stars * 200,
          updatedAt: 1,
        } as ScoreRow,
      ]
    }
    return Response.json({})
  }
  return { requests, respond }
}

const collectionsOver = (
  database: ReturnType<typeof memoryDatabase>,
  respond: (input: string, init?: RequestInit) => Promise<Response>,
) => {
  const queryClient = new QueryClient()
  const originalFetch = globalThis.fetch
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) =>
    respond(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      init,
    )) as typeof fetch
  const collections = createCollections(
    queryClient,
    createApiClient(respond),
    createBrowserWASQLitePersistence({ database }),
  )
  return { collections, restore: () => (globalThis.fetch = originalFetch) }
}

const readyOrTimeout = async (
  collection: { status: string; toArray: Array<unknown>; startSyncImmediate: () => void },
  ms: number,
) => {
  collection.startSyncImmediate()
  const end = Date.now() + ms
  while (collection.status !== "ready" && Date.now() < end) await Bun.sleep(5)
  return collection.status
}

describe("a later visit renders from the restored rows", () => {
  test("the first visit fills the cache, the second is ready from it while the network never answers", async () => {
    const database = memoryDatabase()
    const first = site({ rounds: [round("2026-12-web-2"), round("2026-12-web-1")], scores: [] })
    const visit = collectionsOver(database, first.respond)
    expect(await readyOrTimeout(visit.collections.rounds, 3000)).toBe("ready")
    expect(visit.collections.rounds.toArray.map((row) => row.id).toSorted()).toEqual([
      "2026-12-web-1",
      "2026-12-web-2",
    ])
    await visit.collections.rounds.cleanup()
    visit.restore()

    // A new page load: new collections over the same database, and a network that never answers.
    const later = site({ rounds: [], scores: [], hold: true })
    const revisit = collectionsOver(database, later.respond)
    expect(await readyOrTimeout(revisit.collections.rounds, 3000)).toBe("ready")
    expect(revisit.collections.rounds.toArray.map((row) => row.id).toSorted()).toEqual([
      "2026-12-web-1",
      "2026-12-web-2",
    ])
    revisit.restore()
  })

  test("an empty cache waits for the network instead of showing an empty list", async () => {
    const database = memoryDatabase()
    const held = site({ rounds: [round("2026-12-web-2")], scores: [], hold: true })
    const visit = collectionsOver(database, held.respond)
    expect(await readyOrTimeout(visit.collections.rounds, 300)).not.toBe("ready")
    visit.restore()
  })
})

describe("the evaluator's writes are optimistic", () => {
  const row = (score: number): ScoreRow => ({
    id: scoreKey("39467981", "2026-12-web-2", "holyagent", 1, "motion"),
    evaluator: "39467981",
    writer: "davidbasilefilho",
    round: "2026-12-web-2",
    condition: "holyagent",
    runId: "holyagent-web-r1",
    vision: 1,
    criterion: "motion",
    score,
    updatedAt: 0,
  })

  test("a star shows at once and is kept when the server accepts it", async () => {
    const state = { rounds: [], scores: [] as Array<ScoreRow> }
    const network = site(state)
    const visit = collectionsOver(memoryDatabase(), network.respond)
    await readyOrTimeout(visit.collections.humanScores, 3000)
    const transaction = visit.collections.humanScores.insert(row(800))
    // Before the server has answered, the row is already there.
    expect(visit.collections.humanScores.get(row(800).id)?.score).toBe(800)
    await transaction.when("settled")
    expect(visit.collections.humanScores.get(row(800).id)?.score).toBe(800)
    expect(network.requests.some((request) => request.startsWith("PUT /api/scores/"))).toBe(true)
    visit.restore()
  })

  test("a refused write rolls the star back", async () => {
    const state = {
      rounds: [],
      scores: [] as Array<ScoreRow>,
      refuse: { status: 403, error: "not-maintainer" },
    }
    const network = site(state)
    const visit = collectionsOver(memoryDatabase(), network.respond)
    await readyOrTimeout(visit.collections.humanScores, 3000)
    const transaction = visit.collections.humanScores.insert(row(800))
    expect(visit.collections.humanScores.get(row(800).id)?.score).toBe(800)
    const failure = await transaction.when("settled").then(
      () => undefined,
      (error: unknown) => error,
    )
    expect(failure).toBeInstanceOf(WriteFailed)
    expect((failure as WriteFailed).reason).toBe("not-maintainer")
    expect(visit.collections.humanScores.get(row(800).id)).toBeUndefined()
    visit.restore()
  })

  test("a refused update restores the earlier star", async () => {
    const state = { rounds: [], scores: [row(400)] as Array<ScoreRow> }
    const network = site(state)
    const visit = collectionsOver(memoryDatabase(), network.respond)
    await readyOrTimeout(visit.collections.humanScores, 3000)
    expect(visit.collections.humanScores.get(row(400).id)?.score).toBe(400)
    state.scores = [row(400)]
    Object.assign(state, { refuse: { status: 401, error: "signed-out" } })
    const transaction = visit.collections.humanScores.update(row(400).id, (draft) => {
      draft.score = 1000
    })
    expect(visit.collections.humanScores.get(row(400).id)?.score).toBe(1000)
    await transaction.when("settled").catch(() => undefined)
    expect(visit.collections.humanScores.get(row(400).id)?.score).toBe(400)
    visit.restore()
  })

  test("an edit to a note shows at once and goes out as its new words alone", async () => {
    const saved: NoteRow = {
      id: "39467981:2026-12-web-2:holyagent:1:n1",
      noteId: "n1",
      evaluator: "39467981",
      round: "2026-12-web-2",
      condition: "holyagent",
      runId: "holyagent-web-r1",
      vision: 1,
      criterion: "look",
      element: 'Button "Start"',
      note: "Too small.",
      widths: [1280],
      region: { x: 1, y: 2, width: 3, height: 4 },
      selector: "button",
      createdAt: 1,
      updatedAt: 1,
    }
    const network = site({ rounds: [], scores: [], notes: [saved] })
    const visit = collectionsOver(memoryDatabase(), network.respond)
    await readyOrTimeout(visit.collections.humanNotes, 3000)
    const transaction = visit.collections.humanNotes.update(saved.id, (draft) => {
      draft.note = "Too small to hit."
    })
    expect(visit.collections.humanNotes.get(saved.id)?.note).toBe("Too small to hit.")
    await transaction.when("settled")
    const written = network.requests.filter((request) => !request.startsWith("GET "))
    expect(written).toEqual([
      `PATCH /api/notes/${encodeURIComponent(saved.id)} {"note":"Too small to hit."}`,
    ])
    visit.restore()
  })

  test("a comparison with the baseline shows at once, travels with the stars and rolls back when refused", async () => {
    const group = { ...row(600), criterion: "look" }
    group.id = scoreKey("39467981", "2026-12-web-2", "holyagent", 1, "look")
    const state = { rounds: [], scores: [group] as Array<ScoreRow> }
    const network = site(state)
    const visit = collectionsOver(memoryDatabase(), network.respond)
    await readyOrTimeout(visit.collections.humanScores, 3000)
    const marked = visit.collections.humanScores.update(group.id, (draft) => {
      draft.versus = "better"
    })
    expect(visit.collections.humanScores.get(group.id)?.versus).toBe("better")
    await marked.when("settled")
    expect(visit.collections.humanScores.get(group.id)?.versus).toBe("better")
    expect(state.scores[0]).toMatchObject({ criterion: "look", score: 600, versus: "better" })

    Object.assign(state, { refuse: { status: 401, error: "signed-out" } })
    const refused = visit.collections.humanScores.update(group.id, (draft) => {
      draft.versus = "worse"
    })
    expect(visit.collections.humanScores.get(group.id)?.versus).toBe("worse")
    await refused.when("settled").catch(() => undefined)
    expect(visit.collections.humanScores.get(group.id)?.versus).toBe("better")
    visit.restore()
  })
})
