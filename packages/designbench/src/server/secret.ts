import { Effect } from "effect"

import type { D1Binding } from "./env.ts"
import { ServerFailure } from "./errors.ts"

/** The `auth_config` key under which the Worker keeps the secret Better Auth signs with. */
export const AUTH_SECRET_KEY = "better_auth_secret"

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "")

/**
 * The secret Better Auth signs its cookies with, created by the Worker itself so that no
 * environment holds one. Every start selects it first and writes nothing when it exists; only a
 * start that finds none inserts 32 random bytes with `INSERT OR IGNORE`, so two isolates that start
 * together keep the first row, and reads the stored value back.
 */
export const ensureAuthSecret = (binding: D1Binding): Effect.Effect<string, ServerFailure> =>
  Effect.tryPromise({
    try: async () => {
      const select = () =>
        binding
          .prepare("SELECT value FROM auth_config WHERE key = ?1")
          .bind(AUTH_SECRET_KEY)
          .first<{ value: string }>()
      const existing = await select()
      if (existing !== null) return existing.value
      const fresh = toBase64Url(crypto.getRandomValues(new Uint8Array(32)))
      await binding
        .prepare("INSERT OR IGNORE INTO auth_config (key, value) VALUES (?1, ?2)")
        .bind(AUTH_SECRET_KEY, fresh)
        .run()
      const row = await select()
      if (row === null) throw new Error("the auth secret row is missing after the insert")
      return row.value
    },
    catch: (cause) =>
      new ServerFailure({ detail: "could not read or create the auth secret", cause }),
  })
