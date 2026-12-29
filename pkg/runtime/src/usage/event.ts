import { looksLikeCredential } from "../telemetry/credential.ts"

/**
 * The host whose session files a usage event was read from. No reader produces `codex` events yet,
 * so a Codex session's tokens are not counted until one does; the source is named here so the
 * report and its readers carry it.
 */
export type UsageSource = "claude" | "pi" | "codex"

/** Tokens split the way the hosts bill them. The four parts never overlap. */
export interface TokenCounts {
  /** Input tokens that were neither read from nor written to the prompt cache. */
  readonly uncachedInput: number
  /** Input tokens served from the prompt cache. */
  readonly cacheRead: number
  /** Input tokens written to the prompt cache. */
  readonly cacheWrite: number
  /** Output tokens, reasoning included. */
  readonly output: number
}

/** The zero of {@link TokenCounts}. */
export const NO_TOKENS: TokenCounts = { uncachedInput: 0, cacheRead: 0, cacheWrite: 0, output: 0 }

/** The sum of two token counts. */
export const addTokens = (a: TokenCounts, b: TokenCounts): TokenCounts => ({
  uncachedInput: a.uncachedInput + b.uncachedInput,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
  output: a.output + b.output,
})

/** Every token of the four parts. */
export const totalTokens = (tokens: TokenCounts): number =>
  tokens.uncachedInput + tokens.cacheRead + tokens.cacheWrite + tokens.output

/**
 * The tokens one model call used, as a session file records them. `turn` is true for a model
 * response, which the per-turn figures count; usage a host records beside the responses (a summary,
 * a cache warm-up) adds to the totals and is not a turn. `key` identifies the call, so a record
 * that a resumed or forked session copied is counted once.
 */
export interface UsageEvent {
  readonly key: string
  readonly source: UsageSource
  /** When the call was recorded, as an ISO timestamp, when the host wrote one. */
  readonly at: string | undefined
  readonly provider: string
  readonly model: string
  readonly tokens: TokenCounts
  readonly turn: boolean
}

/** The images and videos one input message carried. `key` works as in {@link UsageEvent}. */
export interface MediaEvent {
  readonly key: string
  readonly source: UsageSource
  readonly images: number
  readonly videos: number
}

/** What one session file holds that the report uses. */
export interface ParsedSession {
  readonly usage: ReadonlyArray<UsageEvent>
  readonly media: ReadonlyArray<MediaEvent>
  /**
   * Lines that could not be read: not JSON, or without the fields the host always writes. A line of
   * another kind is not counted: it is just not used.
   */
  readonly skipped: number
}

/** The name a provider or model gets when the file has none that is safe to print. */
export const UNKNOWN = "unknown"

/**
 * The shape of a provider or model id: up to three namespace levels of letters, digits and `_-`
 * (`openai/gpt-oss-120b`, `accounts/fireworks/models/kimi-k2-instruct`), then letters, digits and
 * `._:+-` (`claude-opus-5-5`, `gpt-6.3-astra`, `llama3:8b`, `...-v1:0`), at most 64 characters, and
 * an optional Vertex version (`@20250929`, `@001`, `@latest`, `@default`). A URL, an email or
 * `user@host`, a relative path, a query, a fragment and whitespace do not fit.
 */
const MODEL_ID =
  /^(?=.{1,96}$)(?:[A-Za-z0-9_-]{1,32}\/){0,3}[A-Za-z0-9][A-Za-z0-9._:+-]{0,63}(?:@(?:\d{3,8}|latest|default))?$/

/**
 * A provider or model name for the output: kept only when it has the shape of a model id (see
 * `MODEL_ID`) and does not look like a credential (see {@link looksLikeCredential}). Anything else,
 * a URL or a key included, becomes {@link UNKNOWN}, so a field that holds something other than an
 * id never reaches a report. A heuristic for the fields the hosts write, not a secret scanner.
 */
export const safeName = (value: string | undefined | null): string =>
  value !== undefined && value !== null && MODEL_ID.test(value) && !looksLikeCredential(value)
    ? value
    : UNKNOWN

/** A token count from a file: a finite, non-negative number, else 0. */
export const count = (value: number | undefined | null): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0

/**
 * A timestamp for the output: the value as an ISO timestamp when it parses as a date, else
 * undefined. The text is rebuilt from the parsed date, so none of the file's own text is echoed.
 */
export const safeTime = (value: string | undefined | null): string | undefined => {
  if (typeof value !== "string") return undefined
  const time = Date.parse(value)
  return Number.isNaN(time) ? undefined : new Date(time).toISOString()
}

const MEDIA = new Set(["image", "video"])

/**
 * Counts the image and video blocks in message content: the blocks of the array, and the blocks
 * inside a tool result, whose content is an array too. Reads only each block's `type`.
 */
export const countMedia = (content: unknown): { images: number; videos: number } => {
  const found = { images: 0, videos: 0 }
  const walk = (value: unknown, depth: number): void => {
    if (!Array.isArray(value) || depth > 3) return
    for (const block of value as ReadonlyArray<unknown>) {
      if (typeof block !== "object" || block === null) continue
      const { type, content: inner } = block as { type?: unknown; content?: unknown }
      if (typeof type === "string" && MEDIA.has(type))
        found[type === "image" ? "images" : "videos"] += 1
      else if (type === "tool_result") walk(inner, depth + 1)
    }
  }
  walk(content, 0)
  return found
}
