import { Console, Data, Effect } from "effect"

import {
  compareVersions,
  type InvalidVersion,
  type ManifestError,
  parseVersion,
  readVersion,
} from "./bump-version.ts"

/** A pull request breaks the release-branch model of this repository (see AGENTS.md). */
export class BranchModelViolation extends Data.TaggedError("BranchModelViolation")<{
  readonly rule: "main-base" | "integration-version" | "branch-version"
  readonly base: string
  readonly head: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.rule}: ${this.detail} (base ${this.base}, head ${this.head})`
  }
}

/** The head of a pull request into `main` does not carry a strictly newer version than `main`. */
export class VersionNotNewer extends Data.TaggedError("VersionNotNewer")<{
  readonly main: string
  readonly head: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `The head version ${this.head} must be strictly greater than the version ${this.main} on main; bump it with mise run bump:patch or bump:minor`
  }
}

/** The command line arguments are not one of the commands. */
export class Usage extends Data.TaggedError("Usage")<{ readonly args: ReadonlyArray<string> }> {
  /** The description shown to the user. */
  override get message() {
    return `Expected "branch-model <base> <head> [root]" or "version <main-root> <head-root>"; got ${this.args.join(" ") || "nothing"}`
  }
}

/** The pull request's base and head branches and the version its head carries. */
export interface PullRequest {
  readonly base: string
  readonly head: string
  readonly version: string
}

/** The release a work branch is named for, as in `release/0.5.2/feat/<change>`. */
const RELEASE_BRANCH = /^release\/(\d+\.\d+\.\d+)\//

const TRANSITION_VERSION = "0.3.4"
const TRANSITION_PREFIX = `release/${TRANSITION_VERSION}/`
const TRANSITION_INTEGRATION = `${TRANSITION_PREFIX}integration`

/**
 * Allows only next into main and checks work for the historical 0.3.4 integration branch. Refuses a
 * branch named for a version after the one it carries: while dev and next have the same version
 * they are one line of work (scripts/next-and-dev.ts), so what merges into dev ships in the version
 * of next.
 */
export const checkBranchModel = ({
  base,
  head,
  version,
}: PullRequest): Effect.Effect<void, BranchModelViolation | InvalidVersion> => {
  const violation = (rule: BranchModelViolation["rule"], detail: string) =>
    Effect.fail(new BranchModelViolation({ rule, base, head, detail }))
  return Effect.gen(function* () {
    if (
      base === TRANSITION_INTEGRATION &&
      (version !== TRANSITION_VERSION || !head.startsWith(TRANSITION_PREFIX))
    )
      return yield* violation(
        "integration-version",
        `only ${TRANSITION_PREFIX} work branches carrying version ${TRANSITION_VERSION} may target this integration branch`,
      )
    if (base === "main" && head !== "next")
      return yield* violation("main-base", "only next may open a pull request into main")
    const named = RELEASE_BRANCH.exec(head)?.[1]
    if (
      named !== undefined &&
      compareVersions(yield* parseVersion(named), yield* parseVersion(version)) > 0
    )
      return yield* violation(
        "branch-version",
        `the branch is named for ${named} and package.json says ${version}, so the work would ship in ${version}; merge the version bump into ${base} first and bring ${base} in, or rename the branch`,
      )
  })
}

/** Fails unless `head` is strictly greater than `main` (ZeroVer: compared by minor, then patch). */
export const checkVersionNewer = (
  main: string,
  head: string,
): Effect.Effect<void, VersionNotNewer | InvalidVersion> =>
  Effect.gen(function* () {
    const [mainVersion, headVersion] = yield* Effect.all([parseVersion(main), parseVersion(head)])
    if (compareVersions(headVersion, mainVersion) <= 0)
      return yield* new VersionNotNewer({ main, head })
  })

/**
 * Runs `branch-model <base> <head> [root]` (the head's version is read from the root `package.json`
 * under `root`, the current directory by default) or `version <main-root> <head-root>`, prints the
 * failure and sets a failing exit code.
 */
export const main = (args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const [command, first, second, third] = args
    if (command === "branch-model" && first !== undefined && second !== undefined) {
      const version = yield* readVersion(third ?? ".", "package.json")
      yield* checkBranchModel({ base: first, head: second, version })
    } else if (
      command === "version" &&
      first !== undefined &&
      second !== undefined &&
      third === undefined
    ) {
      const [mainVersion, headVersion] = yield* Effect.all([
        readVersion(first, "package.json"),
        readVersion(second, "package.json"),
      ])
      yield* checkVersionNewer(mainVersion, headVersion)
    } else return yield* new Usage({ args })
    yield* Console.log("ok")
  }).pipe(
    Effect.catch(
      (error: BranchModelViolation | VersionNotNewer | InvalidVersion | ManifestError | Usage) =>
        Console.error(`error: ${error._tag}: ${error.message}`).pipe(
          Effect.andThen(
            Effect.sync(() => {
              process.exitCode = error._tag === "Usage" ? 2 : 1
            }),
          ),
        ),
    ),
  )

if (import.meta.main) await Effect.runPromise(main(Bun.argv.slice(2)))
