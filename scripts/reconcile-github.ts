import { Data, Effect, Schema } from "effect"

/** A GitHub request failed, or its answer was not what the reconciler expects. */
export class ApiError extends Data.TaggedError("ApiError")<{
  readonly detail: string
  readonly status?: number
}> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

const open = <Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.StructWithRest(Schema.Struct(fields), [Schema.Record(Schema.String, Schema.Unknown)])

const Repo = open({ id: Schema.Number, full_name: Schema.String })

const PullSchema = open({
  number: Schema.Int,
  state: Schema.String,
  merged_at: Schema.NullOr(Schema.String),
  merge_commit_sha: Schema.NullOr(Schema.String),
  html_url: Schema.String,
  head: open({ ref: Schema.String, sha: Schema.String, repo: Schema.NullOr(Repo) }),
  base: open({ ref: Schema.String, sha: Schema.String, repo: Schema.NullOr(Repo) }),
})

/** The fields of a pull request the reconciler reads. */
export type Pull = typeof PullSchema.Type

const CommentSchema = open({ id: Schema.Number, body: Schema.NullOr(Schema.String) })

/** A comment on a pull request. */
export type Comment = typeof CommentSchema.Type

/** The GitHub operations the reconciler uses; tests replace it with a stub. */
export interface GitHubApi {
  /** The pull requests GitHub associates with a commit. */
  readonly commitPulls: (sha: string) => Effect.Effect<ReadonlyArray<Pull>, ApiError>
  /** Every open pull request into `base`. */
  readonly openPulls: (base: string) => Effect.Effect<ReadonlyArray<Pull>, ApiError>
  /** The most recently updated merged pull requests into `base`, newest first. */
  readonly mergedPulls: (base: string) => Effect.Effect<ReadonlyArray<Pull>, ApiError>
  /** One pull request. */
  readonly pull: (number: number) => Effect.Effect<Pull, ApiError>
  /** The comments on a pull request. */
  readonly comments: (number: number) => Effect.Effect<ReadonlyArray<Comment>, ApiError>
  /** Adds a comment to a pull request. */
  readonly comment: (number: number, body: string) => Effect.Effect<void, ApiError>
}

/** How the live client reaches GitHub. */
export interface GitHubOptions {
  readonly repository: string
  readonly token: string
  readonly baseUrl?: string
  readonly fetch?: typeof fetch
}

const pageSize = 100
const maxPages = 10

/** The GitHub client over the REST API. The token goes only in the Authorization header. */
export const makeGitHub = (options: GitHubOptions): GitHubApi => {
  const base = `${options.baseUrl ?? "https://api.github.com"}/repos/${options.repository}`
  const send = options.fetch ?? fetch

  const request = (method: string, path: string, body?: unknown) =>
    Effect.tryPromise({
      try: async () => {
        const response = await send(`${base}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${options.token}`,
            Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(20000),
        })
        const text = await response.text()
        return { status: response.status, text }
      },
      catch: () => new ApiError({ detail: `${method} ${path} could not reach GitHub` }),
    })

  const message = (text: string) => {
    try {
      const parsed: unknown = JSON.parse(text)
      if (typeof parsed === "object" && parsed !== null && "message" in parsed)
        return String((parsed as { message: unknown }).message).slice(0, 300)
    } catch {
      // Not JSON: fall through to the raw start of the body.
    }
    return text.slice(0, 300)
  }

  const decode = <S extends Schema.Top>(schema: S, path: string, text: string) =>
    Schema.decodeUnknownEffect(Schema.fromJsonString(schema), { onExcessProperty: "error" })(
      text,
    ).pipe(
      Effect.mapError(
        () => new ApiError({ detail: `GitHub answered ${path} with unexpected data` }),
      ),
    ) as Effect.Effect<S["Type"], ApiError, never>

  const expect2xx = (method: string, path: string, body?: unknown) =>
    request(method, path, body).pipe(
      Effect.flatMap(({ status, text }) =>
        status >= 200 && status < 300
          ? Effect.succeed(text)
          : Effect.fail(
              new ApiError({ detail: `${method} ${path} failed: ${message(text)}`, status }),
            ),
      ),
    )

  const get = <S extends Schema.Top>(schema: S, path: string) =>
    expect2xx("GET", path).pipe(Effect.flatMap((text) => decode(schema, path, text)))

  const paged = <S extends Schema.Top>(schema: S, path: string, limit = maxPages) =>
    Effect.gen(function* () {
      const items: Array<S["Type"]> = []
      const separator = path.includes("?") ? "&" : "?"
      for (let page = 1; page <= limit; page++) {
        const batch = yield* get(
          Schema.Array(schema),
          `${path}${separator}per_page=${pageSize}&page=${page}`,
        )
        items.push(...batch)
        if (batch.length < pageSize) break
      }
      return items
    })

  const query = (parameters: Record<string, string>) =>
    `?${new URLSearchParams(parameters).toString()}`

  return {
    commitPulls: (sha) => paged(PullSchema, `/commits/${sha}/pulls`, 2),
    openPulls: (target) => paged(PullSchema, `/pulls${query({ state: "open", base: target })}`),
    mergedPulls: (target) =>
      get(
        Schema.Array(PullSchema),
        `/pulls${query({ state: "closed", base: target, sort: "updated", direction: "desc", per_page: String(pageSize) })}`,
      ).pipe(Effect.map((pulls) => pulls.filter((pull) => pull.merged_at !== null))),
    pull: (number) => get(PullSchema, `/pulls/${number}`),
    comments: (number) => paged(CommentSchema, `/issues/${number}/comments`),
    comment: (number, body) =>
      expect2xx("POST", `/issues/${number}/comments`, { body }).pipe(Effect.asVoid),
  }
}
