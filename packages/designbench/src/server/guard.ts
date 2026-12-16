import { Effect } from "effect"

import { allowedLogin, githubConfigured } from "./env.ts"
import type { WorkerEnv } from "./env.ts"
import { WriteRefused } from "./errors.ts"
import type { ServerFailure } from "./errors.ts"

/** The part of a Better Auth session the check reads. */
export interface SessionUser {
  readonly name: string
  readonly image?: string | null | undefined
  readonly githubLogin?: string | null | undefined
}

/** What the check needs: the Worker's configuration and a way to read the session of a request. */
export interface GuardPorts {
  readonly env: WorkerEnv
  readonly sessionUser: (headers: Headers) => Effect.Effect<SessionUser | null, ServerFailure>
}

/** The person a write was authorized for. */
export interface Maintainer {
  readonly login: string
}

const sameOrigin = (request: Request): boolean => {
  const origin = request.headers.get("origin")
  return origin === null || origin === new URL(request.url).origin
}

/** Whether a signed-in user is the maintainer the Worker names, ignoring letter case. */
export const isMaintainer = (
  env: WorkerEnv,
  user: SessionUser | null,
): user is SessionUser & { readonly githubLogin: string } =>
  user !== null &&
  typeof user.githubLogin === "string" &&
  user.githubLogin.toLowerCase() === allowedLogin(env).toLowerCase()

/**
 * The one check every write goes through. It refuses, in this order: a request another site sent,
 * any write while the GitHub credentials are missing, a request with no session, and a session
 * whose GitHub login is not the one the Worker names. Reads never call it.
 */
export const authorizeWrite = (
  ports: GuardPorts,
  request: Request,
): Effect.Effect<Maintainer, WriteRefused | ServerFailure> =>
  Effect.gen(function* () {
    if (!sameOrigin(request))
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
    if (!isMaintainer(ports.env, user))
      return yield* new WriteRefused({
        reason: "not-maintainer",
        status: 403,
        detail: `only ${allowedLogin(ports.env)} can evaluate`,
      })
    return { login: user.githubLogin.toLowerCase() }
  })
