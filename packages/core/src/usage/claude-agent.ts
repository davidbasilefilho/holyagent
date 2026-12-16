import { readdir, readFile, stat } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Schema } from "effect"

import { type AgentUsage, roundUsd } from "../domain/usage.ts"
import type { requestCost } from "../pricing/prices.ts"
import { claudeConfigDirectory } from "../setup/environment.ts"

type Env = Readonly<Record<string, string | undefined>>

/** The pricing of one request, as `requestCost` of the price table gives it. */
export type Pricer = typeof requestCost

const Tokens = Schema.optional(Schema.NullOr(Schema.Number))
const Name = Schema.optional(Schema.NullOr(Schema.String))

/**
 * The fields of a Claude Code transcript line that the measurement reads. Everything else, message
 * text and tool input included, is left out of the decode and never read.
 */
const Line = Schema.Struct({
  type: Schema.String,
  uuid: Schema.optional(Schema.String),
  message: Schema.optional(
    Schema.Struct({
      id: Schema.optional(Schema.String),
      model: Name,
      usage: Schema.optional(
        Schema.Struct({
          input_tokens: Tokens,
          output_tokens: Tokens,
          cache_read_input_tokens: Tokens,
          cache_creation_input_tokens: Tokens,
          cache_creation: Schema.optional(
            Schema.NullOr(Schema.Struct({ ephemeral_1h_input_tokens: Tokens })),
          ),
          speed: Name,
          inference_geo: Name,
        }),
      ),
    }),
  ),
})

// Excess properties are accepted on purpose, unlike at the other data boundaries of this repository
// (which decode with `onExcessProperty: "error"`): the file belongs to the host, which writes many
// fields and adds more between versions, and the decode names only the few the measurement reads,
// so refusing the rest would skip every line of a newer host.
const decodeLine = Schema.decodeUnknownOption(Schema.fromJsonString(Line))

/** The model Claude Code writes for a message it made up itself, which used no tokens. */
const SYNTHETIC = "<synthetic>"

/** A token count from a file: a whole, finite, non-negative number, else 0. */
const count = (value: number | null | undefined): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0

/**
 * Sums the spend of one Claude Code transcript (JSONL) and prices each call at the API list price
 * with `price`, or returns undefined when it holds no model call. Without `price` no call is
 * priced. An `assistant` line with `message.usage` is a model response; Claude Code writes one line
 * for each content block of a response, all with the same `message.id`, so a response counts once,
 * by its last line. The cost is the sum over the calls the price table covers; the others are
 * counted in `unpricedCalls`. Lines of other kinds, unknown fields and lines that are not JSON are
 * tolerated.
 */
export const measureClaudeTranscript = (
  text: string,
  price: Pricer | undefined,
): AgentUsage | undefined => {
  const calls = new Map<string, NonNullable<typeof Line.Type.message>>()
  for (const line of text.split("\n")) {
    // Only a response has `usage`, so the rest of the lines (the larger part) are never decoded.
    if (!line.includes('"usage"')) continue
    const decoded = decodeLine(line)
    if (decoded._tag === "None") continue
    const { type, uuid, message } = decoded.value
    if (type !== "assistant" || message?.usage === undefined || message.model === SYNTHETIC)
      continue
    const key = message.id ?? uuid
    if (key !== undefined) calls.set(key, message)
  }
  if (calls.size === 0) return undefined
  let input = 0
  let cacheRead = 0
  let cacheWrite = 0
  let output = 0
  let usd = 0
  let priced = 0
  for (const { model, usage } of calls.values()) {
    if (usage === undefined) continue
    const tokens = {
      input: count(usage.input_tokens),
      cacheRead: count(usage.cache_read_input_tokens),
      cacheWrite: count(usage.cache_creation_input_tokens),
      output: count(usage.output_tokens),
    }
    input += tokens.input
    cacheRead += tokens.cacheRead
    cacheWrite += tokens.cacheWrite
    output += tokens.output
    const cost =
      price === undefined || model === undefined || model === null
        ? undefined
        : price(
            model,
            { ...tokens, cacheWrite1h: count(usage.cache_creation?.ephemeral_1h_input_tokens) },
            { geo: usage.inference_geo ?? undefined, speed: usage.speed ?? undefined },
          )
    if (cost?.status === "priced") {
      usd += cost.usd
      priced += 1
    }
  }
  const unpriced = calls.size - priced
  return {
    input,
    cacheRead,
    cacheWrite,
    output,
    calls: calls.size,
    ...(priced === 0 ? {} : { apiEquivalentUsd: roundUsd(usd) }),
    ...(unpriced === 0 ? {} : { unpricedCalls: unpriced }),
  }
}

/**
 * The most bytes of a transcript that is read. A larger file records nothing, so one runaway
 * transcript can neither exhaust memory nor hold up a close.
 */
export const MAX_TRANSCRIPT_BYTES = 64 * 1024 * 1024

/**
 * The most session folders searched for a transcript when the current session's folder does not
 * hold it, which bounds the search on a machine with a long history.
 */
const MAX_SEARCHED_SESSIONS = 5000

/** A host-written id that is safe to use as a file name: letters, digits, `_` and `-` only. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/

const isFile = (path: string) =>
  Effect.tryPromise(() => stat(path)).pipe(
    Effect.map((found) => found.isFile()),
    Effect.orElseSucceed(() => false),
  )

const names = (folder: string) =>
  Effect.tryPromise(() => readdir(folder)).pipe(
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
  )

/**
 * The path of the transcript of one Claude Code subagent, `projects/<project>/<session>/subagents/
 * agent-<id>.jsonl` in the configuration folder, or undefined when none is there. The current
 * session (`CLAUDE_CODE_SESSION_ID`) is tried first in every project folder; when it does not hold
 * the agent (a resumed session may have another id), the other session folders are searched, up to
 * a bound. An id that is not a plain file name finds nothing.
 */
export const claudeAgentTranscript = (
  env: Env,
  agentId: string,
): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    if (!SAFE_ID.test(agentId)) return undefined
    const projects = join(claudeConfigDirectory(env), "projects")
    const file = `agent-${agentId}.jsonl`
    const folders = yield* names(projects)
    const current = env.CLAUDE_CODE_SESSION_ID?.trim()
    if (current !== undefined && SAFE_ID.test(current))
      for (const folder of folders) {
        const path = join(projects, folder, current, "subagents", file)
        if (yield* isFile(path)) return path
      }
    let searched = 0
    for (const folder of folders) {
      const sessions = (yield* names(join(projects, folder))).filter(
        (name) => name !== current && !name.endsWith(".jsonl"),
      )
      searched += sessions.length
      if (searched > MAX_SEARCHED_SESSIONS) return undefined
      const found = yield* Effect.forEach(
        sessions,
        (session) => {
          const path = join(projects, folder, session, "subagents", file)
          return isFile(path).pipe(Effect.map((there) => (there ? path : undefined)))
        },
        { concurrency: 16 },
      )
      const hit = found.find((path) => path !== undefined)
      if (hit !== undefined) return hit
    }
    return undefined
  })

/**
 * The price table's pricing, loaded on first use: the table is a CSV that Bun and the bundles read
 * as text, so a host that runs the sources directly under Node, which cannot, leaves the calls
 * unpriced and keeps the token counts.
 */
const pricer = Effect.tryPromise(() => import("../pricing/prices.ts")).pipe(
  Effect.map((prices): Pricer | undefined => prices.requestCost),
  Effect.orElseSucceed((): Pricer | undefined => undefined),
)

/**
 * What one Claude Code subagent spent, measured from its transcript, or undefined when the agent
 * has no transcript here, it cannot be read, it is over {@link MAX_TRANSCRIPT_BYTES} or it holds no
 * model call. It never fails: a missing or broken transcript records nothing.
 */
export const measureClaudeAgent = (
  env: Env,
  agentId: string,
): Effect.Effect<AgentUsage | undefined> =>
  Effect.gen(function* () {
    const path = yield* claudeAgentTranscript(env, agentId)
    if (path === undefined) return undefined
    const size = (yield* Effect.tryPromise(() => stat(path))).size
    if (size > MAX_TRANSCRIPT_BYTES) return undefined
    const text = yield* Effect.tryPromise(() => readFile(path, "utf8"))
    return measureClaudeTranscript(text, yield* pricer)
  }).pipe(Effect.catchCause(() => Effect.succeed(undefined)))
