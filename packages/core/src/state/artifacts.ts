import { isAbsolute, join, resolve } from "node:path"

import { Effect } from "effect"

import { commitFile, readText } from "./files.ts"
import { localFile } from "./layout.ts"
import { spawn } from "./process.ts"
import { type Environment, gitEnvironment, resolveState } from "./tree.ts"

/** Locates a local untracked artifact for a validated Assignment id. */
export const artifactFile = (
  env: Environment,
  root: string,
  directory: string,
  kind: "briefs" | "reports",
  id: string,
) =>
  spawn("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: root,
    env: gitEnvironment(env),
  }).pipe(
    Effect.catchDefect(() => Effect.succeed({ code: -1, stdout: new Uint8Array(), stderr: "" })),
    Effect.map(({ code, stdout }) => {
      const common = new TextDecoder().decode(stdout).trim()
      return code === 0 && isAbsolute(common)
        ? join(resolve(common), "holyagent", kind, `${id}.md`)
        : localFile(directory, `${kind}/${id}.md`)
    }),
  )

/** Whether a text has the `evidence:` block a brief asks its report to end with. */
export const hasEvidence = (text: string): boolean => /^\s*evidence:\s*$/im.test(text)

/**
 * Keeps the last message of a T3 Code thread as the report of the Assignment it works on, beside
 * its brief, where `close --from-agent` reads it. Once a report is there, only a text with the
 * `evidence:` block a brief asks for replaces it, so an answer the user got in that thread
 * afterwards does not.
 */
export const saveReport = (cwd: string, env: Environment, id: string, text: string) =>
  Effect.gen(function* () {
    const { root, directory } = yield* resolveState(cwd, env, "peek", false)
    const path = yield* artifactFile(env, root, directory, "reports", id)
    if (hasEvidence(text) || (yield* readText(path)) === undefined)
      yield* commitFile(path, `${text.trim()}\n`)
  })
