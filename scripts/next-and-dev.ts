import { Console, Data, Effect, Schema } from "effect"

import { compareVersions, type InvalidVersion, parseVersion } from "./bump-version.ts"
import { requestGitHub } from "./github-request.ts"

/** GitHub could not be asked, or refused to move a branch. */
export class BranchesError extends Data.TaggedError("BranchesError")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** How the second of two commits stands to the first, as GitHub's comparison names it. */
const Standing = Schema.Literals(["identical", "ahead", "behind", "diverged"])

/** How the second of two commits stands to the first. */
export type Standing = typeof Standing.Type

/** What decides whether `next` and `dev` are one line of work. */
export interface Branches {
  /** How `dev` stands to `next`. */
  readonly dev: Standing
  /** Whether `dev` holds all of `main`, which it lacks right after a release. */
  readonly holdsMain: boolean
  /** The version of each branch. */
  readonly versions: { readonly main: string; readonly next: string; readonly dev: string }
}

/** The branch that moves forward to the head of the other. */
export type Move = "next" | "dev"

/**
 * Which branch moves, or undefined when both stay. Only a branch whose every commit the other holds
 * moves, so nothing is merged and the commit that was tested is the one both have.
 *
 * - `dev` has nothing of its own: it follows `next`.
 * - `dev` is ahead with the version of `next`: they are the same work, and `next` takes it.
 * - `dev` is ahead with a newer version: `next` takes it once its own version is on `main`, and until
 *   then `dev` is the version after it.
 */
export const decideMove = ({
  dev,
  holdsMain,
  versions,
}: Branches): Effect.Effect<Move | undefined, InvalidVersion> =>
  Effect.gen(function* () {
    if (dev === "behind") return "dev"
    if (dev !== "ahead" || !holdsMain) return undefined
    const main = yield* parseVersion(versions.main)
    const next = yield* parseVersion(versions.next)
    const ahead = yield* parseVersion(versions.dev)
    const released = compareVersions(next, main) <= 0
    return compareVersions(ahead, next) === 0 || released ? "next" : undefined
  })

/** How the branches are read and moved. */
export interface Options {
  readonly repository: string
  readonly token: string
  readonly baseUrl?: string
}

const Sha = Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/))
/** The fields this file reads of an object that has others: GitHub adds to its answers. */
const open = <Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.StructWithRest(Schema.Struct(fields), [Schema.Record(Schema.String, Schema.Unknown)])

const Branch = open({ commit: open({ sha: Sha }) })
const Comparison = open({ status: Standing })
const File = open({ content: Schema.String })
const Manifest = Schema.fromJsonString(open({ version: Schema.String }))

/**
 * Moves `next` or `dev` forward to the other when {@link decideMove} says so, and returns the one
 * that moved. GitHub refuses the move when the branch got another commit meanwhile.
 */
export const syncNextAndDev = ({ repository, token, baseUrl }: Options) => {
  const request = (path: string, change?: { method: string; body: unknown }) =>
    Effect.tryPromise({
      try: async () => {
        const answer = await requestGitHub(repository, path, {
          token,
          baseUrl,
          timeout: 20_000,
          ...change,
        })
        return { ok: answer.ok, status: answer.status, text: await answer.text() }
      },
      catch: () => new BranchesError({ detail: `${path} could not reach GitHub` }),
    }).pipe(
      Effect.flatMap(({ ok, status, text }) =>
        ok
          ? Effect.succeed(text)
          : Effect.fail(new BranchesError({ detail: `${path} failed with HTTP ${status}` })),
      ),
    )
  const read = <A>(schema: Schema.Codec<A, unknown>, path: string) =>
    request(path).pipe(
      Effect.flatMap((text) =>
        Schema.decodeUnknownEffect(Schema.fromJsonString(schema), { onExcessProperty: "error" })(
          text,
        ),
      ),
      Effect.catchTag("SchemaError", () =>
        Effect.fail(new BranchesError({ detail: `GitHub answered ${path} with unexpected data` })),
      ),
    )
  const head = (name: string) =>
    read(Branch, `/branches/${name}`).pipe(Effect.map(({ commit }) => commit.sha))
  const standing = (base: string, other: string) =>
    read(Comparison, `/compare/${base}...${other}?per_page=1`).pipe(
      Effect.map(({ status }) => status),
    )
  const version = (sha: string) =>
    read(File, `/contents/package.json?ref=${sha}`).pipe(
      Effect.flatMap(({ content }) =>
        Schema.decodeUnknownEffect(Manifest, { onExcessProperty: "error" })(
          Buffer.from(content, "base64").toString("utf8"),
        ),
      ),
      Effect.catchTag("SchemaError", () =>
        Effect.fail(new BranchesError({ detail: `package.json of ${sha} names no version` })),
      ),
      Effect.map((manifest) => manifest.version),
    )

  return Effect.gen(function* () {
    // Everything below is about these three commits, whatever is pushed meanwhile.
    const [main, next, dev] = yield* Effect.all([head("main"), head("next"), head("dev")])
    const move = yield* decideMove({
      dev: yield* standing(next, dev),
      holdsMain: ["identical", "ahead"].includes(yield* standing(main, dev)),
      versions: {
        main: yield* version(main),
        next: yield* version(next),
        dev: yield* version(dev),
      },
    })
    if (move !== undefined)
      yield* request(`/git/refs/heads/${move}`, {
        method: "PATCH",
        body: { sha: move === "next" ? dev : next, force: false },
      })
    return move
  })
}

/** Runs the move with `GITHUB_REPOSITORY` and `RECONCILE_TOKEN`, and says what it did. */
export const main = (env: Record<string, string | undefined>) =>
  syncNextAndDev({
    repository: env["GITHUB_REPOSITORY"] ?? "",
    token: env["RECONCILE_TOKEN"] ?? "",
  }).pipe(
    Effect.flatMap((moved) =>
      Console.log(
        moved === undefined
          ? "next and dev stay where they are."
          : `Moved ${moved} forward to the head of ${moved === "next" ? "dev" : "next"}.`,
      ),
    ),
    Effect.catch((error) =>
      Console.error(`error: ${error._tag}: ${error.message}`).pipe(
        Effect.andThen(
          Effect.sync(() => {
            process.exitCode = 1
          }),
        ),
      ),
    ),
  )

if (import.meta.main) await Effect.runPromise(main(process.env))
