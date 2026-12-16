import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"

import type { Db } from "./d1.ts"
import * as schema from "./schema.ts"

/** What Better Auth needs to be built: the database, the generated secret and the GitHub pair. */
export interface AuthSettings {
  readonly db: Db
  readonly secret: string
  readonly baseURL: string
  /** The immutable GitHub account id that may sign in; no other GitHub user gets any row. */
  readonly allowedGithubId: string
  readonly githubClientId: string
  readonly githubClientSecret: string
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
 * Nothing is written for anyone else. The sign-in state rides an encrypted cookie
 * (`storeStateStrategy: "cookie"`), so starting a sign-in writes no row; the user is created only
 * when the profile's GitHub id is {@link AuthSettings.allowedGithubId}, so another GitHub user
 * leaves no user, account or session row; accounts are never linked implicitly; and OAuth tokens
 * are stored encrypted. D1 has no interactive transactions, so the adapter runs its statements one
 * after another (`transaction: false`).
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
          before: async (user) =>
            (user as { githubId?: unknown }).githubId === settings.allowedGithubId
              ? undefined
              : false,
        },
      },
    },
    socialProviders: {
      github: {
        clientId: settings.githubClientId,
        clientSecret: settings.githubClientSecret,
        overrideUserInfoOnSignIn: true,
        mapProfileToUser: (profile) => ({
          githubLogin: profile.login,
          githubId: String(profile.id),
        }),
      },
    },
  })

/** The Better Auth instance of {@link createAuth}. */
export type Auth = ReturnType<typeof createAuth>
