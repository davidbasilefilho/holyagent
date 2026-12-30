import { Clock, Effect } from "effect"

import { chosenIntent, resolveIntent, type Unauthorized } from "../api/context.ts"
import type { StateChange, Transition, updateState } from "../state/store.ts"

/** Trusted state adapter used to record a completed VCS operation. */
export type VcsState = {
  readonly directory: string
  /** Optional host-provided state reader; absent uses the normal state store. */
  readonly read?: () => ReturnType<typeof readOpenState>
  readonly update: <A extends StateChange, E>(
    transition: Transition<A, E>,
  ) => ReturnType<typeof updateState<A, E | Unauthorized>>
}
const nowIso = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis).toISOString()))
const describeFailure = (error: unknown) => ({
  message: String(
    typeof error === "object" && error !== null && "message" in error ? error.message : error,
  )
    .replace(/\s+/g, " ")
    .trim(),
})
import { newId } from "../domain/ids.ts"
import { linkBranch, linkPull } from "../domain/links.ts"
import { isSessionIntent } from "../state/local.ts"
import { readOpenState } from "../state/store.ts"

/**
 * What recording a step on the Intent in use came to: the Intent that now holds the record, or the
 * reason nothing holds it. The step itself had already happened either way.
 */
export type Recorded = { readonly intent: string } | { readonly unrecorded: string }

/** Why a step was not recorded when no Intent is in use, and the command that settles it. */
const noIntentInUse = (open: number) =>
  open === 0
    ? "no Intent is in use, so only this conversation knows of this work. If anything is left after it, an open pull request included, load the project-records skill and run `intent create`"
    : `no Intent is in use, so only this conversation knows of this work. ${open} open: run \`intent use <id>\` for the one that matches, or \`intent create\``

/** Why a step was not recorded when the only open Intent is the choice of another session. */
const inUseElsewhere = (id: string) =>
  `another session uses the only open Intent, so only this conversation knows of this work. Run \`intent use ${id}\` if the work is for it, or \`intent create\``

/**
 * Runs a recorder against the Intent in use and folds its failure into the result. Nothing is
 * written when the project has no Intent to attach to: the result says so and the step stands.
 */
const onIntentInUse = (
  call: Pick<VcsState, "directory" | "read">,
  record: (intent: string) => Effect.Effect<string, unknown>,
): Effect.Effect<Recorded> =>
  (call.read === undefined ? readOpenState(call.directory) : call.read()).pipe(
    Effect.flatMap((snapshot) =>
      Effect.gen(function* () {
        const { id } = yield* resolveIntent(snapshot)
        // The only one open may be the work of another session, which its record would then mix.
        if (chosenIntent(snapshot) === undefined && (yield* isSessionIntent(call.directory, id)))
          return Effect.succeed<Recorded>({ unrecorded: inUseElsewhere(id) })
        return record(id).pipe(Effect.map((intent): Recorded => ({ intent })))
      }),
    ),
    Effect.catchTag("NoActiveIntent", ({ open }) =>
      Effect.succeed(Effect.succeed<Recorded>({ unrecorded: noIntentInUse(open.length) })),
    ),
    Effect.flatten,
    Effect.catch((error) =>
      Effect.succeed<Recorded>({ unrecorded: describeFailure(error).message }),
    ),
  )

/** Records the branch a commit went on, and its commit, on the Intent in use. */
export const recordBranch = (
  call: VcsState,
  commit: { readonly branch: string; readonly commit: string },
) =>
  onIntentInUse(call, (intentId) =>
    Effect.gen(function* () {
      const id = yield* newId("branch")
      const committedAt = yield* nowIso
      yield* call.update((snapshot) =>
        linkBranch(snapshot.project, {
          id,
          intentId,
          branch: commit.branch,
          commit: commit.commit,
          committedAt,
        }),
      )
      return intentId
    }),
  )

/** Records the pull request `vcs pr` created or updated on the Intent in use. */
export const recordPull = (
  call: VcsState,
  pull: {
    readonly number: number
    readonly url: string
    readonly branch: string
    readonly base: string | undefined
    readonly created: boolean
  },
) =>
  onIntentInUse(call, (intentId) =>
    Effect.gen(function* () {
      const id = yield* newId("pull")
      const recordedAt = yield* nowIso
      yield* call.update((snapshot) =>
        linkPull(snapshot.project, {
          id,
          intentId,
          number: pull.number,
          url: pull.url,
          branch: pull.branch,
          ...(pull.base === undefined ? {} : { base: pull.base }),
          created: pull.created,
          recordedAt,
        }),
      )
      return intentId
    }),
  )
