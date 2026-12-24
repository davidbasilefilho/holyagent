import { join } from "node:path"

import { Effect } from "effect"

import { AGY_T3_WORDS, inT3AgyThread, t3Rules } from "../instructions/t3-code.ts"
import { Bare, type Command } from "./types.ts"

/**
 * The line that sends a main thread to the root's text. `agy` has no setting for the agent a
 * conversation starts with, and T3 Code starts it with none, so this is how a session that was not
 * started with `--agent holyagent` gets the rules. The hook also runs for a subagent and cannot
 * tell it apart, so the line says who it is not for.
 */
const takeover = (root: string): string =>
  `HolyAgent is installed. If your instructions already hold the HolyAgent root rules, or another agent started you, skip this paragraph. Otherwise you are its root: your first tool call in this conversation is \`read_file\` of \`${join(root, "agents", "holyagent.md")}\`, before any answer, search or edit. It holds your rules: read it whole, in one call, and follow it in place of this line.`

/**
 * The context of an `agy` conversation's start: the takeover line, which needs the plugin folder
 * `agy` names in `PLUGIN_ROOT`, and the T3 Code rules in a T3 Code thread.
 */
export const agySessionContext = (
  env: Readonly<Record<string, string | undefined>>,
): string | undefined => {
  const root = env["PLUGIN_ROOT"]
  const parts = [
    ...(root === undefined || root === "" ? [] : [takeover(root)]),
    ...(inT3AgyThread(env) ? [t3Rules(AGY_T3_WORDS)] : []),
  ]
  return parts.length === 0 ? undefined : parts.join("\n\n")
}

/**
 * The hook the Antigravity plugin runs at the start of a conversation. It belongs to the agent CLI,
 * which is the command `agy`'s users have on PATH, and prints one line of JSON with no TOON around
 * it, since `agy` reads the output.
 */
export const AGY_SESSION_START: Command = {
  path: ["hook", "agy-session-start"],
  usage: "hook agy-session-start",
  summary:
    "SessionStart of the Antigravity CLI: add the line that makes the main thread read the root agent's file, and the rules for working in T3 Code when it started the conversation",
  hosts: ["agy"],
  output: "the JSON agy reads: the steps to add, or an empty object",
  flags: {},
  positionals: 0,
  stateless: true,
  run: ({ env }) => {
    const text = agySessionContext(env)
    return Effect.succeed(
      new Bare(
        JSON.stringify(
          text === undefined ? {} : { injectSteps: [{ systemMessage: { systemMessage: text } }] },
        ),
      ),
    )
  },
}
