import { readFile } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Option, Schema } from "effect"

import { AGY_T3_WORDS, inT3AgyThread, t3Rules } from "../instructions/t3-code.ts"
import { AGY_MESSAGE_BYTES } from "../setup/agy/instructions.ts"
import { stdin } from "./stdin.ts"
import { Bare, type Command } from "./types.ts"

/** The part of `agy`'s hook payload that tells a subagent from the conversation that started it. */
const Conversation = Schema.Struct({
  conversationId: Schema.optionalKey(Schema.String),
  rootConversationId: Schema.optionalKey(Schema.String),
})

const decodeConversation = Schema.decodeUnknownOption(Schema.fromJsonString(Conversation))

/** Whether the payload is a subagent's: its root conversation is another one. */
const isSubagent = (payload: string): boolean =>
  Option.exists(
    decodeConversation(payload),
    ({ conversationId, rootConversationId }) =>
      rootConversationId !== undefined && rootConversationId !== conversationId,
  )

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
 * The messages the hook adds to an `agy` conversation. `rootText` is the text of the plugin's root
 * agent.
 *
 * - A subagent gets nothing, as its own file holds its rules.
 * - A T3 Code thread gets the root's text itself with the T3 Code rules. T3 Code starts `agy` with no
 *   agent, and a model that opens on a simple question skips a file it is told to read. The T3 Code
 *   rules come in the first message, ahead of the root's sections.
 * - A terminal gets the takeover line.
 */
export const agySessionContext = (
  env: Readonly<Record<string, string | undefined>>,
  payload = "",
  rootText?: string,
): ReadonlyArray<string> => {
  if (isSubagent(payload)) return []
  const folder = env["PLUGIN_ROOT"] || undefined
  if (!inT3AgyThread(env)) return folder === undefined ? [] : [takeover(folder)]
  const t3 = t3Rules(AGY_T3_WORDS)
  if (rootText !== undefined)
    return messages(
      `You are the HolyAgent root in this conversation. These are your rules.\n\n${t3}\n\n${rootText}`,
    )
  return folder === undefined ? [t3] : [`${takeover(folder)}\n\n${t3}`]
}

/** The body of the plugin's root agent, without its front matter; undefined when it is not there. */
const readRootText = (folder: string | undefined) =>
  folder === undefined || folder === ""
    ? Effect.succeed(undefined)
    : Effect.tryPromise(() => readFile(rootFile(folder), "utf8")).pipe(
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
    "SessionStart of the Antigravity CLI: give the main thread the root agent's rules, or the line that makes it read them, and add the rules for working in T3 Code when it started the conversation",
  hosts: ["agy"],
  output: "the JSON agy reads: the steps to add, or an empty object",
  flags: {},
  positionals: 0,
  stateless: true,
  run: ({ env }) =>
    Effect.gen(function* () {
      // The agent surface keeps a model's open pipe from blocking a command and so never reads stdin;
      // this one is `agy`'s to call, and the payload is there.
      const payload = yield* stdin.pipe(Effect.orElseSucceed(() => ""))
      const rootText = inT3AgyThread(env) ? yield* readRootText(env["PLUGIN_ROOT"]) : undefined
      const context = agySessionContext(env, payload, rootText)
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
