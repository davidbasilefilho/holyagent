import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { createApp } from "../src/server/app.ts"
import { resolveContext } from "../src/server/context.ts"
import type { WorkerEnv } from "../src/server/env.ts"
import { AUTH_SECRET_KEY, ensureAuthSecret } from "../src/server/secret.ts"
import { scoreKey } from "../src/shared/evaluation.ts"
import { migratedD1 } from "./d1.ts"

const ORIGIN = "https://designbench.test"
const secretRows = (binding: Awaited<ReturnType<typeof migratedD1>>) =>
  binding.sqlite.query("SELECT key, value FROM auth_config").all() as Array<{
    key: string
    value: string
  }>

describe("the auth secret", () => {
  test("is created by the Worker on the first start and read back on every later one", async () => {
    const binding = await migratedD1()
    expect(secretRows(binding)).toEqual([])
    const first = await Effect.runPromise(ensureAuthSecret(binding))
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(await Effect.runPromise(ensureAuthSecret(binding))).toBe(first)
    expect(secretRows(binding)).toEqual([{ key: AUTH_SECRET_KEY, value: first }])
  })

  test("is the same for isolates that start together: the first insert wins", async () => {
    const binding = await migratedD1()
    const secrets = await Promise.all(
      Array.from({ length: 8 }, () => Effect.runPromise(ensureAuthSecret(binding))),
    )
    expect(new Set(secrets).size).toBe(1)
    expect(secretRows(binding)).toHaveLength(1)
  })

  test("keeps a value that is already stored", async () => {
    const binding = await migratedD1()
    binding.sqlite.exec(
      `INSERT INTO auth_config (key, value) VALUES ('${AUTH_SECRET_KEY}', 'kept')`,
    )
    expect(await Effect.runPromise(ensureAuthSecret(binding))).toBe("kept")
  })
})

const hmac = async (secret: string, text: string): Promise<string> => {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text))
  return btoa(String.fromCharCode(...new Uint8Array(signature)))
}

/** The Worker as Nitro hands it a request: the environment rides on `request.runtime`. */
const workerCall = (env: WorkerEnv) => {
  const app = createApp(resolveContext)
  return (method: string, path: string, init: { body?: unknown; cookie?: string } = {}) => {
    const request = new Request(`${ORIGIN}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(init.cookie === undefined ? {} : { cookie: init.cookie }),
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    })
    Object.assign(request, { runtime: { cloudflare: { env } } })
    return app.fetch(request)
  }
}

describe("Better Auth on D1 through Drizzle", () => {
  const github = {
    DESIGNBENCH_GITHUB_CLIENT_ID: "client-id",
    DESIGNBENCH_GITHUB_CLIENT_SECRET: "client-secret",
    DESIGNBENCH_BASE_URL: ORIGIN,
  }

  test("sign-in with GitHub starts at GitHub with the callback this site serves", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...github })
    const response = await call("POST", "/api/auth/sign-in/social", {
      body: { provider: "github", callbackURL: "/" },
    })
    expect(response.status).toBe(200)
    const { url } = (await response.json()) as { url: string }
    const target = new URL(url)
    expect(target.origin).toBe("https://github.com")
    expect(target.searchParams.get("client_id")).toBe("client-id")
    expect(target.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/callback/github`)
    // The secret the cookies are signed with was created in D1, not read from the environment.
    expect(secretRows(binding)).toHaveLength(1)
  })

  test("routes only the auth paths the site uses", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...github })
    expect((await call("POST", "/api/auth/update-user", { body: { name: "x" } })).status).toBe(404)
    expect((await call("GET", "/api/auth/ok")).status).toBe(200)
  })

  test("a session of the allowed login writes, of another login does not, and none does not", async () => {
    const binding = await migratedD1()
    const env: WorkerEnv = { DB: binding, ...github }
    const call = workerCall(env)
    const body = {
      round: "2026-12-web-2",
      condition: "baseline",
      runId: "baseline-web-r1",
      vision: 1,
      criterion: "motion",
      stars: 5,
    }
    const path = `/api/scores/${scoreKey("davidbasilefilho", "2026-12-web-2", "baseline", 1, "motion")}`
    expect((await call("PUT", path, { body })).status).toBe(401)

    // Sign two GitHub users in the way the callback would store them, and sign their cookies.
    const secret = secretRows(binding)[0]?.value ?? ""
    const cookieFor = async (login: string) => {
      const now = Date.now()
      const id = `user-${login}`
      binding.sqlite.exec(
        `INSERT INTO user (id, name, email, email_verified, github_login, created_at, updated_at)
         VALUES ('${id}', '${login}', '${login}@users.noreply.github.com', 1, '${login}', ${now}, ${now})`,
      )
      binding.sqlite.exec(
        `INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id)
         VALUES ('s-${login}', ${now + 3_600_000}, 'token-${login}', ${now}, ${now}, '${id}')`,
      )
      const token = `token-${login}`
      return `__Secure-better-auth.session_token=${encodeURIComponent(`${token}.${await hmac(secret, token)}`)}`
    }
    // The first call created the secret; make sure it exists before signing with it.
    await call("GET", "/api/session")
    const secretNow = secretRows(binding)[0]?.value ?? ""
    expect(secretNow).not.toBe("")

    const stranger = await cookieFor("someone-else")
    const refused = await call("PUT", path, { body, cookie: stranger })
    expect(refused.status).toBe(403)
    expect((await refused.json()).error).toBe("not-maintainer")

    const maintainer = await cookieFor("DavidBasileFilho")
    const session = await call("GET", "/api/session", { cookie: maintainer })
    expect(await session.json()).toMatchObject({
      canEvaluate: true,
      user: { login: "DavidBasileFilho" },
    })
    const accepted = await call("PUT", path, { body, cookie: maintainer })
    expect(accepted.status).toBe(200)
    expect(await (await call("GET", "/api/scores")).json()).toMatchObject([
      { score: 1000, criterion: "motion" },
    ])
  })

  test("without the GitHub pair the read site works, sign-in is unavailable and every write is refused", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding })
    expect((await call("GET", "/api/scores")).status).toBe(200)
    expect(
      (await call("POST", "/api/auth/sign-in/social", { body: { provider: "github" } })).status,
    ).toBe(503)
    const response = await call("PUT", "/api/scores/x", { body: {} })
    expect(response.status).toBe(403)
    expect((await response.json()).error).toBe("auth-not-configured")
    // No secret is created while there is nothing to sign.
    expect(secretRows(binding)).toEqual([])
  })
})
