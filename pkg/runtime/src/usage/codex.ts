import { Effect, Schema } from "effect"

import {
  count,
  countMedia,
  type MediaEvent,
  type ParsedSession,
  safeName,
  safeTime,
  type TokenCounts,
  totalTokens,
  type UsageEvent,
} from "./event.ts"

const Tokens = Schema.optional(Schema.NullOr(Schema.Number))
const Text = Schema.optional(Schema.NullOr(Schema.String))

const Usage = Schema.Struct({
  input_tokens: Tokens,
  cached_input_tokens: Tokens,
  cache_write_input_tokens: Tokens,
  output_tokens: Tokens,
})

/**
 * What each kind of line of a rollout says in `payload` that the accounting reads (`RolloutItem` in
 * `codex-rs/protocol`). A line of any other kind has none.
 */
const Line = Schema.Struct({
  type: Schema.String,
  timestamp: Schema.optional(Schema.String),
  payload: Schema.optional(Schema.Unknown),
})
const Kind = Schema.Struct({ type: Schema.String })
const Meta = Schema.Struct({ id: Text, model_provider: Text })
const Turn = Schema.Struct({ turn_id: Text, model: Text })
const Request = Schema.Struct({ response_id: Schema.String, model: Text, usage: Usage })
const Counted = Schema.Struct({
  info: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        total_token_usage: Schema.optional(Schema.NullOr(Usage)),
        last_token_usage: Schema.optional(Schema.NullOr(Usage)),
      }),
    ),
  ),
})
const Reviewed = Schema.Struct({
  response_id: Schema.String,
  guardian: Schema.optional(Schema.NullOr(Schema.Struct({ model: Text }))),
  token_usage: Schema.optional(Schema.NullOr(Usage)),
})
const Message = Schema.Struct({ role: Text, content: Schema.optional(Schema.Unknown) })
const Output = Schema.Struct({ call_id: Schema.String, output: Schema.optional(Schema.Unknown) })

// Excess properties are accepted on purpose, as in the other readers: the file belongs to the host.
const decodeLine = Schema.decodeUnknownSync(Schema.fromJsonString(Line))
const decode = {
  kind: Schema.decodeUnknownSync(Kind),
  meta: Schema.decodeUnknownSync(Meta),
  turn: Schema.decodeUnknownSync(Turn),
  request: Schema.decodeUnknownSync(Request),
  counted: Schema.decodeUnknownSync(Counted),
  reviewed: Schema.decodeUnknownSync(Reviewed),
  message: Schema.decodeUnknownSync(Message),
  output: Schema.decodeUnknownSync(Output),
}

/** The four parts of the tokens. The input that Codex tells has those of the cache in it. */
const tokensOf = (usage: typeof Usage.Type): TokenCounts => {
  const input = count(usage.input_tokens)
  const cacheRead = Math.min(count(usage.cached_input_tokens), input)
  const cacheWrite = Math.min(count(usage.cache_write_input_tokens), input - cacheRead)
  return {
    uncachedInput: input - cacheRead - cacheWrite,
    cacheRead,
    cacheWrite,
    output: count(usage.output_tokens),
  }
}

/**
 * Reads the usage and the media inputs of one Codex rollout (`~/.codex/sessions/**` JSONL). A
 * request has a `token_usage_record` line since Codex names its responses. Older versions only
 * write `token_count` events with the tokens of the thread so far, more than once for the same
 * request, so one counts where that sum changed, by its turn and the sum. A fork copies the lines
 * before it, which keep the ids of the responses and turns, so a copy counts once. Unknown fields
 * and kinds of lines are tolerated.
 */
export const parseCodexRollout = (text: string): ParsedSession => {
  const usage = new Map<string, UsageEvent>()
  const media = new Map<string, MediaEvent>()
  const messages = new Map<string, number>()
  let skipped = 0
  let begun = false
  let turn = ""
  let provider: string | undefined | null
  let model: string | undefined | null
  let sum = ""
  let named = false

  const read = (line: string) => {
    const { type, timestamp, payload } = decodeLine(line)
    if (payload === undefined) return
    if (typeof payload !== "object" || payload === null || Array.isArray(payload))
      throw new TypeError("no payload")
    const add = (key: string, by: string | undefined | null, tokens: TokenCounts) =>
      usage.set(key, {
        key,
        source: "codex",
        at: safeTime(timestamp),
        provider: safeName(provider),
        model: safeName(by),
        tokens,
        turn: true,
      })
    const see = (key: string, content: unknown) => {
      const found = countMedia(content)
      if (found.images + found.videos > 0) media.set(key, { key, source: "codex", ...found })
    }
    const enter = () => {
      const next = decode.turn(payload)
      turn = next.turn_id ?? turn
      model = next.model ?? model
    }
    if (type === "session_meta") {
      const meta = decode.meta(payload)
      if (begun) return
      begun = true
      turn = meta.id ?? ""
      provider = meta.model_provider
    } else if (type === "turn_context") enter()
    else if (type === "token_usage_record") {
      const request = decode.request(payload)
      named = true
      add(request.response_id, request.model ?? model, tokensOf(request.usage))
    } else if (type === "event_msg") {
      const { type: event } = decode.kind(payload)
      if (event === "task_started" || event === "turn_started") enter()
      else if (event === "token_count") {
        const { info } = decode.counted(payload)
        if (!info?.total_token_usage || !info.last_token_usage) return
        const total = tokensOf(info.total_token_usage)
        const now = JSON.stringify(total)
        if (named || now === sum || totalTokens(total) === 0) return
        sum = now
        add(`${turn}:${totalTokens(total)}:${total.output}`, model, tokensOf(info.last_token_usage))
      } else if (event === "raw_response_completed") {
        const review = decode.reviewed(payload)
        if (review.guardian && review.token_usage)
          add(review.response_id, review.guardian.model, tokensOf(review.token_usage))
      }
    } else if (type === "response_item") {
      const { type: item } = decode.kind(payload)
      if (item === "message") {
        const message = decode.message(payload)
        if (message.role !== "user") return
        const before = messages.get(turn) ?? 0
        messages.set(turn, before + 1)
        see(`${turn}:${before}`, message.content)
      } else if (item === "function_call_output" || item === "custom_tool_call_output") {
        const output = decode.output(payload)
        see(output.call_id, output.output)
      }
    }
  }

  for (const line of text.split("\n")) {
    if (line.trim() === "") continue
    skipped += Effect.runSync(
      Effect.try(() => read(line)).pipe(Effect.match({ onFailure: () => 1, onSuccess: () => 0 })),
    )
  }
  return { usage: [...usage.values()], media: [...media.values()], skipped }
}
