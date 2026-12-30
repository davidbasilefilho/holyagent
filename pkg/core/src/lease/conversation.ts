import { createHash } from "node:crypto"
import { readFileSync, statSync } from "node:fs"
import { mkdir, readFile } from "node:fs/promises"
import { basename, dirname, join, resolve } from "node:path"

import { Effect, Option, Schema } from "effect"

import { commitFile } from "../state/files.ts"

/** Where a job or a message of the person comes from; each key is absent where it is unknown. */
export const Conversation = Schema.Struct({
  /** The repository, the same for all of its work trees. */
  project: Schema.optionalKey(Schema.String),
  /** The session, for work in a folder outside the repository. */
  session: Schema.optionalKey(Schema.String),
})
/** A decoded {@link Conversation}. */
export type Conversation = typeof Conversation.Type

/** The conversation the person wrote to last. */
const SPOKEN = "spoken.json"

const decodeSpoken = Schema.decodeUnknownOption(Schema.fromJsonString(Conversation))

const keyOf = (text: string) => createHash("sha1").update(text).digest("hex").slice(0, 12)

/**
 * The git directory that the work trees of a folder's repository share, or undefined outside one.
 * Read from the files, with no git process, since a hook asks for it at every message.
 */
const gitDirectory = (folder: string): string | undefined => {
  for (let at = resolve(folder); ; at = dirname(at)) {
    const git = join(at, ".git")
    const found = statSync(git, { throwIfNoEntry: false })
    if (found?.isDirectory() === true) return git
    if (found?.isFile() === true) {
      const [, target] = /^gitdir: (.+)$/m.exec(readFileSync(git, "utf8")) ?? []
      // A work tree has its own part of the shared directory, under `worktrees`.
      return target === undefined
        ? undefined
        : resolve(at, target.trim()).replace(/\/worktrees\/[^/]+$/, "")
    }
    if (dirname(at) === at) return undefined
  }
}

/** The name of the project `folder` is in, the same in all of its work trees; undefined outside one. */
export const projectName = (folder: string): Effect.Effect<string | undefined> =>
  Effect.try(() => gitDirectory(folder)).pipe(
    Effect.map((git) => (git === undefined ? undefined : basename(dirname(git)))),
    Effect.orElseSucceed(() => undefined),
  )

/** The conversation of a session that works in `folder`, by keys that show neither. */
export const conversationOf = (
  folder: string,
  session: string | undefined,
): Effect.Effect<Conversation> =>
  Effect.try(() => gitDirectory(folder)).pipe(
    Effect.orElseSucceed(() => undefined),
    Effect.map((project) => ({
      ...(project === undefined ? {} : { project: keyOf(project) }),
      ...(session === undefined || session === "" ? {} : { session: keyOf(session) }),
    })),
  )

/** Keeps `conversation` as the one the person wrote to last, for the line of the heavy work. */
export const noteSpoken = (directory: string, conversation: Conversation) =>
  Effect.tryPromise(() => mkdir(directory, { recursive: true, mode: 0o700 })).pipe(
    Effect.andThen(commitFile(join(directory, SPOKEN), JSON.stringify(conversation))),
  )

/** The conversation the person wrote to last, or undefined before the first message. */
export const lastSpoken = (directory: string): Effect.Effect<Conversation | undefined> =>
  Effect.tryPromise(() => readFile(join(directory, SPOKEN), "utf8")).pipe(
    Effect.map((text) => Option.getOrUndefined(decodeSpoken(text))),
    Effect.orElseSucceed(() => undefined),
  )

/** Whether both are the same conversation, or of the same repository. */
export const sameConversation = (one: Conversation, other: Conversation | undefined): boolean =>
  (one.project !== undefined && one.project === other?.project) ||
  (one.session !== undefined && one.session === other?.session)
