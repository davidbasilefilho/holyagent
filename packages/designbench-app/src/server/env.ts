/**
 * The subset of Cloudflare's D1 binding this app uses: Drizzle's D1 driver calls `prepare`, `bind`,
 * `all`, `raw`, `first`, `run` and `batch`, and the auth secret bootstrap calls the same.
 */
export interface D1Binding {
  prepare: (query: string) => D1Statement
  batch: (statements: ReadonlyArray<D1Statement>) => Promise<ReadonlyArray<unknown>>
  exec: (query: string) => Promise<unknown>
}

/** One prepared statement of a {@link D1Binding}. */
export interface D1Statement {
  bind: (...values: ReadonlyArray<unknown>) => D1Statement
  all: () => Promise<{ results: Array<Record<string, unknown>> }>
  raw: () => Promise<Array<Array<unknown>>>
  first: <T = Record<string, unknown>>() => Promise<T | null>
  run: () => Promise<unknown>
}

/** A stub of the live-updates Durable Object: only `fetch` is used. */
export interface LiveStub {
  readonly fetch: (input: string, init?: RequestInit) => Promise<Response>
}

/** The Durable Object namespace that holds the one live-updates object. */
export interface LiveNamespace {
  readonly idFromName: (name: string) => unknown
  readonly get: (id: unknown) => LiveStub
}

/**
 * What the Worker is configured with: the D1 binding, the live-updates Durable Object, variables
 * and the GitHub credentials.
 */
export interface WorkerEnv {
  readonly DB: D1Binding
  /**
   * The Durable Object every open page keeps a hibernating WebSocket to. Nitro exports its class as
   * `$DurableObject` and its WebSocket adapter looks the binding up by that name.
   */
  readonly $DurableObject?: LiveNamespace | undefined
  /** The maintainer's GitHub login, named in the interface; `davidbasilefilho` when unset or blank. */
  readonly DESIGNBENCH_ALLOWED_LOGIN?: string | undefined
  /**
   * The immutable numeric GitHub account id of the maintainer, who may always evaluate;
   * {@link DEFAULT_ALLOWED_GITHUB_ID} when unset or blank.
   */
  readonly DESIGNBENCH_ALLOWED_GITHUB_ID?: string | undefined
  /**
   * The repository whose collaborators may evaluate, as `owner/name`; {@link DEFAULT_REPOSITORY}
   * when unset or blank.
   */
  readonly DESIGNBENCH_REPOSITORY?: string | undefined
  /**
   * The lowest repository permission that may evaluate: `push`, `maintain` or `admin`. Unset (or
   * anything else), it is `push` on a user-owned repository and `maintain` on an organization-owned
   * one, which is where GitHub has that role; the owner type comes from GitHub's repository
   * answer.
   */
  readonly DESIGNBENCH_MIN_PERMISSION?: string | undefined
  /** The public address of the site, used for sign-in redirects; the request's own origin if unset. */
  readonly DESIGNBENCH_BASE_URL?: string | undefined
  readonly DESIGNBENCH_GITHUB_CLIENT_ID?: string | undefined
  readonly DESIGNBENCH_GITHUB_CLIENT_SECRET?: string | undefined
}

/** The repository whose collaborators may evaluate when the Worker names none. */
export const DEFAULT_REPOSITORY = "davidbasilefilho/holyagent"

/** The repository whose collaborators may evaluate. */
export const repositoryOf = (env: WorkerEnv): string =>
  env.DESIGNBENCH_REPOSITORY?.trim() || DEFAULT_REPOSITORY

/** The maintainer's login when the Worker names none. */
export const DEFAULT_ALLOWED_LOGIN = "davidbasilefilho"

/**
 * The GitHub account id of the maintainer, `davidbasilefilho`. It is public (`api.github.com/users/
 * davidbasilefilho`) and, unlike the login, never changes hands.
 */
export const DEFAULT_ALLOWED_GITHUB_ID = "39467981"

/** The maintainer's login: the variable, or {@link DEFAULT_ALLOWED_LOGIN} when it is unset or blank. */
export const allowedLogin = (env: WorkerEnv): string =>
  env.DESIGNBENCH_ALLOWED_LOGIN?.trim() || DEFAULT_ALLOWED_LOGIN

/** The maintainer's GitHub account id: the variable, or {@link DEFAULT_ALLOWED_GITHUB_ID}. */
export const allowedGithubId = (env: WorkerEnv): string =>
  env.DESIGNBENCH_ALLOWED_GITHUB_ID?.trim() || DEFAULT_ALLOWED_GITHUB_ID

/** Whether both GitHub credentials are present; while they are not, every write is refused. */
export const githubConfigured = (env: WorkerEnv): boolean =>
  Boolean(env.DESIGNBENCH_GITHUB_CLIENT_ID?.trim()) &&
  Boolean(env.DESIGNBENCH_GITHUB_CLIENT_SECRET?.trim())

/** A request that carries the runtime Nitro attaches on Cloudflare. */
interface RuntimeRequest extends Request {
  readonly runtime?: { readonly cloudflare?: { readonly env?: WorkerEnv } }
}

/** The Worker environment of a request: Nitro's Cloudflare runtime, or `undefined` outside Workers. */
export const envOfRequest = (request: Request): WorkerEnv | undefined =>
  (request as RuntimeRequest).runtime?.cloudflare?.env
