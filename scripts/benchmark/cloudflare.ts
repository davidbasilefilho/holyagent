import { Effect, Redacted, Schema } from "effect"

import {
  BenchmarkUsage,
  CloudflareFailed,
  CredentialMissing,
  CredentialRejected,
} from "./errors.ts"

/** The environment variable that holds the API token. */
export const TOKEN_VARIABLE = "CLOUDFLARE_API_TOKEN"

/** The environment variable that holds the account id, when `--account` is not given. */
export const ACCOUNT_VARIABLE = "CLOUDFLARE_ACCOUNT_ID"

const API = "https://api.cloudflare.com/client/v4"

/**
 * What `fetch` is to the client: injected so tests answer from a fake and nothing reaches the
 * network.
 */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

/**
 * What a publish needs to talk to Cloudflare. The token is wrapped so that logging or printing the
 * value shows `<redacted>`; it is read from the environment only and never stored.
 */
export interface Credentials {
  readonly token: Redacted.Redacted<string>
  readonly accountId: string
}

const ACCOUNT_ID = /^[0-9a-f]{32}$/

/**
 * Takes the token from `CLOUDFLARE_API_TOKEN` and the account id from `--account` or
 * `CLOUDFLARE_ACCOUNT_ID`. A missing one fails with {@link CredentialMissing} naming it, before any
 * request is made.
 */
export const readCredentials = (
  env: Readonly<Record<string, string | undefined>>,
  account: string | undefined,
) =>
  Effect.gen(function* () {
    const token = env[TOKEN_VARIABLE]?.trim()
    if (token === undefined || token === "")
      return yield* new CredentialMissing({ name: TOKEN_VARIABLE })
    const accountId = (account ?? env[ACCOUNT_VARIABLE])?.trim()
    if (accountId === undefined || accountId === "")
      return yield* new CredentialMissing({ name: `${ACCOUNT_VARIABLE} (or --account)` })
    if (!ACCOUNT_ID.test(accountId))
      return yield* new BenchmarkUsage({
        detail:
          "the account id is 32 hexadecimal characters; check --account or CLOUDFLARE_ACCOUNT_ID",
      })
    return { token: Redacted.make(token), accountId } satisfies Credentials
  })

// Cloudflare's replies carry many fields this client never reads, so the envelope is decoded
// without refusing excess properties (the repository's strict decoding is for records it owns).
const Envelope = Schema.Struct({
  success: Schema.Boolean,
  errors: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        code: Schema.optionalKey(Schema.Number),
        message: Schema.optionalKey(Schema.String),
      }),
    ),
  ),
  result: Schema.optionalKey(Schema.Unknown),
})
const decodeEnvelope = Schema.decodeUnknownOption(Schema.fromJsonString(Envelope))

/** Error codes Cloudflare uses when it does not accept the credential for a request. */
const AUTH_CODES = new Set([1000, 6003, 6111, 9103, 9106, 9109, 10000, 10001, 10002])

/** A reply Cloudflare accepted: its HTTP status and the `result` of its envelope. */
export interface Reply {
  readonly status: number
  readonly result: unknown
}

/** How a request goes out. */
export interface CallOptions {
  readonly body?: string | Blob | FormData
  readonly headers?: Readonly<Record<string, string>>
  /** HTTP statuses returned as a reply instead of a failure, such as 404 for "not there yet". */
  readonly allow?: ReadonlyArray<number>
}

/** The client: one function that sends a request and classifies the answer. */
export interface Cloudflare {
  readonly accountId: string
  readonly call: (
    operation: string,
    method: string,
    path: string,
    options?: CallOptions,
  ) => Effect.Effect<Reply, CredentialRejected | CloudflareFailed>
}

/** How the client is made. */
export interface ClientOptions {
  readonly credentials: Credentials
  readonly fetch: FetchLike
  /** Waits between tries of a throttled request; tests pass a no-op. */
  readonly sleep?: (milliseconds: number) => Effect.Effect<void>
  /** How many times a throttled or failing request is tried again; defaults to 4. */
  readonly retries?: number
}

const wait = (milliseconds: number) => Effect.sleep(milliseconds)

/**
 * Makes the client. A 401, a 403 or an authentication code fails with {@link CredentialRejected}; a
 * 429 or a 5xx is tried again after the wait Cloudflare names or a growing one; any other refusal
 * fails with {@link CloudflareFailed}. Every message has the token and the account id removed.
 */
export const makeCloudflare = (options: ClientOptions): Cloudflare => {
  const token = Redacted.value(options.credentials.token)
  const { accountId } = options.credentials
  const sleep = options.sleep ?? wait
  const retries = options.retries ?? 4
  const scrub = (text: string) =>
    text.split(token).join("[redacted]").split(accountId).join("[redacted]").slice(0, 500)

  const call: Cloudflare["call"] = (operation, method, path, request = {}) =>
    Effect.gen(function* () {
      for (let attempt = 0; ; attempt++) {
        const response = yield* Effect.tryPromise({
          try: () =>
            options.fetch(`${API}${path}`, {
              method,
              headers: { authorization: `Bearer ${token}`, ...request.headers },
              ...(request.body === undefined ? {} : { body: request.body }),
            }),
          catch: (cause) =>
            new CloudflareFailed({
              operation,
              status: 0,
              detail: scrub(cause instanceof Error ? cause.message : String(cause)),
            }),
        })
        const text = yield* Effect.tryPromise({
          try: () => response.text(),
          catch: (cause) =>
            new CloudflareFailed({
              operation,
              status: response.status,
              detail: scrub(cause instanceof Error ? cause.message : String(cause)),
            }),
        })
        if ((response.status === 429 || response.status >= 500) && attempt < retries) {
          const named = Number(response.headers.get("retry-after"))
          yield* sleep(
            Math.min(
              Number.isFinite(named) && named > 0 ? named * 1000 : 2 ** attempt * 1000,
              300_000,
            ),
          )
          continue
        }
        const envelope = decodeEnvelope(text)
        const messages =
          envelope._tag === "Some"
            ? (envelope.value.errors ?? []).map((error) =>
                `${error.code ?? ""} ${error.message ?? ""}`.trim(),
              )
            : []
        const detail = scrub(
          messages.length > 0 ? messages.join("; ") : `unexpected reply: ${text}`,
        )
        if (request.allow?.includes(response.status))
          return {
            status: response.status,
            result: envelope._tag === "Some" ? envelope.value.result : undefined,
          }
        const codes =
          envelope._tag === "Some"
            ? (envelope.value.errors ?? []).map((error) => error.code ?? 0)
            : []
        if (
          response.status === 401 ||
          response.status === 403 ||
          codes.some((code) => AUTH_CODES.has(code))
        )
          return yield* new CredentialRejected({ name: TOKEN_VARIABLE, detail })
        if (
          response.status < 200 ||
          response.status >= 300 ||
          envelope._tag === "None" ||
          !envelope.value.success
        )
          return yield* new CloudflareFailed({ operation, status: response.status, detail })
        return { status: response.status, result: envelope.value.result }
      }
    })

  return { accountId, call }
}

const Tokens = Schema.Struct({ status: Schema.String })
const decodeToken = Schema.decodeUnknownOption(Tokens)

/**
 * Checks the token with a read-only request before anything is written: the account-token check,
 * then the user-token check, since either kind may be in use. A token that neither accepts fails
 * with {@link CredentialRejected}.
 */
export const verifyToken = (client: Cloudflare) =>
  Effect.gen(function* () {
    const account = yield* client.call(
      "verify the API token",
      "GET",
      `/accounts/${client.accountId}/tokens/verify`,
      { allow: [400, 401, 403, 404] },
    )
    const accountStatus = decodeToken(account.result)
    if (
      account.status === 200 &&
      accountStatus._tag === "Some" &&
      accountStatus.value.status === "active"
    )
      return
    const user = yield* client.call("verify the API token", "GET", "/user/tokens/verify")
    const userStatus = decodeToken(user.result)
    if (userStatus._tag === "Some" && userStatus.value.status === "active") return
    return yield* new CredentialRejected({
      name: TOKEN_VARIABLE,
      detail: `the token is ${userStatus._tag === "Some" ? userStatus.value.status : "not active"}`,
    })
  })

const json = (value: unknown) => ({
  body: JSON.stringify(value),
  headers: { "content-type": "application/json" },
})

/** Makes the R2 bucket when the account has none of that name. */
export const ensureBucket = (client: Cloudflare, name: string) =>
  Effect.gen(function* () {
    const path = `/accounts/${client.accountId}/r2/buckets`
    const found = yield* client.call(`look up the R2 bucket ${name}`, "GET", `${path}/${name}`, {
      allow: [404],
    })
    if (found.status === 404)
      yield* client.call(`create the R2 bucket ${name}`, "POST", path, json({ name }))
  })

const Database = Schema.Struct({ uuid: Schema.String, name: Schema.String })
const decodeDatabases = Schema.decodeUnknownOption(Schema.Array(Database))
const decodeDatabase = Schema.decodeUnknownOption(Database)

/** Finds the D1 database of that name, or makes it, and returns its id. */
export const ensureDatabase = (client: Cloudflare, name: string) =>
  Effect.gen(function* () {
    const path = `/accounts/${client.accountId}/d1/database`
    const listed = yield* client.call(
      `look up the D1 database ${name}`,
      "GET",
      `${path}?name=${encodeURIComponent(name)}`,
    )
    const databases = decodeDatabases(listed.result)
    const existing =
      databases._tag === "Some"
        ? databases.value.find((database) => database.name === name)
        : undefined
    if (existing !== undefined) return existing.uuid
    const created = yield* client.call(
      `create the D1 database ${name}`,
      "POST",
      path,
      json({ name }),
    )
    const database = decodeDatabase(created.result)
    if (database._tag === "None")
      return yield* new CloudflareFailed({
        operation: `create the D1 database ${name}`,
        status: created.status,
        detail: "the reply names no database id",
      })
    return database.value.uuid
  })

/** Runs one SQL statement with its parameters; a statement D1 reports as failed is a failure. */
export const queryDatabase = (
  client: Cloudflare,
  databaseId: string,
  sql: string,
  params: ReadonlyArray<string | number | null>,
) =>
  Effect.gen(function* () {
    const operation = `run ${sql.trimStart().split(/\s+/).slice(0, 3).join(" ")}`
    const reply = yield* client.call(
      operation,
      "POST",
      `/accounts/${client.accountId}/d1/database/${databaseId}/query`,
      json({ sql, params }),
    )
    const results = Array.isArray(reply.result)
      ? (reply.result as ReadonlyArray<{ success?: boolean }>)
      : []
    if (results.some((result) => result.success === false))
      return yield* new CloudflareFailed({
        operation,
        status: reply.status,
        detail: "D1 reported the statement as failed",
      })
  })

/**
 * Stores one object in the bucket, replacing the object of that key. The key is sent as one encoded
 * path segment, as Wrangler does.
 */
export const putObject = (
  client: Cloudflare,
  bucket: string,
  key: string,
  body: Blob | string,
  contentType: string,
) =>
  client.call(
    `upload object ${key}`,
    "PUT",
    `/accounts/${client.accountId}/r2/buckets/${bucket}/objects/${encodeURIComponent(key)}`,
    { body, headers: { "content-type": contentType } },
  )

/** Uploads the Worker script, replacing the one of that name. */
export const uploadWorker = (client: Cloudflare, script: string, form: FormData) =>
  client.call(
    `upload the Worker ${script}`,
    "PUT",
    `/accounts/${client.accountId}/workers/scripts/${script}`,
    { body: form },
  )

/** Makes the Worker answer on its `workers.dev` address. */
export const enableWorkersDev = (client: Cloudflare, script: string) =>
  client.call(
    `enable ${script} on workers.dev`,
    "POST",
    `/accounts/${client.accountId}/workers/scripts/${script}/subdomain`,
    json({ enabled: true, previews_enabled: false }),
  )

const Subdomain = Schema.Struct({ subdomain: Schema.String })
const decodeSubdomain = Schema.decodeUnknownOption(Subdomain)

/** The account's `workers.dev` subdomain, which the Worker's address is built from. */
export const workersSubdomain = (client: Cloudflare) =>
  Effect.gen(function* () {
    const reply = yield* client.call(
      "look up the workers.dev subdomain",
      "GET",
      `/accounts/${client.accountId}/workers/subdomain`,
    )
    const subdomain = decodeSubdomain(reply.result)
    if (subdomain._tag === "None" || subdomain.value.subdomain === "")
      return yield* new CloudflareFailed({
        operation: "look up the workers.dev subdomain",
        status: reply.status,
        detail:
          "the account has no workers.dev subdomain; register one in the Cloudflare dashboard (Workers & Pages) and publish again",
      })
    return subdomain.value.subdomain
  })
