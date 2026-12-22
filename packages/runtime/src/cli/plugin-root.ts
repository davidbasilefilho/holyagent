import { dirname, join } from "node:path"

import { Effect } from "effect"

import { fileExists, mainScript } from "../../../core/src/platform/index.ts"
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
