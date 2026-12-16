import { Effect } from "effect"

import { createAuth } from "./auth.ts"
import type { Auth } from "./auth.ts"
import { openDb } from "./d1.ts"
import type { Db } from "./d1.ts"
import { allowedGithubId, allowedLogin, envOfRequest, githubConfigured } from "./env.ts"
import type { D1Binding, WorkerEnv } from "./env.ts"
import { ServerFailure } from "./errors.ts"
import { isMaintainer } from "./guard.ts"
import type { GuardPorts, SessionUser } from "./guard.ts"
import { ensureAuthSecret } from "./secret.ts"

/** Everything one request needs, resolved once: the environment, the database and the auth port. */
export interface RequestContext {
  readonly env: WorkerEnv
  readonly db: Db
  /** What the one write check reads: the environment and the session of a request's headers. */
  readonly ports: GuardPorts
  /** Better Auth's handler, or `null` while the GitHub credentials are missing. */
  readonly authHandler: ((request: Request) => Promise<Response>) | null
}

/**
 * Resolves the context of a request; the app takes it as a dependency so tests can supply their
 * own.
 */
export type ContextResolver = (request: Request) => Effect.Effect<RequestContext, ServerFailure>

const secrets = new WeakMap<D1Binding, Promise<string>>()
const authentications = new Map<string, Auth>()

const secretOf = (binding: D1Binding): Effect.Effect<string, ServerFailure> =>
  Effect.tryPromise({
    try: () => {
      const known = secrets.get(binding)
      if (known !== undefined) return known
      const started = Effect.runPromise(ensureAuthSecret(binding))
      secrets.set(binding, started)
      // A failed start must not be remembered, or the isolate would never retry.
      started.catch(() => secrets.delete(binding))
      return started
    },
    catch: (cause) => new ServerFailure({ detail: "the auth secret is unavailable", cause }),
  })

const baseUrlOf = (env: WorkerEnv, request: Request): string =>
  env.DESIGNBENCH_BASE_URL?.trim() || new URL(request.url).origin

/**
 * Builds the context a Worker request runs in. The auth secret is read from D1 (created on the
 * first start) and Better Auth is built once per isolate; while either GitHub credential is missing
 * neither exists, every write is refused and the read routes answer as usual.
 */
export const resolveContext: ContextResolver = (request) =>
  Effect.gen(function* () {
    const env = envOfRequest(request)
    if (env === undefined)
      return yield* new ServerFailure({
        detail: "the Worker environment is not attached to the request",
      })
    const db = openDb(env.DB)
    if (!githubConfigured(env))
      return {
        env,
        db,
        ports: { env, sessionUser: () => Effect.succeed(null) },
        authHandler: null,
      }
    const secret = yield* secretOf(env.DB)
    const baseURL = baseUrlOf(env, request)
    const allowedId = allowedGithubId(env)
    const cacheKey = `${baseURL}\n${env.DESIGNBENCH_GITHUB_CLIENT_ID}\n${allowedId}\n${secret}`
    let auth = authentications.get(cacheKey)
    if (auth === undefined) {
      auth = createAuth({
        db,
        secret,
        baseURL,
        allowedGithubId: allowedId,
        githubClientId: env.DESIGNBENCH_GITHUB_CLIENT_ID ?? "",
        githubClientSecret: env.DESIGNBENCH_GITHUB_CLIENT_SECRET ?? "",
      })
      authentications.set(cacheKey, auth)
    }
    const known = auth
    return {
      env,
      db,
      ports: {
        env,
        sessionUser: (headers: Headers) =>
          Effect.tryPromise({
            try: async (): Promise<SessionUser | null> => {
              const session = await known.api.getSession({ headers })
              if (session === null) return null
              const { name, image } = session.user
              const { githubLogin, githubId } = session.user as {
                githubLogin?: string | null
                githubId?: string | null
              }
              return { name, image, githubLogin, githubId }
            },
            catch: (cause) => new ServerFailure({ detail: "could not read the session", cause }),
          }),
      },
      authHandler: (incoming) => known.handler(incoming),
    }
  })

/** What the page learns about who is looking: sign-in availability, the allowed login and the user. */
export const sessionInfo = (context: RequestContext, request: Request) =>
  Effect.gen(function* () {
    const user = yield* context.ports.sessionUser(request.headers)
    const login = allowedLogin(context.env)
    return {
      configured: githubConfigured(context.env),
      allowedLogin: login,
      user:
        user === null
          ? null
          : { name: user.name, login: user.githubLogin ?? null, image: user.image ?? null },
      canEvaluate: user !== null && isMaintainer(context.env, user),
    }
  })
