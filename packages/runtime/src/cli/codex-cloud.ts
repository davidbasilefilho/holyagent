import { isAbsolute } from "node:path"

import { Data, Effect } from "effect"

import { nativeEnvValue } from "../../../core/src/setup/environment.ts"
import { booleanFlag, stringFlag } from "./args.ts"
import { Usage } from "./errors.ts"
import type { Command } from "./types.ts"
import { cliVersion } from "./version.ts"

const USAGE = "setup codex cloud [--instructions | --apply | --output <path.zip>] [--dry-run]"
const guide = "https://github.com/davidbasilefilho/holyagent/blob/dev/docs/install/codex-cloud.md"

class CodexCloudExportFailure extends Data.TaggedError("CodexCloudExportFailure")<{
  readonly message: string
}> {}

class CodexCloudProfileFailure extends Data.TaggedError("CodexCloudProfileFailure")<{
  readonly message: string
}> {}

/**
 * Instructions, explicit profile setup, or a portable skills archive for Codex Cloud. The setup
 * modules load when a mode needs them, not when the command is listed: the agent CLI lists it in
 * its help, and the plugin's build keeps those modules in chunks that a start does not load.
 */
export const CODEX_CLOUD_SETUP: Command = {
  path: ["setup", "codex", "cloud"],
  usage: USAGE,
  summary:
    "Prepare a Codex Cloud environment or configure its selected native profile (experimental, untested in Codex Cloud)",
  output: "One TOON document. Profile setup never reports managed runtime activation.",
  notes: [
    "With no flags or --instructions, show the environment preparation steps without writing files.",
    "--apply runs non-interactive native Codex setup against the absolute CODEX_HOME selected by the environment. It does not install Codex, run the bootstrap again or launch an agent session.",
    "--output is a new local ZIP path. Relative paths use the selected project directory. The parent directory must exist. Existing paths are kept.",
    "--dry-run with --apply or --output previews without writing files.",
  ],
  flags: { instructions: "boolean", apply: "boolean", output: "string", "dry-run": "boolean" },
  stateless: true,
  positionals: 0,
  run: ({ args, env, cwd, packageManifest, installedPackageRoot }) =>
    Effect.gen(function* () {
      const instructions = booleanFlag(args, "instructions")
      const apply = booleanFlag(args, "apply")
      const output = stringFlag(args, "output")
      const dryRun = booleanFlag(args, "dry-run")
      if (
        (instructions && (apply || output !== undefined)) ||
        (apply && output !== undefined) ||
        (dryRun && !apply && output === undefined)
      )
        return yield* new Usage({
          message: "Choose one Cloud mode. --dry-run requires --apply or --output.",
          hint: `Usage: holyagent-cli ${USAGE}`,
        })
      const version = yield* cliVersion(packageManifest)
      if (output !== undefined) {
        const { exportCodexCloud } = yield* Effect.promise(() => import("../setup/codex/cloud.ts"))
        return yield* exportCodexCloud(env, cwd, output, dryRun, version).pipe(
          Effect.mapError(({ message }) => new CodexCloudExportFailure({ message })),
        )
      }
      if (!apply)
        return {
          status: "instructions",
          version,
          guide,
          cloudActivation: "unverified",
          steps: [
            "Use the Install script in the existing personal Cloud environment. Keep the Start skill and other settings.",
            `Either add the one pinned line that runs holyagent setup codex --cloud --non-interactive from the home directory (${guide}#the-setup-script-line); it prepares CODEX_HOME, else ~/.codex, and a failed step does not fail the run. Or follow the installer steps below.`,
            "Installer: install holyagent from the public npm registry with the selected channel, using Bun first and npm as a fallback.",
            "Installer: when the environment supplies a CODEX_HOME used by managed startup, run holyagent-cli setup codex cloud --apply (or add --dry-run to preview).",
            "Check the setup log, save and publish the snapshot. Verify the native profile and skills in a new managed task.",
          ],
        }
      const home = nativeEnvValue(env, "CODEX_HOME")
      if (!home || !isAbsolute(home))
        return yield* new Usage({
          message:
            "Cloud profile setup requires an absolute CODEX_HOME supplied by the environment.",
          hint: "Use the environment's startup profile. Cloud setup does not fall back to a local home.",
        })
      const { codexPlan } = yield* Effect.promise(() => import("./setup.ts"))
      const report = yield* codexPlan(
        args,
        env,
        cwd,
        installedPackageRoot,
        dryRun,
        undefined,
        undefined,
        undefined,
        undefined,
        true,
        true,
      )
      if (!report.ok)
        return yield* new CodexCloudProfileFailure({
          message: report.lines.filter((line) => line.startsWith("! ")).join("\n"),
        })
      return {
        status: dryRun ? "preview" : "profile-configured",
        version,
        codexHome: home,
        cloudActivation: "unverified",
        steps: [
          ...report.lines,
          "~ Verify anonymous ctx7 in the global bootstrap and in the new task.",
        ],
      }
    }),
}
