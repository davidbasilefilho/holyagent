import { Data, Effect } from "effect"

import { exportCodexCloud } from "../setup/codex/cloud.ts"
import { booleanFlag, requiredFlag } from "./args.ts"
import type { Command } from "./types.ts"
import { cliVersion } from "./version.ts"

const USAGE = "setup codex cloud --output <path.zip> [--dry-run] [--reuse-identical]"

class CodexCloudExportFailure extends Data.TaggedError("CodexCloudExportFailure")<{
  readonly message: string
}> {}

/** Agent-only preparation for a separate, native Codex Cloud startup. */
export const CODEX_CLOUD_EXPORT: Command = {
  path: ["setup", "codex", "cloud"],
  usage: USAGE,
  summary: "Export a HolyAgent skills ZIP for managed Codex Cloud",
  output:
    "One TOON document with disk archive status, version, digest, skill inventory and next steps.",
  notes: [
    "--output is a local ZIP path with an existing parent. Relative paths use the selected project directory. Existing paths are never replaced.",
    "--reuse-identical accepts only a regular unaliased ZIP whose bytes match this installed version.",
    "--dry-run never writes. With --reuse-identical it can verify a previously prepared ZIP. No mode registers or loads a plugin.",
  ],
  flags: { output: "string", "dry-run": "boolean", "reuse-identical": "boolean" },
  stateless: true,
  positionals: 0,
  run: ({ args, env, cwd, packageManifest }) =>
    Effect.gen(function* () {
      const output = yield* requiredFlag(args, "output", USAGE)
      const version = yield* cliVersion(packageManifest)
      return yield* exportCodexCloud(
        env,
        cwd,
        output,
        booleanFlag(args, "dry-run"),
        version,
        booleanFlag(args, "reuse-identical"),
      ).pipe(Effect.mapError(({ message }) => new CodexCloudExportFailure({ message })))
    }),
}
