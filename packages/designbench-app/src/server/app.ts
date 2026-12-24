import { Effect } from "effect"
import { Elysia, NotFound as NotFoundRoute } from "elysia"

import type { ScoreRow } from "../shared/evaluation.ts"
import { AUTH_ROUTES } from "./auth.ts"
import { sessionInfo } from "./context.ts"
import type { ContextResolver, RequestContext } from "./context.ts"
import { allowedGithubId } from "./env.ts"
import { WriteRefused } from "./errors.ts"
import type { BadRequest, Conflict, NotFound, ServerFailure } from "./errors.ts"
import {
  buildExport,
  deleteNote,
  deleteScore,
  deleteStatus,
  editNote,
  listNotes,
  listScores,
  listStatuses,
  putNote,
  putScore,
  putStatus,
} from "./evaluations.ts"
import { authorizeWrite, fromThisSite } from "./guard.ts"
import type { Evaluator } from "./guard.ts"
import type { LiveTopic } from "./live.ts"

type AppError = WriteRefused | BadRequest | Conflict | NotFound | ServerFailure

const NO_STORE = { "cache-control": "no-store" } as const

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: NO_STORE })

/** Turns the failure of an Effect into the JSON answer and the status a client can act on. */
export const failureResponse = (error: AppError): Response => {
  switch (error._tag) {
    case "WriteRefused":
      return json({ error: error.reason, detail: error.detail }, error.status)
    case "BadRequest":
      return json({ error: "bad-request", detail: error.detail }, 400)
    case "NotFound":
      return json({ error: "not-found", detail: error.detail }, 404)
    case "Conflict":
      return json({ error: error.reason, detail: error.detail }, 409)
    case "ServerFailure":
      return json({ error: "server-failure", detail: error.detail }, 500)
  }
}

const respond = <A>(program: Effect.Effect<A, AppError>): Promise<Response> =>
  Effect.runPromise(
    program.pipe(
      Effect.map((value) => json(value)),
      Effect.catch((error) => Effect.succeed(failureResponse(error))),
    ),
  )

/**
 * What the app's routes share for one request: the resolved context and, after the check, the
 * evaluator the write is for.
 */
interface RequestState {
  readonly context: RequestContext
  evaluator: Evaluator | undefined
}

/** Runs a write and, once it is stored, tells every open page which row of which collection changed. */
const write = <A>(
  state: RequestState,
  topic: LiveTopic,
  op: "put" | "delete",
  id: string,
  program: Effect.Effect<A, AppError>,
): Promise<Response> =>
  respond(program.pipe(Effect.tap(() => state.context.publish({ topic, op, id }))))

/** The GitHub account id the authorized write's rows are keyed by. */
const idOf = (state: RequestState): string => state.evaluator?.githubId ?? ""

/** The login the authorized write is recorded under. */
const loginOf = (state: RequestState): string => state.evaluator?.login ?? ""

/**
 * The GitHub account id an export names: the id itself, or a login some score was written under;
 * empty when it names nobody, which exports the maintainer's evaluation.
 */
const evaluatorIdOf = (named: string, scores: ReadonlyArray<ScoreRow>): string => {
  const wanted = named.trim().toLowerCase()
  if (wanted === "") return ""
  if (/^\d+$/.test(wanted)) return wanted
  return scores.find((row) => row.writer.toLowerCase() === wanted)?.evaluator ?? wanted
}

const authAllowed = (request: Request): boolean => {
  const { pathname } = new URL(request.url)
  return AUTH_ROUTES.some(([method, path]) => method === request.method && path === pathname)
}

/**
 * The results site's API. Everything that reads is open. Better Auth answers a short list of paths
 * (sign-in with GitHub, its callback, the session, sign-out) and nothing else. Every route that
 * writes is registered after the one `onBeforeHandle` that calls `authorizeWrite`, so it runs for a
 * request only when the check passed; a test walks `app.routes` to confirm no write sits before
 * it.
 */
export const createApp = (resolve: ContextResolver) =>
  new Elysia({ prefix: "/api" })
    .derive(async ({ request }) => {
      const state: RequestState = {
        context: await Effect.runPromise(resolve(request)),
        evaluator: undefined,
      }
      return { state }
    })
    .onError(({ error }) =>
      error instanceof NotFoundRoute
        ? json({ error: "not-found", detail: "no such route" }, 404)
        : json(
            { error: "server-failure", detail: error instanceof Error ? error.message : "failed" },
            500,
          ),
    )
    .get("/session", ({ request, state }) => respond(sessionInfo(state.context, request)))
    .get("/scores", ({ state }) => respond(listScores(state.context.db)))
    .get("/notes", ({ state }) => respond(listNotes(state.context.db)))
    .get("/statuses", ({ state }) => respond(listStatuses(state.context.db)))
    .get("/export/:round", ({ state, params, query }) =>
      respond(
        Effect.gen(function* () {
          const [scores, notes] = yield* Effect.all([
            listScores(state.context.db),
            listNotes(state.context.db),
          ])
          const named = typeof query["evaluator"] === "string" ? query["evaluator"] : ""
          const evaluator = evaluatorIdOf(named, scores) || allowedGithubId(state.context.env)
          return yield* buildExport(evaluator, params.round, scores, notes)
        }),
      ),
    )
    // The auth routes that are not reads (sign-in start, sign-out) accept only this site's own
    // requests, before Better Auth sees them.
    .onBeforeHandle(({ request }) =>
      fromThisSite(request)
        ? undefined
        : failureResponse(
            new WriteRefused({
              reason: "cross-origin",
              status: 403,
              detail: "writes are accepted only from the site itself",
            }),
          ),
    )
    .all("/auth/*", ({ request, state }) =>
      state.context.authHandler === null
        ? json({ error: "auth-not-configured", detail: "sign-in is not configured yet" }, 503)
        : authAllowed(request)
          ? state.context.authHandler(request)
          : json({ error: "not-found", detail: "no such auth route" }, 404),
    )
    // Every write is below this line.
    .onBeforeHandle(async ({ request, state }) => {
      const checked = await Effect.runPromise(
        authorizeWrite(state.context.ports, request).pipe(
          Effect.map((evaluator) => ({ evaluator }) as const),
          Effect.catch((error: WriteRefused | ServerFailure) => Effect.succeed({ error } as const)),
        ),
      )
      if ("error" in checked) return failureResponse(checked.error)
      state.evaluator = checked.evaluator
      return undefined
    })
    .put("/scores/:id", ({ state, params, body }) =>
      write(
        state,
        "scores",
        "put",
        params.id,
        putScore(state.context.db, idOf(state), params.id, body, loginOf(state)),
      ),
    )
    .delete("/scores/:id", ({ state, params }) =>
      write(
        state,
        "scores",
        "delete",
        params.id,
        deleteScore(state.context.db, idOf(state), params.id),
      ),
    )
    .put("/notes/:id", ({ state, params, body }) =>
      write(
        state,
        "notes",
        "put",
        params.id,
        putNote(state.context.db, idOf(state), params.id, body),
      ),
    )
    .patch("/notes/:id", ({ state, params, body }) =>
      write(
        state,
        "notes",
        "put",
        params.id,
        editNote(state.context.db, idOf(state), params.id, body),
      ),
    )
    .delete("/notes/:id", ({ state, params }) =>
      write(
        state,
        "notes",
        "delete",
        params.id,
        deleteNote(state.context.db, idOf(state), params.id),
      ),
    )
    .put("/statuses/:id", ({ state, params, body }) =>
      write(
        state,
        "statuses",
        "put",
        params.id,
        putStatus(state.context.db, idOf(state), params.id, body),
      ),
    )
    .delete("/statuses/:id", ({ state, params }) =>
      write(
        state,
        "statuses",
        "delete",
        params.id,
        deleteStatus(state.context.db, idOf(state), params.id),
      ),
    )

/** The type of the app, which the browser client's mutation code refers to by route. */
export type App = ReturnType<typeof createApp>
