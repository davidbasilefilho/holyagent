import { isMachineName } from "@holyagent/core/config/machine-name.ts"
import { BASE_AGENTS, ROUTES } from "@holyagent/core/domain/route.ts"
import { sha256Hex } from "@holyagent/core/platform/data.ts"
import { Data, Effect, Schema } from "effect"

import { safeName, UNKNOWN } from "../../usage/event.ts"
import { looksLikeCredential } from "../credential.ts"
import { Count, Dist, emptyHistogram, HistogramOf } from "./histogram.ts"

/** The version of the session file, the summary and every object inside them. */
export const SCHEMA_VERSION = 2

/** The most prompt rows a session file keeps; later prompts are counted in `promptRowsDropped`. */
export const MAX_PROMPT_ROWS = 1000

/** The largest session file the writer writes and the reader reads, in bytes (512 KiB). */
export const MAX_SESSION_BYTES = 512 * 1024

/** The idle time after which a session is `final` and is never made again (24 hours). */
export const FINAL_AFTER_MS = 24 * 60 * 60 * 1000

/** A session file, a summary or a list of events that does not hold what its schema allows. */
export class TelemetryRecordInvalid extends Data.TaggedError("TelemetryRecordInvalid")<{
  readonly what: "session" | "summary" | "events"
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Telemetry ${this.what} record is invalid: ${this.detail}`
  }
}

// --- Closed vocabularies ------------------------------------------------------------------------

/** The harnesses a session can come from; `agy` is Antigravity. */
export const Harness = Schema.Literals(["claude", "pi", "codex", "agy"])
/** One harness. */
export type Harness = typeof Harness.Type

/** Where a session ran: a person's machine, a cloud container or a benchmark run. */
export const Environment = Schema.Literals(["local", "cloud", "benchmark"])
/** One environment. */
export type Environment = typeof Environment.Type

/** The operating system a session ran on, as `process.platform` names it. */
export const Os = Schema.Literals(["linux", "darwin", "win32"])
/** One operating system. */
export type Os = typeof Os.Type

/** `open` while the session may still grow, `final` once it has been idle for a day. */
export const SessionState = Schema.Literals(["open", "final"])
/** One session state. */
export type SessionState = typeof SessionState.Type

/**
 * The kind of a prompt: the session's first message sent while the agent was idle, or a later one
 * sent after the agent had stopped. Steering is not a prompt kind: it opens no prompt.
 */
export const PromptKind = Schema.Literals(["first", "followUp"])
/** One prompt kind. */
export type PromptKind = typeof PromptKind.Type

/** Every prompt kind, in display order. */
export const PROMPT_KINDS: ReadonlyArray<PromptKind> = PromptKind.literals

/** The four token types, which never overlap (see `TokenCounts` in `usage/event.ts`). */
export const TokenType = Schema.Literals(["uncachedInput", "cacheRead", "cacheWrite", "output"])
/** One token type. */
export type TokenType = typeof TokenType.Type

/** Every token type, in display order. */
export const TOKEN_TYPES: ReadonlyArray<TokenType> = TokenType.literals

/**
 * The kinds a tool call is recorded as, the same for every harness. A tool whose name starts with
 * `mcp__` is `mcp`, so the name of an MCP server never reaches a record, and any name outside
 * {@link TOOL_NAMES} is `other`.
 */
export const ToolKind = Schema.Literals([
  "shell",
  "read",
  "write",
  "edit",
  "search",
  "web",
  "agent",
  "todo",
  "skill",
  "toolSearch",
  "plan",
  "ask",
  "message",
  "monitor",
  "mcp",
  "other",
])
/** One tool kind. */
export type ToolKind = typeof ToolKind.Type

/**
 * The tool names of Claude Code, Pi and Codex, lower-cased, and the kind each is recorded as. A
 * name is matched without regard to case.
 */
export const TOOL_NAMES: Readonly<Record<string, ToolKind>> = {
  bash: "shell",
  shell: "shell",
  exec_command: "shell",
  local_shell: "shell",
  write_stdin: "shell",
  bashoutput: "shell",
  killshell: "shell",
  killbash: "shell",
  read: "read",
  view_image: "read",
  notebookread: "read",
  write: "write",
  edit: "edit",
  multiedit: "edit",
  notebookedit: "edit",
  apply_patch: "edit",
  grep: "search",
  glob: "search",
  find: "search",
  ls: "search",
  webfetch: "web",
  websearch: "web",
  web_fetch: "web",
  web_search: "web",
  agent: "agent",
  task: "agent",
  subagent: "agent",
  spawn_agent: "agent",
  send_input: "agent",
  wait: "agent",
  close_agent: "agent",
  todowrite: "todo",
  todoread: "todo",
  update_plan: "todo",
  taskcreate: "todo",
  taskupdate: "todo",
  tasklist: "todo",
  taskget: "todo",
  skill: "skill",
  toolsearch: "toolSearch",
  exitplanmode: "plan",
  enterplanmode: "plan",
  askuserquestion: "ask",
  request_user_input: "ask",
  sendmessage: "message",
  monitor: "monitor",
  taskoutput: "monitor",
  taskstop: "monitor",
}

/** The kind a tool name is recorded as: `mcp` for `mcp__...`, its listed kind, else `other`. */
export const toolKind = (name: string): ToolKind => {
  const lower = name.trim().toLowerCase()
  if (lower.startsWith("mcp__")) return "mcp"
  return Object.hasOwn(TOOL_NAMES, lower) ? (TOOL_NAMES[lower] ?? "other") : "other"
}

/**
 * The hook events a hook run is recorded under, the same for every harness: Claude Code's events
 * and the Pi extension's, in one spelling. Any other event is `other`.
 */
export const HookEvent = Schema.Literals([
  "sessionStart",
  "sessionEnd",
  "userPromptSubmit",
  "preToolUse",
  "postToolUse",
  "postToolUseFailure",
  "stop",
  "subagentStart",
  "subagentStop",
  "preCompact",
  "postCompact",
  "notification",
  "permissionRequest",
  "agentStart",
  "agentEnd",
  "other",
])
/** One hook event. */
export type HookEvent = typeof HookEvent.Type

// The host spellings, lower-cased and without `_`: Claude Code writes `UserPromptSubmit`, the Pi
// extension `session_start` or `input`.
const HOOK_SPELLINGS: Readonly<Record<string, HookEvent>> = {
  ...Object.fromEntries(HookEvent.literals.map((event) => [event.toLowerCase(), event])),
  input: "userPromptSubmit",
  toolcall: "preToolUse",
  toolresult: "postToolUse",
  sessionshutdown: "sessionEnd",
}

/** The event a host's hook event name is recorded under, else `other`. */
export const hookEvent = (name: string): HookEvent => {
  const key = name.trim().toLowerCase().replaceAll("_", "")
  return Object.hasOwn(HOOK_SPELLINGS, key) ? (HOOK_SPELLINGS[key] ?? "other") : "other"
}

/** The agent types the hosts ship (Claude Code, the Pi subagents package, Codex), lower-cased. */
export const HOST_AGENT_TYPES = [
  "general-purpose",
  "explore",
  "plan",
  "statusline-setup",
  "claude-code-guide",
  "output-style-setup",
  "default",
  "worker",
  "explorer",
] as const

/**
 * Every agent type a record may name: HolyAgent's base agents and specialist names, the hosts' own
 * types and `other`, sorted. A user's own agent is `other`, so its name never reaches a record.
 */
export const AGENT_TYPES: ReadonlyArray<string> = [
  ...new Set([
    ...BASE_AGENTS.map((agent) => agent.name),
    ...ROUTES.map((route) => route.agent),
    ...HOST_AGENT_TYPES,
    "other",
  ]),
].toSorted()

const AGENT_TYPE_SET: ReadonlySet<string> = new Set(AGENT_TYPES)

/** An agent type of {@link AGENT_TYPES}. */
export const AgentType = Schema.String.check(
  Schema.makeFilter((value: string) => AGENT_TYPE_SET.has(value) || "not a listed agent type"),
)

/**
 * The type an agent launch is recorded as: the name lower-cased, without a `holyagent:` namespace
 * and a `-screen` ending, when it is in {@link AGENT_TYPES}, else `other`.
 */
export const agentType = (name: string): string => {
  const bare = name
    .trim()
    .toLowerCase()
    .replace(/^holyagent:/, "")
    .replace(/-screen$/, "")
  return AGENT_TYPE_SET.has(bare) ? bare : "other"
}

// --- Plain values -------------------------------------------------------------------------------

/** The shape of an ISO UTC time as `Date.prototype.toISOString` writes it. */
export const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/**
 * An ISO UTC time rebuilt from a parsed date, so no host text is echoed. It has the shape of
 * {@link ISO_TIME} and is a real instant: `Date.parse` reads it and writes the same text back, so
 * `2026-13-45T99:99:99.999Z` is refused.
 */
export const IsoTime = Schema.String.check(
  Schema.isPattern(ISO_TIME),
  Schema.makeFilter((value: string) => {
    const time = Date.parse(value)
    return (!Number.isNaN(time) && new Date(time).toISOString() === value) || "not a real time"
  }),
)

/** The shape of a UTC day. */
export const DAY = /^\d{4}-\d{2}-\d{2}$/

/** A UTC day, `YYYY-MM-DD`, that is on the calendar. */
export const Day = Schema.String.check(
  Schema.isPattern(DAY),
  Schema.makeFilter((value: string) => {
    const time = Date.parse(`${value}T00:00:00.000Z`)
    return (
      (!Number.isNaN(time) && new Date(time).toISOString().startsWith(value)) || "not a real day"
    )
  }),
)

/** The shape of a session key: sixteen lowercase hex digits. */
export const SESSION_KEY = /^[0-9a-f]{16}$/

/** The shape of a machine id: twelve lowercase hex digits. */
export const MACHINE_ID = /^[0-9a-f]{12}$/

/**
 * The versions real hosts and HolyAgent write: `1.2.3`, then at most one pre-release of a known
 * kind (`-beta.2`, `-rc.1`) or HolyAgent's development version
 * (`-dev.2026-12-16.20-54-33.gabc1234`). Free text after the numbers (`1.2.3-bob-secret-project-x`)
 * is not a version.
 */
const VERSION =
  /^\d{1,6}\.\d{1,6}\.\d{1,9}(?:-(?:(?:alpha|beta|rc|dev|next|canary|nightly|preview)(?:\.\d{1,9})?|dev\.\d{4}-\d{2}-\d{2}\.\d{2}-\d{2}-\d{2}\.g[0-9a-f]{7,12}))?$/

/** True when a value has the shape of a version (`1.2.3`, `0.5.1-dev.2026-12-16.20-54-33.gabc1234`). */
export const isVersion = (value: string): boolean =>
  VERSION.test(value) && !looksLikeCredential(value)

/** A version-shaped string. */
export const Version = Schema.String.check(
  Schema.makeFilter((value: string) => isVersion(value) || "not a version"),
)

/** The model recorded when an id has the shape of one but is not a known model. */
export const OTHER_MODEL = "other"

/**
 * The model ids that keep their name: a family of a known provider (`claude-`, `gpt-`, `gemini-`,
 * `kimi-`, `glm-`, `minimax-`, an `o` series such as `o3-mini`, or Kimi Code's `k` series such as
 * `k3.2-flash`), then short lower-case parts with at least one digit, and an optional Vertex
 * version. Every id of the price table (`pkg/core/src/pricing/data/api-prices.csv`) fits, and a
 * test keeps it so. A fine-tune (`ft:gpt-4o-mini:acme:support:AbCd12`), a namespaced path
 * (`users/alice/x`) and a custom name do not fit.
 */
const KNOWN_MODEL =
  /^(?=[^\d]*\d)(?:(?:claude|gpt|gemini|kimi|glm|minimax)-|[ok](?=\d))[a-z0-9]{1,12}(?:[.-][a-z0-9]{1,12}){0,5}(?:@(?:\d{3,8}|latest|default))?$/

/**
 * The model a record shows for a host's model id: the id when it is a known model, `unknown` when
 * there is none or it is not safe to print (see `safeName`), else `other`, so a name a person chose
 * never reaches a record.
 */
export const modelId = (value: string | undefined | null): string => {
  const name = safeName(value)
  return name === UNKNOWN || KNOWN_MODEL.test(name) ? name : OTHER_MODEL
}

/** A model id that {@link modelId} keeps as it is (`unknown` and `other` included). */
export const ModelId = Schema.String.check(
  Schema.makeFilter((value: string) => modelId(value) === value || "not a model id"),
)

/** A machine label a README may show: a name `telemetry.machineName` accepts. */
export const MachineLabel = Schema.String.check(
  Schema.makeFilter((value: string) => isMachineName(value) || "not a machine name"),
)

/** A map from the names of a closed list to values, where a missing name means none. */
const PartialRecord = <const L extends ReadonlyArray<string>, V extends Schema.Top>(
  keys: Schema.Literals<L>,
  value: V,
) => Schema.Record(keys, Schema.optionalKey(value))

// --- Usage --------------------------------------------------------------------------------------

/**
 * Tokens and API-equivalent cost of a set of model requests. The four token types never overlap;
 * `cacheWrite1h` is the one-hour part of `cacheWrite`. `costMicros` is whole micro-dollars of the
 * priced part, so sums are exact. Every request is `priced`, `partial` or `unpriced`.
 */
export const Usage = Schema.Struct({
  calls: Count,
  uncachedInput: Count,
  cacheRead: Count,
  cacheWrite: Count,
  cacheWrite1h: Count,
  output: Count,
  costMicros: Count,
  pricedCalls: Count,
  partialCalls: Count,
  unpricedCalls: Count,
}).check(
  Schema.makeFilter(
    (usage) =>
      (usage.calls === usage.pricedCalls + usage.partialCalls + usage.unpricedCalls &&
        usage.cacheWrite1h <= usage.cacheWrite) ||
      "calls are priced, partial or unpriced, and the one-hour cache write is part of the cache write",
  ),
)
/** A {@link Usage}. */
export type Usage = typeof Usage.Type

/** The zero of {@link Usage}. */
export const NO_USAGE: Usage = {
  calls: 0,
  uncachedInput: 0,
  cacheRead: 0,
  cacheWrite: 0,
  cacheWrite1h: 0,
  output: 0,
  costMicros: 0,
  pricedCalls: 0,
  partialCalls: 0,
  unpricedCalls: 0,
}

/** Two usages added field by field. */
export const addUsage = (a: Usage, b: Usage): Usage => ({
  calls: a.calls + b.calls,
  uncachedInput: a.uncachedInput + b.uncachedInput,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
  cacheWrite1h: a.cacheWrite1h + b.cacheWrite1h,
  output: a.output + b.output,
  costMicros: a.costMicros + b.costMicros,
  pricedCalls: a.pricedCalls + b.pricedCalls,
  partialCalls: a.partialCalls + b.partialCalls,
  unpricedCalls: a.unpricedCalls + b.unpricedCalls,
})

/** The four token types of a usage together. */
export const usageTokens = (usage: Usage): number =>
  usage.uncachedInput + usage.cacheRead + usage.cacheWrite + usage.output

/** The four token types of a prompt row. */
export const Tokens = Schema.Struct({
  uncachedInput: Count,
  cacheRead: Count,
  cacheWrite: Count,
  output: Count,
})
/** A {@link Tokens}. */
export type Tokens = typeof Tokens.Type

/**
 * The totals of the prompts of one kind: how many, their usage (steering and autonomous work inside
 * them included), their summed duration, tool calls, steering messages and autonomous turns. A mean
 * per prompt divides by `count`, so steering never enters it.
 */
export const KindTotals = Schema.Struct({
  count: Count,
  usage: Usage,
  ms: Count,
  toolCalls: Count,
  steering: Count,
  autonomousTurns: Count,
})
/** A {@link KindTotals}. */
export type KindTotals = typeof KindTotals.Type

/** The zero of {@link KindTotals}. */
export const NO_KIND_TOTALS: KindTotals = {
  count: 0,
  usage: NO_USAGE,
  ms: 0,
  toolCalls: 0,
  steering: 0,
  autonomousTurns: 0,
}

/** Two kind totals added field by field. */
export const addKindTotals = (a: KindTotals, b: KindTotals): KindTotals => ({
  count: a.count + b.count,
  usage: addUsage(a.usage, b.usage),
  ms: a.ms + b.ms,
  toolCalls: a.toolCalls + b.toolCalls,
  steering: a.steering + b.steering,
  autonomousTurns: a.autonomousTurns + b.autonomousTurns,
})

/** The prompts of each kind. */
export const PromptTotals = Schema.Struct({ first: KindTotals, followUp: KindTotals })
/** A {@link PromptTotals}. */
export type PromptTotals = typeof PromptTotals.Type

/** Usage and prompts on one UTC day: a prompt's usage counts on the day the prompt started. */
export const DayTotals = Schema.Struct({ prompts: Count, usage: Usage })
/** A {@link DayTotals}. */
export type DayTotals = typeof DayTotals.Type

/** The zero of {@link DayTotals}. */
export const NO_DAY: DayTotals = { prompts: 0, usage: NO_USAGE }

/** Two day totals added. */
export const addDays = (a: DayTotals, b: DayTotals): DayTotals => ({
  prompts: a.prompts + b.prompts,
  usage: addUsage(a.usage, b.usage),
})

// --- Session parts ------------------------------------------------------------------------------

/** The prompt counts: `first + followUp` is the number of prompts; steering is not in it. */
export const Prompts = Schema.Struct({
  first: Count,
  followUp: Count,
  steering: Count,
  autonomousTurns: Count,
})
/** A {@link Prompts}. */
export type Prompts = typeof Prompts.Type

/** One prompt, from the message to the agent stopping, with what happened inside it. */
export const PromptRow = Schema.Struct({
  at: IsoTime,
  kind: PromptKind,
  ms: Count,
  steering: Count,
  autonomousTurns: Count,
  calls: Count,
  toolCalls: Count,
  tokens: Tokens,
  costMicros: Count,
})
/** A {@link PromptRow}. */
export type PromptRow = typeof PromptRow.Type

/**
 * The latencies of a session by class; a class the harness does not give is absent, never zero.
 * `toolByKind` and `hookByEvent` split the tool and hook latencies by closed name.
 */
export const Latency = Schema.Struct({
  prompt: Schema.optionalKey(Dist),
  tool: Schema.optionalKey(Dist),
  hook: Schema.optionalKey(Dist),
  agent: Schema.optionalKey(Dist),
  firstToken: Schema.optionalKey(Dist),
  toolByKind: PartialRecord(ToolKind, Dist),
  hookByEvent: PartialRecord(HookEvent, Dist),
})
/** A {@link Latency}. */
export type Latency = typeof Latency.Type

/** The latency classes, in display order. */
export const LATENCY_CLASSES = ["prompt", "tool", "hook", "agent", "firstToken"] as const

/** One latency class. */
export type LatencyClass = (typeof LATENCY_CLASSES)[number]

/** Tool calls and errors by kind, compactions, interrupts and hook runs by event. */
export const Counts = Schema.Struct({
  toolCalls: PartialRecord(ToolKind, Count),
  toolErrors: PartialRecord(ToolKind, Count),
  compactions: Count,
  interrupts: Count,
  hookRuns: PartialRecord(HookEvent, Count),
})
/** A {@link Counts}. */
export type Counts = typeof Counts.Type

/**
 * Subagent launches: each launch ends `completed`, `failed` or `stopped`, or is `unfinished` when
 * no end was seen. `byType` counts launches by agent type.
 */
export const Agents = Schema.Struct({
  spawned: Count,
  completed: Count,
  failed: Count,
  stopped: Count,
  unfinished: Count,
  byType: Schema.Record(AgentType, Count),
}).check(
  Schema.makeFilter(
    (agents) =>
      agents.spawned === agents.completed + agents.failed + agents.stopped + agents.unfinished ||
      "every launch is completed, failed, stopped or unfinished",
  ),
)
/** An {@link Agents}. */
export type Agents = typeof Agents.Type

/** The per-prompt histograms of a session or a summary. */
export const Histograms = Schema.Struct({
  promptTokens: HistogramOf("tokens"),
  promptCostMicros: HistogramOf("usd"),
  promptMs: HistogramOf("ms"),
  promptToolCalls: HistogramOf("count"),
  promptAutonomousTurns: HistogramOf("count"),
  promptCacheHit: HistogramOf("ratio"),
})
/** A {@link Histograms}. */
export type Histograms = typeof Histograms.Type

/** The per-prompt histograms of no prompt. */
export const emptyHistograms = (): Histograms => ({
  promptTokens: emptyHistogram("tokens"),
  promptCostMicros: emptyHistogram("usd"),
  promptMs: emptyHistogram("ms"),
  promptToolCalls: emptyHistogram("count"),
  promptAutonomousTurns: emptyHistogram("count"),
  promptCacheHit: emptyHistogram("ratio"),
})

/** The HolyAgent version that collected a session, and the harness's own version when known. */
export const Versions = Schema.Struct({
  holyagent: Version,
  host: Schema.optionalKey(Version),
})

// --- The session file ---------------------------------------------------------------------------

const SessionFields = Schema.Struct({
  schema: Schema.Literal(SCHEMA_VERSION),
  key: Schema.String.check(Schema.isPattern(SESSION_KEY)),
  machine: Schema.String.check(Schema.isPattern(MACHINE_ID)),
  harness: Harness,
  environment: Environment,
  os: Os,
  versions: Versions,
  startedAt: IsoTime,
  lastAt: IsoTime,
  collectedAt: IsoTime,
  state: SessionState,
  prices: Schema.Struct({ retrieved: Schema.NullOr(Day) }),
  prompts: Prompts,
  promptTotals: PromptTotals,
  usage: Usage,
  mainUsage: Usage,
  agentUsage: Usage,
  models: Schema.Record(ModelId, Usage),
  byDay: Schema.Record(Day, DayTotals),
  promptRows: Schema.Array(PromptRow).check(Schema.isMaxLength(MAX_PROMPT_ROWS)),
  promptRowsDropped: Count,
  latency: Latency,
  counts: Counts,
  agents: Agents,
  histograms: Histograms,
})

const sameUsage = (a: Usage, b: Usage): boolean =>
  (Object.keys(a) as Array<keyof Usage>).every((field) => a[field] === b[field])

/**
 * The domain rules a session file keeps beyond its field types: the whole usage is the main
 * thread's plus the agents', the prompt rows and the dropped count add up to the prompts, and the
 * totals of each kind count the prompts of that kind. Undefined when they hold.
 */
export const sessionProblem = (session: typeof SessionFields.Type): string | undefined => {
  if (!sameUsage(session.usage, addUsage(session.mainUsage, session.agentUsage)))
    return "usage is not the sum of mainUsage and agentUsage"
  const prompts = session.prompts.first + session.prompts.followUp
  if (session.prompts.first > 1) return "a session has at most one first prompt"
  if (session.promptRows.length + session.promptRowsDropped !== prompts)
    return "prompt rows and promptRowsDropped do not add up to the prompts"
  if (
    session.promptTotals.first.count !== session.prompts.first ||
    session.promptTotals.followUp.count !== session.prompts.followUp
  )
    return "promptTotals do not count the prompts of each kind"
  if (Date.parse(session.startedAt) > Date.parse(session.lastAt)) return "startedAt is after lastAt"
  return undefined
}

/**
 * The session file: one per session, a pure function of the session's transcript. It holds counts,
 * durations, token numbers, model ids, UTC times and values of closed lists only, and refuses any
 * other key when decoded with `onExcessProperty: "error"`.
 */
export const Session = SessionFields.check(
  Schema.makeFilter((session) => sessionProblem(session) ?? true),
)
/** A {@link Session}. */
export type Session = typeof Session.Type

// --- Session key --------------------------------------------------------------------------------

const KEY_PREFIX = "holyagent-session-v2"

/**
 * The session key: the first 16 hex digits of `sha256("holyagent-session-v2" NUL harness NUL id)`.
 * The host's own session id never leaves the machine, and the key holds no machine id, so the same
 * session resumed on a second machine has the same key.
 */
export const sessionKey = (harness: Harness, hostSessionId: string): string =>
  sha256Hex(`${KEY_PREFIX}\0${harness}\0${hostSessionId}`).slice(0, 16)

// --- Encoding -----------------------------------------------------------------------------------

/**
 * A value with every object's keys sorted, so the same data always gives the same JSON bytes and a
 * derived file changes only when its data does.
 */
export const sortedKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortedKeys)
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.keys(value)
        .toSorted()
        .map((key) => [key, sortedKeys((value as Record<string, unknown>)[key])]),
    )
  return value
}

const byteLength = (text: string): number => new TextEncoder().encode(text).length

const PARSE = { onExcessProperty: "error", errors: "first" } as const

const invalid =
  (what: TelemetryRecordInvalid["what"]) =>
  (cause: { readonly message: string }): TelemetryRecordInvalid =>
    new TelemetryRecordInvalid({ what, detail: cause.message })

/**
 * A session as the text of its file: checked against the schema (an excess key is refused), keys
 * sorted, one line and a newline. Fails with {@link TelemetryRecordInvalid} when the session breaks
 * the schema or the text is over {@link MAX_SESSION_BYTES}.
 */
export const encodeSession = (session: Session): Effect.Effect<string, TelemetryRecordInvalid> =>
  Schema.encodeUnknownEffect(
    Session,
    PARSE,
  )(session).pipe(
    Effect.mapError(invalid("session")),
    Effect.map((encoded) => `${JSON.stringify(sortedKeys(encoded))}\n`),
    Effect.filterOrFail(
      (text) => byteLength(text) <= MAX_SESSION_BYTES,
      () =>
        new TelemetryRecordInvalid({
          what: "session",
          detail: `the file is over ${MAX_SESSION_BYTES} bytes`,
        }),
    ),
  )

/**
 * A session file's text decoded: refused when over {@link MAX_SESSION_BYTES}, when it is not JSON,
 * when a field breaks its schema or a domain rule, or when it holds a key the schema does not
 * name.
 */
export const decodeSession = (text: string): Effect.Effect<Session, TelemetryRecordInvalid> =>
  byteLength(text) > MAX_SESSION_BYTES
    ? Effect.fail(
        new TelemetryRecordInvalid({
          what: "session",
          detail: `the file is over ${MAX_SESSION_BYTES} bytes`,
        }),
      )
    : Schema.decodeUnknownEffect(
        Schema.fromJsonString(Session),
        PARSE,
      )(text).pipe(Effect.mapError(invalid("session")))

/** A value checked as a session, for a value already in memory (a fixture, a built session). */
export const validateSession = (value: unknown): Effect.Effect<Session, TelemetryRecordInvalid> =>
  Schema.decodeUnknownEffect(Session, PARSE)(value).pipe(Effect.mapError(invalid("session")))

/** The internal helper of the other modules that report a schema failure. */
export const invalidRecord = invalid
