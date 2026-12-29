import { SetupFailure } from "@holyagent/core/setup/errors.ts"
import { agentScreen, describeScreen } from "@holyagent/core/setup/screen.ts"
import { Effect } from "effect"

import type { Command } from "./types.ts"

/**
 * `machine`: what agents find on this machine. The program in Blood (`pkg/machine`) answers it
 * before this runs, so what is here is the help, and where that program is not ready the screen
 * alone.
 */
export const MACHINE_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["machine"],
    usage: "machine [--json]",
    summary:
      "Show what agents find on this machine: the screen they can use, the agents and their versions, browsers, Chromium, package runners and device toolchains",
    output:
      "the overview as text, or with --json as indented JSON; both are the text of stdout (on the agent CLI, inside the TOON result)",
    notes: [
      "read-only: it asks the agents and SDK tools for versions and states, at most 10 seconds for each, and changes nothing",
      "the screen is the one the system gives agents, as an MCP server or as shell commands, else the desktop of the person, else none; a system names its commands as `agent-screen: <command>` in the header of a skill",
      "what could not be told is null or `unknown`",
    ],
    flags: { json: "boolean" },
    stateless: true,
    positionals: 0,
    run: ({ env, cwd }) =>
      Effect.sync(() => describeScreen(agentScreen(env, cwd))).pipe(
        Effect.flatMap((screen) =>
          Effect.fail(
            new SetupFailure({
              message: `The look at the whole machine needs the HolyAgent program, which is not ready here. Screen for agents: ${screen}. \`holyagent doctor\` checks the rest`,
            }),
          ),
        ),
      ),
  },
]
