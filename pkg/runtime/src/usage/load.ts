import { existsSync, statSync } from "node:fs"
import { join } from "node:path"

import { fileStat, globPaths, readByteRange } from "@holyagent/core/platform/index.ts"
import { claudeConfigDirectory, codexHome } from "@holyagent/core/setup/environment.ts"
import { piAgentDirectory } from "@holyagent/core/setup/pi-check.ts"
import { Effect } from "effect"

import { parseClaudeTranscript } from "./claude.ts"
import { parseCodexRollout } from "./codex.ts"
import type { ParsedSession } from "./event.ts"
import { parsePiSession } from "./pi.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The folders the hosts keep their session files in: Claude Code's `projects` folder in its
 * configuration folder (`CLAUDE_CONFIG_DIR`, else `~/.claude`), Pi's `sessions` folder in its agent
 * folder (`PI_CODING_AGENT_DIR` with tilde expansion, else `~/.pi/agent`), both as the setup and
 * doctor commands resolve them, and the `sessions` folder of `CODEX_HOME`, else `~/.codex`.
 */
export const sessionFolders = (env: Env) => ({
  claude: join(claudeConfigDirectory(env), "projects"),
  pi: join(piAgentDirectory(env), "sessions"),
  codex: join(codexHome(env), "sessions"),
})

/**
 * The most bytes of one session file that is read. A larger file is counted as unreadable, so one
 * runaway transcript cannot exhaust memory.
 */
export const MAX_SESSION_BYTES = 128 * 1024 * 1024

/** The session files read, and how many of the files found could not be. */
export interface LoadedSessions {
  readonly sessions: ReadonlyArray<ParsedSession>
  readonly unreadable: number
}

// `onlyFiles: false` lists a symlink with a session file's name too, so one that points at a FIFO or
// a device reaches the reader, which counts it as unreadable instead of the scan dropping it. A
// directory with that name is no session file, so it is left out rather than counted unreadable. The
// last file that tells of a request counts, so the order must not be the one the disk happens to give.
const files = (folder: string): Effect.Effect<ReadonlyArray<string>> =>
  existsSync(folder)
    ? Effect.try(() => [...globPaths("**/*.jsonl", folder)].sort()).pipe(
        Effect.orElseSucceed((): ReadonlyArray<string> => []),
        // Each path is checked on its own: one that cannot be measured (a symlink loop, a denied
        // path) stays in the list for the reader to count unreadable, and leaves the rest intact.
        Effect.flatMap((found) =>
          Effect.filter(found, (file) =>
            Effect.try(
              () => statSync(file, { throwIfNoEntry: false })?.isDirectory() !== true,
            ).pipe(Effect.orElseSucceed(() => true)),
          ),
        ),
      )
    : Effect.succeed([])

/**
 * The text of a session file, or undefined when it is not a regular file (a FIFO or a device, which
 * would block or never end, or a symlink to one), is over `maxBytes` or cannot be read. The file is
 * measured before it is opened and read through a `maxBytes` window, so a file that grows or
 * changes after the check still costs no more than the cap.
 */
const readText = (file: string, maxBytes: number): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    const stat = yield* Effect.tryPromise(() => fileStat(file))
    if (!stat.isFile() || stat.size > maxBytes) return undefined
    const bytes = yield* Effect.tryPromise(() => readByteRange(file, 0, maxBytes + 1))
    return bytes.byteLength > maxBytes ? undefined : new TextDecoder().decode(bytes)
  }).pipe(Effect.orElseSucceed((): string | undefined => undefined))

const readSessions = (
  folder: string,
  parse: (text: string) => ParsedSession,
  maxBytes: number,
): Effect.Effect<LoadedSessions> =>
  Effect.gen(function* () {
    // One file at a time, so memory holds one file's text, never all of them.
    const read = yield* Effect.forEach(yield* files(folder), (file) =>
      readText(file, maxBytes).pipe(
        Effect.map((text): ParsedSession | undefined =>
          text === undefined ? undefined : parse(text),
        ),
      ),
    )
    return {
      sessions: read.filter((session) => session !== undefined),
      unreadable: read.filter((session) => session === undefined).length,
    }
  })

/**
 * Reads the Claude Code transcripts, the Pi session files and the Codex rollouts that are on this
 * machine (see {@link sessionFolders}), skipping a host with no folder. Reads local files only. A
 * file that cannot be read, is not a regular file or is over `maxBytes` is counted in `unreadable`
 * and does not stop the others.
 */
export const loadSessions = (
  env: Env,
  maxBytes = MAX_SESSION_BYTES,
): Effect.Effect<LoadedSessions> =>
  Effect.gen(function* () {
    const folders = sessionFolders(env)
    const claude = yield* readSessions(folders.claude, parseClaudeTranscript, maxBytes)
    const pi = yield* readSessions(folders.pi, parsePiSession, maxBytes)
    const codex = yield* readSessions(folders.codex, parseCodexRollout, maxBytes)
    return {
      sessions: [...claude.sessions, ...pi.sessions, ...codex.sessions],
      unreadable: claude.unreadable + pi.unreadable + codex.unreadable,
    }
  })
