import { Schema } from "effect"

import {
  count,
  countMedia,
  type MediaEvent,
  type ParsedSession,
  safeName,
  safeTime,
  type TokenCounts,
  type UsageEvent,
} from "./event.ts"

const Tokens = Schema.optional(Schema.NullOr(Schema.Number))

const Usage = Schema.Struct({
  input: Tokens,
  output: Tokens,
  cacheRead: Tokens,
  cacheWrite: Tokens,
})

/**
 * The fields of a Pi session entry that the accounting reads (see `docs/session-format.md` and
 * `docs/message-types.md` of `@earendil-works/pi-coding-agent`). Message text, tool arguments and
 * every other field are left out of the decode and never read.
 */
const Entry = Schema.Struct({
  type: Schema.String,
  id: Schema.optional(Schema.String),
  timestamp: Schema.optional(Schema.String),
  provider: Schema.optional(Schema.String),
  model: Schema.optional(Schema.String),
  content: Schema.optional(Schema.Unknown),
  usage: Schema.optional(Usage),
  message: Schema.optional(
    Schema.Struct({
      role: Schema.optional(Schema.String),
      provider: Schema.optional(Schema.String),
      model: Schema.optional(Schema.String),
      content: Schema.optional(Schema.Unknown),
      timestamp: Schema.optional(Schema.Number),
      usage: Schema.optional(Usage),
    }),
  ),
})

// Excess properties are accepted on purpose, unlike at the other data boundaries of this repository
// (which decode with `onExcessProperty: "error"`): the file belongs to the host, which writes many
// fields and adds more between versions, and the decode names only the few the accounting reads, so
// refusing the rest would skip every line of a newer host.
const decodeEntry = Schema.decodeUnknownOption(Schema.fromJsonString(Entry))

const tokensOf = (usage: typeof Usage.Type): TokenCounts => ({
  uncachedInput: count(usage.input),
  cacheRead: count(usage.cacheRead),
  cacheWrite: count(usage.cacheWrite),
  output: count(usage.output),
})

/**
 * Reads the usage and the media inputs of one Pi session file (`~/.pi/agent/sessions/**` JSONL). An
 * assistant message is a model response, a turn, with the provider and model it names. Usage Pi
 * records beside the responses adds to the totals and is not a turn: `usage` entries, which name
 * their provider and model, and the usage of a compaction, a branch summary or a tool's nested
 * model work, which name none and are listed as `unknown`. `input` is the uncached input, and
 * `output` includes reasoning, as Pi records them. An entry is keyed by its id and its time, so a
 * session that a fork copied counts once. Unknown fields and entry types are tolerated.
 */
export const parsePiSession = (text: string): ParsedSession => {
  const usage = new Map<string, UsageEvent>()
  const media = new Map<string, MediaEvent>()
  let skipped = 0
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue
    const decoded = decodeEntry(line)
    if (decoded._tag === "None") {
      skipped += 1
      continue
    }
    const { type, id, timestamp, message } = decoded.value
    if (id === undefined) continue
    const key = `${id}@${timestamp ?? message?.timestamp ?? ""}`
    const at = safeTime(timestamp)
    const add = (
      used: typeof Usage.Type,
      provider: string | undefined,
      model: string | undefined,
      turn: boolean,
    ) => {
      usage.set(key, {
        key,
        source: "pi",
        at,
        provider: safeName(provider),
        model: safeName(model),
        tokens: tokensOf(used),
        turn,
      })
    }
    if (type === "message" && message !== undefined) {
      if (message.role === "assistant" && message.usage !== undefined)
        add(message.usage, message.provider, message.model, true)
      else if (message.role === "toolResult" && message.usage !== undefined)
        add(message.usage, undefined, undefined, false)
      const found = countMedia(message.content)
      if (found.images + found.videos > 0) media.set(key, { key, source: "pi", ...found })
      continue
    }
    if (type === "custom_message") {
      const found = countMedia(decoded.value.content)
      if (found.images + found.videos > 0) media.set(key, { key, source: "pi", ...found })
      continue
    }
    if (decoded.value.usage !== undefined)
      add(decoded.value.usage, decoded.value.provider, decoded.value.model, false)
  }
  return { usage: [...usage.values()], media: [...media.values()], skipped }
}
