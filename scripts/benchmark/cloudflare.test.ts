import { describe, expect, test } from "bun:test"

import { Effect, Redacted } from "effect"

import {
  type Cloudflare,
  type Credentials,
  ensureBucket,
  type FetchLike,
  makeCloudflare,
  readCredentials,
  verifyToken,
} from "./cloudflare.ts"
import { fakeCloudflare } from "./testing-cloudflare.ts"

const ACCOUNT = "0123456789abcdef0123456789abcdef"
const TOKEN = "secret-token-value-1234567890"

const credentials = (token = TOKEN): Credentials => ({
  token: Redacted.make(token),
  accountId: ACCOUNT,
})

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.flip(effect))

describe("the credentials", () => {
  test("a missing token fails naming it", async () => {
    const error = await run(readCredentials({ CLOUDFLARE_ACCOUNT_ID: ACCOUNT }, undefined))
    expect(error).toMatchObject({ _tag: "CredentialMissing", name: "CLOUDFLARE_API_TOKEN" })
    expect(error.message).toContain("CLOUDFLARE_API_TOKEN")
  })

  test("a blank token counts as missing", async () => {
    const error = await run(
      readCredentials({ CLOUDFLARE_API_TOKEN: "  ", CLOUDFLARE_ACCOUNT_ID: ACCOUNT }, undefined),
    )
    expect(error._tag).toBe("CredentialMissing")
  })

  test("a missing account id fails naming the variable and the flag", async () => {
    const error = await run(readCredentials({ CLOUDFLARE_API_TOKEN: TOKEN }, undefined))
    expect(error).toMatchObject({ _tag: "CredentialMissing" })
    expect(error.message).toContain("CLOUDFLARE_ACCOUNT_ID")
    expect(error.message).toContain("--account")
  })

  test("takes the account from the flag before the environment and hides the token when printed", async () => {
    const found = await Effect.runPromise(
      readCredentials(
        { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: "f".repeat(32) },
        ACCOUNT,
      ),
    )
    expect(found.accountId).toBe(ACCOUNT)
    expect(Redacted.value(found.token)).toBe(TOKEN)
    expect(Bun.inspect(found.token)).not.toContain(TOKEN)
    expect(JSON.stringify(found)).not.toContain(TOKEN)
  })

  test("an account id of the wrong shape is a usage error that does not echo it", async () => {
    const error = await run(readCredentials({ CLOUDFLARE_API_TOKEN: TOKEN }, "not-an-id"))
    expect(error._tag).toBe("BenchmarkUsage")
    expect(error.message).not.toContain("not-an-id")
  })
})

describe("a token Cloudflare rejects", () => {
  test("fails with the rejected credential's name after read-only requests only", async () => {
    const fake = fakeCloudflare({ expectedToken: "another-token", accountId: ACCOUNT })
    const client = makeCloudflare({ credentials: credentials(), fetch: fake.fetch })
    const error = await run(verifyToken(client))
    expect(error).toMatchObject({ _tag: "CredentialRejected", name: "CLOUDFLARE_API_TOKEN" })
    expect(error.message).toContain("Invalid API Token")
    expect(error.message).not.toContain(TOKEN)
    expect(fake.requests.length).toBeGreaterThan(0)
    expect(fake.requests.every((request) => request.method === "GET")).toBe(true)
    expect(fake.requests.every((request) => request.path.endsWith("/tokens/verify"))).toBe(true)
  })

  test("a request later in a publish that Cloudflare refuses as unauthorized fails the same way", async () => {
    const denied: FetchLike = () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            success: false,
            errors: [{ code: 10000, message: "Authentication error" }],
          }),
          {
            status: 403,
          },
        ),
      )
    const error = await run(
      ensureBucket(makeCloudflare({ credentials: credentials(), fetch: denied }), "b"),
    )
    expect(error).toMatchObject({ _tag: "CredentialRejected", name: "CLOUDFLARE_API_TOKEN" })
  })

  test("accepts an account token after one read-only request", async () => {
    const fake = fakeCloudflare({ expectedToken: TOKEN, accountId: ACCOUNT })
    await Effect.runPromise(
      verifyToken(makeCloudflare({ credentials: credentials(), fetch: fake.fetch })),
    )
    expect(fake.requests).toEqual([{ method: "GET", path: `/accounts/${ACCOUNT}/tokens/verify` }])
  })

  test("accepts a user token that the account check does not know", async () => {
    const seen: Array<string> = []
    const fetch: FetchLike = (url) => {
      seen.push(new URL(url).pathname)
      return Promise.resolve(
        url.includes("/user/")
          ? new Response(JSON.stringify({ success: true, result: { status: "active" } }))
          : new Response(
              JSON.stringify({
                success: false,
                errors: [{ code: 1000, message: "Invalid API Token" }],
              }),
              {
                status: 401,
              },
            ),
      )
    }
    await Effect.runPromise(verifyToken(makeCloudflare({ credentials: credentials(), fetch })))
    expect(seen).toEqual([
      `/client/v4/accounts/${ACCOUNT}/tokens/verify`,
      "/client/v4/user/tokens/verify",
    ])
  })

  test("rejects a token that is known but no longer active", async () => {
    const fetch: FetchLike = () =>
      Promise.resolve(
        new Response(JSON.stringify({ success: true, result: { status: "expired" } })),
      )
    const error = await run(verifyToken(makeCloudflare({ credentials: credentials(), fetch })))
    expect(error).toMatchObject({ _tag: "CredentialRejected" })
    expect(error.message).toContain("expired")
  })
})

describe("the client's answers", () => {
  const reply =
    (status: number, body: unknown, headers: Record<string, string> = {}) =>
    () =>
      Promise.resolve(
        new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers }),
      )

  const client = (fetch: FetchLike, sleeps: Array<number> = []): Cloudflare =>
    makeCloudflare({
      credentials: credentials(),
      fetch,
      sleep: (milliseconds) => Effect.sync(() => void sleeps.push(milliseconds)),
      retries: 2,
    })

  test("never lets the token or the account id into an error", async () => {
    const leaky = reply(400, {
      success: false,
      errors: [{ code: 1, message: `bad ${TOKEN} for ${ACCOUNT}` }],
    })
    const error = await run(client(leaky).call("do it", "GET", "/x"))
    expect(error).toMatchObject({ _tag: "CloudflareFailed", status: 400 })
    expect(error.message).not.toContain(TOKEN)
    expect(error.message).not.toContain(ACCOUNT)
    expect(error.message).toContain("[redacted]")
  })

  test("a reply that is not Cloudflare's envelope is a failure that quotes it", async () => {
    const error = await run(
      client(reply(502, "<html>bad gateway</html>")).call("do it", "GET", "/x"),
    )
    expect(error).toMatchObject({ _tag: "CloudflareFailed", status: 502 })
    expect(error.message).toContain("bad gateway")
  })

  test("a network failure is a failure with no status", async () => {
    const down: FetchLike = () => Promise.reject(new Error(`connect failed for ${TOKEN}`))
    const error = await run(client(down).call("do it", "GET", "/x"))
    expect(error).toMatchObject({ _tag: "CloudflareFailed", status: 0 })
    expect(error.message).not.toContain(TOKEN)
  })

  test("waits as long as Cloudflare says on a 429, then succeeds", async () => {
    const answers = [
      new Response("{}", { status: 429, headers: { "retry-after": "7" } }),
      new Response(JSON.stringify({ success: true, result: { fine: true } })),
    ]
    const sleeps: Array<number> = []
    const reply = await Effect.runPromise(
      client(() => Promise.resolve(answers.shift() as Response), sleeps).call("do it", "GET", "/x"),
    )
    expect(reply).toEqual({ status: 200, result: { fine: true } })
    expect(sleeps).toEqual([7000])
  })

  test("gives up on a throttle that does not end", async () => {
    const sleeps: Array<number> = []
    const error = await run(
      client(() => Promise.resolve(new Response("{}", { status: 429 })), sleeps).call(
        "do it",
        "GET",
        "/x",
      ),
    )
    expect(error).toMatchObject({ _tag: "CloudflareFailed", status: 429 })
    expect(sleeps).toEqual([1000, 2000])
  })

  test("sends the token as a bearer header and nothing in the address", async () => {
    const seen: Array<{ url: string; authorization: string | null }> = []
    const fetch: FetchLike = (url, init) => {
      seen.push({ url, authorization: new Headers(init.headers).get("authorization") })
      return Promise.resolve(new Response(JSON.stringify({ success: true, result: null })))
    }
    await Effect.runPromise(client(fetch).call("do it", "GET", "/x"))
    expect(seen).toEqual([
      { url: "https://api.cloudflare.com/client/v4/x", authorization: `Bearer ${TOKEN}` },
    ])
  })
})
