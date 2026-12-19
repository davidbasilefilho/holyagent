import { Clock, Effect, Schema } from "effect"

import type { Intent } from "../domain/intent.ts"
import { Revision, Text } from "../domain/primitives.ts"
import { commitFile, encodeJson, readJson } from "./files.ts"
import { localFile } from "./layout.ts"
import { ensureLocalDirectory } from "./local.ts"

// A catch-up that drops a task leaves a mark per Intent under `local/drops`, where version control
// never looks: the request that started it, the revision it applied to, when, and the branches it
// may delete, frozen at that moment so a branch recorded afterwards is never covered. The destructive Git
// hook reads it to tell the clean-up of a task from other Git, so the mark means nothing on another
// clone, and a file replaced through a rename reads as the old mark or the new, never half.

const DropFile = Schema.Struct({
  revision: Revision,
  at: Schema.Number,
  request: Text,
  branches: Schema.Array(Text),
})

/**
 * How long a drop mark counts after it was made. A drop is a few commands, so an hour is long
 * enough to finish one, and a mark that nobody settled stops licensing destructive Git without
 * anyone having to remember it.
 */
export const DROP_WINDOW_MS = 60 * 60 * 1000

/** The file that holds the drop mark of an Intent. */
const dropFile = (directory: string, intentId: string) =>
  localFile(directory, `drops/${intentId}.json`)

/**
 * Marks the Intent as being dropped by a catch-up the user asked for, in the user's words, with the
 * `branches` that clean-up may delete (see `droppableBranches`). A second mark replaces the first,
 * with its own branches, and starts the hour again.
 */
export const markDrop = (
  directory: string,
  intent: Pick<Intent, "id" | "revision">,
  request: string,
  branches: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    yield* ensureLocalDirectory(directory)
    yield* commitFile(
      dropFile(directory, intent.id),
      yield* encodeJson(DropFile, {
        revision: intent.revision,
        at: yield* Clock.currentTimeMillis,
        request,
        branches,
      }),
    )
  })

/**
 * The branches a drop of the Intent may delete, as frozen when it was marked, while it is in
 * progress: less than {@link DROP_WINDOW_MS} ago, at the revision the Intent still has, so closing
 * and reopening the Intent or a material update ends the drop. Undefined when no drop is in
 * progress; a missing mark reads as none, and a mark that cannot be read is an error.
 */
export const droppedBranches = (directory: string, intent: Pick<Intent, "id" | "revision">) =>
  readJson(DropFile, dropFile(directory, intent.id)).pipe(
    Effect.zip(Clock.currentTimeMillis),
    Effect.map(([mark, now]) =>
      mark !== undefined && mark.revision === intent.revision && now - mark.at < DROP_WINDOW_MS
        ? mark.branches
        : undefined,
    ),
  )
