import { Effect } from "effect"

import { explicitMinPermission, githubAccountRowId, resolveAccess, ruleOf } from "./access.ts"
import { createAuth } from "./auth.ts"
import type { Auth } from "./auth.ts"
import { openDb } from "./d1.ts"
import type { Db } from "./d1.ts"
import {
  allowedGithubId,
  allowedLogin,
  envOfRequest,
  githubConfigured,
  repositoryOf,
} from "./env.ts"
import type { D1Binding, WorkerEnv } from "./env.ts"
import { ServerFailure } from "./errors.ts"
import type { GuardPorts, SessionUser } from "./guard.ts"
import { publishLive } from "./live.ts"
import type { LiveMessage } from "./live.ts"
import { ensureAuthSecret } from "./secret.ts"

/** Everything one request needs, resolved once: the environment, the database and the auth port. */
export interface RequestContext {
  readonly env: WorkerEnv
  readonly db: Db
  /** What the one write check reads: the environment, the session and the account's access. */
  readonly ports: GuardPorts
  /** Better Auth's handler, or `null` while the GitHub credentials are missing. */
  readonly authHandler: ((request: Request) => Promise<Response>) | null
  /** Tells every open page about a stored change; a failure to reach them never fails the write. */
  readonly publish: (message: LiveMessage) => Effect.Effect<void>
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

/**
 * The decrypted GitHub token of an account, through Better Auth so an expiring token is refreshed.
 * Better Auth selects an account by the id of its own account row, not by the GitHub id, so the row
 * that links the GitHub id is looked up first; an account with no such row has no token.
 */
export const githubToken = (
  auth: Pick<Auth, "api">,
  db: Db,
  githubId: string,
  headers: Headers,
): Effect.Effect<string | null, ServerFailure> =>
  Effect.gen(function* () {
    if (githubId === "") return null
    const accountId = yield* githubAccountRowId(db, githubId)
    if (accountId === null) return null
    const tokens = yield* Effect.tryPromise({
      try: () => auth.api.getAccessToken({ body: { accountId }, headers }),
      catch: (cause) => new ServerFailure({ detail: "could not read the GitHub token", cause }),
    })
    return tokens.accessToken ?? null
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
    const publish = (message: LiveMessage) => publishLive(env, message)
    if (!githubConfigured(env))
      return {
        env,
        db,
        ports: {
          env,
          sessionUser: () => Effect.succeed(null),
          access: () => Effect.succeed("reader" as const),
        },
        authHandler: null,
        publish,
      }
    const secret = yield* secretOf(env.DB)
    const baseURL = baseUrlOf(env, request)
    const allowedId = allowedGithubId(env)
    const cacheKey = [
      baseURL,
      env.DESIGNBENCH_GITHUB_CLIENT_ID,
      allowedId,
      repositoryOf(env),
      ruleOf(env),
      secret,
    ].join("\n")
    let auth = authentications.get(cacheKey)
    if (auth === undefined) {
      auth = createAuth({
        db,
        secret,
        baseURL,
        allowedGithubId: allowedId,
        repository: repositoryOf(env),
        explicitMinPermission: explicitMinPermission(env),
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
        access: (user: SessionUser, headers: Headers) =>
          resolveAccess(user, {
            env,
            db,
            token: () => githubToken(known, db, user.githubId ?? "", headers),
          }),
      },
      authHandler: (incoming) => known.handler(incoming),
      publish,
    }
  })

/**
 * What the page learns about who is looking: sign-in availability, the maintainer, the repository,
 * the user and what they may do.
 */
export const sessionInfo = (context: RequestContext, request: Request) =>
  Effect.gen(function* () {
    const user = yield* context.ports.sessionUser(request.headers)
    const role = user === null ? "reader" : yield* context.ports.access(user, request.headers)
    return {
      configured: githubConfigured(context.env),
      allowedLogin: allowedLogin(context.env),
      allowedGithubId: allowedGithubId(context.env),
      repository: repositoryOf(context.env),
      minPermission: ruleOf(context.env),
      user:
        user === null
          ? null
          : {
              name: user.name,
              login: user.githubLogin ?? null,
              githubId: user.githubId ?? null,
              image: user.image ?? null,
            },
      role,
      canEvaluate: role !== "reader" && Boolean(user?.githubId) && Boolean(user?.githubLogin),
    }
  })
