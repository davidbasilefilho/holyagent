import { copyFile, mkdir, readdir, readFile, realpath, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"

import { Effect, Option, Schema } from "effect"

import type { AgentTranscript } from "./metrics.ts"

/** The folder, inside a run's folder, that holds the copies of its subagents' transcripts. */
export const SUBAGENTS_DIR = "subagents"

/** The transcript of one subagent: `agent-<id>.jsonl`, with `agent-<id>.meta.json` beside it. */
const TRANSCRIPT = /^agent-([A-Za-z0-9_-]+)\.jsonl$/
const META = /^agent-[A-Za-z0-9_-]+\.meta\.json$/

/**
 * The folder where Claude Code keeps its session folders, `projects/` of its configuration folder
 * (`CLAUDE_CONFIG_DIR`, else `~/.claude`).
 *
 * @example
 *   projectsDirectory({}) // "/home/me/.claude/projects"
 */
export const projectsDirectory = (env: Readonly<Record<string, string | undefined>>) =>
  join(env["CLAUDE_CONFIG_DIR"] ?? join(homedir(), ".claude"), "projects")

/**
 * The name Claude Code gives the folder of a project: its path with every character that is not a
 * letter or a digit made a dash.
 *
 * @example
 *   projectFolderName("/root/round/run/workspace") // "-root-round-run-workspace"
 */
export const projectFolderName = (cwd: string) => cwd.replaceAll(/[^A-Za-z0-9]/g, "-")

const unreadable = () => Effect.succeed([] as Array<string>)

const names = (directory: string) =>
  Effect.tryPromise(() => readdir(directory)).pipe(Effect.catch(unreadable))

const sizeOf = (path: string) =>
  Effect.tryPromise(async () => (await stat(path)).size).pipe(Effect.orElseSucceed(() => undefined))

/**
 * Copies the transcripts of the subagents of the session that ran in `cwd`, from
 * `<projects>/<project>/<session>/subagents/`, into `to`, taking a file again when its size changed
 * since the last copy. Claude Code removes the transcripts when a session ends without persistence
 * (only the `meta.json` files stay), so the harness calls this while the session runs and once more
 * after it, and metrics read the copies. It is best effort: a folder or file that cannot be read or
 * written is skipped, and the transcripts missing at the end are what the metrics report as
 * `missing`. Gives the number of files it copied.
 */
export const copyTranscripts = (projects: string, cwd: string, to: string) =>
  Effect.gen(function* () {
    // The session's folder is named for the working directory as Claude Code resolved it, which may
    // go through a symlink the path given to the session does not show.
    const resolved = yield* Effect.tryPromise(() => realpath(cwd)).pipe(
      Effect.orElseSucceed(() => cwd),
    )
    let copied = 0
    for (const project of new Set([projectFolderName(cwd), projectFolderName(resolved)])) {
      for (const session of yield* names(join(projects, project))) {
        const folder = join(projects, project, session, "subagents")
        for (const file of yield* names(folder)) {
          if (!TRANSCRIPT.test(file) && !META.test(file)) continue
          const source = join(folder, file)
          const target = join(to, file)
          const size = yield* sizeOf(source)
          if (size === undefined || size === (yield* sizeOf(target))) continue
          const done = yield* Effect.tryPromise(async () => {
            await mkdir(to, { recursive: true })
            await copyFile(source, target)
          }).pipe(
            Effect.as(true),
            Effect.orElseSucceed(() => false),
          )
          if (done) copied += 1
        }
      }
    }
    return copied
  })

const Meta = Schema.Struct({ agentType: Schema.optionalKey(Schema.String) })

// The host writes this file and adds fields between versions; only the type is read.
const metaType = Schema.decodeUnknownOption(Schema.fromJsonString(Meta), {
  onExcessProperty: "ignore",
})

/**
 * The transcripts copied into a run's `subagents/` folder, each with its agent's type from the
 * `meta.json` beside it; empty when the folder is not there.
 */
export const readTranscripts = (directory: string) =>
  Effect.gen(function* () {
    const found: Array<AgentTranscript> = []
    for (const file of (yield* names(directory)).toSorted()) {
      const id = TRANSCRIPT.exec(file)?.[1]
      if (id === undefined) continue
      const text = yield* Effect.tryPromise(() => readFile(join(directory, file), "utf8")).pipe(
        Effect.orElseSucceed(() => undefined),
      )
      if (text === undefined) continue
      const meta = yield* Effect.tryPromise(() =>
        readFile(join(directory, `agent-${id}.meta.json`), "utf8"),
      ).pipe(Effect.orElseSucceed(() => undefined))
      const type = meta === undefined ? undefined : Option.getOrUndefined(metaType(meta))?.agentType
      found.push({ agentId: id, type, text })
    }
    return found
  })
