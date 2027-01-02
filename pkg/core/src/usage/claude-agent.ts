import { readdir, readFile, stat } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Schema } from "effect"

import { dispatchedTask } from "../domain/t3.ts"
import { type AgentUsage, roundUsd } from "../domain/usage.ts"
import { readByteRange } from "../platform/index.ts"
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

const Block = Schema.Struct({
  type: Schema.String,
  text: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  input: Schema.optional(Schema.Unknown),
})

/** The fields of a transcript line that the final report is read from. */
const ContentLine = Schema.Struct({
  type: Schema.String,
  isApiErrorMessage: Schema.optional(Schema.Boolean),
  message: Schema.optional(
    Schema.Struct({
      id: Schema.optional(Schema.String),
      content: Schema.optional(Schema.Union([Schema.String, Schema.Array(Block)])),
    }),
  ),
})

// Excess properties are accepted for the reason given at `decodeLine`.
const decodeContent = Schema.decodeUnknownOption(Schema.fromJsonString(ContentLine))

/** The tool a background specialist hands its final report back through. */
const HANDBACK_TOOL = "SubagentHandback"

// The input of a tool call is the tool's own; only its `message` is read.
const handbackMessage = Schema.decodeUnknownOption(Schema.Struct({ message: Schema.String }))

/** True for a user line that carries a new message to the agent, not only a tool result. */
const isNewMessage = (content: string | ReadonlyArray<typeof Block.Type> | undefined) =>
  typeof content === "string" || (content ?? []).some(({ type }) => type === "text")

/**
 * The final report of a Claude Code subagent transcript (JSONL): what the agent returned to its
 * caller, as the agent wrote it. That is the `message` of its last `SubagentHandback` call or the
 * text of its last response, and only when that response ends the transcript: a last response that
 * still calls another tool means the agent has not finished, so nothing is returned. Claude Code
 * writes one line for each content block of a response, all with the same `message.id`; the text
 * blocks of the last response are joined. The lines are scanned from the end and the scan stops at
 * the first line of an earlier response. Nothing for a transcript with no response, or lines that
 * are not JSON; nothing either when the transcript ends on an API error, or when a new message was
 * sent to the agent after its last response, because the agent is then working again and that
 * response is no longer its final report.
 */
export const finalClaudeReport = (text: string): string | undefined => {
  const lines = text.split("\n")
  let id: string | undefined
  let started = false
  const texts: Array<string> = []
  let handback: string | undefined
  let working = false
  for (let at = lines.length - 1; at >= 0; at--) {
    const line = lines[at] ?? ""
    const assistant = line.includes('"assistant"')
    if (!assistant && (started || !line.includes('"user"'))) continue
    const decoded = decodeContent(line)
    if (decoded._tag === "None") continue
    if (decoded.value.type === "user") {
      if (!started && isNewMessage(decoded.value.message?.content)) return undefined
      continue
    }
    if (decoded.value.type !== "assistant") continue
    if (!started && decoded.value.isApiErrorMessage === true) return undefined
    const { message } = decoded.value
    const content = message?.content
    const blocks = typeof content === "string" ? [{ type: "text", text: content }] : (content ?? [])
    // A line of thinking only belongs to no report: skip it without ending the search.
    if (!started && !blocks.some(({ type }) => type === "text" || type === "tool_use")) continue
    if (started && (message?.id === undefined || message.id !== id)) break
    started = true
    id = message?.id
    for (const block of blocks.toReversed()) {
      if (block.type === "text" && block.text !== undefined) texts.unshift(block.text)
      else if (block.type === "tool_use") {
        const given = block.name === HANDBACK_TOOL ? handbackMessage(block.input) : undefined
        if (given?._tag === "Some") handback ??= given.value.message
        else working = true
      }
    }
    if (id === undefined) break
  }
  if (handback !== undefined) return handback.trim() === "" ? undefined : handback
  const joined = texts.join("\n\n").trim()
  return working || joined === "" ? undefined : joined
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
    Effect.map((entries) => entries.toSorted()),
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
  )

/**
 * The folders of the Claude Code sessions here, `projects/<project>/<session>` in the configuration
 * folder: those of the session in use (`CLAUDE_CODE_SESSION_ID`), and the others up to a bound.
 */
const sessionFolders = (env: Env) =>
  Effect.gen(function* () {
    const projects = join(claudeConfigDirectory(env), "projects")
    const folders = (yield* names(projects)).map((folder) => join(projects, folder))
    const session = env.CLAUDE_CODE_SESSION_ID?.trim()
    const others = Effect.gen(function* () {
      const found: Array<string> = []
      for (const folder of folders) {
        const sessions = (yield* names(folder)).filter(
          (name) => name !== session && !name.endsWith(".jsonl"),
        )
        if (found.length + sessions.length > MAX_SEARCHED_SESSIONS) break
        found.push(...sessions.map((name) => join(folder, name)))
      }
      return found
    })
    return {
      current:
        session !== undefined && SAFE_ID.test(session)
          ? folders.map((folder) => join(folder, session))
          : [],
      others,
    }
  })

/**
 * The path of the transcript of one Claude Code subagent, `subagents/agent-<id>.jsonl` in the
 * folder of its session, or undefined when none is there. The session in use is tried first; when
 * it does not hold the agent (a resumed session may have another id), the other sessions are
 * searched. An id that is not a plain file name finds nothing.
 */
export const claudeAgentTranscript = (
  env: Env,
  agentId: string,
): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    if (!SAFE_ID.test(agentId)) return undefined
    const firstIn = (sessions: ReadonlyArray<string>) =>
      Effect.forEach(
        sessions,
        (session) => {
          const path = join(session, "subagents", `agent-${agentId}.jsonl`)
          return isFile(path).pipe(Effect.map((there) => (there ? path : undefined)))
        },
        { concurrency: 16 },
      ).pipe(Effect.map((paths) => paths.find((path) => path !== undefined)))
    const { current, others } = yield* sessionFolders(env)
    return (yield* firstIn(current)) ?? (yield* others.pipe(Effect.flatMap(firstIn)))
  })

/** What the first line of a subagent's transcript says of its launch: its prompt, and when. */
const FirstLine = Schema.fromJsonString(
  Schema.Struct({
    type: Schema.Literal("user"),
    timestamp: Schema.String,
    message: Schema.Struct({ content: Schema.String }),
  }),
)

/** What Claude Code keeps of a subagent's launch beside its transcript (`agent-<id>.meta.json`). */
const LaunchFile = Schema.fromJsonString(
  Schema.Struct({
    agentType: Schema.optionalKey(Schema.String),
    model: Schema.optionalKey(Schema.String),
    effort: Schema.optionalKey(Schema.String),
  }),
)

/** The most bytes the first line may have: a dispatch prompt is short, as its brief is a file. */
const MAX_FIRST_LINE = 64 * 1024

const AGENT_FILE = /^agent-([A-Za-z0-9_-]{1,128})\.jsonl$/

/** A subagent that Claude Code launched, with what the launch passed as far as it is kept. */
export interface ClaudeLaunch {
  readonly agentId: string
  readonly type?: string
  readonly model?: string
  readonly effort?: string
}

/**
 * The launch of the subagent `agentId`, when it is one of the Assignment that began at `since` or
 * later.
 */
const launchOf = (subagents: string, agentId: string, assignmentId: string, since: string) =>
  Effect.gen(function* () {
    const bytes = yield* Effect.tryPromise(() =>
      readByteRange(join(subagents, `agent-${agentId}.jsonl`), 0, MAX_FIRST_LINE),
    )
    const [line = ""] = new TextDecoder().decode(bytes).split("\n", 1)
    const { timestamp, message } = yield* Schema.decodeUnknownEffect(FirstLine)(line)
    if (dispatchedTask(message.content)?.assignmentId !== assignmentId || timestamp < since)
      return undefined
    const { agentType, model, effort } = yield* Effect.tryPromise(() =>
      readFile(join(subagents, `agent-${agentId}.meta.json`), "utf8"),
    ).pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(LaunchFile)),
      Effect.orElseSucceed((): typeof LaunchFile.Type => ({})),
    )
    return {
      timestamp,
      launch: {
        agentId,
        ...(agentType === undefined ? {} : { type: agentType }),
        ...(model === undefined ? {} : { model }),
        ...(effort === undefined ? {} : { effort }),
      } satisfies ClaudeLaunch,
    }
  }).pipe(Effect.orElseSucceed(() => undefined))

/**
 * The subagent that Claude Code launched for an Assignment since its dispatch, found by the first
 * line of its prompt, which `assignment dispatch` wrote; the last one when there are several.
 * Undefined when no session here has one. The sessions are searched as for
 * {@link claudeAgentTranscript}.
 */
export const claudeLaunchFor = (
  env: Env,
  assignmentId: string,
  since: string,
): Effect.Effect<ClaudeLaunch | undefined> =>
  Effect.gen(function* () {
    const lastIn = (sessions: ReadonlyArray<string>) =>
      Effect.forEach(
        sessions,
        (session) => {
          const subagents = join(session, "subagents")
          return names(subagents).pipe(
            Effect.flatMap(
              Effect.forEach((name) => {
                const id = AGENT_FILE.exec(name)?.[1]
                return id === undefined
                  ? Effect.succeed(undefined)
                  : launchOf(subagents, id, assignmentId, since)
              }),
            ),
          )
        },
        { concurrency: 16 },
      ).pipe(
        Effect.map(
          (found) =>
            found
              .flat()
              .filter((each) => each !== undefined)
              .toSorted((one, other) => (one.timestamp < other.timestamp ? -1 : 1))
              .at(-1)?.launch,
        ),
      )
    const { current, others } = yield* sessionFolders(env)
    return (yield* lastIn(current)) ?? (yield* others.pipe(Effect.flatMap(lastIn)))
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

/**
 * What one Claude Code subagent returned as its final report (see {@link finalClaudeReport}), or
 * why there is none: `unavailable` when the agent has no readable transcript here (or it is over
 * {@link MAX_TRANSCRIPT_BYTES}), `unfinished` when the transcript holds no final report yet. It
 * never fails.
 */
export const claudeAgentReport = (
  env: Env,
  agentId: string,
): Effect.Effect<
  { readonly report: string } | { readonly missing: "unavailable" | "unfinished" }
> =>
  Effect.gen(function* () {
    const path = yield* claudeAgentTranscript(env, agentId)
    if (path === undefined) return { missing: "unavailable" as const }
    const size = (yield* Effect.tryPromise(() => stat(path))).size
    if (size > MAX_TRANSCRIPT_BYTES) return { missing: "unavailable" as const }
    const report = finalClaudeReport(yield* Effect.tryPromise(() => readFile(path, "utf8")))
    return report === undefined ? { missing: "unfinished" as const } : { report }
  }).pipe(Effect.catchCause(() => Effect.succeed({ missing: "unavailable" as const })))
