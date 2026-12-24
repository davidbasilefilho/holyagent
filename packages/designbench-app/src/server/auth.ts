import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import type { GithubProfile as GithubProviderProfile } from "better-auth/social-providers"
import { Effect } from "effect"

import {
  fetchRepositoryAccess,
  grantsWrite,
  isRecordedCollaborator,
  recordCollaborator,
  recordedFloor,
} from "./access.ts"
import type { Permission } from "./access.ts"
import type { Db } from "./d1.ts"
import * as schema from "./schema.ts"

/** What Better Auth needs to be built: the database, the generated secret and the GitHub pair. */
export interface AuthSettings {
  readonly db: Db
  readonly secret: string
  readonly baseURL: string
  /** The maintainer's immutable GitHub account id, which may always sign in. */
  readonly allowedGithubId: string
  /** The repository whose collaborators may sign in, as `owner/name`. */
  readonly repository: string
  /**
   * The lowest repository permission the Worker names for signing in, or `undefined` to follow the
   * repository's owner type (see `requiredPermission` in `access.ts`).
   */
  readonly explicitMinPermission: Permission | undefined
  readonly githubClientId: string
  readonly githubClientSecret: string
}

/** The part of GitHub's `/user` answer the sign-in reads. */
interface GithubProfile {
  readonly id: number
  readonly login: string
  readonly name?: string | null
  readonly email?: string | null
  readonly avatar_url?: string
}

/** One entry of GitHub's `/user/emails` answer. */
interface GithubEmail {
  readonly email: string
  readonly primary: boolean
  readonly verified: boolean
}

const githubJson = async <T>(url: string, token: string): Promise<T | null> => {
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}`, "user-agent": "designbench" },
  })
  return response.ok ? ((await response.json()) as T) : null
}

/**
 * The auth paths the site exposes. Everything else Better Auth offers (updating a user, linking
 * accounts, ...) is not routed.
 */
export const AUTH_ROUTES: ReadonlyArray<readonly [method: string, path: string]> = [
  ["GET", "/api/auth/ok"],
  ["GET", "/api/auth/get-session"],
  ["POST", "/api/auth/sign-in/social"],
  ["GET", "/api/auth/callback/github"],
  ["POST", "/api/auth/sign-out"],
]

/**
 * Builds Better Auth for one start of the Worker: GitHub is the only way in, the sessions are rows
 * of the D1 database through Drizzle, and nothing outside {@link AUTH_ROUTES} is reachable, so no
 * endpoint can change the `githubLogin` and `githubId` the sign-in stored. The fields keep `input:
 * true` because Better Auth drops a provider profile key whose field has `input: false`, which
 * would leave them unset and refuse every write; no routed endpoint lets a client set them.
 *
 * Only the maintainer and the repository's collaborators get rows. The sign-in state rides an
 * encrypted cookie (`storeStateStrategy: "cookie"`), so starting a sign-in writes no row. Reading
 * the profile asks GitHub, with the account's own token and the default scopes, what it may do on
 * {@link AuthSettings.repository}, and who owns it; an account below the lowest write permission
 * that applies gets no profile, so the callback fails before any user, account or session row
 * exists, and the user-create hook checks the same again. Accounts are never linked implicitly, and
 * OAuth tokens are stored encrypted. D1 has no interactive transactions, so the adapter runs its
 * statements one after another (`transaction: false`).
 */
export const createAuth = (settings: AuthSettings) =>
  betterAuth({
    appName: "Designbench",
    baseURL: settings.baseURL,
    secret: settings.secret,
    database: drizzleAdapter(settings.db, { provider: "sqlite", schema, transaction: false }),
    user: {
      additionalFields: {
        githubLogin: { type: "string", required: false, input: true },
        githubId: { type: "string", required: false, input: true },
      },
    },
    account: {
      storeStateStrategy: "cookie",
      encryptOAuthTokens: true,
      accountLinking: { enabled: false },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const githubId = (user as { githubId?: unknown }).githubId
            if (typeof githubId !== "string") return false
            if (githubId === settings.allowedGithubId) return undefined
            const allowed = await Effect.runPromise(
              isRecordedCollaborator(
                settings.db,
                githubId,
                recordedFloor(settings.explicitMinPermission),
              ),
            )
            return allowed ? undefined : false
          },
        },
      },
    },
    socialProviders: {
      github: {
        clientId: settings.githubClientId,
        clientSecret: settings.githubClientSecret,
        overrideUserInfoOnSignIn: true,
        // Better Auth's own GitHub profile reader, plus the collaborator check: the maintainer
        // passes without asking, anyone else needs the permission, and is recorded only then.
        getUserInfo: async (token) => {
          const accessToken = token.accessToken ?? ""
          const profile = await githubJson<GithubProfile>(
            "https://api.github.com/user",
            accessToken,
          )
          if (profile === null) return null
          const githubId = String(profile.id)
          if (githubId !== settings.allowedGithubId) {
            const access = await Effect.runPromise(
              fetchRepositoryAccess(accessToken, settings.repository),
            )
            if (!grantsWrite(settings.explicitMinPermission, access)) return null
            await Effect.runPromise(
              recordCollaborator(
                settings.db,
                githubId,
                profile.login,
                access.permission,
                Date.now(),
              ),
            )
          }
          const emails =
            (await githubJson<ReadonlyArray<GithubEmail>>(
              "https://api.github.com/user/emails",
              accessToken,
            )) ?? []
          const email =
            profile.email ?? (emails.find((entry) => entry.primary) ?? emails[0])?.email ?? ""
          return {
            user: {
              name: profile.name || profile.login,
              email,
              image: profile.avatar_url,
              emailVerified: emails.find((entry) => entry.email === email)?.verified ?? false,
              githubLogin: profile.login,
              githubId,
            },
            data: profile as unknown as GithubProviderProfile,
          }
        },
      },
    },
  })

/** The Better Auth instance of {@link createAuth}. */
export type Auth = ReturnType<typeof createAuth>
