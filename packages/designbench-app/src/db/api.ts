import type { NoteRow, ScoreRow, SessionInfo, StatusRow } from "../shared/evaluation.ts"
import { scoreToStars } from "../shared/evaluation.ts"
import { READ_LIMIT_MS } from "./read.ts"

/** A write the server refused or could not make; the optimistic change it came from is rolled back. */
export class WriteFailed extends Error {
  /** The HTTP status of the refusal. */
  readonly status: number
  /**
   * The server's reason: `signed-out`, `not-collaborator`, `auth-not-configured`, `out-of-order`,
   * ...
   */
  readonly reason: string

  constructor(status: number, reason: string, detail: string) {
    super(detail)
    this.name = "WriteFailed"
    this.status = status
    this.reason = reason
  }
}

/** How the evaluator collections reach the API; tests give them their own `fetch`. */
export interface ApiClient {
  readonly session: () => Promise<SessionInfo>
  readonly scores: () => Promise<Array<ScoreRow>>
  readonly notes: () => Promise<Array<NoteRow>>
  readonly putScore: (row: ScoreRow) => Promise<void>
  readonly deleteScore: (id: string) => Promise<void>
  readonly putNote: (row: NoteRow) => Promise<void>
  readonly editNote: (id: string, note: string) => Promise<void>
  readonly deleteNote: (id: string) => Promise<void>
  readonly statuses: () => Promise<Array<StatusRow>>
  readonly putStatus: (row: StatusRow) => Promise<void>
  readonly deleteStatus: (id: string) => Promise<void>
}

/** The shape of a server refusal. */
interface Refusal {
  readonly error?: string
  readonly detail?: string
}

/** Creates the client of the site's own API over a `fetch`. */
export const createApiClient = (
  request: (input: string, init?: RequestInit) => Promise<Response> = (input, init) =>
    fetch(input, init),
): ApiClient => {
  const send = async (method: string, path: string, body?: unknown): Promise<unknown> => {
    const response = await request(path, {
      method,
      credentials: "same-origin",
      // A write still goes out when the page reloads or closes right after it.
      keepalive: method !== "GET",
      ...(method === "GET" ? { signal: AbortSignal.timeout(READ_LIMIT_MS) } : {}),
      headers: body === undefined ? {} : { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    if (!response.ok) {
      const refusal = (await response.json().catch(() => ({}))) as Refusal
      throw new WriteFailed(
        response.status,
        refusal.error ?? "failed",
        refusal.detail ?? `the server answered ${response.status}`,
      )
    }
    return response.json()
  }
  return {
    session: async () => (await send("GET", "/api/session")) as SessionInfo,
    scores: async () => (await send("GET", "/api/scores")) as Array<ScoreRow>,
    notes: async () => (await send("GET", "/api/notes")) as Array<NoteRow>,
    putScore: async (row) => {
      await send("PUT", `/api/scores/${encodeURIComponent(row.id)}`, {
        round: row.round,
        condition: row.condition,
        runId: row.runId,
        vision: row.vision,
        criterion: row.criterion,
        stars: scoreToStars(row.score),
        ...(row.versus === undefined ? {} : { versus: row.versus }),
      })
    },
    deleteScore: async (id) => {
      await send("DELETE", `/api/scores/${encodeURIComponent(id)}`)
    },
    putNote: async (row) => {
      await send("PUT", `/api/notes/${encodeURIComponent(row.id)}`, {
        round: row.round,
        condition: row.condition,
        runId: row.runId,
        vision: row.vision,
        note: {
          id: row.noteId,
          element: row.element,
          criterion: row.criterion,
          note: row.note,
          ...(row.widths === undefined ? {} : { widths: row.widths }),
          ...(row.sizes === undefined ? {} : { sizes: row.sizes }),
          ...(row.region === undefined ? {} : { region: row.region }),
          ...(row.selector === undefined ? {} : { selector: row.selector }),
          ...(row.pattern === undefined ? {} : { pattern: row.pattern }),
          ...(row.about === undefined ? {} : { about: row.about }),
        },
      })
    },
    editNote: async (id, note) => {
      await send("PATCH", `/api/notes/${encodeURIComponent(id)}`, { note })
    },
    deleteNote: async (id) => {
      await send("DELETE", `/api/notes/${encodeURIComponent(id)}`)
    },
    statuses: async () => (await send("GET", "/api/statuses")) as Array<StatusRow>,
    putStatus: async (row) => {
      await send("PUT", `/api/statuses/${encodeURIComponent(row.id)}`, {
        round: row.round,
        condition: row.condition,
        runId: row.runId,
        vision: row.vision,
        status: row.status,
      })
    },
    deleteStatus: async (id) => {
      await send("DELETE", `/api/statuses/${encodeURIComponent(id)}`)
    },
  }
}
