import { $ } from "bun"
import { Effect, Option, Schema } from "effect"

import { stopGroup } from "../../packages/runtime/src/pi/browser-launch.ts"
import { claudeArguments, type ConditionSetup, sessionEnvironment } from "./conditions.ts"
import { HarnessFailed } from "./errors.ts"
import {
  type AgentTranscript,
  createMetricsReader,
  type Phase,
  type SessionMetrics,
  type StreamTiming,
} from "./metrics.ts"
import type { Loaded, Tokens } from "./schema.ts"
import { copyTranscripts, projectsDirectory, readTranscripts } from "./transcripts.ts"

/** What a harness is asked to run: one session in one folder. */
export interface HarnessInput {
  /** The folder the agent works in: a fresh copy of the starter. */
  readonly cwd: string
  /** The file that holds the prompt; the session reads it on stdin. */
  readonly promptFile: string
  /** Where the session's raw output stream is written. */
  readonly sessionLog: string
  readonly model: string
  /** The effort level; undefined leaves `--effort` out, for a short session on a small model. */
  readonly effort: string | undefined
  readonly setup: ConditionSetup
  readonly timeoutMs: number
  /** The run's own settings file, passed with `--settings`. */
  readonly settingsFile: string
  /** Variables added to the session's environment, on top of the maintainer's own. */
  readonly env?: Readonly<Record<string, string>>
  /** Ends the session after this many turns (`--max-turns`); a round's runs set no limit. */
  readonly maxTurns?: number
  /**
   * Where to keep copies of the session's subagent transcripts (a run's `subagents/` folder):
   * Claude Code deletes them when the session ends, so they are copied while it runs and read from
   * the copies once it has. Absent for a session whose subagents are not measured.
   */
  readonly subagentsDirectory?: string
}

/** A session that ran to its end, whatever the agent achieved. */
export interface Finished {
  readonly _tag: "Finished"
  readonly status: "completed" | "failed" | "timed-out"
  readonly exitCode: number | null
  readonly turns: number
  readonly tokens: Tokens
  readonly costUsd: number | null
  /** What the session reported loading at its start; undefined when it reported nothing. */
  readonly loaded: Loaded | undefined
  /** What the stream measured, for the run's `metrics.json`. */
  readonly metrics: SessionMetrics
  /**
   * The session split into the stretches of its visions (see `Phase`); empty when the stream could
   * not be timed.
   */
  readonly phases: ReadonlyArray<Phase>
  /** The wall clock (epoch milliseconds) at the session's start; undefined when not timed. */
  readonly startedAtMs: number | undefined
  readonly detail: string | undefined
}

/** The service answered that the request rate is too high; trying again later can succeed. */
export interface RateLimited {
  readonly _tag: "RateLimited"
  /** How long the service asked to wait, when it said. */
  readonly retryAfterMs: number | undefined
  readonly detail: string
}

/** The plan's usage allowance is used up; trying again helps only after it resets. */
export interface PlanLimit {
  readonly _tag: "PlanLimit"
  /** When the allowance resets, when the session said. */
  readonly resetsAt: string | undefined
  readonly detail: string
}

/** How one session ended. */
export type HarnessOutcome = Finished | RateLimited | PlanLimit

/** An agent harness the benchmark can run a session in. Phase 1 has one: Claude Code. */
export interface Harness {
  readonly name: "claude-code"
  /** The version of the harness, as it reports itself. */
  readonly version: Effect.Effect<string, HarnessFailed>
  /** Runs one unattended session to its end. */
  readonly run: (input: HarnessInput) => Effect.Effect<HarnessOutcome, HarnessFailed>
}

const Count = Schema.optionalKey(Schema.Number)

const InitEvent = Schema.Struct({
  type: Schema.Literal("system"),
  subtype: Schema.Literal("init"),
  model: Schema.optionalKey(Schema.String),
  skills: Schema.optionalKey(Schema.Array(Schema.String)),
  plugins: Schema.optionalKey(
    Schema.Array(
      Schema.Union([
        Schema.String,
        Schema.Struct({
          name: Schema.String,
          path: Schema.optionalKey(Schema.String),
          source: Schema.optionalKey(Schema.String),
        }),
      ]),
    ),
  ),
  agents: Schema.optionalKey(Schema.Array(Schema.String)),
  tools: Schema.optionalKey(Schema.Array(Schema.String)),
  mcp_servers: Schema.optionalKey(Schema.Array(Schema.Struct({ name: Schema.String }))),
  permissionMode: Schema.optionalKey(Schema.String),
  sandbox_enabled: Schema.optionalKey(Schema.Boolean),
})

type ReportedPlugin =
  | string
  | { readonly name: string; readonly path?: string; readonly source?: string }

/**
 * Whether a reported plugin ships inside Claude Code itself: its path is the literal `builtin` and
 * its source names the `builtin` marketplace. Every session of a given harness version loads the
 * same ones, whatever its condition, so they are recorded apart from the plugins a setup chose.
 */
const isBuiltinPlugin = (
  plugin: ReportedPlugin,
): plugin is { readonly name: string; readonly path: string; readonly source: string } =>
  typeof plugin !== "string" &&
  plugin.path === "builtin" &&
  plugin.source !== undefined &&
  plugin.source.endsWith("@builtin")

/** What a session's start says it can reach; nothing when it lists no tools. */
const accessOf = (init: typeof InitEvent.Type): Pick<Loaded, "access"> =>
  init.tools === undefined
    ? {}
    : {
        access: {
          tools: init.tools,
          mcpServers: (init.mcp_servers ?? []).map((server) => server.name),
          ...(init.permissionMode === undefined ? {} : { permissionMode: init.permissionMode }),
          ...(init.sandbox_enabled === undefined ? {} : { sandbox: init.sandbox_enabled }),
        },
      }

const ResultEvent = Schema.Struct({
  type: Schema.Literal("result"),
  is_error: Schema.optionalKey(Schema.Boolean),
  result: Schema.optionalKey(Schema.String),
  num_turns: Count,
  total_cost_usd: Count,
  api_error_status: Schema.optionalKey(Schema.NullOr(Schema.Number)),
})

const RateLimitEvent = Schema.Struct({
  type: Schema.Literal("rate_limit_event"),
  rate_limit_info: Schema.Struct({
    status: Schema.String,
    resetsAt: Count,
    resets_at: Count,
    rateLimitType: Schema.optionalKey(Schema.String),
    rate_limit_type: Schema.optionalKey(Schema.String),
  }),
})

/** What the stream of a session says, as far as the benchmark needs it. */
export interface SessionSummary {
  readonly loaded: Loaded | undefined
  readonly turns: number
  /** The tokens of every model of the session (see {@link createMetricsReader}). */
  readonly tokens: Tokens
  readonly costUsd: number | null
  /** What the stream measured: spend per model, subagents, denials and idle gaps. */
  readonly metrics: SessionMetrics
  /** The stretches of the session's visions, when the stream was timed. */
  readonly phases: ReadonlyArray<Phase>
  readonly startedAtMs: number | undefined
  /** The final result event, if the session wrote one. */
  readonly result:
    | { readonly isError: boolean; readonly text: string; readonly apiErrorStatus: number | null }
    | undefined
  /** The last rate-limit event whose status was `rejected`. */
  readonly rejected:
    | { readonly type: string | undefined; readonly resetsAt: string | undefined }
    | undefined
}

const parseLine = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown))
const initEvent = Schema.decodeUnknownOption(InitEvent)
const resultEvent = Schema.decodeUnknownOption(ResultEvent)
const rateLimitEvent = Schema.decodeUnknownOption(RateLimitEvent)

/**
 * Reads the stream-json output of a session, one event to a line. Lines that are not JSON or not an
 * event the benchmark reads are skipped: the stream carries many other events and its format is
 * Claude Code's, so unknown fields are expected and are not an error here. `timing` says when the
 * stream's bytes arrived, which gives the metrics their idle gaps. `transcripts` are the copies of
 * the subagents' own records, which give each of their calls' final usage; `undefined` means none
 * were looked for, and `[]` that none were found.
 */
export const parseSession = (
  text: string,
  timing?: StreamTiming,
  transcripts?: ReadonlyArray<AgentTranscript>,
): SessionSummary => {
  let loaded: Loaded | undefined
  let result: SessionSummary["result"]
  let rejected: SessionSummary["rejected"]
  let turns = 0
  let costUsd: number | null = null
  const reader = createMetricsReader({ transcripts: transcripts !== undefined })
  let offset = 0
  for (const line of text.split("\n")) {
    offset += Buffer.byteLength(line) + 1
    const parsed = parseLine(line)
    if (Option.isNone(parsed)) continue
    reader.add(parsed.value, offset)
    const init = initEvent(parsed.value)
    if (Option.isSome(init)) {
      const reported = init.value.plugins ?? []
      const builtin = reported.filter(isBuiltinPlugin).map((plugin) => plugin.name)
      loaded = {
        skills: init.value.skills ?? [],
        plugins: reported
          .filter((plugin) => !isBuiltinPlugin(plugin))
          .map((plugin) => (typeof plugin === "string" ? plugin : plugin.name)),
        agents: init.value.agents ?? [],
        ...(builtin.length === 0 ? {} : { builtin }),
        ...accessOf(init.value),
      }
      continue
    }
    const limit = rateLimitEvent(parsed.value)
    if (Option.isSome(limit)) {
      const info = limit.value.rate_limit_info
      if (info.status === "rejected") {
        const seconds = info.resetsAt ?? info.resets_at
        rejected = {
          type: info.rateLimitType ?? info.rate_limit_type,
          resetsAt: seconds === undefined ? undefined : new Date(seconds * 1000).toISOString(),
        }
      }
      continue
    }
    const final = resultEvent(parsed.value)
    if (Option.isSome(final)) {
      const value = final.value
      result = {
        isError: value.is_error === true,
        text: value.result ?? "",
        apiErrorStatus: value.api_error_status ?? null,
      }
      turns += value.num_turns ?? 0
      costUsd = value.total_cost_usd ?? null
    }
  }
  for (const transcript of transcripts ?? []) reader.transcript(transcript)
  const metrics = reader.finish(timing)
  return {
    loaded,
    turns,
    tokens: metrics.tokens,
    costUsd,
    metrics,
    phases: timing === undefined ? [] : reader.phases(timing),
    startedAtMs: timing?.beganAtMs,
    result,
    rejected,
  }
}

/** How often the stream file's size is sampled while a session runs (see {@link StreamTiming}). */
const SAMPLE_INTERVAL_MS = 5000

/** The plan windows whose exhaustion ends a round; an `overage` rejection alone is not one. */
const PLAN_WINDOWS = /^(five_hour|seven_day)/
const PLAN_TEXT =
  /you['’]ve hit your .{0,20}limit|usage limit reached|(?:5-hour|session|weekly|opus|sonnet) limit/i
const RATE_TEXT = /rate.?limit|overloaded|too many requests/i

/** How a finished process is read: the stream, the exit code and whether the timeout fired. */
export interface ProcessEnd {
  readonly exitCode: number | null
  readonly timedOut: boolean
}

/**
 * Turns a session's stream into an outcome. A plan limit (the session's allowance, for a window of
 * hours or days) stops a round; a rate limit (a status 429 or 529, or an overloaded service) is
 * worth a backoff and another try. The plan limit is tested first, because its text also says
 * "limit".
 */
export const classifySession = (summary: SessionSummary, end: ProcessEnd): HarnessOutcome => {
  const { result, rejected } = summary
  const failedText = result?.isError === true ? result.text : ""
  if (
    (result === undefined || result.isError) &&
    ((rejected?.type !== undefined && PLAN_WINDOWS.test(rejected.type)) ||
      (failedText !== "" && PLAN_TEXT.test(failedText)))
  )
    return {
      _tag: "PlanLimit",
      resetsAt: rejected?.resetsAt,
      detail: failedText === "" ? "the plan's usage limit was rejected" : failedText,
    }
  if (
    result?.isError === true &&
    (result.apiErrorStatus === 429 || result.apiErrorStatus === 529 || RATE_TEXT.test(result.text))
  )
    return { _tag: "RateLimited", retryAfterMs: undefined, detail: result.text }
  const completed = !end.timedOut && end.exitCode === 0 && result !== undefined && !result.isError
  return {
    _tag: "Finished",
    status: end.timedOut ? "timed-out" : completed ? "completed" : "failed",
    exitCode: end.exitCode,
    turns: summary.turns,
    tokens: summary.tokens,
    costUsd: summary.costUsd,
    loaded: summary.loaded,
    metrics: summary.metrics,
    phases: summary.phases,
    startedAtMs: summary.startedAtMs,
    detail: end.timedOut
      ? "the session passed its time limit and was stopped"
      : completed
        ? undefined
        : result === undefined
          ? "the session wrote no result"
          : result.text,
  }
}

/**
 * The Claude Code harness: `claude -p` with the stream-json output, on the maintainer's own login.
 * The session is a process group of its own, so a timeout or an interrupt ends what it started too.
 * It is a `Bun.spawn` and not the Bun Shell, which cannot stop a process. `sampleIntervalMs` is how
 * often the stream's size is sampled and the subagents' transcripts are copied.
 */
export const claudeHarness = (
  executable = "claude",
  env: Readonly<Record<string, string | undefined>> = process.env,
  sampleIntervalMs: number = SAMPLE_INTERVAL_MS,
): Harness => ({
  name: "claude-code",
  version: Effect.tryPromise({
    try: async () => {
      const text = await $`${executable} --version`.quiet().text()
      const match = /\d+\.\d+\.\d+\S*/.exec(text)
      if (match === null) throw new Error(`unexpected output: ${text.trim()}`)
      return match[0]
    },
    catch: (cause) =>
      new HarnessFailed({ detail: `cannot read the version of ${executable}: ${String(cause)}` }),
  }),
  run: (input) =>
    Effect.try({
      try: () =>
        Bun.spawn({
          cmd: [
            executable,
            ...claudeArguments(input.setup, {
              model: input.model,
              effort: input.effort,
              settingsFile: input.settingsFile,
              maxTurns: input.maxTurns,
            }),
          ],
          cwd: input.cwd,
          env: { ...sessionEnvironment(env), ...input.env },
          stdin: Bun.file(input.promptFile),
          stdout: Bun.file(input.sessionLog),
          stderr: Bun.file(`${input.sessionLog}.stderr`),
          detached: process.platform !== "win32",
        }),
      catch: (cause) =>
        new HarnessFailed({ detail: `cannot start ${executable}: ${String(cause)}` }),
    }).pipe(
      Effect.flatMap((child) =>
        Effect.callback<HarnessOutcome, HarnessFailed>((resume) => {
          let timedOut = false
          const timer = setTimeout(() => {
            timedOut = true
            void Effect.runPromise(stopGroup(child))
          }, input.timeoutMs)
          // The stream goes straight to its file, so its timing is the file's size now and then: a
          // local stat, no model call.
          const began = Date.now()
          const samples: Array<{ atMs: number; bytes: number }> = []
          const sample = () => {
            const bytes = Bun.file(input.sessionLog).size
            if (bytes !== samples.at(-1)?.bytes) samples.push({ atMs: Date.now() - began, bytes })
          }
          // The subagents' transcripts are copied on the same clock: Claude Code removes them when
          // the session ends, so a copy made after it would find only the `meta.json` files.
          const projects = projectsDirectory(env)
          const keepTranscripts = () =>
            input.subagentsDirectory === undefined
              ? Promise.resolve(0)
              : Effect.runPromise(copyTranscripts(projects, input.cwd, input.subagentsDirectory))
          let copying: Promise<number> | undefined
          const tick = () => {
            sample()
            copying ??= keepTranscripts().finally(() => {
              copying = undefined
            })
          }
          const sampler = setInterval(tick, sampleIntervalMs)
          void child.exited.then(
            async (exitCode) => {
              clearTimeout(timer)
              clearInterval(sampler)
              sample()
              await copying
              await keepTranscripts()
              const transcripts =
                input.subagentsDirectory === undefined
                  ? undefined
                  : await Effect.runPromise(readTranscripts(input.subagentsDirectory))
              const text = await Bun.file(input.sessionLog).text()
              resume(
                Effect.succeed(
                  classifySession(
                    parseSession(
                      text,
                      { samples, endMs: Date.now() - began, beganAtMs: began },
                      transcripts,
                    ),
                    {
                      exitCode: timedOut ? null : exitCode,
                      timedOut,
                    },
                  ),
                ),
              )
            },
            (cause: unknown) => {
              clearTimeout(timer)
              clearInterval(sampler)
              resume(Effect.fail(new HarnessFailed({ detail: String(cause) })))
            },
          )
          return Effect.suspend(() => {
            clearTimeout(timer)
            clearInterval(sampler)
            return child.exitCode === null ? stopGroup(child) : Effect.void
          })
        }),
      ),
    ),
})
