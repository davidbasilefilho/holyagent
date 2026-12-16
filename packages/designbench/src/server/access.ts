import { eq } from "drizzle-orm"
import { Effect, Schema } from "effect"

import type { Db } from "./d1.ts"
import { allowedGithubId, repositoryOf } from "./env.ts"
import type { WorkerEnv } from "./env.ts"
import { ServerFailure } from "./errors.ts"
import { collaborators, user as users } from "./schema.ts"

/** A GitHub repository permission, lowest first; `none` means the account cannot see it. */
export const PERMISSIONS = ["none", "pull", "triage", "push", "maintain", "admin"] as const

/** One repository permission. */
export type Permission = (typeof PERMISSIONS)[number]

/** The permissions a Worker may name as the lowest that writes. */
export const WRITE_PERMISSIONS = ["push", "maintain", "admin"] as const

/** How long a collaborator check holds before the next write asks GitHub again. */
export const RECHECK_MS = 5 * 60_000

/** Whether `have` is at least `min`. */
export const meets = (have: string, min: Permission): boolean =>
  PERMISSIONS.indexOf(have as Permission) >= PERMISSIONS.indexOf(min)

/** The lowest permission that writes: the variable when it is one of {@link WRITE_PERMISSIONS}, else `push`. */
export const minPermissionOf = (env: WorkerEnv): Permission =>
  WRITE_PERMISSIONS.find((name) => name === env.DESIGNBENCH_MIN_PERMISSION?.trim()) ?? "push"

// GitHub's repository answer carries a hundred fields; only `permissions` is read, so the rest is
// ignored on purpose instead of refused.
const RepoAnswer = Schema.Struct({
  permissions: Schema.optionalKey(
    Schema.Struct({
      admin: Schema.Boolean,
      maintain: Schema.optionalKey(Schema.Boolean),
      push: Schema.Boolean,
      triage: Schema.optionalKey(Schema.Boolean),
      pull: Schema.Boolean,
    }),
  ),
})

/** The highest permission a `GET /repos/{owner}/{repo}` answer grants the account that asked. */
export const permissionOf = (answer: unknown): Effect.Effect<Permission, ServerFailure> =>
  Schema.decodeUnknownEffect(RepoAnswer, { onExcessProperty: "ignore" })(answer).pipe(
    Effect.map(({ permissions }) => {
      if (permissions === undefined) return "none"
      if (permissions.admin) return "admin"
      if (permissions.maintain === true) return "maintain"
      if (permissions.push) return "push"
      if (permissions.triage === true) return "triage"
      return permissions.pull ? "pull" : "none"
    }),
    Effect.mapError(
      (cause) => new ServerFailure({ detail: "GitHub answered an unexpected repository", cause }),
    ),
  )

/**
 * Asks GitHub what the account behind an OAuth token may do on the repository. The repository is
 * public, so the token needs no scope beyond the sign-in's default (`read:user user:email`): GitHub
 * fills `permissions` for whoever is authenticated. A repository the account cannot see answers
 * 404, which is `none`.
 */
export const fetchPermission = (
  token: string,
  repository: string,
): Effect.Effect<Permission, ServerFailure> =>
  Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      try: () =>
        fetch(`https://api.github.com/repos/${repository}`, {
          headers: {
            accept: "application/vnd.github+json",
            authorization: `Bearer ${token}`,
            "user-agent": "designbench",
            "x-github-api-version": "2022-11-28",
          },
        }),
      catch: (cause) => new ServerFailure({ detail: "GitHub could not be reached", cause }),
    })
    if (response.status === 404) return "none"
    if (!response.ok)
      return yield* new ServerFailure({ detail: `GitHub answered ${response.status}` })
    const body = yield* Effect.tryPromise({
      try: () => response.json() as Promise<unknown>,
      catch: (cause) => new ServerFailure({ detail: "GitHub answered no JSON", cause }),
    })
    return yield* permissionOf(body)
  })

/** What the account behind a session may do: the maintainer, a collaborator, or read only. */
export type Access = "maintainer" | "collaborator" | "reader"

/** The account a check is about. */
export interface Account {
  readonly githubId?: string | null | undefined
  readonly githubLogin?: string | null | undefined
}

/** What {@link resolveAccess} needs besides the account. */
export interface AccessDeps {
  readonly env: WorkerEnv
  readonly db: Db
  /** The account's GitHub token, decrypted, or `null` when none is stored. */
  readonly token: () => Effect.Effect<string | null, ServerFailure>
  readonly now?: () => number
}

const dbFailure = (detail: string) => (cause: unknown) => new ServerFailure({ detail, cause })

/**
 * Records that an account may write, with when GitHub said so. Only accounts that may write get a
 * row; nobody else is written down.
 */
export const recordCollaborator = (
  db: Db,
  githubId: string,
  login: string,
  permission: Permission,
  at: number,
) =>
  Effect.tryPromise({
    try: () =>
      db
        .insert(collaborators)
        .values({ githubId, login, permission, checkedAt: new Date(at) })
        .onConflictDoUpdate({
          target: collaborators.githubId,
          set: { login, permission, checkedAt: new Date(at) },
        }),
    catch: dbFailure("could not record the collaborator check"),
  })

/** Whether an account has a recorded collaborator check that allows writing, however old. */
export const isRecordedCollaborator = (db: Db, githubId: string, min: Permission) =>
  Effect.tryPromise({
    try: () => db.select().from(collaborators).where(eq(collaborators.githubId, githubId)),
    catch: dbFailure("could not read the collaborator check"),
  }).pipe(Effect.map((rows) => rows.some((row) => meets(row.permission, min))))

/**
 * Forgets an account that lost its write access: its check, and its user row with the sessions and
 * GitHub link that hang off it, so nothing of it stays behind. The scores it wrote are kept.
 */
const forget = (db: Db, githubId: string) =>
  Effect.tryPromise({
    try: async () => {
      await db.delete(collaborators).where(eq(collaborators.githubId, githubId))
      await db.delete(users).where(eq(users.githubId, githubId))
    },
    catch: dbFailure("could not remove an account that lost its access"),
  })

/**
 * Decides what an account may do. The maintainer's immutable id always writes and is never sent to
 * GitHub. Anyone else writes while the repository grants them at least the Worker's lowest write
 * permission: a check younger than {@link RECHECK_MS} is trusted, an older one is asked again with
 * the account's own token, and an account that no longer qualifies is forgotten.
 */
export const resolveAccess = (
  account: Account,
  deps: AccessDeps,
): Effect.Effect<Access, ServerFailure> =>
  Effect.gen(function* () {
    const githubId = account.githubId ?? ""
    if (githubId === "") return "reader"
    if (githubId === allowedGithubId(deps.env)) return "maintainer"
    const min = minPermissionOf(deps.env)
    const now = (deps.now ?? Date.now)()
    const rows = yield* Effect.tryPromise({
      try: () => deps.db.select().from(collaborators).where(eq(collaborators.githubId, githubId)),
      catch: dbFailure("could not read the collaborator check"),
    })
    const row = rows[0]
    if (row === undefined) return "reader"
    if (now - row.checkedAt.getTime() < RECHECK_MS)
      return meets(row.permission, min) ? "collaborator" : "reader"
    const token = yield* deps.token()
    const permission =
      token === null ? "none" : yield* fetchPermission(token, repositoryOf(deps.env))
    if (!meets(permission, min)) {
      yield* forget(deps.db, githubId)
      return "reader"
    }
    yield* recordCollaborator(deps.db, githubId, account.githubLogin ?? row.login, permission, now)
    return "collaborator"
  })
