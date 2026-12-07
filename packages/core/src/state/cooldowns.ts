import { readdir, rm } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Schema } from "effect"

import { commitFile, encodeJson, hasCode, io, readText } from "./files.ts"
import { localFile } from "./layout.ts"
import { ensureLocalDirectory } from "./local.ts"

// A provider that answers 401, 429 or a usage-limit error is skipped by the next dispatches for a
// while. The Pi extension records the failure from a hook that runs while agents are launching and
// committing, so like a launch note it takes no state lock: one file per provider under
// `local/cooldowns`, made through a rename like every state file. A newer failure of the same
// provider replaces the file; an expired one is ignored and removed when read.

/** A provider cooling down after a provider error, as `local/cooldowns/<provider>.json` holds it. */
export const ProviderCooldown = Schema.Struct({
  /** The provider id in Pi's catalog. */
  provider: Schema.String,
  /** When the failure was seen, an ISO timestamp. */
  at: Schema.String,
  /** When the provider is tried again, an ISO timestamp. */
  until: Schema.String,
  /** The HTTP status that caused it. */
  status: Schema.Int,
  /** What the failure was, in a sentence, shown with the routing output. */
  reason: Schema.String,
})
/** A decoded cooldown. */
export type ProviderCooldown = typeof ProviderCooldown.Type

/** The failures that cool a provider down, and for how long when the response names no wait. */
const COOLDOWN_MINUTES: Readonly<Record<number, number>> = { 401: 60, 402: 30, 429: 15 }

/** The longest a provider's `Retry-After` can keep it cooling down: the longest plan window. */
export const MAX_COOLDOWN_MINUTES = 6 * 60

/**
 * The wait a `Retry-After` value names, in seconds from `now`: whole seconds, or an HTTP date.
 * `undefined` for anything else, a header that is not text included; a date that has passed is a
 * wait of zero or less.
 */
const retryAfterSeconds = (value: unknown, now: Date): number | undefined => {
  if (typeof value !== "string") return undefined
  const text = value.trim()
  if (/^\d+$/.test(text)) return Number(text)
  // A date names its month in letters; a bare number such as `30.5` is not one, whatever Date makes of it.
  const date = /[a-z]/i.test(text) ? Date.parse(text) : Number.NaN
  return Number.isFinite(date) ? (date - now.getTime()) / 1000 : undefined
}

/**
 * What a provider response means for routing: a cooldown for 401 (credentials, an hour), 402 or 429
 * (a usage or rate limit, thirty and fifteen minutes unless `Retry-After` gives the wait in seconds
 * or as an HTTP date, capped at {@link MAX_COOLDOWN_MINUTES}), and nothing for any other status.
 */
export const classifyProviderFailure = (
  provider: string,
  response: { readonly status: number; readonly headers: Readonly<Record<string, string>> },
  now: Date,
): ProviderCooldown | undefined => {
  const base = COOLDOWN_MINUTES[response.status]
  if (base === undefined) return undefined
  const retryAfter = Object.entries(response.headers).find(
    ([name]) => name.toLowerCase() === "retry-after",
  )?.[1]
  const seconds = retryAfterSeconds(retryAfter, now)
  const minutes =
    seconds !== undefined && seconds > 0
      ? Math.min(Math.ceil(seconds / 60), MAX_COOLDOWN_MINUTES)
      : base
  const meaning =
    response.status === 401
      ? "unauthorized; sign in again"
      : response.status === 402
        ? "payment required or usage limit reached"
        : "rate limit or usage limit reached"
  return {
    provider,
    at: now.toISOString(),
    until: new Date(now.getTime() + minutes * 60_000).toISOString(),
    status: response.status,
    reason: `HTTP ${response.status} ${meaning}`,
  }
}

const cooldownsFolder = (directory: string) => localFile(directory, "cooldowns")

const cooldownFile = (directory: string, provider: string) =>
  join(cooldownsFolder(directory), `${provider.replace(/[^A-Za-z0-9._-]/g, "_")}.json`)

/**
 * Records a provider's cooldown without taking any lock, replacing an earlier one unless that one
 * lasts longer: a later, shorter failure (a default fifteen minutes after a `Retry-After` of hours)
 * never lets the provider back in before the longer wait ends.
 */
export const writeProviderCooldown = (directory: string, cooldown: ProviderCooldown) =>
  Effect.gen(function* () {
    const file = cooldownFile(directory, cooldown.provider)
    const earlier = yield* readText(file).pipe(
      Effect.flatMap((text) =>
        text === undefined
          ? Effect.succeed(undefined)
          : Schema.decodeUnknownEffect(Schema.fromJsonString(ProviderCooldown), {
              onExcessProperty: "error",
            })(text),
      ),
      Effect.orElseSucceed((): ProviderCooldown | undefined => undefined),
    )
    if (earlier !== undefined && Date.parse(earlier.until) > Date.parse(cooldown.until)) return
    yield* ensureLocalDirectory(directory)
    yield* commitFile(file, yield* encodeJson(ProviderCooldown, cooldown))
  })

/**
 * The cooldowns still in force at `now`, oldest failure first. An unreadable or expired file is
 * ignored (an expired one is removed), so a damaged note can never block routing.
 */
export const activeCooldowns = (directory: string, now: Date) =>
  Effect.gen(function* () {
    const folder = cooldownsFolder(directory)
    const names = yield* io(folder, () => readdir(folder)).pipe(
      Effect.catchIf(
        (error) => hasCode(error.cause, "ENOENT"),
        () => Effect.succeed([] as ReadonlyArray<string>),
      ),
      Effect.orElseSucceed(() => [] as ReadonlyArray<string>),
    )
    const found = yield* Effect.forEach(
      names.filter((name) => name.endsWith(".json")),
      (name) => {
        const file = join(folder, name)
        return readText(file).pipe(
          Effect.flatMap((text) =>
            text === undefined
              ? Effect.succeed(undefined)
              : Schema.decodeUnknownEffect(Schema.fromJsonString(ProviderCooldown), {
                  onExcessProperty: "error",
                })(text),
          ),
          Effect.flatMap((entry) =>
            entry === undefined || Date.parse(entry.until) > now.getTime()
              ? Effect.succeed(entry)
              : io(file, () => rm(file, { force: true })).pipe(Effect.as(undefined)),
          ),
          Effect.orElseSucceed(() => undefined),
        )
      },
    )
    return found
      .filter((entry): entry is ProviderCooldown => entry !== undefined)
      .toSorted((left, right) => left.at.localeCompare(right.at))
  })
