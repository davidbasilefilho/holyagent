import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"

import { Effect } from "effect"

import { parseClaudeTranscript } from "./claude.ts"
import type { ParsedSession } from "./event.ts"
import { parsePiSession } from "./pi.ts"

type Env = Readonly<Record<string, string | undefined>>

const set = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim()
  return trimmed === undefined || trimmed === "" ? undefined : trimmed
}

/**
 * The folders the hosts keep their session files in: Claude Code's `projects` folder in its
 * configuration folder (`CLAUDE_CONFIG_DIR`, else `~/.claude`) and Pi's `sessions` folder in its
 * agent folder (`PI_CODING_AGENT_DIR`, else `~/.pi/agent`).
 */
export const sessionFolders = (env: Env): { readonly claude: string; readonly pi: string } => {
  const home = set(env.HOME) ?? homedir()
  const pi = set(env.PI_CODING_AGENT_DIR)
  return {
    claude: join(set(env.CLAUDE_CONFIG_DIR) ?? join(home, ".claude"), "projects"),
    pi: join(pi === undefined ? join(home, ".pi", "agent") : resolve(pi), "sessions"),
  }
}

/** The session files read, and how many of the files found could not be. */
export interface LoadedSessions {
  readonly sessions: ReadonlyArray<ParsedSession>
  readonly unreadable: number
}

const files = (folder: string): Effect.Effect<ReadonlyArray<string>> =>
  existsSync(folder)
    ? Effect.try(() => [
        ...new Bun.Glob("**/*.jsonl").scanSync({ cwd: folder, absolute: true }),
      ]).pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []))
    : Effect.succeed([])

const readSessions = (
  folder: string,
  parse: (text: string) => ParsedSession,
): Effect.Effect<LoadedSessions> =>
  Effect.gen(function* () {
    const read = yield* Effect.forEach(yield* files(folder), (file) =>
      Effect.tryPromise(() => Bun.file(file).text()).pipe(
        Effect.map((text): ParsedSession | undefined => parse(text)),
        Effect.orElseSucceed((): ParsedSession | undefined => undefined),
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
 * cannot be read is counted in `unreadable` and does not stop the others.
 */
export const loadSessions = (env: Env): Effect.Effect<LoadedSessions> =>
  Effect.gen(function* () {
    const folders = sessionFolders(env)
    const claude = yield* readSessions(folders.claude, parseClaudeTranscript)
    const pi = yield* readSessions(folders.pi, parsePiSession)
    return {
      sessions: [...claude.sessions, ...pi.sessions],
      unreadable: claude.unreadable + pi.unreadable,
    }
  })
