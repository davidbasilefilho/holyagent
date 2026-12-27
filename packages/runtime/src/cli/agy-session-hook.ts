import { readFile } from "node:fs/promises"
import { join } from "node:path"

import { type DispatchedTask, inT3Thread } from "@holyagent/core/domain/t3.ts"
import { saveReport } from "@holyagent/core/state/artifacts.ts"
import { Effect, Option, Schema } from "effect"

import { AGY_T3_WORDS, t3Rules } from "../instructions/t3-code.ts"
import { AGY_MESSAGE_BYTES } from "../setup/agy/instructions.ts"
import { stdin } from "./stdin.ts"
import {
  agentFile,
  agySpecialistLead,
  takeThreadTask,
  threadDenial,
  threadTask,
} from "./t3-child.ts"
import { Bare, type Command } from "./types.ts"

/** What the hooks read from the payload `agy` sends to every one of them. */
const AgyPayload = Schema.Struct({
  conversationId: Schema.optionalKey(Schema.String),
  rootConversationId: Schema.optionalKey(Schema.String),
  cwd: Schema.optionalKey(Schema.String),
  /** The last message the conversation received, as `agy` wrapped it. */
  lastUserInput: Schema.optionalKey(Schema.String),
  transcriptPath: Schema.optionalKey(Schema.String),
  toolCall: Schema.optionalKey(
    Schema.Struct({
      name: Schema.String,
      args: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
    }),
  ),
})
type AgyPayload = typeof AgyPayload.Type

/** The payload on stdin; empty when there is none or it has another shape. */
const readPayload: Effect.Effect<AgyPayload> = stdin.pipe(
  Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(AgyPayload))),
  Effect.orElseSucceed((): AgyPayload => ({})),
)

/** Whether the payload is a subagent's: its root conversation is another one. */
const isSubagent = ({ conversationId, rootConversationId }: AgyPayload): boolean =>
  rootConversationId !== undefined && rootConversationId !== conversationId

const rootFile = (folder: string): string => join(folder, "agents", "holyagent.md")

/**
 * The line that sends a main thread to the root's text, for a terminal: the hook is not told which
 * agent `agy` runs, and one started with `--agent holyagent` has the text already.
 */
const takeover = (folder: string): string =>
  `HolyAgent is installed. If your instructions already hold the HolyAgent root rules, skip this paragraph. Otherwise you are its root: your first tool call in this conversation is \`read_file\` of \`${rootFile(folder)}\`, before any answer, search or edit, a simple question included. It holds your rules and is longer than one call returns: read on from the line where the first call stopped until you have the whole file, and follow it in place of this line.`

/** The text in parts of at most {@link AGY_MESSAGE_BYTES}, each cut before a `##` heading. */
const messages = (text: string): ReadonlyArray<string> =>
  text.split(/\n+(?=## )/).reduce<ReadonlyArray<string>>((parts, section) => {
    const joined = [...parts.slice(-1), section].join("\n\n")
    return Buffer.byteLength(joined) > AGY_MESSAGE_BYTES
      ? [...parts, section]
      : [...parts.slice(0, -1), joined]
  }, [])

/**
 * The messages the hook adds to an `agy` conversation. `rules` is the text of the plugin's agent
 * the conversation works as: the root, or the specialist of `task`.
 *
 * - A subagent gets nothing, as its own file holds its rules.
 * - A T3 Code thread opened for an Assignment gets its specialist's text and nothing of the root's.
 * - A T3 Code thread gets the root's text itself with the T3 Code rules. T3 Code starts `agy` with no
 *   agent, and a model that opens on a simple question skips a file it is told to read. The T3 Code
 *   rules come in the first message, ahead of the root's sections.
 * - A terminal gets the takeover line.
 */
export const agySessionContext = (
  env: Readonly<Record<string, string | undefined>>,
  payload: AgyPayload = {},
  rules?: string,
  task?: DispatchedTask,
): ReadonlyArray<string> => {
  if (isSubagent(payload)) return []
  const folder = env["PLUGIN_ROOT"] || undefined
  if (!inT3Thread("agy", env)) return folder === undefined ? [] : [takeover(folder)]
  if (task !== undefined && rules !== undefined)
    return messages(`${agySpecialistLead(task)}\n\n${rules}`)
  const t3 = t3Rules(AGY_T3_WORDS)
  if (rules !== undefined)
    return messages(
      `You are the HolyAgent root in this conversation. These are your rules.\n\n${t3}\n\n${rules}`,
    )
  return folder === undefined ? [t3] : [`${takeover(folder)}\n\n${t3}`]
}

/**
 * The body of an agent file of the plugin, without its front matter; undefined when it is not
 * there.
 */
const readRules = (file: string | undefined) =>
  file === undefined
    ? Effect.succeed(undefined)
    : Effect.tryPromise(() => readFile(file, "utf8")).pipe(
        Effect.map((text) => text.replace(/^---\n[\s\S]*?\n---\n+/, "").trim()),
        Effect.orElseSucceed(() => undefined),
      )

/**
 * The hook the Antigravity plugin runs at the start of a conversation. It belongs to the agent CLI,
 * which is the command `agy`'s users have on PATH, and prints one line of JSON with no TOON around
 * it, since `agy` reads the output.
 */
export const AGY_SESSION_START: Command = {
  path: ["hook", "agy-session-start"],
  usage: "hook agy-session-start",
  summary:
    "SessionStart of the Antigravity CLI: give the main thread the root agent's rules, or the line that makes it read them, and add the rules for working in T3 Code when it started the conversation; a T3 Code thread opened for an Assignment gets its specialist's rules instead",
  hosts: ["agy"],
  output: "the JSON agy reads: the steps to add, or an empty object",
  flags: {},
  positionals: 0,
  stateless: true,
  run: ({ env }) =>
    Effect.gen(function* () {
      // The agent surface keeps a model's open pipe from blocking a command and so never reads stdin;
      // this one is `agy`'s to call, and the payload is there.
      const payload = yield* readPayload
      const folder = env["PLUGIN_ROOT"] || undefined
      const inThread = inT3Thread("agy", env) && folder !== undefined && !isSubagent(payload)
      const task = inThread
        ? ((yield* takeThreadTask(env, payload.lastUserInput)) ?? (yield* threadTask(env)))
        : undefined
      const rules = inThread
        ? yield* readRules(task === undefined ? rootFile(folder) : agentFile(folder, task))
        : undefined
      const context = agySessionContext(env, payload, rules, task)
      return new Bare(
        JSON.stringify(
          context.length === 0
            ? {}
            : {
                injectSteps: context.map((message) => ({
                  systemMessage: { systemMessage: message },
                })),
              },
        ),
      )
    }),
}

/** A command `agy` runs as a hook, which answers with one line of JSON. */
const agyHook = (
  name: string,
  summary: string,
  run: (
    env: Readonly<Record<string, string | undefined>>,
    payload: AgyPayload,
  ) => Effect.Effect<Readonly<Record<string, unknown>>>,
): Command => ({
  path: ["hook", name],
  usage: `hook ${name}`,
  summary,
  hosts: ["agy"],
  output: "the JSON agy reads, an empty object when there is nothing to say",
  flags: {},
  positionals: 0,
  stateless: true,
  run: ({ env }) =>
    readPayload.pipe(
      Effect.flatMap((payload) => (isSubagent(payload) ? Effect.succeed({}) : run(env, payload))),
      Effect.map((answer) => new Bare(JSON.stringify(answer))),
    ),
})

/**
 * The hook of the tools that launch an agent or ask the user. `agy` reaches the tools of T3 Code
 * directly or through one that takes the name as an argument, so both names are looked at.
 */
export const AGY_TOOL_GATE: Command = agyHook(
  "agy-tool-gate",
  "PreToolUse of the Antigravity CLI: in a T3 Code thread that works as a specialist, deny the tools that launch another agent or wait for the user",
  (env, { toolCall }) =>
    Effect.forEach([toolCall?.name, toolCall?.args?.["name"]], (name) =>
      threadDenial(env, typeof name === "string" ? name : undefined),
    ).pipe(
      Effect.map((reasons) => {
        const reason = reasons.find((text) => text !== undefined)
        return reason === undefined ? {} : { decision: "deny", reason }
      }),
    ),
)

const Step = Schema.fromJsonString(
  Schema.Struct({
    type: Schema.Literal("PLANNER_RESPONSE"),
    content: Schema.String,
    tool_calls: Schema.optionalKey(Schema.Array(Schema.Unknown)),
  }),
)

/** The last message of a transcript of `agy`: the text of its last step that calls no tool. */
const lastMessage = (transcript: string): string | undefined => {
  for (const line of transcript.split("\n").toReversed()) {
    const step = Option.getOrUndefined(Schema.decodeUnknownOption(Step)(line))
    if (step !== undefined && (step.tool_calls ?? []).length === 0) return step.content
  }
  return undefined
}

/** The hook of the end of a turn, whose payload names the transcript and not the last message. */
export const AGY_STOP: Command = agyHook(
  "agy-stop",
  "Stop of the Antigravity CLI: in a T3 Code thread that works as a specialist, save its last message as the report `assignment close --from-agent` reads",
  (env, { cwd, transcriptPath }) =>
    Effect.gen(function* () {
      const task = yield* threadTask(env)
      if (task === undefined || cwd === undefined || transcriptPath === undefined) return
      const report = lastMessage(yield* Effect.tryPromise(() => readFile(transcriptPath, "utf8")))
      if (report !== undefined)
        yield* saveReport(task.folder ?? cwd, env, task.assignmentId, report)
    }).pipe(Effect.ignore, Effect.as({})),
)
