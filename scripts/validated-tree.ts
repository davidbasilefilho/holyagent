import { appendFile } from "node:fs/promises"

import { $ } from "bun"
import { Console, Data, Effect, Schema } from "effect"

import { requestGitHub } from "./github-request.ts"

/**
 * A validated tree cannot be recorded or looked up. During a lookup this means "validate in full",
 * never "publish".
 */
export class LookupError extends Data.TaggedError("LookupError")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** The command line arguments are not one of the commands. */
export class Usage extends Data.TaggedError("Usage")<{ readonly args: ReadonlyArray<string> }> {
  /** The description shown to the user. */
  override get message() {
    return `Expected "reuse" or "record <file>"; got ${this.args.join(" ") || "nothing"}`
  }
}

/** A tree id as `git rev-parse` prints it. */
export const TREE = /^[a-f0-9]{40}$/

/** The jobs a pull request run must have concluded successfully before its tree is trusted. */
export const REQUIRED_JOBS = ["check", "macos", "installers", "branch-model"] as const

/** The most runs one lookup examines; a tree is validated a handful of times at most. */
const MAX_RUNS = 10

/**
 * The name of the artifact a validation run uploads for the tree it tested. The tree is in the name
 * so a lookup lists artifacts by name and downloads nothing. Only a run whose `check` and `macos`
 * jobs ran the full suite (`mode=full`) uploads one; a run that chose tests by impact, or fell back
 * to the full suite after a failure, leaves none, so a lookup never reuses it (see "Reusing a
 * validated tree" in docs/maintain/development.md).
 */
export const artifactName = (tree: string) => `validated-tree-${tree}`

/**
 * The name of the artifact every green pull request run uploads for the tree it tested, whichever
 * tests it chose. It proves that the change broke nothing its base passed, which is enough for
 * `dev` and `next` but not for a release (see {@link decideReuse}).
 */
export const testedArtifactName = (tree: string) => `tested-tree-${tree}`

const open = <Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.StructWithRest(Schema.Struct(fields), [Schema.Record(Schema.String, Schema.Unknown)])

const Repository = open({ id: Schema.Number })

const ArtifactSchema = open({
  name: Schema.String,
  expired: Schema.Boolean,
  workflow_run: Schema.optionalKey(Schema.NullOr(open({ id: Schema.Number }))),
})

/** The fields of an artifact the lookup reads. */
export type Artifact = typeof ArtifactSchema.Type

const ArtifactsSchema = open({ artifacts: Schema.Array(ArtifactSchema) })

const RunSchema = open({
  id: Schema.Number,
  path: Schema.optionalKey(Schema.NullOr(Schema.String)),
  event: Schema.String,
  status: Schema.NullOr(Schema.String),
  conclusion: Schema.NullOr(Schema.String),
  repository: Repository,
  head_repository: Schema.optionalKey(Schema.NullOr(Repository)),
})

/** The fields of a workflow run the lookup reads. */
export type Run = typeof RunSchema.Type

const JobsSchema = open({
  total_count: Schema.Number,
  jobs: Schema.Array(
    open({
      name: Schema.String,
      status: Schema.String,
      conclusion: Schema.NullOr(Schema.String),
    }),
  ),
})

/** The jobs of a workflow run, as the API lists them. */
export type Jobs = typeof JobsSchema.Type

/** The GitHub reads a lookup makes; tests replace it with fixtures. */
export interface ValidationRuns {
  /** The unexpired and expired artifacts of this name, newest first. */
  readonly artifacts: (name: string) => Effect.Effect<ReadonlyArray<Artifact>, LookupError>
  /** One workflow run. */
  readonly run: (id: number) => Effect.Effect<Run, LookupError>
  /** The latest execution of every job of a workflow run. */
  readonly jobs: (id: number) => Effect.Effect<Jobs, LookupError>
}

/** How the live client reaches GitHub. */
export interface RunsOptions {
  readonly repository: string
  readonly token: string
  readonly baseUrl?: string
  /** Replaces the global `fetch`; tests use it to make GitHub unreachable. */
  readonly fetch?: (url: string, init: RequestInit) => Promise<Response>
}

/** The read-only GitHub client. The token goes only in the Authorization header. */
export const makeValidationRuns = (options: RunsOptions): ValidationRuns => {
  const { repository, ...reach } = options

  const get = <S extends Schema.Top>(schema: S, path: string) =>
    Effect.tryPromise({
      try: async () => {
        const response = await requestGitHub(repository, path, { ...reach, timeout: 20000 })
        return { status: response.status, text: await response.text() }
      },
      catch: () => new LookupError({ detail: `GET ${path} could not reach GitHub` }),
    }).pipe(
      Effect.flatMap(({ status, text }) =>
        status >= 200 && status < 300
          ? Effect.succeed(text)
          : Effect.fail(new LookupError({ detail: `GET ${path} failed with HTTP ${status}` })),
      ),
      Effect.flatMap(
        (text) =>
          Schema.decodeUnknownEffect(Schema.fromJsonString(schema), {
            onExcessProperty: "error",
          })(text).pipe(
            Effect.mapError(
              () => new LookupError({ detail: `GitHub answered ${path} with unexpected data` }),
            ),
          ) as Effect.Effect<S["Type"], LookupError, never>,
      ),
    )

  return {
    artifacts: (name) =>
      get(
        ArtifactsSchema,
        `/actions/artifacts?${new URLSearchParams({ name, per_page: "100" }).toString()}`,
      ).pipe(Effect.map(({ artifacts }) => artifacts)),
    run: (id) => get(RunSchema, `/actions/runs/${id}`),
    jobs: (id) => get(JobsSchema, `/actions/runs/${id}/jobs?filter=latest&per_page=100`),
  }
}

/** What a lookup decided: whether a push or release pull request may skip its own validation. */
export interface Decision {
  readonly reuse: boolean
  readonly reason: string
  /** The run whose validation is reused. */
  readonly run?: number
}

/** The only workflow whose runs vouch for a tree: the one that records it and runs every job. */
export const VALIDATION_WORKFLOW = ".github/workflows/validation.yml"

/** Why a run cannot vouch for the tree, or undefined when it can. */
const runRejection = (run: Run, id: number, repositoryId: number): string | undefined => {
  if (run.id !== id) return `GitHub answered for run ${run.id} instead of run ${id}`
  if (run.repository.id !== repositoryId) return `run ${run.id} belongs to another repository`
  // Another workflow of the repository (a branch can add one) could upload the same artifact and
  // name its jobs like ours, so only a run of this workflow file counts.
  if (run.path !== VALIDATION_WORKFLOW)
    return `run ${run.id} is a run of ${run.path ?? "an unknown workflow"}, not ${VALIDATION_WORKFLOW}`
  if (run.event !== "pull_request") return `run ${run.id} ran for a ${run.event} event`
  // A fork's workflow file is its own, so nothing it uploads or reports vouches for anything.
  if ((run.head_repository?.id ?? 0) !== repositoryId)
    return `run ${run.id} came from a fork or a deleted repository`
  if (run.status !== "completed") return `run ${run.id} has not completed`
  if (run.conclusion !== "success") return `run ${run.id} concluded ${run.conclusion ?? "unknown"}`
  return undefined
}

/** Why a run's jobs do not show every required job green, or undefined when they do. */
const jobsRejection = (id: number, { total_count, jobs }: Jobs): string | undefined => {
  if (total_count !== jobs.length) return `run ${id} listed ${jobs.length} of ${total_count} jobs`
  for (const name of REQUIRED_JOBS) {
    const found = jobs.filter((job) => job.name === name)
    if (found.length === 0) return `run ${id} has no ${name} job`
    const failed = found.find((job) => job.status !== "completed" || job.conclusion !== "success")
    if (failed) return `run ${id} job ${name} concluded ${failed.conclusion ?? failed.status}`
  }
  return undefined
}

/** Looks for a run that recorded `tree` under `name`. */
const lookup = (
  api: ValidationRuns,
  repositoryId: number,
  name: string,
  tree: string,
): Effect.Effect<Decision, LookupError> =>
  Effect.gen(function* () {
    const artifacts = yield* api.artifacts(name)
    const reasons: string[] = []
    const seen = new Set<number>()
    for (const artifact of artifacts) {
      const id = artifact.workflow_run?.id
      if (artifact.name !== name || artifact.expired || id === undefined || seen.has(id)) continue
      if (seen.size >= MAX_RUNS) break
      seen.add(id)
      const run = yield* api.run(id)
      let rejected = runRejection(run, id, repositoryId)
      if (rejected === undefined) rejected = jobsRejection(id, yield* api.jobs(id))
      if (rejected === undefined)
        return { reuse: true, reason: `run ${id} validated tree ${tree}`, run: id }
      reasons.push(rejected)
    }
    return {
      reuse: false,
      reason:
        reasons.length === 0
          ? `no run recorded tree ${tree}`
          : `no run can vouch for tree ${tree}: ${reasons.join("; ")}`,
    }
  })

/**
 * Whether the tree this run is about to validate was already validated by a pull request run of
 * this repository. A run vouches for it only when GitHub reports that it is a run of
 * {@link VALIDATION_WORKFLOW}, that it ran for a `pull_request` event, that its head branch is in
 * this repository (not a fork), that it completed with the conclusion success and that every job of
 * {@link REQUIRED_JOBS} concluded success. Everything else is a reason to validate in full: no
 * artifact for the tree, an expired or cancelled run, a fork, a missing or failed job, a malformed
 * tree and any GitHub error. A failed lookup never fails.
 *
 * Going into `main` (`release`) only a run of the full suite vouches. Anywhere else a run that
 * chose its tests does too, so a merge does not test again what its pull request just tested.
 */
export const decideReuse = (
  api: ValidationRuns,
  repositoryId: number,
  tree: string,
  release: boolean,
): Effect.Effect<Decision> =>
  (TREE.test(tree)
    ? lookup(api, repositoryId, (release ? artifactName : testedArtifactName)(tree), tree)
    : Effect.succeed<Decision>({ reuse: false, reason: `"${tree}" is not a tree id` })
  ).pipe(
    Effect.catch((error: LookupError) =>
      Effect.succeed<Decision>({
        reuse: false,
        reason: `the lookup failed (${error.message})`,
      }),
    ),
  )

/** The tree of the commit checked out in `cwd`, the one a job under test runs against. */
export const readTree = (cwd: string = process.cwd()) =>
  Effect.tryPromise({
    try: async () => {
      // The revision goes in as one argument: the shell would treat its braces as an expansion.
      const tree = (await $`git rev-parse ${"HEAD^{tree}"}`.cwd(cwd).quiet().text()).trim()
      if (!TREE.test(tree)) throw new Error("not a tree id")
      return tree
    },
    catch: () => new LookupError({ detail: "Cannot read the tree of the checked out commit" }),
  })

/** Appends lines to the step's output file; without one (a run outside Actions) it does nothing. */
const appendOutput = (output: string | undefined, lines: ReadonlyArray<string>) =>
  output === undefined || output === ""
    ? Effect.void
    : Effect.tryPromise({
        // Bun has no append; `appendFile` also cannot lose a line another step wrote meanwhile.
        try: () => appendFile(output, `${lines.join("\n")}\n`),
        catch: () => new LookupError({ detail: "Cannot write the step output" }),
      })

/** What the `reuse` command needs. */
export interface ReuseConfig {
  readonly repositoryId: number
  readonly api: ValidationRuns
  /** The step's output file (`GITHUB_OUTPUT`). */
  readonly output: string | undefined
  /** Reads the tree of the commit under test. */
  readonly tree: Effect.Effect<string, LookupError>
  /** Whether the commit under test is going into `main`. */
  readonly release: boolean
}

/**
 * Looks for a run that validated the checked out tree, prints the reason and writes the step output
 * `reuse=true` or `reuse=false`. An unreadable tree is `false` too; only a failure to write the
 * output fails the step, and the workflow then validates in full as well.
 */
export const reuseStep = ({ repositoryId, api, output, tree, release }: ReuseConfig) =>
  tree.pipe(
    Effect.flatMap((id) => decideReuse(api, repositoryId, id, release)),
    Effect.catch((error: LookupError) =>
      Effect.succeed<Decision>({ reuse: false, reason: `the lookup failed (${error.message})` }),
    ),
    Effect.tap((decision) =>
      Console.log(
        decision.reuse
          ? `Reusing validation: ${decision.reason}`
          : `Validating in full: ${decision.reason}`,
      ),
    ),
    Effect.tap((decision) => appendOutput(output, [`reuse=${decision.reuse}`])),
  )

/**
 * Writes the tree under test to `file` and its artifact names as the step outputs `validated` and
 * `tested`, so the upload steps and every later lookup derive them from one place. The workflow
 * uploads the first only after a full-suite run: this command records whatever tree it is given.
 */
export const recordStep = (
  file: string,
  output: string | undefined,
  tree: Effect.Effect<string, LookupError>,
) =>
  tree.pipe(
    Effect.tap((id) =>
      Effect.tryPromise({
        try: () => Bun.write(file, `${id}\n`),
        catch: () => new LookupError({ detail: `Cannot write ${file}` }),
      }),
    ),
    Effect.tap((id) =>
      appendOutput(output, [`validated=${artifactName(id)}`, `tested=${testedArtifactName(id)}`]),
    ),
    Effect.tap((id) => Console.log(`Recording the tested tree ${id}`)),
  )

const repositoryOf = (value: string | undefined) =>
  value !== undefined && /^[\w.-]+\/[\w.-]+$/.test(value) ? value : undefined

/**
 * Runs `reuse` (the lookup, configured by `GITHUB_REPOSITORY`, `REPOSITORY_ID`, `GH_TOKEN`,
 * `TARGET_BRANCH` and `GITHUB_OUTPUT`) or `record <file>`, prints a failure and sets a failing exit
 * code.
 */
export const main = (args: ReadonlyArray<string>, env: Record<string, string | undefined>) =>
  Effect.gen(function* () {
    const [command, file] = args
    if (command === "reuse" && file === undefined) {
      const repository = repositoryOf(env["GITHUB_REPOSITORY"])
      const repositoryId = Number(env["REPOSITORY_ID"] ?? "")
      const token = env["GH_TOKEN"] ?? ""
      if (repository === undefined || !Number.isSafeInteger(repositoryId) || token === "") {
        yield* Console.log("Validating in full: the repository or the token is not configured")
        yield* appendOutput(env["GITHUB_OUTPUT"], ["reuse=false"])
        return
      }
      yield* reuseStep({
        repositoryId,
        api: makeValidationRuns({ repository, token }),
        output: env["GITHUB_OUTPUT"],
        tree: readTree(),
        // Only the two branches of prereleases take less than the full suite.
        release: !["dev", "next"].includes(env["TARGET_BRANCH"] ?? ""),
      })
    } else if (command === "record" && file !== undefined && args.length === 2)
      yield* recordStep(file, env["GITHUB_OUTPUT"], readTree())
    else return yield* new Usage({ args })
  }).pipe(
    Effect.catch((error: LookupError | Usage) =>
      Console.error(`error: ${error._tag}: ${error.message}`).pipe(
        Effect.andThen(
          Effect.sync(() => {
            process.exitCode = error._tag === "Usage" ? 2 : 1
          }),
        ),
      ),
    ),
  )

if (import.meta.main) await Effect.runPromise(main(Bun.argv.slice(2), process.env))
