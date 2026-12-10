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

const CheckRunSchema = open({
  id: Schema.Number,
  name: Schema.String,
  status: Schema.String,
  conclusion: Schema.NullOr(Schema.String),
  app: Schema.NullOr(open({ id: Schema.Number })),
})

/** One check run reported on a commit. */
export type CheckRun = typeof CheckRunSchema.Type

const CheckRuns = open({ check_runs: Schema.Array(CheckRunSchema) })

const Rules = Schema.Array(
  open({ type: Schema.String, parameters: Schema.optional(Schema.Unknown) }),
)
const RequiredChecks = open({
  required_status_checks: Schema.Array(
    open({ context: Schema.String, integration_id: Schema.optional(Schema.Number) }),
  ),
})
const PullRequestRule = open({
  allowed_merge_methods: Schema.optional(Schema.Array(Schema.String)),
})
const MergeAnswer = open({ merged: Schema.Boolean, sha: Schema.optional(Schema.String) })

/** One required status check of a branch: its name and, when pinned, the app that must report it. */
export interface RequiredCheck {
  readonly context: string
  readonly integrationId?: number
}

/** What the rules of a branch require of a pull request into it. */
export interface BranchRules {
  readonly checks: ReadonlyArray<RequiredCheck>
  /** Undefined when no rule restricts the merge method. */
  readonly mergeMethods?: ReadonlyArray<string>
}

/** The result of asking GitHub to merge a pull request. */
export type MergeOutcome =
  | { readonly merged: true; readonly sha: string }
  | { readonly merged: false; readonly status: number; readonly message: string }

/** What `createPull` needs. */
export interface NewPull {
  readonly head: string
  readonly base: string
  readonly title: string
  readonly body: string
}

/** What `merge` needs: the exact head, so a changed pull request is refused, and the method. */
export interface MergeRequest {
  readonly sha: string
  readonly method: "merge" | "squash" | "rebase"
  readonly title: string
}

/** The GitHub operations the reconciler uses; tests replace it with a stub. */
export interface GitHubApi {
  /** The pull requests GitHub associates with a commit. */
  readonly commitPulls: (sha: string) => Effect.Effect<ReadonlyArray<Pull>, ApiError>
  /** Every open pull request into `base`. */
  readonly openPulls: (base: string) => Effect.Effect<ReadonlyArray<Pull>, ApiError>
  /** The most recently updated merged pull requests into `base`, newest first. */
  readonly mergedPulls: (base: string) => Effect.Effect<ReadonlyArray<Pull>, ApiError>
  /** The pull requests, in any state, from the branch `head` of this repository into `base`. */
  readonly pullsFromBranch: (
    head: string,
    base: string,
  ) => Effect.Effect<ReadonlyArray<Pull>, ApiError>
  /** One pull request. */
  readonly pull: (number: number) => Effect.Effect<Pull, ApiError>
  /** Opens a pull request, ready for review. */
  readonly createPull: (input: NewPull) => Effect.Effect<Pull, ApiError>
  /** The comments on a pull request. */
  readonly comments: (number: number) => Effect.Effect<ReadonlyArray<Comment>, ApiError>
  /** Adds a comment to a pull request. */
  readonly comment: (number: number, body: string) => Effect.Effect<void, ApiError>
  /** The required checks and merge methods the rules set for pull requests into `branch`. */
  readonly rules: (branch: string) => Effect.Effect<BranchRules, ApiError>
  /** The latest check run of each name on a commit. */
  readonly checkRuns: (sha: string) => Effect.Effect<ReadonlyArray<CheckRun>, ApiError>
  /** Merges a pull request at its exact head; a refusal is an outcome, not an error. */
  readonly merge: (number: number, request: MergeRequest) => Effect.Effect<MergeOutcome, ApiError>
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
    pullsFromBranch: (head, target) =>
      paged(
        PullSchema,
        `/pulls${query({ state: "all", head: `${options.repository.split("/")[0]}:${head}`, base: target })}`,
        1,
      ),
    pull: (number) => get(PullSchema, `/pulls/${number}`),
    createPull: (input) =>
      expect2xx("POST", "/pulls", { ...input, draft: false }).pipe(
        Effect.flatMap((text) => decode(PullSchema, "/pulls", text)),
      ),
    comments: (number) => paged(CommentSchema, `/issues/${number}/comments`),
    comment: (number, body) =>
      expect2xx("POST", `/issues/${number}/comments`, { body }).pipe(Effect.asVoid),
    rules: (branch) =>
      get(Rules, `/rules/branches/${encodeURIComponent(branch)}?per_page=${pageSize}`).pipe(
        Effect.flatMap((rules) =>
          Effect.gen(function* () {
            const checks: RequiredCheck[] = []
            let mergeMethods: ReadonlyArray<string> | undefined
            for (const rule of rules) {
              if (rule.type === "required_status_checks") {
                const parameters = yield* Schema.decodeUnknownEffect(RequiredChecks)(
                  rule.parameters,
                ).pipe(
                  Effect.mapError(
                    () => new ApiError({ detail: "Unexpected required status check rule" }),
                  ),
                )
                for (const check of parameters.required_status_checks)
                  checks.push(
                    check.integration_id === undefined
                      ? { context: check.context }
                      : { context: check.context, integrationId: check.integration_id },
                  )
              } else if (rule.type === "pull_request") {
                const parameters = yield* Schema.decodeUnknownEffect(PullRequestRule)(
                  rule.parameters,
                ).pipe(
                  Effect.mapError(() => new ApiError({ detail: "Unexpected pull request rule" })),
                )
                if (parameters.allowed_merge_methods !== undefined)
                  mergeMethods =
                    mergeMethods === undefined
                      ? parameters.allowed_merge_methods
                      : mergeMethods.filter((method) =>
                          parameters.allowed_merge_methods?.includes(method),
                        )
              }
            }
            return mergeMethods === undefined ? { checks } : { checks, mergeMethods }
          }),
        ),
      ),
    checkRuns: (sha) =>
      get(CheckRuns, `/commits/${sha}/check-runs?filter=latest&per_page=${pageSize}`).pipe(
        Effect.map(({ check_runs }) => check_runs),
      ),
    merge: (number, input) =>
      request("PUT", `/pulls/${number}/merge`, {
        sha: input.sha,
        merge_method: input.method,
        commit_title: input.title,
      }).pipe(
        Effect.flatMap(({ status, text }) => {
          if (status >= 200 && status < 300)
            return decode(MergeAnswer, `/pulls/${number}/merge`, text).pipe(
              Effect.flatMap((answer) =>
                answer.merged && answer.sha !== undefined
                  ? Effect.succeed<MergeOutcome>({ merged: true, sha: answer.sha })
                  : Effect.succeed<MergeOutcome>({
                      merged: false,
                      status,
                      message: "GitHub did not merge the pull request",
                    }),
              ),
            )
          if (status === 405 || status === 409 || status === 422)
            return Effect.succeed<MergeOutcome>({ merged: false, status, message: message(text) })
          return Effect.fail(
            new ApiError({ detail: `PUT /pulls/${number}/merge failed: ${message(text)}`, status }),
          )
        }),
      ),
  }
}
