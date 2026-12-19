import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"

import { Effect } from "effect"

import { hashDirectory, sha256 } from "../benchmark/assets.ts"
import { type ArmSpec, buildArms } from "./arms.ts"
import { seal, makeKey } from "./blind.ts"
import { AblationUsage, VerifyFailed } from "./errors.ts"
import { exists, holdsFiles, readText, writeNew } from "./fs.ts"
import { firstCommitAdding, gitLines, gitShow, isAncestor } from "./git.ts"
import {
  decodeRegistration,
  encodeRegistration,
  type Metrics,
  type Registration,
} from "./schema.ts"

/** The folder that holds every registered ablation, relative to the repository root. */
export const ABLATION_DIRECTORY = "benchmark/ablation"

/** The file name of a registration, in `benchmark/ablation/<id>/`. */
export const REGISTRATION_FILE = "registration.json"

/** The folder of an ablation's results, in `benchmark/ablation/<id>/`. */
export const RESULTS_DIRECTORY = "results"

/** The shared fixtures every case runs on, relative to the repository root. */
export const SUPPORT_PATH = "evals/lib"

/**
 * The metrics a registration fixes unless it says otherwise: median hours from first commit to
 * merge for speed, the revert rate within 14 days for quality with the fix-follow-up rate (a fix PR
 * within 14 days touching the same files) as its registered companion, three companions, and the
 * window that starts when the pull-request stacking rule merged (PR 376) and is read at 30 or more
 * pull requests.
 */
export const DEFAULT_METRICS: Metrics = {
  speed: {
    id: "lead-time",
    definition: "median hours from a pull request's first commit to its merge",
  },
  quality: {
    id: "revert-rate",
    definition: "share of merged pull requests reverted within 14 days",
  },
  qualityCompanion: {
    id: "fix-follow-up-rate",
    definition:
      "share of merged pull requests followed within 14 days by a fix pull request touching the same files",
  },
  companions: [
    { id: "prs-per-intent", definition: "pull requests per Intent" },
    { id: "reviews-per-intent", definition: "Reviewer Assignments per Intent" },
    { id: "merge-commits-per-pr", definition: "merge commits per pull request" },
  ],
  window: { cut: "2026-12-19T17:52Z", minimumPrs: 30 },
}

/** What `register` takes: the arms and cases to fix, the numbers to register and where to build. */
export interface RegisterOptions {
  readonly repository: string
  readonly id: string
  readonly arms: ReadonlyArray<ArmSpec & { readonly without?: string }>
  /** The arm the leave-one-out arms are compared with; the first arm when left out. */
  readonly baseline?: string
  /** Each case's folder below the repository root, and the rules it cites. */
  readonly cases: ReadonlyArray<{ readonly path: string; readonly cites?: ReadonlyArray<string> }>
  readonly repeats: number
  readonly delta: number
  readonly maxCostUsd: number
  readonly model?: string
  readonly judgeModel?: string
  readonly pruneUnit?: Registration["pruneUnit"]
  readonly metrics?: Metrics
  /** A folder outside the repository for the built arms and the sealed key. */
  readonly scratch: string
  /**
   * The seed of the blinding; random when left out. A given seed is for tests: it makes the key
   * guessable.
   */
  readonly seed?: string
}

/** Where a registration lives below the repository root. */
export const registrationPath = (id: string) => `${ABLATION_DIRECTORY}/${id}/${REGISTRATION_FILE}`

/** The file name of the sealed key inside the scratch folder. */
export const KEY_FILE = "arms.key.json"

/** The folder of the built arms inside the scratch folder. */
export const ARMS_FOLDER = "arms"

const hashOf = (repository: string, path: string) =>
  hashDirectory(join(repository, path)).pipe(
    Effect.mapError((error) => new AblationUsage({ detail: error.message })),
  )

/**
 * Registers an ablation: builds the arms below `<scratch>/arms`, hashes them, the cases and the
 * shared fixtures, shuffles the labels with a seed, keeps the key in `<scratch>` and writes the
 * registration to `benchmark/ablation/<id>/registration.json`, which the maintainer commits before
 * any run. An existing registration is refused: a registration is never rewritten.
 */
export const register = (options: RegisterOptions) =>
  Effect.gen(function* () {
    const { repository, id } = options
    const path = registrationPath(id)
    if (yield* exists(join(repository, path)))
      return yield* new AblationUsage({
        detail: `${path} exists: a registration is never rewritten`,
      })
    // The eval tool looks for cases below the evals/ folder of the plugin it runs, where `run` lays them out.
    const outside = options.cases.find((entry) => !entry.path.startsWith("evals/"))
    if (outside !== undefined)
      return yield* new AblationUsage({
        detail: `${outside.path} is not below evals/, where the eval tool looks for cases`,
      })
    const built = yield* buildArms(repository, options.arms, join(options.scratch, ARMS_FOLDER))
    const baseline = options.baseline ?? built[0]?.name ?? ""
    const cases = []
    for (const entry of options.cases)
      cases.push({
        path: entry.path,
        hash: yield* hashOf(repository, entry.path),
        cites: [...(entry.cites ?? [])],
      })
    const support = { path: SUPPORT_PATH, hash: yield* hashOf(repository, SUPPORT_PATH) }
    const seed = options.seed ?? `${crypto.randomUUID()}${crypto.randomUUID()}`
    const sealed = yield* seal(
      makeKey(
        built.map((arm) => arm.name),
        seed,
      ),
    )
    const registration: Registration = {
      schemaVersion: 1,
      id,
      arms: built.map((arm) => {
        const without = options.arms.find((spec) => spec.name === arm.name)?.without
        return {
          name: arm.name,
          ref: arm.ref,
          commit: arm.commit,
          filter: arm.filter,
          hash: arm.hash,
          words: arm.words,
          ...(without === undefined ? {} : { without }),
        }
      }),
      baseline,
      cases,
      support,
      model: options.model ?? null,
      judgeModel: options.judgeModel ?? null,
      repeats: options.repeats,
      maxCostUsd: options.maxCostUsd,
      metrics: options.metrics ?? DEFAULT_METRICS,
      delta: options.delta,
      pruneUnit: options.pruneUnit ?? "requirement-id",
      tie: "keep",
      keyHash: sealed.hash,
    }
    const text = yield* encodeRegistration(path, registration)
    yield* writeNew(join(options.scratch, KEY_FILE), sealed.text)
    yield* writeNew(join(repository, path), text)
    return { path, registration, arms: built }
  })

/** What `verify` checks the registration against. */
export interface VerifyOptions {
  readonly repository: string
  /** The registration, relative to the repository root or absolute. */
  readonly registration: string
  /**
   * The built arms about to run, `<folder>/<arm name>`; the arms are rebuilt from their commits
   * when left out.
   */
  readonly armsDirectory?: string
  /** The sealed key about to be used, to check against `keyHash`. */
  readonly keyPath?: string
}

const caught = (problem: (message: string) => string) =>
  Effect.catch((error: { readonly message: string }) => Effect.succeed([problem(error.message)]))

const short = (hash: string) => hash.slice(0, 12)

/**
 * Checks that a registration still holds: every case and the shared fixtures hash as registered,
 * every arm rebuilt from its registered commit and filter (and, when given, every arm folder about
 * to run) hashes and counts as registered, the key hashes to `keyHash`, the registration is
 * committed and has not changed since, and the commit that added it is an ancestor of the commit
 * that added the results (or of HEAD while the results are not committed) and not the same one. It
 * collects every problem and fails once with all of them.
 */
export const verify = (options: VerifyOptions) =>
  Effect.gen(function* () {
    const { repository } = options
    const full = resolve(repository, options.registration)
    const path = relative(resolve(repository), full).replaceAll("\\", "/")
    if (path.startsWith("..") || isAbsolute(path))
      return yield* new AblationUsage({
        detail: `${options.registration} is outside the repository`,
      })
    const registration = yield* decodeRegistration(path, yield* readText(full))
    const folder = dirname(path)
    const problems: Array<string> = []

    const hashProblems = (label: string, folderPath: string, registered: string) =>
      hashOf(repository, folderPath).pipe(
        Effect.map((now) =>
          now === registered
            ? []
            : [`${label} changed: registered ${short(registered)}, now ${short(now)}`],
        ),
        caught((message) => `${label} cannot be hashed: ${message}`),
      )
    for (const entry of registration.cases)
      problems.push(...(yield* hashProblems(`case ${entry.path}`, entry.path, entry.hash)))
    problems.push(
      ...(yield* hashProblems(
        `the shared fixtures ${registration.support.path}`,
        registration.support.path,
        registration.support.hash,
      )),
    )

    const temporary = yield* Effect.promise(() => mkdtemp(join(tmpdir(), "ablation-verify-")))
    const rebuilt = yield* buildArms(
      repository,
      registration.arms.map((arm) => ({ name: arm.name, filter: arm.filter, ref: arm.commit })),
      temporary,
    ).pipe(
      Effect.map((arms) =>
        arms.flatMap((arm) => {
          const registered = registration.arms.find((candidate) => candidate.name === arm.name)
          return registered !== undefined &&
            (registered.hash !== arm.hash || registered.words !== arm.words)
            ? [
                `arm ${arm.name} rebuilt from ${arm.commit} differs: registered ${short(registered.hash)}, now ${short(arm.hash)}`,
              ]
            : []
        }),
      ),
      caught((message) => `the arms cannot be rebuilt: ${message}`),
      Effect.ensuring(Effect.promise(() => rm(temporary, { recursive: true, force: true }))),
    )
    problems.push(...rebuilt)

    if (options.armsDirectory !== undefined)
      for (const arm of registration.arms)
        problems.push(
          ...(yield* hashDirectory(join(options.armsDirectory, arm.name)).pipe(
            Effect.map((now) =>
              now === arm.hash
                ? []
                : [
                    `arm folder ${arm.name} differs: registered ${short(arm.hash)}, now ${short(now)}`,
                  ],
            ),
            caught((message) => `arm folder ${arm.name} cannot be hashed: ${message}`),
          )),
        )

    if (options.keyPath !== undefined)
      problems.push(
        ...(yield* readText(options.keyPath).pipe(
          Effect.map((text) =>
            sha256(text) === registration.keyHash ? [] : ["the arm key does not hash to keyHash"],
          ),
          caught((message) => `the arm key cannot be read: ${message}`),
        )),
      )

    problems.push(...(yield* orderProblems(repository, path, folder, full)))

    if (problems.length > 0) return yield* new VerifyFailed({ problems })
    return { id: registration.id, arms: registration.arms.length, cases: registration.cases.length }
  })

// The registration must be committed unchanged, and before the results.
const orderProblems = (repository: string, path: string, folder: string, full: string) =>
  Effect.gen(function* () {
    const registered = yield* firstCommitAdding(repository, path)
    if (registered === undefined)
      return ["the registration is not committed: commit it before any run"]
    const problems: Array<string> = []
    if ((yield* gitShow(repository, registered, path)) !== (yield* readText(full)))
      problems.push(`the registration changed after commit ${short(registered)} added it`)
    const results = `${folder}/${RESULTS_DIRECTORY}`
    const added = yield* firstCommitAdding(repository, results)
    const onDisk = yield* holdsFiles(join(repository, results))
    const head = (yield* gitLines(repository, ["rev-parse", "HEAD"]))[0] ?? ""
    const resultsCommit = added ?? (onDisk ? head : undefined)
    if (resultsCommit === undefined) return problems
    if (added !== undefined && added === registered)
      problems.push("the registration and the results are in the same commit: register first")
    else if (!(yield* isAncestor(repository, registered, resultsCommit)))
      problems.push(
        `the registration commit ${short(registered)} is not an ancestor of the results commit ${short(resultsCommit)}`,
      )
    return problems
  }).pipe(caught((message) => `the history cannot be read: ${message}`))
