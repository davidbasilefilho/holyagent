import { Effect } from "effect"
import { Elysia, NotFound as NotFoundRoute } from "elysia"

import { AUTH_ROUTES } from "./auth.ts"
import { sessionInfo } from "./context.ts"
import type { ContextResolver, RequestContext } from "./context.ts"
import { allowedLogin } from "./env.ts"
import { WriteRefused } from "./errors.ts"
import type { BadRequest, NotFound, ServerFailure } from "./errors.ts"
import {
  buildExport,
  deleteNote,
  deleteScore,
  listNotes,
  listScores,
  putNote,
  putScore,
} from "./evaluations.ts"
import { authorizeWrite, fromThisSite } from "./guard.ts"
import type { Maintainer } from "./guard.ts"

type AppError = WriteRefused | BadRequest | NotFound | ServerFailure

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
 * maintainer.
 */
interface RequestState {
  readonly context: RequestContext
  maintainer: Maintainer | undefined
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
        maintainer: undefined,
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
    .get("/export/:round", ({ state, params }) =>
      respond(
        Effect.gen(function* () {
          const [scores, notes] = yield* Effect.all([
            listScores(state.context.db),
            listNotes(state.context.db),
          ])
          const evaluator = allowedLogin(state.context.env).toLowerCase()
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
          Effect.map((maintainer) => ({ maintainer }) as const),
          Effect.catch((error: WriteRefused | ServerFailure) => Effect.succeed({ error } as const)),
        ),
      )
      if ("error" in checked) return failureResponse(checked.error)
      state.maintainer = checked.maintainer
      return undefined
    })
    .put("/scores/:id", ({ state, params, body }) =>
      respond(putScore(state.context.db, state.maintainer?.login ?? "", params.id, body)),
    )
    .delete("/scores/:id", ({ state, params }) =>
      respond(deleteScore(state.context.db, state.maintainer?.login ?? "", params.id)),
    )
    .put("/notes/:id", ({ state, params, body }) =>
      respond(putNote(state.context.db, state.maintainer?.login ?? "", params.id, body)),
    )
    .delete("/notes/:id", ({ state, params }) =>
      respond(deleteNote(state.context.db, state.maintainer?.login ?? "", params.id)),
    )

/** The type of the app, which the browser client's mutation code refers to by route. */
export type App = ReturnType<typeof createApp>
