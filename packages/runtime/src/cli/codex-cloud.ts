import { Data, Effect } from "effect"

import { exportCodexCloud } from "../setup/codex/cloud.ts"
import { booleanFlag, requiredFlag } from "./args.ts"
import type { Command } from "./types.ts"
import { cliVersion } from "./version.ts"

const USAGE = "setup codex cloud --output <path.zip> [--dry-run]"

class CodexCloudExportFailure extends Data.TaggedError("CodexCloudExportFailure")<{
  readonly message: string
}> {}

/** Agent-only preparation for a separate, native Codex Cloud startup. */
export const CODEX_CLOUD_EXPORT: Command = {
  path: ["setup", "codex", "cloud"],
  usage: USAGE,
  summary: "Export a HolyAgent skills ZIP for managed Codex Cloud",
  output: "One TOON document with export status, path, version, Cloud activation and next steps.",
  notes: [
    "--output is a new local ZIP path. Relative paths use the selected project directory. The parent directory must exist. Existing paths are kept.",
    "--dry-run plans the export without writing files. Neither mode connects to a workspace or changes a Codex profile.",
  ],
  flags: { output: "string", "dry-run": "boolean" },
  stateless: true,
  positionals: 0,
  run: ({ args, env, cwd, packageManifest }) =>
    Effect.gen(function* () {
      const output = yield* requiredFlag(args, "output", USAGE)
      const version = yield* cliVersion(packageManifest)
      return yield* exportCodexCloud(env, cwd, output, booleanFlag(args, "dry-run"), version).pipe(
        Effect.mapError(({ message }) => new CodexCloudExportFailure({ message })),
      )
    }),
}
