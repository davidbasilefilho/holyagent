import { readdir, rm } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Schema } from "effect"

import { commitFile, encodeJson, hasCode, io, readText } from "./files.ts"
import { localFile } from "./layout.ts"
import { ensureLocalDirectory } from "./local.ts"

// A provider's own responses say when its quota window resets (rate-limit headers). The Pi
// extension reads them from the response events Pi already fires, so recording them costs no
// request and no account. Like a cooldown the note takes no state lock: one file per provider
// under `local/quota`, made through a rename like every state file. A newer response of the same
// provider replaces the file; a window that has reset is ignored and removed when read.

/** A provider's quota reset as `local/quota/<provider>.json` holds it. */
export const ProviderQuota = Schema.Struct({
  /** The provider id in Pi's catalog. */
  provider: Schema.String,
  /** When the response was seen, an ISO timestamp. */
  at: Schema.String,
  /** When the quota window resets, an ISO timestamp. */
  resetAt: Schema.String,
  /** The response header the reset came from. */
  source: Schema.String,
})
/** A decoded quota reset. */
export type ProviderQuota = typeof ProviderQuota.Type

/**
 * The furthest ahead a reset is believed: the longest plan window is a month, so a header that
 * names a later instant is not a quota window (a millisecond count, a sentinel).
 */
export const MAX_RESET_DAYS = 31

/**
 * The nearest a reset must be to count as a quota window: a per-minute rate limit resets within
 * seconds and says nothing about how much of the plan is left, so it never orders providers.
 */
export const MIN_RESET_MINUTES = 5

/** The headers that name when a window resets. Anthropic-style names are matched by pattern. */
const RESET_HEADERS = new Set([
  "x-codex-primary-reset-at",
  "x-codex-secondary-reset-at",
  "x-codex-primary-reset-after-seconds",
  "x-codex-secondary-reset-after-seconds",
  "x-ratelimit-reset",
  "ratelimit-reset",
  "x-ratelimit-reset-requests",
  "x-ratelimit-reset-tokens",
])
const anthropicReset = /^anthropic-ratelimit-.+-reset$/

/**
 * `1h2m3.5s`, `6m0s`, `20ms` or `1.5s` as the OpenAI-style headers write a duration, in
 * milliseconds.
 */
const DURATION =
  /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m(?!s))?(?:(\d+(?:\.\d+)?)s)?(?:(\d+)ms)?$/

const durationMs = (text: string): number | undefined => {
  const match = DURATION.exec(text)
  if (match === null || match[0] === "") return undefined
  const [, hours, minutes, seconds, millis] = match
  return (
    Number(hours ?? 0) * 3_600_000 +
    Number(minutes ?? 0) * 60_000 +
    Number(seconds ?? 0) * 1000 +
    Number(millis ?? 0)
  )
}

/**
 * The instant one header value names, in epoch milliseconds, or `undefined` when it is not a reset.
 * A date is itself; a bare number above 10^12 is epoch milliseconds, above 10^9 epoch seconds, and
 * any smaller one seconds from `now`; a duration such as `6m0s` is from `now`.
 */
const instantOf = (value: string, now: number): number | undefined => {
  const text = value.trim()
  if (text === "") return undefined
  if (/^\d+(?:\.\d+)?$/.test(text)) {
    const number = Number(text)
    if (number > 1e12) return number
    if (number > 1e9) return number * 1000
    return now + number * 1000
  }
  const duration = durationMs(text)
  if (duration !== undefined) return now + duration
  const date = Date.parse(text)
  return Number.isFinite(date) ? date : undefined
}

/**
 * When the quota window a response describes resets: the latest future instant its reset headers
 * name, since the window that bounds a provider is the longest one it reports. `undefined` when no
 * header names a reset that is at least {@link MIN_RESET_MINUTES} ahead and within
 * {@link MAX_RESET_DAYS}. A header value that is not text (a number or a list) names nothing.
 */
export const parseQuotaReset = (
  provider: string,
  headers: Readonly<Record<string, string>>,
  now: Date,
): ProviderQuota | undefined => {
  const at = now.getTime()
  const earliest = at + MIN_RESET_MINUTES * 60_000
  const limit = at + MAX_RESET_DAYS * 86_400_000
  let best: { readonly instant: number; readonly source: string } | undefined
  for (const [name, value] of Object.entries(headers)) {
    const source = name.toLowerCase()
    if (!RESET_HEADERS.has(source) && !anthropicReset.test(source)) continue
    if (typeof value !== "string") continue
    const instant = instantOf(value, at)
    if (instant === undefined || instant < earliest || instant > limit) continue
    if (best === undefined || instant > best.instant) best = { instant, source }
  }
  return best === undefined
    ? undefined
    : {
        provider,
        at: now.toISOString(),
        resetAt: new Date(best.instant).toISOString(),
        source: best.source,
      }
}

const quotaFolder = (directory: string) => localFile(directory, "quota")

const quotaFile = (directory: string, provider: string) =>
  join(quotaFolder(directory), `${provider.replace(/[^A-Za-z0-9._-]/g, "_")}.json`)

/** Records a provider's quota reset without taking any lock, replacing an earlier one. */
export const writeProviderQuota = (directory: string, quota: ProviderQuota) =>
  ensureLocalDirectory(directory).pipe(
    Effect.andThen(encodeJson(ProviderQuota, quota)),
    Effect.flatMap((text) => commitFile(quotaFile(directory, quota.provider), text)),
  )

/**
 * The quota resets still ahead at `now`, in provider order. An unreadable file is ignored and a
 * reset that has passed is removed, so a damaged or old note can never block routing.
 */
export const activeQuotas = (directory: string, now: Date) =>
  Effect.gen(function* () {
    const folder = quotaFolder(directory)
    const names = yield* io(folder, () => readdir(folder)).pipe(
      Effect.catchIf(
        (error) => hasCode(error.cause, "ENOENT"),
        () => Effect.succeed([] as ReadonlyArray<string>),
      ),
      Effect.orElseSucceed(() => [] as ReadonlyArray<string>),
    )
    const found = yield* Effect.forEach(
      names.filter((name) => name.endsWith(".json")).toSorted(),
      (name) => {
        const file = join(folder, name)
        return readText(file).pipe(
          Effect.flatMap((text) =>
            text === undefined
              ? Effect.succeed(undefined)
              : Schema.decodeUnknownEffect(Schema.fromJsonString(ProviderQuota), {
                  onExcessProperty: "error",
                })(text),
          ),
          Effect.flatMap((entry) =>
            entry === undefined || Date.parse(entry.resetAt) > now.getTime()
              ? Effect.succeed(entry)
              : io(file, () => rm(file, { force: true })).pipe(Effect.as(undefined)),
          ),
          Effect.orElseSucceed(() => undefined),
        )
      },
    )
    return found.filter((entry): entry is ProviderQuota => entry !== undefined)
  })
