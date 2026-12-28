import { existsSync } from "node:fs"
import { readdir } from "node:fs/promises"
import { join, relative } from "node:path"

import { toPosix } from "@holyagent/core/domain/paths.ts"
import { Data, Effect } from "effect"

import { type Family, INSTRUCTIONS_ROOT, SHARED_FOLDER } from "./families.ts"

/** A folder of instruction files could not be read or written. */
export class InstructionsError extends Data.TaggedError("InstructionsError")<{
  readonly path: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.path}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}

/** The folders and the files below a folder, as `/`-separated paths relative to it, sorted. */
export interface Tree {
  readonly directories: ReadonlyArray<string>
  readonly files: ReadonlyArray<string>
}

/**
 * Lists everything below `directory`; fails with InstructionsError when it cannot be read. With
 * `plain`, dotfiles and symbolic links are left out, with everything below them, so a tree that
 * ships as it is carries no hidden or linked file.
 */
export const listTree = (
  directory: string,
  options: { readonly plain?: boolean } = {},
): Effect.Effect<Tree, InstructionsError> =>
  Effect.tryPromise({
    try: () => readdir(directory, { recursive: true, withFileTypes: true }),
    catch: (cause) => new InstructionsError({ path: directory, cause }),
  }).pipe(
    Effect.map((entries) => {
      const listed = entries.map((entry) => ({
        entry,
        path: toPosix(relative(directory, join(entry.parentPath, entry.name))),
      }))
      const skipped = options.plain
        ? listed.filter(({ entry }) => entry.name.startsWith(".") || entry.isSymbolicLink())
        : []
      const kept = listed.filter(
        ({ path }) =>
          !skipped.some((hidden) => path === hidden.path || path.startsWith(`${hidden.path}/`)),
      )
      const paths = (directories: boolean) =>
        kept
          .filter(({ entry }) => entry.isDirectory() === directories)
          .map(({ path }) => path)
          .toSorted()
      return { directories: paths(true), files: paths(false) }
    }),
  )

/**
 * The files a family gives below `folder`, as sorted `/`-separated paths relative to it: the shared
 * ones and the family's own. `familyFile` says where each one is.
 */
export const listFamily = (
  family: Family,
  folder: string,
  root: string = INSTRUCTIONS_ROOT,
  options: { readonly plain?: boolean } = {},
): Effect.Effect<ReadonlyArray<string>, InstructionsError> =>
  Effect.gen(function* () {
    const { files } = yield* listTree(join(root, SHARED_FOLDER, folder), options)
    const own = join(root, family, folder)
    return existsSync(own)
      ? [...new Set([...files, ...(yield* listTree(own, options)).files])].toSorted()
      : files
  })
