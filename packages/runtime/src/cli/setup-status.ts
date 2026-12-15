import { Effect } from "effect"

import type { Command } from "./types.ts"

/**
 * `setup status`: the read-only half of the Claude Code setup skill. It lists what setup still has
 * open, which the SessionStart hook names in one line, and for each question what is known, the
 * options with their flags and the facts the person must hear, so the agent words the questions
 * itself. It is on the agent CLI as well as the plugin's own entry; the logic loads on use.
 */
export const SETUP_STATUS: Command = {
  path: ["setup", "status"],
  usage: "setup status",
  summary:
    "Show what Claude Code setup still has open: missing items setup repairs by itself and the questions only the user can answer (telemetry, and in a claude.ai cloud session the release channel), each with what is known, the options with their flags and what to tell the user",
  notes: [
    "read-only: nothing is installed, written or changed; the telemetry entry runs `gh` only to read the account's holyagent-telemetry repository and whether other machines record into it, and says so when gh is missing or not signed in",
    "the SessionStart hook finds the same items in-process, without running gh or any other process",
    "ask the questions through the question tool, then apply the answers with the flags of `setup` (see its help)",
  ],
  flags: {},
  stateless: true,
  positionals: 0,
  run: ({ env, cwd }) =>
    Effect.promise(() => import("../setup/status.ts")).pipe(
      Effect.flatMap(({ setupStatus }) => setupStatus(env, cwd)),
    ),
}
