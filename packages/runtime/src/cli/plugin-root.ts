import { appendFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import { fileExists, mainScript } from "@holyagent/core/platform/index.ts"
import { io } from "@holyagent/core/state/files.ts"
import { Effect } from "effect"

import type { Call } from "./types.ts"

/**
 * The installed Claude Code plugin folder, which the hook fills `${CLAUDE_PLUGIN_ROOT}` with:
 * `CLAUDE_PLUGIN_ROOT` when set, else the folder above the bundle's `scripts` folder when the
 * plugin's agent file is there (a run from source or a Pi install has none); otherwise undefined.
 */
export const claudeRootOf = (call: Pick<Call, "env">): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    const given = call.env.CLAUDE_PLUGIN_ROOT?.trim()
    if (given !== undefined && given !== "") return given
    const root = dirname(dirname(mainScript()))
    const present = yield* Effect.promise(() => fileExists(join(root, "agents", "holyagent.md")))
    return present ? root : undefined
  })

/**
 * Puts the plugin's `scripts` folder first on the PATH of the session's shell commands, its
 * specialists' included, so that `holyagent-cli` runs the CLI of the plugin the session loaded.
 * Claude Code runs the file `CLAUDE_ENV_FILE` names before each of them. A plugin's own `bin`
 * folder would do the same, but claude.ai refuses a plugin that has one.
 */
export const putOnPath = (env: Call["env"]) => {
  const { CLAUDE_PLUGIN_ROOT: root, CLAUDE_ENV_FILE: file } = env
  if (!root || !file) return Effect.void
  // Git Bash separates the PATH with `:`, so a drive is written its way: /c/ for C:/.
  const folder = `${root.replaceAll("\\", "/").replace(/^([A-Za-z]):\//, "/$1/")}/scripts`
  const quoted = `'${folder.replaceAll("'", "'\\''")}'`
  return io(file, () =>
    appendFile(
      file,
      `case ":$PATH:" in *:${quoted}:*) ;; *) export PATH=${quoted}:"$PATH" ;; esac\n`,
    ),
  )
}

/**
 * The folder of the plugin's method references, which a brief sends a specialist to by path;
 * undefined when the plugin is not found or holds none, and the brief then names no method file.
 */
export const methodsFolder = (call: Pick<Call, "env">): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    const root = yield* claudeRootOf(call)
    if (root === undefined) return undefined
    const folder = join(root, "skills", "methods", "references")
    const present = yield* Effect.promise(() => fileExists(join(folder, "reviewing.md")))
    return present ? folder : undefined
  })
