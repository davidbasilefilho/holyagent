import { Schema } from "effect"

import {
  count,
  countMedia,
  type MediaEvent,
  type ParsedSession,
  safeName,
  safeTime,
  type UsageEvent,
} from "./event.ts"

const Tokens = Schema.optional(Schema.NullOr(Schema.Number))

/**
 * The fields of a Claude Code transcript line that the accounting reads. Everything else on the
 * line, message text and tool input included, is left out of the decode and never read.
 */
const Line = Schema.Struct({
  type: Schema.String,
  uuid: Schema.optional(Schema.String),
  timestamp: Schema.optional(Schema.String),
  message: Schema.optional(
    Schema.Struct({
      id: Schema.optional(Schema.String),
      model: Schema.optional(Schema.String),
      content: Schema.optional(Schema.Unknown),
      usage: Schema.optional(
        Schema.Struct({
          input_tokens: Tokens,
          output_tokens: Tokens,
          cache_read_input_tokens: Tokens,
          cache_creation_input_tokens: Tokens,
        }),
      ),
    }),
  ),
})

// Excess properties are accepted on purpose, unlike at the other data boundaries of this repository
// (which decode with `onExcessProperty: "error"`): the file belongs to the host, which writes many
// fields and adds more between versions, and the decode names only the few the accounting reads, so
// refusing the rest would skip every line of a newer host.
const decodeLine = Schema.decodeUnknownOption(Schema.fromJsonString(Line))

/** The model Claude Code writes for a message it made up itself, which used no tokens. */
const SYNTHETIC = "<synthetic>"

/** The provider of every Claude Code transcript. */
export const CLAUDE_PROVIDER = "anthropic"

/**
 * Reads the usage and the media inputs of one Claude Code transcript (`~/.claude/projects/**`
 * JSONL). An `assistant` line with `message.usage` is a model response. Claude Code writes one line
 * for each content block of a response, all with the same `message.id` and usage, so the response
 * is keyed by that id and counted once. A `user` line counts the image and video blocks of its
 * content, tool results included. `input_tokens` is the uncached input, as Claude Code records it.
 * Lines of other kinds, unknown fields and lines that are not JSON are tolerated.
 */
export const parseClaudeTranscript = (text: string): ParsedSession => {
  const usage = new Map<string, UsageEvent>()
  const media: Array<MediaEvent> = []
  let skipped = 0
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue
    const decoded = decodeLine(line)
    if (decoded._tag === "None") {
      skipped += 1
      continue
    }
    const { type, uuid, timestamp, message } = decoded.value
    if (message === undefined) continue
    if (type === "user" && uuid !== undefined) {
      const found = countMedia(message.content)
      if (found.images + found.videos > 0) media.push({ key: uuid, source: "claude", ...found })
      continue
    }
    if (type !== "assistant" || message.usage === undefined || message.model === SYNTHETIC) continue
    const key = message.id ?? uuid
    if (key === undefined) continue
    usage.set(key, {
      key,
      source: "claude",
      at: safeTime(timestamp),
      provider: CLAUDE_PROVIDER,
      model: safeName(message.model),
      tokens: {
        uncachedInput: count(message.usage.input_tokens),
        cacheRead: count(message.usage.cache_read_input_tokens),
        cacheWrite: count(message.usage.cache_creation_input_tokens),
        output: count(message.usage.output_tokens),
      },
      turn: true,
    })
  }
  return { usage: [...usage.values()], media, skipped }
}
