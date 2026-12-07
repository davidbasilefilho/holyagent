import { existsSync, statSync } from "node:fs"
import { join } from "node:path"

import { Effect } from "effect"

import { claudeConfigDirectory } from "../setup/environment.ts"
import { piAgentDirectory } from "../setup/pi-check.ts"
import { parseClaudeTranscript } from "./claude.ts"
import type { ParsedSession } from "./event.ts"
import { parsePiSession } from "./pi.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The folders the hosts keep their session files in: Claude Code's `projects` folder in its
 * configuration folder (`CLAUDE_CONFIG_DIR`, else `~/.claude`) and Pi's `sessions` folder in its
 * agent folder (`PI_CODING_AGENT_DIR` with tilde expansion, else `~/.pi/agent`), both as the setup
 * and doctor commands resolve them.
 */
export const sessionFolders = (env: Env): { readonly claude: string; readonly pi: string } => ({
  claude: join(claudeConfigDirectory(env), "projects"),
  pi: join(piAgentDirectory(env), "sessions"),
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
// directory with that name is no session file, so it is left out rather than counted unreadable.
const files = (folder: string): Effect.Effect<ReadonlyArray<string>> =>
  existsSync(folder)
    ? Effect.try(() => [
        ...new Bun.Glob("**/*.jsonl").scanSync({ cwd: folder, absolute: true, onlyFiles: false }),
      ]).pipe(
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
    const stat = yield* Effect.tryPromise(() => Bun.file(file).stat())
    if (!stat.isFile() || stat.size > maxBytes) return undefined
    const bytes = yield* Effect.tryPromise(() =>
      Bun.file(file)
        .slice(0, maxBytes + 1)
        .bytes(),
    )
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
 * Reads the Claude Code transcripts and the Pi session files that are on this machine (see
 * {@link sessionFolders}), skipping a host with no folder. Reads local files only. A file that
 * cannot be read, is not a regular file or is over `maxBytes` is counted in `unreadable` and does
 * not stop the others.
 */
export const loadSessions = (
  env: Env,
  maxBytes = MAX_SESSION_BYTES,
): Effect.Effect<LoadedSessions> =>
  Effect.gen(function* () {
    const folders = sessionFolders(env)
    const claude = yield* readSessions(folders.claude, parseClaudeTranscript, maxBytes)
    const pi = yield* readSessions(folders.pi, parsePiSession, maxBytes)
    return {
      sessions: [...claude.sessions, ...pi.sessions],
      unreadable: claude.unreadable + pi.unreadable,
    }
  })
