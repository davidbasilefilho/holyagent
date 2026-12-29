import { dirname } from "node:path"
import { fileURLToPath } from "node:url"

import { fileExists } from "@holyagent/core/platform/index.ts"
import { Effect } from "effect"

import { PI_ROOT_PLACEHOLDER } from "../pi/bun-flags.ts"
import { booleanFlag } from "./args.ts"
import { claudeRootOf } from "./plugin-root.ts"
import { type Call, type Command, Verbatim } from "./types.ts"

// The usage and meter modules load only when their command runs, so no bundle that merely lists
// the commands carries them.
const usageModules = () =>
  Effect.all([
    Effect.promise(() => import("../usage/load.ts")),
    Effect.promise(() => import("../usage/report.ts")),
  ])

const meterModule = () => Effect.promise(() => import("../instructions/meter.ts"))

/**
 * The installed Pi package folder the CLI runs from: the one the public launcher supplied, else the
 * folder of the `holyagent` package manifest beside the entry, when that file is there (a Claude
 * Code plugin has none); otherwise the placeholder the Pi context text carries unfilled.
 */
const piRootOf = (call: Call) =>
  Effect.gen(function* () {
    if (call.installedPackageRoot !== undefined) return call.installedPackageRoot
    const manifest = call.packageManifest
    if (manifest === undefined) return PI_ROOT_PLACEHOLDER
    const present = yield* Effect.promise(() => fileExists(manifest))
    return present ? dirname(fileURLToPath(manifest)) : PI_ROOT_PLACEHOLDER
  })

/** The `telemetry usage` and `telemetry context` commands. */
export const USAGE_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["telemetry", "usage"],
    usage: "telemetry usage [--json]",
    summary:
      "Total the tokens the Claude Code, Pi and Codex session files on this machine record, per provider and model, with per-turn averages and cumulative series",
    output:
      "the report as text, or with --json as indented JSON; both are the text of stdout (on the agent CLI, inside the TOON result)",
    notes: [
      "reads the local session files of the current user (`CLAUDE_CONFIG_DIR` or ~/.claude, `PI_CODING_AGENT_DIR` or ~/.pi/agent, `CODEX_HOME` or ~/.codex); nothing is sent anywhere and no provider is called",
      "a session file that is not a regular file (a FIFO or device) or is over 128 MiB is not read and is counted as unreadable",
      "the output holds counts, timestamps and provider and model names only: no message text, path or other content of a session",
    ],
    flags: { json: "boolean" },
    stateless: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const [{ loadSessions }, report] = yield* usageModules()
        const { sessions, unreadable } = yield* loadSessions(call.env)
        const made = report.usageReport(sessions, unreadable)
        const text = booleanFlag(call.args, "json")
          ? report.renderUsageJson(made)
          : report.renderUsageText(made)
        return new Verbatim(`${text}\n`, "", 0)
      }),
  },
  {
    path: ["telemetry", "context"],
    usage: "telemetry context [--json]",
    summary:
      "Measure the text a session start injects for each model family and harness against the context budget",
    output:
      "the meter as text, or with --json as indented JSON; both are the text of stdout (on the agent CLI, inside the TOON result)",
    notes: [
      "Pi's sizes use the installed package folder when this CLI runs from one (its length changes the size of the core), else the unfilled placeholder",
      "the Claude row uses the plugin folder (`CLAUDE_PLUGIN_ROOT`, or the folder of the bundle when it is the plugin's) in place of ${CLAUDE_PLUGIN_ROOT}, else it is measured unfilled and the output says so",
    ],
    flags: { json: "boolean" },
    stateless: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const meter = yield* meterModule()
        // Without a plugin folder the meter measures the placeholder and says so.
        const measured = meter.contextMeter(yield* piRootOf(call), yield* claudeRootOf(call))
        const text = booleanFlag(call.args, "json")
          ? meter.renderMeterJson(measured)
          : meter.renderMeterText(measured)
        return new Verbatim(`${text}\n`, "", 0)
      }),
  },
]
