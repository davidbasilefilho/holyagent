import { $ } from "bun"
import { Console, Effect, Schema } from "effect"

import { comparePreviewControls, packPreview } from "./npm-preview-archive.ts"
import {
  parsePreviewEvidence,
  planPreview,
  PreviewBlocked,
  type PreviewEvidence,
  type PreviewPackage,
  previewPackages,
} from "./npm-preview.ts"

const repo = "davidbasilefilho/holyagent"
const repoId = 1432373627
const github = `https://api.github.com/repos/${repo}/`
const npm = "https://registry.npmjs.org/"
const open = <F extends Schema.Struct.Fields>(fields: F) =>
  Schema.StructWithRest(Schema.Struct(fields), [Schema.Record(Schema.String, Schema.Unknown)])
const Sha = Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/))
const Branch = open({
  name: Schema.Literals(["dev", "main"]),
  protected: Schema.Boolean,
  commit: open({ sha: Sha }),
})
const Repository = open({ id: Schema.Int })
const Remote = open({ ref: Schema.String, sha: Sha, repo: Schema.NullOr(Repository) })
const Pull = open({
  number: Schema.Int,
  state: Schema.Literal("open"),
  draft: Schema.Boolean,
  head: Remote,
  base: Remote,
})
const GitCommit = open({ sha: Sha, committer: open({ date: Schema.String }) })
const Run = open({
  id: Schema.Int,
  run_attempt: Schema.Int,
  path: Schema.String,
  event: Schema.String,
  head_branch: Schema.String,
  head_sha: Sha,
  repository: Repository,
  head_repository: Schema.NullOr(Repository),
  status: Schema.String,
  conclusion: Schema.NullOr(Schema.String),
  created_at: Schema.String,
  pull_requests: Schema.Array(open({ number: Schema.Int, head: Remote, base: Remote })),
})
const Runs = open({ total_count: Schema.Int, workflow_runs: Schema.Array(Run) })
const Jobs = open({
  total_count: Schema.Int,
  jobs: Schema.Array(
    open({
      name: Schema.String,
      status: Schema.String,
      conclusion: Schema.NullOr(Schema.String),
      head_sha: Sha,
    }),
  ),
})
const RegistryVersion = open({
  name: Schema.String,
  version: Schema.String,
  dist: open({ integrity: Schema.String }),
})
const Tags = Schema.Record(Schema.String, Schema.String)
const denied = (detail: string) => new PreviewBlocked({ detail })
const decode = <A, I>(schema: Schema.Codec<A, I>, raw: unknown) =>
  Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })(raw)

const observedPRs = (rows: readonly (typeof Pull.Type)[]) =>
  rows
    .map((p) => [
      p.number,
      p.draft,
      p.head.sha,
      p.head.ref,
      p.head.repo?.id,
      p.base.sha,
      p.base.ref,
      p.base.repo?.id,
    ])
    .toSorted((a, b) => String(a[0]).localeCompare(String(b[0])))

const sameRepo = (p: typeof Pull.Type) => p.head.repo?.id === repoId && p.base.repo?.id === repoId
const relevant = (p: typeof Pull.Type) =>
  !p.draft &&
  sameRepo(p) &&
  p.head.ref !== p.base.ref &&
  (p.base.ref === "dev" || p.base.ref === "main")

/** Recheck the chosen operation after the full read; no caller-supplied CI proof. */
export type PreviewConfirmation = (
  number: number,
  head: string,
  global: boolean,
) => Effect.Effect<void, PreviewBlocked>

/**
 * Read public npm and GitHub metadata and exact Git objects. The optional object loader may fetch
 * exact public objects but may not check out or execute the candidate.
 */
export const readPreviewEvidence = (
  root: string,
  token: string | undefined,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
  obtain?: (number: number, head: string) => Effect.Effect<void, PreviewBlocked>,
  setConfirmation?: (confirm: PreviewConfirmation) => void,
) =>
  Effect.tryPromise({
    try: async () => {
      const git = async <A, I>(endpoint: string, schema: Schema.Codec<A, I>) => {
        const response = await request(github + endpoint, {
          headers: {
            Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        })
        if (!response.ok)
          throw denied(`Could not read complete GitHub preview evidence (HTTP ${response.status})`)
        return decode(schema, await response.json())
      }
      const registry = (endpoint: string) =>
        request(npm + endpoint, {
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        })
      const paginate = async <A, I>(endpoint: string, schema: Schema.Codec<A, I>) => {
        const found: A[] = []
        for (let page = 1; page <= 10; page++) {
          const result = await git(`${endpoint}&per_page=100&page=${page}`, Schema.Array(schema))
          found.push(...result)
          if (result.length < 100) return found
        }
        throw denied("GitHub evidence exceeded the bounded pagination limit")
      }
      const openPRs = () => paginate("pulls?state=open", Pull)
      const protectedBranch = async (name: "dev" | "main") => {
        const branch = await git(`branches/${name}`, Branch)
        if (branch.name !== name || !branch.protected)
          throw denied(`The ${name} base is not the named protected branch`)
        return branch
      }
      const [source, all] = await Promise.all([protectedBranch("dev"), openPRs()])
      const main = all.some((p) => p.base.ref === "main" && relevant(p))
        ? await protectedBranch("main")
        : undefined
      const currentBase = (p: typeof Pull.Type) =>
        p.base.sha === (p.base.ref === "main" ? main : source)?.commit.sha
      const checkout = (await $`git --no-replace-objects rev-parse HEAD`.cwd(root).quiet())
        .text()
        .trim()
      if (source.commit.sha !== checkout)
        throw denied("Use a trusted checkout of the current protected dev SHA")
      const validationOf = async (p: typeof Pull.Type) => {
        const runs = await git(
          `actions/workflows/validation.yml/runs?event=pull_request&head_sha=${p.head.sha}&per_page=100`,
          Runs,
        )
        if (runs.total_count !== runs.workflow_runs.length)
          throw denied("Validation run evidence was incomplete")
        const run = runs.workflow_runs
          .filter(
            (r) =>
              r.path === ".github/workflows/validation.yml" &&
              r.event === "pull_request" &&
              r.head_sha === p.head.sha &&
              r.head_branch === p.head.ref &&
              r.repository.id === repoId &&
              r.head_repository?.id === repoId,
          )
          .filter((r) => {
            const [other] = r.pull_requests
            // A source branch can have different PRs with the same SHA. Ignore only a run
            // positively identified as another PR. Empty or ambiguous evidence stays in the
            // ordering so a newer unverifiable run cannot revive an older success.
            return !(
              r.pull_requests.length === 1 &&
              other !== undefined &&
              other.number > 0 &&
              other.number !== p.number &&
              other.head.sha === p.head.sha &&
              other.head.ref === p.head.ref &&
              other.head.repo?.id === repoId &&
              other.base.repo?.id === repoId
            )
          })
          .toSorted((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)[0]
        let state: "pending" | "success" | "failure" = "pending"
        const [associated] = run?.pull_requests ?? []
        if (
          run?.status === "completed" &&
          run.pull_requests.length === 1 &&
          associated?.number === p.number &&
          associated.head.sha === p.head.sha &&
          associated.head.ref === p.head.ref &&
          associated.base.sha === p.base.sha &&
          associated.base.ref === p.base.ref &&
          associated.head.repo?.id === repoId &&
          associated.base.repo?.id === repoId
        ) {
          const jobs = await git(
            `actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`,
            Jobs,
          )
          const required = [
            "branch-model",
            "check",
            "windows",
            "installers",
            "macos",
            ...(p.base.ref === "main" ? ["version"] : []),
          ]
          // The REST PR association can reflect newer PR metadata on an older run. The
          // receipt is named from that run's immutable event on the official workflow.
          const receiptName = `preview-evidence repo=${repoId} pr=${p.number} base=${p.base.ref}:${p.base.sha} head=${repoId}:${p.head.sha}`
          const receipts = jobs.jobs.filter(({ name }) => name.startsWith("preview-evidence"))
          const passed = (job: (typeof Jobs.Type)["jobs"][number] | undefined) =>
            job?.head_sha === p.head.sha &&
            job.status === "completed" &&
            job.conclusion === "success"
          state =
            receipts.length === 1 &&
            receipts[0]?.name === receiptName &&
            passed(receipts[0]) &&
            run.conclusion === "success" &&
            jobs.total_count === jobs.jobs.length &&
            required.every((name) => {
              const matches = jobs.jobs.filter((row) => row.name === name)
              return matches.length === 1 && passed(matches[0])
            })
              ? "success"
              : "failure"
        }
        return { state, attempt: run ? `${run.id}:${run.run_attempt}` : null }
      }
      const confirmed = new Map<number, Awaited<ReturnType<typeof validationOf>>>()
      const candidates: PreviewEvidence["candidates"][number][] = []
      for (const p of all) {
        const commit = await git(`git/commits/${p.head.sha}`, GitCommit)
        if (commit.sha !== p.head.sha) throw denied("GitHub returned a different PR HEAD")
        const candidate: PreviewEvidence["candidates"][number] = {
          number: p.number,
          open: true,
          draft: p.draft,
          base: p.base.ref,
          head: p.head.ref,
          sameRepository: sameRepo(p),
          sha: p.head.sha,
          committerUtc: commit.committer.date,
          validation: { sha: p.head.sha, state: "pending" },
        }
        if (!relevant(p) || !currentBase(p)) {
          candidates.push(candidate)
          continue
        }
        if (obtain) await Effect.runPromise(obtain(p.number, p.head.sha))
        const controls = await Effect.runPromise(comparePreviewControls(root, checkout, p.head.sha))
        if (!controls.unchanged) {
          candidates.push({ ...candidate, controls })
          continue
        }
        const validation = await validationOf(p)
        const { state } = validation
        confirmed.set(p.number, validation)
        if (state !== "success") {
          candidates.push({ ...candidate, controls, validation: { sha: p.head.sha, state } })
          continue
        }
        const published = async (name: PreviewPackage) => {
          const packed = await Effect.runPromise(
            packPreview(root, name, p.number, p.head.sha, commit.committer.date),
          )
          const response = await registry(`${name}/${encodeURIComponent(packed.version)}`)
          let registryIntegrity: string | null = null
          if (response.ok) {
            const released = decode(RegistryVersion, await response.json())
            if (released.name !== name || released.version !== packed.version)
              throw denied("Registry returned a different immutable version")
            registryIntegrity = released.dist.integrity
          } else if (response.status !== 404)
            throw denied("Registry version evidence was unavailable")
          return { packed, bytes: { expectedIntegrity: packed.integrity, registryIntegrity } }
        }
        const [bundle, standalone] = await Promise.all(previewPackages.map(published))
        if (!bundle || !standalone || bundle.packed.version !== standalone.packed.version)
          throw denied("The preview packages do not share one version")
        candidates.push({
          ...candidate,
          controls,
          baseVersion: bundle.packed.version.slice(0, bundle.packed.version.indexOf("-pr.")),
          validation: { sha: p.head.sha, state },
          artifact: {
            sha: p.head.sha,
            packages: { holyagent: bundle.bytes, "pi-holyagent-skills": standalone.bytes },
          },
        })
      }
      const [current, after, tagResponses, currentMain] = await Promise.all([
        protectedBranch("dev"),
        openPRs(),
        Promise.all(previewPackages.map((name) => registry(`-/package/${name}/dist-tags`))),
        main ? protectedBranch("main") : Promise.resolve(undefined),
      ])
      if (
        current.commit.sha !== checkout ||
        currentMain?.commit.sha !== main?.commit.sha ||
        JSON.stringify(observedPRs(all)) !== JSON.stringify(observedPRs(after))
      )
        throw denied("Protected dev or the open PR set moved during the evidence read")
      const [mainTags, skillsTags] = tagResponses
      if (!mainTags?.ok || !skillsTags?.ok)
        throw denied("The public npm dist-tags could not be read")
      if (setConfirmation)
        setConfirmation((number, head, global) =>
          Effect.tryPromise({
            try: async () => {
              const selected = all.find((p) => p.number === number && p.head.sha === head)
              const observed = confirmed.get(number)
              if (!selected || observed?.state !== "success")
                throw denied("The target lacks successful exact validation")
              if (global) {
                const before = await Effect.runPromise(
                  planPreview({
                    repository: repo,
                    source: { sha: current.commit.sha, checkout, protected: true },
                    complete: true,
                    candidates,
                    tags: { holyagent: {}, "pi-holyagent-skills": {} },
                  }),
                )
                if (before.selected !== number)
                  throw denied("The chosen head is not the global winner")
              }
              const [protectedDev, exact, newest, protectedMain] = await Promise.all([
                protectedBranch("dev"),
                git(`pulls/${number}`, Pull),
                global ? openPRs() : Promise.resolve(all),
                main ? protectedBranch("main") : Promise.resolve(undefined),
              ])
              if (
                protectedDev.commit.sha !== checkout ||
                protectedMain?.commit.sha !== main?.commit.sha ||
                JSON.stringify(observedPRs([exact])) !== JSON.stringify(observedPRs([selected])) ||
                JSON.stringify(observedPRs(newest)) !== JSON.stringify(observedPRs(all))
              )
                throw denied(
                  "The protected source, selected PR, or global winner moved before the write",
                )
              const now = await validationOf(exact)
              if (now.state !== "success" || now.attempt !== observed.attempt)
                throw denied("The successful validation attempt changed before the write")
            },
            catch: (cause) =>
              cause instanceof PreviewBlocked
                ? cause
                : denied("Could not recheck the chosen preview immediately before the write"),
          }),
        )
      return {
        repository: repo,
        source: { sha: current.commit.sha, checkout, protected: current.protected },
        complete: true,
        candidates,
        tags: {
          holyagent: decode(Tags, await mainTags.json()),
          "pi-holyagent-skills": decode(Tags, await skillsTags.json()),
        },
      }
    },
    catch: (cause) =>
      cause instanceof PreviewBlocked ? cause : denied("Could not collect exact preview evidence"),
  }).pipe(Effect.flatMap(parsePreviewEvidence))

/** Collect and plan against the live sources without performing any mutations. */
export const readPreviewPlan = (
  root: string,
  token: string | undefined,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
) => readPreviewEvidence(root, token, request).pipe(Effect.flatMap(planPreview))

if (import.meta.main) {
  await Effect.runPromise(
    (Bun.argv.length === 2
      ? readPreviewPlan(process.cwd(), Bun.env["GH_TOKEN"])
      : Effect.fail(denied("Usage: bun scripts/npm-preview-live.ts"))
    ).pipe(
      Effect.andThen((plan) => Console.log(JSON.stringify(plan, null, 2))),
      Effect.catch((error) =>
        Console.error(error.detail).pipe(
          Effect.andThen(
            Effect.sync(() => {
              process.exitCode = 1
            }),
          ),
        ),
      ),
    ),
  )
}
