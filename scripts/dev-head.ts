import { Effect, Schema } from "effect"

/** A full commit id, the only form GitHub's `compare/<base>...<head>` path takes for a head. */
export const COMMIT_SHA = /^[a-f0-9]{40}$/

/** What the dev head rule reads of GitHub's `compare/<base>...<head>` answer. */
export const Comparison = Schema.StructWithRest(Schema.Struct({ status: Schema.String }), [
  Schema.Record(Schema.String, Schema.Unknown),
])

/**
 * Whether GitHub's compare of `commit...head` has the head ahead of the commit: it contains the
 * commit and adds commits to it, so it is a descendant.
 */
export const isAhead = ({ status }: typeof Comparison.Type): boolean => status === "ahead"

/**
 * The protected dev head relative to a run's commit, the rule that publication and the dev release
 * recovery both apply. `readHead` reads the commit that heads `dev`; its failure is passed on as it
 * is. A head that is `commit` is undefined, and a head that `ahead` reports as ahead of it (see
 * {@link isAhead}) is a descendant, so the result is that head. Any other head (a malformed sha, a
 * diverged or an older head) and a head that cannot be compared fail with `moved()`.
 */
export const movedDevHead = <E>(
  commit: string,
  readHead: Effect.Effect<string, E>,
  ahead: (head: string) => Effect.Effect<boolean, unknown>,
  moved: () => E,
): Effect.Effect<string | undefined, E> =>
  readHead.pipe(
    Effect.flatMap((head) => {
      if (head === commit) return Effect.succeed(undefined)
      if (!COMMIT_SHA.test(head)) return Effect.fail(moved())
      return ahead(head).pipe(
        Effect.mapError(moved),
        Effect.flatMap((descends) => (descends ? Effect.succeed(head) : Effect.fail(moved()))),
      )
    }),
  )
