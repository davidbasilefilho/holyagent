import { Effect } from "effect"

import { minPermissionOf } from "./access.ts"
import type { Access } from "./access.ts"
import { allowedGithubId, githubConfigured, repositoryOf } from "./env.ts"
import type { WorkerEnv } from "./env.ts"
import { WriteRefused } from "./errors.ts"
import type { ServerFailure } from "./errors.ts"

/** The part of a Better Auth session the check reads. */
export interface SessionUser {
  readonly name: string
  readonly image?: string | null | undefined
  readonly githubLogin?: string | null | undefined
  /** The immutable numeric GitHub account id, as text. */
  readonly githubId?: string | null | undefined
}

/**
 * What the check needs: the Worker's configuration, a way to read the session of a request, and a
 * way to tell what the account behind it may do (see `access.ts`).
 */
export interface GuardPorts {
  readonly env: WorkerEnv
  readonly sessionUser: (headers: Headers) => Effect.Effect<SessionUser | null, ServerFailure>
  readonly access: (user: SessionUser, headers: Headers) => Effect.Effect<Access, ServerFailure>
}

/**
 * The person a write was authorized for: the GitHub account id their rows are keyed by, and the
 * login they write under, which each score records.
 */
export interface Evaluator {
  readonly githubId: string
  readonly login: string
  readonly access: Exclude<Access, "reader">
}

/**
 * Whether a request came from the site itself. Reads (`GET`, `HEAD`) always pass. Any other method
 * must carry an `Origin` equal to the request's own origin, or, when it carries none, a
 * `Sec-Fetch-Site` of `same-origin` or `none`; a request with neither is refused, and an `Origin`
 * that differs is refused whatever `Sec-Fetch-Site` says. Browsers send one of the two on every
 * state-changing fetch, so the sites that are not this one cannot make a visitor's browser write.
 */
export const fromThisSite = (request: Request): boolean => {
  if (request.method === "GET" || request.method === "HEAD") return true
  const origin = request.headers.get("origin")
  if (origin !== null) return origin === new URL(request.url).origin
  const site = request.headers.get("sec-fetch-site")
  return site === "same-origin" || site === "none"
}

/**
 * Whether a signed-in user is the maintainer: the GitHub account id the Worker names, which never
 * changes hands. The login is not compared, because a login can be renamed and taken by someone
 * else.
 */
export const isMaintainer = (env: WorkerEnv, user: SessionUser | null): boolean =>
  user !== null && user.githubId === allowedGithubId(env)

/**
 * The one check every write goes through. It refuses, in this order: a request that did not come
 * from this site (see {@link fromThisSite}), any write while the GitHub credentials are missing, a
 * request with no session, and an account that is neither the maintainer nor a collaborator with at
 * least the Worker's lowest write permission on the repository (see `access.ts`). Reads never call
 * it.
 */
export const authorizeWrite = (
  ports: GuardPorts,
  request: Request,
): Effect.Effect<Evaluator, WriteRefused | ServerFailure> =>
  Effect.gen(function* () {
    if (!fromThisSite(request))
      return yield* new WriteRefused({
        reason: "cross-origin",
        status: 403,
        detail: "writes are accepted only from the site itself",
      })
    if (!githubConfigured(ports.env))
      return yield* new WriteRefused({
        reason: "auth-not-configured",
        status: 403,
        detail: "sign-in is not configured yet, so nothing can be written",
      })
    const user = yield* ports.sessionUser(request.headers)
    if (user === null)
      return yield* new WriteRefused({
        reason: "signed-out",
        status: 401,
        detail: "sign in with GitHub to write",
      })
    const access = yield* ports.access(user, request.headers)
    const githubId = user.githubId?.trim() ?? ""
    const login = user.githubLogin?.trim().toLowerCase() ?? ""
    if (access === "reader" || githubId === "" || login === "")
      return yield* new WriteRefused({
        reason: "not-collaborator",
        status: 403,
        detail: `only collaborators with ${minPermissionOf(ports.env)} access to ${repositoryOf(ports.env)} can evaluate`,
      })
    return { githubId, login, access }
  })
