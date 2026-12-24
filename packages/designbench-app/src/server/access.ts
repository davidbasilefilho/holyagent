import { and, eq, inArray } from "drizzle-orm"
import { Effect, Schema } from "effect"

import { AUTOMATIC_RULE } from "../shared/evaluation.ts"
import type { Db } from "./d1.ts"
import { allowedGithubId, repositoryOf } from "./env.ts"
import type { WorkerEnv } from "./env.ts"
import { ServerFailure } from "./errors.ts"
import { account as accounts, collaborators, session as sessions, user as users } from "./schema.ts"

/** A GitHub repository permission, lowest first; `none` means the account cannot see it. */
export const PERMISSIONS = ["none", "pull", "triage", "push", "maintain", "admin"] as const

/** One repository permission. */
export type Permission = (typeof PERMISSIONS)[number]

/** The permissions a Worker may name as the lowest that writes. */
export const WRITE_PERMISSIONS = ["push", "maintain", "admin"] as const

/**
 * How long a collaborator check holds before the next request of that account asks GitHub again:
 * one minute, so an account whose permission drops loses its sessions within a minute of its next
 * request.
 */
export const RECHECK_MS = 60_000

/** Whether `have` is at least `min`. */
export const meets = (have: string, min: Permission): boolean =>
  PERMISSIONS.indexOf(have as Permission) >= PERMISSIONS.indexOf(min)

/**
 * The lowest permission that writes when `DESIGNBENCH_MIN_PERMISSION` names one: the variable when
 * it is one of {@link WRITE_PERMISSIONS}, else `undefined`, which leaves the choice to
 * {@link requiredPermission}.
 */
export const explicitMinPermission = (env: WorkerEnv): Permission | undefined =>
  WRITE_PERMISSIONS.find((name) => name === env.DESIGNBENCH_MIN_PERMISSION?.trim())

/**
 * The lowest permission that writes on a repository. An explicit one wins. Otherwise it follows who
 * owns the repository, because GitHub has the `maintain` role only on organization repositories:
 * `push` for a user-owned repository, `maintain` for anything else (the stricter one when GitHub
 * names no owner type).
 */
export const requiredPermission = (
  explicit: Permission | undefined,
  ownerType: string | undefined,
): Permission => explicit ?? (ownerType === "User" ? "push" : "maintain")

/**
 * The permission a recorded check must still have before it is trusted without asking GitHub. The
 * owner type is not recorded, so without an explicit minimum only the lowest one that ever writes
 * applies here; the check was accepted under the owner's own rule when it was made, and the recheck
 * within {@link RECHECK_MS} applies that rule again.
 */
export const recordedFloor = (explicit: Permission | undefined): Permission => explicit ?? "push"

/**
 * The rule as the session answer and the refusal text name it: the explicit minimum, or the
 * owner-dependent default.
 */
export const ruleOf = (env: WorkerEnv): string => explicitMinPermission(env) ?? AUTOMATIC_RULE

/** What GitHub's repository answer says about the account that asked. */
export interface RepositoryAccess {
  /** The highest permission the answer grants the account. */
  readonly permission: Permission
  /** The repository owner's type (`User` or `Organization`), `undefined` when GitHub gave none. */
  readonly ownerType: string | undefined
}

/** What an account that cannot see the repository, or has no token, has. */
const NO_ACCESS: RepositoryAccess = { permission: "none", ownerType: undefined }

/** Whether the answer grants at least the lowest permission that writes on that repository. */
export const grantsWrite = (explicit: Permission | undefined, access: RepositoryAccess): boolean =>
  meets(access.permission, requiredPermission(explicit, access.ownerType))

// GitHub's repository answer carries a hundred fields; only `permissions` and the owner's type are
// read, so the rest is ignored on purpose instead of refused.
const RepoAnswer = Schema.Struct({
  owner: Schema.optionalKey(Schema.Struct({ type: Schema.optionalKey(Schema.String) })),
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

/**
 * The highest permission a `GET /repos/{owner}/{repo}` answer grants the account that asked, with
 * the type of the repository's owner.
 */
export const repositoryAccessOf = (
  answer: unknown,
): Effect.Effect<RepositoryAccess, ServerFailure> =>
  Schema.decodeUnknownEffect(RepoAnswer, { onExcessProperty: "ignore" })(answer).pipe(
    Effect.map(({ owner, permissions }): RepositoryAccess => {
      const ownerType = owner?.type
      if (permissions === undefined) return { permission: "none", ownerType }
      if (permissions.admin) return { permission: "admin", ownerType }
      if (permissions.maintain === true) return { permission: "maintain", ownerType }
      if (permissions.push) return { permission: "push", ownerType }
      if (permissions.triage === true) return { permission: "triage", ownerType }
      return { permission: permissions.pull ? "pull" : "none", ownerType }
    }),
    Effect.mapError(
      (cause) => new ServerFailure({ detail: "GitHub answered an unexpected repository", cause }),
    ),
  )

/**
 * Asks GitHub what the account behind an OAuth token may do on the repository, and who owns it. The
 * repository is public, so the token needs no scope beyond the sign-in's default (`read:user
 * user:email`): GitHub fills `permissions` for whoever is authenticated. A repository the account
 * cannot see answers 404, which is `none`.
 */
export const fetchRepositoryAccess = (
  token: string,
  repository: string,
): Effect.Effect<RepositoryAccess, ServerFailure> =>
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
    if (response.status === 404) return NO_ACCESS
    if (!response.ok)
      return yield* new ServerFailure({ detail: `GitHub answered ${response.status}` })
    const body = yield* Effect.tryPromise({
      try: () => response.json() as Promise<unknown>,
      catch: (cause) => new ServerFailure({ detail: "GitHub answered no JSON", cause }),
    })
    return yield* repositoryAccessOf(body)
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
 * Forgets an account whose permission fell below the lowest that writes: its sessions first, so no
 * open page of it stays signed in, then its GitHub link, its user row and its check, so nothing of
 * it stays behind. The scores it wrote are kept, with the login that wrote them.
 */
export const forgetAccount = (db: Db, githubId: string) =>
  Effect.tryPromise({
    try: async () => {
      const owned = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.githubId, githubId))
      const ids = owned.map((row) => row.id)
      if (ids.length > 0) {
        await db.delete(sessions).where(inArray(sessions.userId, ids))
        await db.delete(accounts).where(inArray(accounts.userId, ids))
        await db.delete(users).where(inArray(users.id, ids))
      }
      await db.delete(collaborators).where(eq(collaborators.githubId, githubId))
    },
    catch: dbFailure("could not remove an account that lost its access"),
  })

/**
 * The id of the Better Auth account row that links a GitHub account id to its user, which is what
 * Better Auth's token lookup selects by; `null` when the account never signed in.
 */
export const githubAccountRowId = (db: Db, githubId: string) =>
  Effect.tryPromise({
    try: () =>
      db
        .select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.providerId, "github"), eq(accounts.accountId, githubId))),
    catch: dbFailure("could not read the GitHub account link"),
  }).pipe(Effect.map((rows) => rows[0]?.id ?? null))

/**
 * Decides what an account may do. The maintainer's immutable id always writes and is never sent to
 * GitHub. Anyone else writes while the repository grants them at least the lowest write permission
 * (see {@link requiredPermission}): a check younger than {@link RECHECK_MS} is trusted while it
 * meets {@link recordedFloor}, an older one is asked again with the account's own token and judged
 * by the owner type GitHub answers, and an account below the rule is forgotten at once, sessions
 * included (see {@link forgetAccount}).
 */
export const resolveAccess = (
  account: Account,
  deps: AccessDeps,
): Effect.Effect<Access, ServerFailure> =>
  Effect.gen(function* () {
    const githubId = account.githubId ?? ""
    if (githubId === "") return "reader"
    if (githubId === allowedGithubId(deps.env)) return "maintainer"
    const explicit = explicitMinPermission(deps.env)
    const now = (deps.now ?? Date.now)()
    const rows = yield* Effect.tryPromise({
      try: () => deps.db.select().from(collaborators).where(eq(collaborators.githubId, githubId)),
      catch: dbFailure("could not read the collaborator check"),
    })
    const row = rows[0]
    if (row === undefined) return "reader"
    if (!meets(row.permission, recordedFloor(explicit))) {
      yield* forgetAccount(deps.db, githubId)
      return "reader"
    }
    if (now - row.checkedAt.getTime() < RECHECK_MS) return "collaborator"
    const token = yield* deps.token()
    const access =
      token === null ? NO_ACCESS : yield* fetchRepositoryAccess(token, repositoryOf(deps.env))
    if (!grantsWrite(explicit, access)) {
      yield* forgetAccount(deps.db, githubId)
      return "reader"
    }
    yield* recordCollaborator(
      deps.db,
      githubId,
      account.githubLogin ?? row.login,
      access.permission,
      now,
    )
    return "collaborator"
  })
