import { afterEach, describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { RECHECK_MS } from "../src/server/access.ts"
import type { WorkerEnv } from "../src/server/env.ts"
import { AUTH_SECRET_KEY, ensureAuthSecret } from "../src/server/secret.ts"
import { scoreKey } from "../src/shared/evaluation.ts"
import { migratedD1 } from "./d1.ts"
import { GITHUB, NO_ROWS, ORIGIN, rowCounts, workerCall } from "./worker.ts"
import type { Call } from "./worker.ts"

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

  test("is read without any write once it exists", async () => {
    const binding = await migratedD1()
    const created = await Effect.runPromise(ensureAuthSecret(binding))
    const statements: Array<string> = []
    const watched: typeof binding = Object.assign(Object.create(binding), {
      prepare: (sql: string) => {
        statements.push(sql)
        return binding.prepare(sql)
      },
    })
    expect(await Effect.runPromise(ensureAuthSecret(watched))).toBe(created)
    expect(statements).toHaveLength(1)
    expect(statements[0]).toMatch(/^SELECT /)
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

const MAINTAINER_ID = 39467981
const SCORE = {
  round: "2026-12-web-2",
  condition: "baseline",
  runId: "baseline-web-r1",
  vision: 1,
  criterion: "design-system",
  stars: 3,
}
const GITHUB_TOKEN = "gho_a_real_looking_token"

/**
 * The profile GitHub answers `/user` with, the e-mail it lists for it, and what the account may do
 * on the repository (`pull` when not given: a public repository anyone can read), which an account
 * of `owner` type owns (`User` when not given).
 */
interface GithubAccount {
  readonly id: number
  readonly login: string
  readonly email: string
  readonly permission?: "pull" | "triage" | "push" | "maintain" | "admin"
  readonly owner?: "User" | "Organization"
}

const originalFetch = globalThis.fetch
const restoreFetch = () => {
  globalThis.fetch = originalFetch
}
afterEach(restoreFetch)

/**
 * Answers the GitHub calls a sign-in makes (token, `/user`, `/user/emails`, and the repository's
 * permissions for anyone but the maintainer) and nothing else.
 */
const mockGithub = (account: GithubAccount) => {
  globalThis.fetch = (async (input: Request | URL | string) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    if (url === "https://github.com/login/oauth/access_token")
      return Response.json({
        access_token: GITHUB_TOKEN,
        token_type: "bearer",
        scope: "read:user,user:email",
      })
    if (url === "https://api.github.com/user")
      return Response.json({
        id: account.id,
        login: account.login,
        name: account.login,
        email: account.email,
        avatar_url: `https://avatars.githubusercontent.com/u/${account.id}`,
      })
    if (url === "https://api.github.com/user/emails")
      return Response.json([{ email: account.email, primary: true, verified: true }])
    if (url === "https://api.github.com/repos/davidbasilefilho/holyagent") {
      const rank = ["pull", "triage", "push", "maintain", "admin"]
      const have = rank.indexOf(account.permission ?? "pull")
      return Response.json({
        id: 1,
        full_name: "davidbasilefilho/holyagent",
        owner: { login: "davidbasilefilho", type: account.owner ?? "User" },
        permissions: {
          pull: have >= 0,
          triage: have >= 1,
          push: have >= 2,
          maintain: have >= 3,
          admin: have >= 4,
        },
      })
    }
    throw new Error(`unexpected request to ${url}`)
  }) as unknown as typeof fetch
}

const cookiesOf = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ")

/**
 * Signs in the way a browser does: the start, the redirect to GitHub that carries the state, and
 * the callback with the state cookie. Returns the callback's response.
 */
const signInThroughGithub = async (call: Call): Promise<Response> => {
  const start = await call("POST", "/api/auth/sign-in/social", {
    body: { provider: "github", callbackURL: "/" },
  })
  expect(start.status).toBe(200)
  const { url } = (await start.json()) as { url: string }
  const state = new URL(url).searchParams.get("state")
  return call("GET", `/api/auth/callback/github?code=the-code&state=${state}`, {
    cookie: cookiesOf(start),
  })
}

describe("Better Auth on D1 through Drizzle", () => {
  test("sign-in with GitHub starts at GitHub with the callback this site serves and writes no row", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    const response = await call("POST", "/api/auth/sign-in/social", {
      body: { provider: "github", callbackURL: "/" },
    })
    expect(response.status).toBe(200)
    const { url } = (await response.json()) as { url: string }
    const target = new URL(url)
    expect(target.origin).toBe("https://github.com")
    expect(target.searchParams.get("client_id")).toBe("client-id")
    expect(target.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/callback/github`)
    // The state rides an encrypted cookie, so an anonymous caller adds nothing to D1.
    expect(response.headers.getSetCookie().join("\n")).toContain("oauth_state")
    expect(rowCounts(binding)).toEqual(NO_ROWS)
    // The secret the cookies are signed with was created in D1, not read from the environment.
    expect(secretRows(binding)).toHaveLength(1)
  })

  test("routes only the auth paths the site uses", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    expect((await call("POST", "/api/auth/update-user", { body: { name: "x" } })).status).toBe(404)
    expect((await call("GET", "/api/auth/ok")).status).toBe(200)
  })

  test("a request from another site cannot start a sign-in or sign out", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    for (const path of ["/api/auth/sign-in/social", "/api/auth/sign-out"]) {
      const response = await call("POST", path, {
        body: { provider: "github" },
        origin: "https://evil.example",
      })
      expect(response.status).toBe(403)
      expect((await response.json()).error).toBe("cross-origin")
      expect((await call("POST", path, { body: {}, origin: null })).status).toBe(403)
    }
    expect(rowCounts(binding)).toEqual(NO_ROWS)
  })

  test("a real sign-in through the callback stores the login and id, and the maintainer then writes", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    mockGithub({ id: MAINTAINER_ID, login: "DavidBasileFilho", email: "david@example.test" })

    const callback = await signInThroughGithub(call)
    expect(callback.status).toBe(302)
    expect(callback.headers.get("location")).toBe("/")
    expect(binding.sqlite.query("SELECT github_login, github_id FROM user").all()).toEqual([
      { github_login: "DavidBasileFilho", github_id: String(MAINTAINER_ID) },
    ])
    // The immutable id is what GitHub's account link carries too, and the token is not stored as is.
    const [account] = binding.sqlite
      .query("SELECT account_id, provider_id, access_token FROM account")
      .all() as Array<{ account_id: string; provider_id: string; access_token: string }>
    expect(account).toMatchObject({ account_id: String(MAINTAINER_ID), provider_id: "github" })
    expect(account?.access_token).toBeTruthy()
    expect(account?.access_token).not.toContain(GITHUB_TOKEN)
    expect(rowCounts(binding)).toEqual({ user: 1, account: 1, session: 1, verification: 0 })

    const cookie = cookiesOf(callback)
    const session = await call("GET", "/api/session", { cookie })
    expect(await session.json()).toMatchObject({
      canEvaluate: true,
      user: { login: "DavidBasileFilho" },
    })
    const id = scoreKey(String(MAINTAINER_ID), "2026-12-web-2", "baseline", 1, "design-system")
    const body = {
      round: "2026-12-web-2",
      condition: "baseline",
      runId: "baseline-web-r1",
      vision: 1,
      criterion: "design-system",
      stars: 5,
    }
    expect((await call("PUT", `/api/scores/${id}`, { body })).status).toBe(401)
    const accepted = await call("PUT", `/api/scores/${id}`, { body, cookie })
    expect(accepted.status).toBe(200)
    expect(await (await call("GET", "/api/scores")).json()).toMatchObject([
      { score: 1000, criterion: "design-system", writer: "davidbasilefilho" },
    ])
    // The same account signs in again without a second user, account or verification row.
    await signInThroughGithub(call)
    expect(rowCounts(binding)).toEqual({ user: 1, account: 1, session: 2, verification: 0 })
  })

  test("a maintain collaborator signs in, is recorded, and writes under their own id", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    mockGithub({ id: 4242, login: "Ana-Dev", email: "ana@example.test", permission: "maintain" })

    const callback = await signInThroughGithub(call)
    expect(callback.headers.get("location")).toBe("/")
    expect(
      binding.sqlite.query("SELECT github_id, login, permission FROM collaborators").all(),
    ).toEqual([{ github_id: "4242", login: "Ana-Dev", permission: "maintain" }])
    const cookie = cookiesOf(callback)
    expect(await (await call("GET", "/api/session", { cookie })).json()).toMatchObject({
      role: "collaborator",
      canEvaluate: true,
    })
    const own = scoreKey("4242", "2026-12-web-2", "baseline", 1, "design-system")
    expect((await call("PUT", `/api/scores/${own}`, { body: SCORE, cookie })).status).toBe(200)
    expect(await (await call("GET", "/api/scores")).json()).toMatchObject([
      { evaluator: "4242", writer: "ana-dev" },
    ])
    const theirs = scoreKey(String(MAINTAINER_ID), "2026-12-web-2", "baseline", 1, "design-system")
    expect((await call("PUT", `/api/scores/${theirs}`, { body: SCORE, cookie })).status).toBe(400)
  })

  const ANA = { id: 4242, login: "Ana-Dev", email: "ana@example.test" } as const
  const collaboratorRows = (binding: Awaited<ReturnType<typeof migratedD1>>) =>
    binding.sqlite.query("SELECT permission FROM collaborators").all()

  test("by default a push collaborator signs in on a user-owned repository", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    mockGithub({ ...ANA, permission: "push", owner: "User" })
    const callback = await signInThroughGithub(call)
    expect(callback.headers.get("location")).toBe("/")
    expect(collaboratorRows(binding)).toEqual([{ permission: "push" }])
    const cookie = cookiesOf(callback)
    const own = scoreKey("4242", "2026-12-web-2", "baseline", 1, "design-system")
    expect((await call("PUT", `/api/scores/${own}`, { body: SCORE, cookie })).status).toBe(200)
  })

  test("by default a push collaborator is turned away on an organization-owned repository and leaves no row", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    mockGithub({ ...ANA, permission: "push", owner: "Organization" })
    const callback = await signInThroughGithub(call)
    expect(callback.headers.get("location")).toContain("error=")
    expect(rowCounts(binding)).toEqual(NO_ROWS)
    expect(collaboratorRows(binding)).toEqual([])
  })

  test("by default a maintain collaborator signs in on an organization-owned repository", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    mockGithub({ ...ANA, permission: "maintain", owner: "Organization" })
    const callback = await signInThroughGithub(call)
    expect(callback.headers.get("location")).toBe("/")
    expect(collaboratorRows(binding)).toEqual([{ permission: "maintain" }])
  })

  test("a named minimum overrides the owner rule in both directions", async () => {
    // push is named: an organization-owned repository lets a push collaborator in.
    const pushBinding = await migratedD1()
    mockGithub({ ...ANA, permission: "push", owner: "Organization" })
    const pushed = await signInThroughGithub(
      workerCall({ DB: pushBinding, ...GITHUB, DESIGNBENCH_MIN_PERMISSION: "push" }),
    )
    expect(pushed.headers.get("location")).toBe("/")
    expect(collaboratorRows(pushBinding)).toEqual([{ permission: "push" }])
    // maintain is named: a user-owned repository turns a push collaborator away.
    const maintainBinding = await migratedD1()
    mockGithub({ ...ANA, permission: "push", owner: "User" })
    const refused = await signInThroughGithub(
      workerCall({ DB: maintainBinding, ...GITHUB, DESIGNBENCH_MIN_PERMISSION: "maintain" }),
    )
    expect(refused.headers.get("location")).toContain("error=")
    expect(collaboratorRows(maintainBinding)).toEqual([])
    // admin is named: a maintain collaborator is turned away on either owner.
    const adminBinding = await migratedD1()
    mockGithub({ ...ANA, permission: "maintain", owner: "Organization" })
    const adminRefused = await signInThroughGithub(
      workerCall({ DB: adminBinding, ...GITHUB, DESIGNBENCH_MIN_PERMISSION: "admin" }),
    )
    expect(adminRefused.headers.get("location")).toContain("error=")
    expect(collaboratorRows(adminBinding)).toEqual([])
  })

  test("a recheck after the minute reads the token through the account row and keeps the collaborator", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    mockGithub({ id: 4242, login: "Ana-Dev", email: "ana@example.test", permission: "maintain" })
    const cookie = cookiesOf(await signInThroughGithub(call))
    const repositoryCalls: Array<string | null> = []
    const answer = globalThis.fetch
    globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
      if (url === "https://api.github.com/repos/davidbasilefilho/holyagent")
        repositoryCalls.push(new Headers(init?.headers).get("authorization"))
      return answer(input, init)
    }) as typeof fetch
    // The check was made more than a minute ago.
    binding.sqlite.exec(`UPDATE collaborators SET checked_at = ${Date.now() - RECHECK_MS - 1}`)
    const session = await call("GET", "/api/session", { cookie })
    expect(session.status).toBe(200)
    expect(await session.json()).toMatchObject({ role: "collaborator", canEvaluate: true })
    // GitHub was asked again with the account's own decrypted token.
    expect(repositoryCalls).toEqual([`Bearer ${GITHUB_TOKEN}`])
    const own = scoreKey("4242", "2026-12-web-2", "baseline", 1, "design-system")
    expect((await call("PUT", `/api/scores/${own}`, { body: SCORE, cookie })).status).toBe(200)
  })

  /**
   * Signs Ana in twice under `before`, then has GitHub answer `after` for a check older than a
   * minute, and asserts the write is refused and every trace of her is gone.
   */
  const losesAccessAtRecheck = async (
    before: Pick<GithubAccount, "permission" | "owner">,
    after: Pick<GithubAccount, "permission" | "owner">,
    env: Partial<WorkerEnv> = {},
  ) => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB, ...env })
    mockGithub({ ...ANA, ...before })
    const first = cookiesOf(await signInThroughGithub(call))
    await signInThroughGithub(call)
    expect(rowCounts(binding)).toEqual({ user: 1, account: 1, session: 2, verification: 0 })

    mockGithub({ ...ANA, ...after })
    binding.sqlite.exec(`UPDATE collaborators SET checked_at = ${Date.now() - RECHECK_MS - 1}`)
    const own = scoreKey("4242", "2026-12-web-2", "baseline", 1, "design-system")
    const refused = await call("PUT", `/api/scores/${own}`, { body: SCORE, cookie: first })
    expect(refused.status).toBe(403)
    expect(rowCounts(binding)).toEqual(NO_ROWS)
    expect(binding.sqlite.query("SELECT count(*) AS n FROM collaborators").get()).toEqual({ n: 0 })
    expect(await (await call("GET", "/api/session", { cookie: first })).json()).toMatchObject({
      user: null,
      role: "reader",
    })
  }

  test("a collaborator whose permission drops below push loses every session at the next recheck", async () => {
    await losesAccessAtRecheck({ permission: "push" }, { permission: "triage" })
  })

  test("a push collaborator loses every session at the next recheck once an organization owns the repository", async () => {
    await losesAccessAtRecheck(
      { permission: "push", owner: "User" },
      { permission: "push", owner: "Organization" },
    )
  })

  test("a named minimum is held at the recheck too: maintain drops a collaborator who fell to push", async () => {
    await losesAccessAtRecheck(
      { permission: "maintain" },
      { permission: "push" },
      {
        DESIGNBENCH_MIN_PERMISSION: "maintain",
      },
    )
  })

  test("an account that may only read or triage is turned away and leaves no row", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    mockGithub({ id: 5151, login: "triager", email: "t@example.test", permission: "triage" })
    const callback = await signInThroughGithub(call)
    expect(callback.headers.get("location")).toContain("error=")
    expect(rowCounts(binding)).toEqual(NO_ROWS)
    expect(binding.sqlite.query("SELECT count(*) AS n FROM collaborators").get()).toEqual({ n: 0 })
  })

  test("another GitHub account is turned away at the callback and leaves no row", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    mockGithub({ id: 424242, login: "davidbasilefilho", email: "stranger@example.test" })

    const callback = await signInThroughGithub(call)
    expect(callback.status).toBe(302)
    expect(callback.headers.get("location")).toContain("error=")
    expect(cookiesOf(callback)).not.toContain("session_token")
    expect(rowCounts(binding)).toEqual(NO_ROWS)
    const session = await call("GET", "/api/session", { cookie: cookiesOf(callback) })
    expect(await session.json()).toMatchObject({ user: null, canEvaluate: false })
  })

  test("an account that shares the maintainer's e-mail is not linked to his user", async () => {
    const binding = await migratedD1()
    const call = workerCall({ DB: binding, ...GITHUB })
    mockGithub({ id: MAINTAINER_ID, login: "DavidBasileFilho", email: "david@example.test" })
    await signInThroughGithub(call)
    expect(rowCounts(binding)).toEqual({ user: 1, account: 1, session: 1, verification: 0 })

    mockGithub({ id: 424242, login: "someone-else", email: "david@example.test" })
    const callback = await signInThroughGithub(call)
    expect(callback.headers.get("location")).toContain("error=")
    expect(cookiesOf(callback)).not.toContain("session_token")
    expect(rowCounts(binding)).toEqual({ user: 1, account: 1, session: 1, verification: 0 })
  })

  test("a session of the maintainer's id writes, of an account with no collaborator check does not, and none does not", async () => {
    const binding = await migratedD1()
    const env: WorkerEnv = { DB: binding, ...GITHUB }
    const call = workerCall(env)
    const body = {
      round: "2026-12-web-2",
      condition: "baseline",
      runId: "baseline-web-r1",
      vision: 1,
      criterion: "design-system",
      stars: 5,
    }
    const path = `/api/scores/${scoreKey(String(MAINTAINER_ID), "2026-12-web-2", "baseline", 1, "design-system")}`
    expect((await call("PUT", path, { body })).status).toBe(401)

    // Store users the way a sign-in would, and sign their session cookies.
    const cookieFor = async (name: string, login: string, githubId: number | null) => {
      const secret = secretRows(binding)[0]?.value ?? ""
      const now = Date.now()
      const id = `user-${name}`
      binding.sqlite.exec(
        `INSERT INTO user (id, name, email, email_verified, github_login, github_id, created_at, updated_at)
         VALUES ('${id}', '${name}', '${name}@users.noreply.github.com', 1, '${login}', ${githubId === null ? "NULL" : `'${githubId}'`}, ${now}, ${now})`,
      )
      binding.sqlite.exec(
        `INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id)
         VALUES ('s-${name}', ${now + 3_600_000}, 'token-${name}', ${now}, ${now}, '${id}')`,
      )
      const token = `token-${name}`
      return `__Secure-better-auth.session_token=${encodeURIComponent(`${token}.${await hmac(secret, token)}`)}`
    }
    // The first call created the secret; make sure it exists before signing with it.
    await call("GET", "/api/session")
    expect(secretRows(binding)[0]?.value ?? "").not.toBe("")

    const refuse = async (cookie: string) => {
      const refused = await call("PUT", path, { body, cookie })
      expect(refused.status).toBe(403)
      expect((await refused.json()).error).toBe("not-collaborator")
    }
    await refuse(await cookieFor("stranger", "someone-else", 7))
    // The maintainer's login on another account (the login was renamed away and taken), or on a
    // user stored without an id, is not the maintainer: only his immutable id is.
    await refuse(await cookieFor("impostor", "davidbasilefilho", 99))
    await refuse(await cookieFor("no-id", "davidbasilefilho", null))

    const maintainer = await cookieFor("maintainer", "DavidBasileFilho", MAINTAINER_ID)
    const session = await call("GET", "/api/session", { cookie: maintainer })
    expect(await session.json()).toMatchObject({
      canEvaluate: true,
      user: { login: "DavidBasileFilho" },
    })
    const accepted = await call("PUT", path, { body, cookie: maintainer })
    expect(accepted.status).toBe(200)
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
