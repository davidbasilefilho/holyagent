/** The start of a credential: API keys and tokens of common services, and a JWT. */
const CREDENTIAL_PREFIX =
  /^(?:(?:sk|pk|rk)-|gh[pousr]_|github_pat_|xox[a-z]-|(?:AKIA|ASIA)[A-Z0-9]{12}|AIza|eyJ)/i

/** A run this long of letters and digits is a token or a hash, not a word of a name. */
const OPAQUE_RUN = /[A-Za-z0-9]{24,}/

/**
 * True when a value that should be a plain name (a model id, a command, a version, a machine name)
 * looks like a credential: it starts like an API key or a token of a common service, or holds a
 * long opaque run of letters and digits. A heuristic that keeps such text out of a report and out
 * of a shared repository, not a secret scanner.
 */
export const looksLikeCredential = (value: string): boolean =>
  CREDENTIAL_PREFIX.test(value) || OPAQUE_RUN.test(value)
