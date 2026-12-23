/** How {@link requestGitHub} sends one request. */
export interface GitHubRequest {
  /** Goes only in the Authorization header; without one the request is anonymous. */
  readonly token: string | undefined
  /** `GET` when left out. */
  readonly method?: string
  /** Sent as JSON when given. */
  readonly body?: unknown
  /**
   * The most the request and the read of its answer may take, in milliseconds; no bound if left
   * out.
   */
  readonly timeout?: number
  /** What a redirect does: an error when left out. */
  readonly redirect?: RequestRedirect
  /** The API's address; GitHub's own when left out. */
  readonly baseUrl?: string | undefined
  /** Replaces the global `fetch`. */
  readonly fetch?: ((url: string, init: RequestInit) => Promise<Response>) | undefined
}

/**
 * Sends one GitHub REST request below `/repos/<repository>` and returns the answer whatever its
 * status is, so each caller names its own failures. It rejects when GitHub cannot be reached.
 *
 * @example
 *   requestGitHub("owner/name", "/branches/dev", { token, timeout: 10_000 })
 */
export const requestGitHub = (
  repository: string,
  path: string,
  options: GitHubRequest,
): Promise<Response> =>
  (options.fetch ?? fetch)(
    `${options.baseUrl ?? "https://api.github.com"}/repos/${repository}${path}`,
    {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      cache: "no-store",
      redirect: options.redirect ?? "error",
      ...(options.timeout === undefined ? {} : { signal: AbortSignal.timeout(options.timeout) }),
    },
  )
