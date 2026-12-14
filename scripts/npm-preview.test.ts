import { describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { comparePreviewControls, packPreview, previewTree } from "./npm-preview-archive.ts"
import {
  type PreviewConfirmation,
  readPreviewEvidence,
  readPreviewPlan,
} from "./npm-preview-live.ts"
import {
  type PreviewChange,
  type PreviewPackage,
  planPreview,
  previewPackages,
  PreviewSourceMoved,
  previewVersion,
  verifyPreviewTransition,
} from "./npm-preview.ts"

const head = "1".repeat(40)
const prior = "2".repeat(40)
const policy = "3".repeat(40)
const integrity = `sha512-${"A".repeat(86)}==`
const otherIntegrity = `sha512-${"B".repeat(86)}==`
const now = "2026-11-27T01:02:03Z"
const before = "2026-11-26T12:03:04Z"
const preview = previewVersion("0.4.0", 3, now, head)
const older = previewVersion("0.4.0", 1, before, prior)

const bytes = (registryIntegrity: string | null) => ({
  expectedIntegrity: integrity,
  registryIntegrity,
})
/** Both packages hold the same exact bytes in the registry. */
const published = (sha: string) => ({
  sha,
  packages: { holyagent: bytes(integrity), "pi-holyagent-skills": bytes(integrity) },
})
/** The same tags on every package, optionally overriding one package's own tags. */
const both = (
  tags: Record<string, string>,
  only: Partial<Record<PreviewPackage, Record<string, string>>> = {},
) => ({ holyagent: tags, "pi-holyagent-skills": tags, ...only })
/** One tag change for each package, in the planner's order. */
const eachPackage = (
  change:
    | { op: "add"; tag: string; version: string }
    | { op: "remove"; tag: string; previous: string },
): PreviewChange[] => previewPackages.map((name) => ({ ...change, package: name }))

const candidate = (number: number, sha: string, committerUtc: string) => ({
  number,
  sha,
  committerUtc,
  base: "dev",
  head: "trusted/topic",
  open: true,
  draft: false,
  sameRepository: true,
  baseVersion: "0.4.0",
  controls: { source: policy, sha, unchanged: true },
  validation: { sha, state: "success" },
  artifact: published(sha),
})

const first = () => candidate(3, head, now)
const second = () => candidate(1, prior, before)
const snapshot = (
  candidates: ReadonlyArray<unknown> = [first(), second()],
  tags: ReturnType<typeof both> = both({ latest: "0.3.4", dev: "0.4.0-dev.1" }),
) => ({
  repository: "davidbasilefilho/holyagent",
  source: { checkout: policy, sha: policy, protected: true },
  complete: true,
  candidates,
  tags,
})
const unpublished = { holyagent: bytes(null), "pi-holyagent-skills": bytes(null) }
const plan = (input: unknown) => Effect.runPromise(planPreview(input))
const block = (input: unknown) => Effect.runPromise(Effect.flip(planPreview(input)))

describe("preview channel evidence", () => {
  test("tags every eligible PR on both packages in a stable order and never writes a floating pr, latest or dev", async () => {
    const a = await plan(snapshot([second(), first(), candidate(2, prior, now)]))
    const b = await plan(snapshot([candidate(2, prior, now), first(), second()]))
    expect(a).toEqual(b)
    expect(a.changes).toEqual(
      previewPackages.flatMap((name): PreviewChange[] => [
        { op: "add", package: name, tag: "pr-3", version: preview },
        { op: "add", package: name, tag: "pr-2", version: previewVersion("0.4.0", 2, now, prior) },
        { op: "add", package: name, tag: "pr-1", version: older },
      ]),
    )
  })
  test("a newer HEAD that is not eligible or ready gets no tag, while other PRs keep theirs", async () => {
    for (const top of [
      { ...first(), sameRepository: false },
      { ...first(), base: "unprotected/topic" },
      { ...first(), draft: true },
      { ...first(), controls: { source: policy, sha: head, unchanged: false } },
      { ...first(), controls: { source: prior, sha: head, unchanged: true } },
      { ...first(), controls: { source: policy, sha: prior, unchanged: true } },
      { ...first(), validation: { sha: head, state: "pending" } },
      { ...first(), validation: { sha: head, state: "failure" } },
      { ...first(), validation: { sha: prior, state: "success" } },
      { ...first(), artifact: { ...first().artifact, sha: prior } },
      { ...first(), artifact: { sha: head, packages: unpublished } },
      {
        ...first(),
        artifact: { sha: head, packages: { ...unpublished, holyagent: bytes(integrity) } },
      },
      {
        ...first(),
        artifact: {
          sha: head,
          packages: { ...unpublished, "pi-holyagent-skills": bytes(integrity) },
        },
      },
    ]) {
      const result = await plan(snapshot([second(), top], both({ pr: older, "pr-1": older })))
      expect(result.candidates.find(({ number }) => number === 3)?.status).not.toBe("ready")
      // PR 1 keeps its own tag; only the stray floating tag goes.
      expect(result.changes).toEqual(eachPackage({ op: "remove", tag: "pr", previous: older }))
    }
  })
  test("a stray floating pr tag on either package is cleared, and never blocks planning", async () => {
    const stray = both(
      { "pr-3": preview },
      { "pi-holyagent-skills": { "pr-3": preview, pr: preview } },
    )
    expect((await plan(snapshot([first()], stray))).changes).toEqual([
      { op: "remove", package: "pi-holyagent-skills", tag: "pr", previous: preview },
    ])
    const onBoth = await plan(snapshot([first()], both({ "pr-3": preview, pr: older })))
    expect(onBoth.changes).toEqual(eachPackage({ op: "remove", tag: "pr", previous: older }))
    // With no open PR at all, the stray tag is still ours to clear.
    expect((await plan(snapshot([], both({ pr: preview })))).changes).toEqual(
      eachPackage({ op: "remove", tag: "pr", previous: preview }),
    )
  })
  test("moves a channel only once every package holds its exact bytes, then names what is missing", async () => {
    const half = {
      ...first(),
      artifact: { sha: head, packages: { ...unpublished, holyagent: bytes(integrity) } },
    }
    const waiting = await plan(snapshot([half]))
    expect(waiting.candidates[0]).toMatchObject({
      status: "waiting-artifact",
      missing: ["pi-holyagent-skills"],
    })
    expect(waiting.changes).toEqual([])
    const ready = await plan(snapshot([first()], both({}, { holyagent: { "pr-3": preview } })))
    expect(ready.candidates[0]).toMatchObject({ status: "ready", missing: [] })
    // Each package converges on its own tags: only the lagging package is written.
    expect(ready.changes).toEqual([
      { op: "add", package: "pi-holyagent-skills", tag: "pr-3", version: preview },
    ])
  })
  test("validates a same-repository PR without a reviewer and rejects caller-supplied review metadata", async () => {
    expect((await plan(snapshot([first()]))).candidates[0]?.status).toBe("ready")
    expect(
      (await block({ ...snapshot([first()]), trustedReviewers: ["maintainer"] })).detail,
    ).toContain("Malformed")
  })
  test("closes, reopens, and removes stale or superseded tags without republishing immutable bytes", async () => {
    const tags = both({ pr: preview, "pr-3": preview, unrelated: "stable", latest: "0.3.4" })
    const closed = await plan(snapshot([{ ...first(), open: false }, second()], tags))
    for (const change of eachPackage({ op: "remove", tag: "pr-3", previous: preview }))
      expect(closed.changes).toContainEqual(change)
    for (const change of eachPackage({ op: "add", tag: "pr-1", version: older }))
      expect(closed.changes).toContainEqual(change)
    const settled = both({ "pr-3": preview, unrelated: "stable", latest: "0.3.4" })
    expect(await plan(snapshot([first()], settled))).toMatchObject({ changes: [] })
    const pushed = { ...first(), sha: prior }
    expect((await plan(snapshot([pushed], tags))).changes).toHaveLength(4)
  })
  test("fails closed for incomplete GitHub reads, moved policy, conflicting bytes and foreign tag values", async () => {
    expect((await block({ ...snapshot(), complete: false })).detail).toContain("complete")
    expect(
      (await block({ ...snapshot(), source: { sha: head, checkout: policy, protected: true } }))
        .detail,
    ).toContain("protected dev")
    expect(
      (await block({ ...snapshot(), source: { sha: policy, checkout: policy, protected: false } }))
        .detail,
    ).toContain("protected dev")
    for (const name of previewPackages) {
      const conflict = {
        ...first(),
        artifact: {
          sha: head,
          packages: { ...first().artifact.packages, [name]: bytes(otherIntegrity) },
        },
      }
      expect((await block(snapshot([conflict]))).detail).toContain(
        `Immutable npm bytes conflict for ${name}@`,
      )
    }
    expect((await block(snapshot([first()], both({ pr: "0.3.4" })))).detail).toContain("ownership")
    expect((await block(snapshot([first()], both({ "pr-3": older })))).detail).toContain(
      "ownership",
    )
    // A foreign tag on either package blocks planning for both.
    expect(
      (await block(snapshot([first()], both({}, { "pi-holyagent-skills": { pr: "0.3.4" } }))))
        .detail,
    ).toContain("pi-holyagent-skills")
    expect((await block(snapshot([first(), first()]))).detail).toContain("Duplicate")
    expect(
      (await block(snapshot([{ ...first(), committerUtc: "2026-02-31T01:02:03Z" }]))).detail,
    ).toContain("invalid commit UTC")
  })
  test("readback checks drift and refuses unrelated changes, even with a nominally successful write", async () => {
    const old = snapshot([first()], both({ latest: "0.3.4", dev: "0.4.0-dev.1" }))
    const after = {
      ...old,
      tags: { ...old.tags, holyagent: { ...old.tags.holyagent, "pr-3": preview } },
    }
    const op = { op: "add", package: "holyagent", tag: "pr-3", version: preview } as const
    expect(await Effect.runPromise(verifyPreviewTransition(old, after, op))).toBeUndefined()
    for (const moved of [
      old,
      {
        ...after,
        tags: { ...after.tags, holyagent: { ...after.tags.holyagent, latest: "0.4.0" } },
      },
      // The write landed on the other package instead.
      {
        ...after,
        tags: {
          holyagent: old.tags.holyagent,
          "pi-holyagent-skills": { ...old.tags["pi-holyagent-skills"], "pr-3": preview },
        },
      },
      { ...after, candidates: [{ ...first(), sha: prior }] },
      { ...after, candidates: [first(), candidate(4, head, now)] },
    ])
      expect(
        await Effect.runPromise(Effect.flip(verifyPreviewTransition(old, moved, op))),
      ).toBeDefined()
    expect(
      await Effect.runPromise(
        Effect.flip(
          verifyPreviewTransition(old, old, {
            op: "add",
            package: "holyagent",
            tag: "latest",
            version: preview,
          }),
        ),
      ),
    ).toBeDefined()
  })
})

describe("controlled exact-Git preview packaging", () => {
  const prefix = "packages/integrations/pi/dist/"
  const blob = (path: string, mode = "100644", bytes = "10", root = prefix) =>
    `${mode} blob ${head} ${bytes}\t${root}${path}\x00`
  const entries =
    blob("package.json") +
    blob("scripts/holyagent-cli-bin.js", "100755") +
    blob("scripts/holyagent-public-bin.js", "100755")
  test("rejects object types, traversal, unexpected names, duplicate aliases and oversize content", () => {
    expect(previewTree(entries, "holyagent")).toHaveLength(3)
    for (const content of [
      blob("../script") + entries,
      blob("scripts/.npmrc") + entries,
      blob("scripts/alias.") + entries,
      blob("scripts/CON.txt") + entries,
      blob("node_modules/pkg") + entries,
      blob("scripts/symlink", "120000") + entries,
      blob("scripts/release", "160000") + entries,
      blob("PACKAGE.json") + entries,
      blob("scripts/x", "100644", "90000000") + entries,
      blob("scripts/" + "x".repeat(95)) + entries,
      entries.slice(0, -1),
    ])
      expect(() => previewTree(content, "holyagent")).toThrow()
  })

  test("the standalone skills package takes only its own tree and ships no executable or other directory", () => {
    const standalone = "packages/integrations/pi/dist-standalone/"
    const skills =
      blob("package.json", "100644", "10", standalone) +
      blob("skills/a/SKILL.md", "100644", "10", standalone)
    expect(previewTree(skills, "pi-holyagent-skills").map(({ path }) => path)).toEqual([
      "package.json",
      "skills/a/SKILL.md",
    ])
    for (const content of [
      skills + blob("scripts/run.js", "100755", "10", standalone),
      skills + blob("extensions/x.js", "100644", "10", standalone),
      skills + blob("skills/a/link", "120000", "10", standalone),
      skills + blob("scripts/holyagent-public-bin.js", "100755"),
      blob("skills/a/SKILL.md", "100644", "10", standalone),
    ])
      expect(() => previewTree(content, "pi-holyagent-skills")).toThrow()
    // The main package's tree is not a valid standalone tree, and the reverse.
    expect(() => previewTree(entries, "pi-holyagent-skills")).toThrow()
    expect(() => previewTree(skills, "holyagent")).toThrow()
  })

  test("changes to the workflow or its tool configuration cannot qualify for a preview", async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-preview-controls-"))
    const git = (...args: string[]) => {
      const result = Bun.spawnSync(
        [
          "git",
          "-C",
          directory,
          "-c",
          "user.name=Fixture",
          "-c",
          "user.email=fixture@example.invalid",
          "-c",
          "commit.gpgsign=false",
          ...args,
        ],
        { stderr: "pipe", stdout: "pipe" },
      )
      expect(result.exitCode, result.stderr.toString()).toBe(0)
      return result.stdout.toString().trim()
    }
    try {
      git("init", "--quiet", "--template=")
      git("commit", "--quiet", "--allow-empty", "-m", "test: base")
      const base = git("rev-parse", "HEAD")
      for (const path of [
        ".github/workflows/validation.yml",
        ".mise.toml",
        ".Mise.toml",
        "mise.local.toml",
        "mise.lock",
        "mise.production.lock",
        ".config/mise/conf.d/ci.toml",
        ".tool-versions",
        ".env",
        "packages/runtime/.env.test",
        "packages/runtime/.env.test.local",
        "packages/runtime/.npmrc",
        "packages/runtime/scripts/codex-repository-skills.ts",
      ]) {
        await Bun.write(join(directory, path), "# Fixture control change\n", { createPath: true })
        git("add", "-f", "--", path)
        git("commit", "--quiet", "-m", "test: modified control")
        const sha = git("rev-parse", "HEAD")
        expect(await Effect.runPromise(comparePreviewControls(directory, base, sha)), path).toEqual(
          {
            source: base,
            sha,
            unchanged: false,
          },
        )
        git("checkout", "--quiet", "--detach", base)
      }
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
  test("packs readable, deterministic exact Git tree files and does not use the working tree", async () => {
    const git = Bun.spawnSync(["git", "show", "-s", "--format=%H%n%cI", "HEAD"])
    expect(git.exitCode).toBe(0)
    const [sha = "", date = ""] = git.stdout.toString().trim().split(/\r?\n/)
    expect(await Effect.runPromise(comparePreviewControls(process.cwd(), sha, sha))).toEqual({
      source: sha,
      sha,
      unchanged: true,
    })
    const utc = new Date(date).toISOString().replace(".000Z", "Z")
    const pack = (name: PreviewPackage) =>
      Effect.runPromise(packPreview(process.cwd(), name, 123, sha, utc))
    const packed: Record<string, Awaited<ReturnType<typeof pack>>> = {}
    for (const name of previewPackages) {
      const one = await pack(name)
      const two = await pack(name)
      expect(one.integrity, name).toBe(two.integrity)
      expect(one.version).toEndWith(`.g${sha}`)
      const manifest = Bun.spawnSync(["tar", "-xOzf", "-", "package/package.json"], {
        stdin: one.archive,
      })
      expect(manifest.exitCode).toBe(0)
      expect(JSON.parse(manifest.stdout.toString())).toMatchObject({ name, version: one.version })
      packed[name] = one
      expect(
        await Effect.runPromise(Effect.flip(packPreview(process.cwd(), name, 123, sha, before))),
      ).toMatchObject({ detail: "The candidate committer UTC has changed" })
    }
    // One version for both packages, from different trees.
    expect(packed["holyagent"]?.version).toBe(packed["pi-holyagent-skills"]?.version)
    expect(packed["holyagent"]?.integrity).not.toBe(packed["pi-holyagent-skills"]?.integrity)
    const files = Bun.spawnSync(["tar", "-tzf", "-"], {
      stdin: packed["pi-holyagent-skills"]?.archive,
    })
    expect(files.stdout.toString()).toContain("package/skills/hillclimb/SKILL.md")
    expect(files.stdout.toString()).not.toContain("package/scripts/")
  }, 20000)
})

test("live read binds the exact HEAD and workflow attempt, and a newer fork neither gets a tag nor blocks the same-repository PR", async () => {
  const git = Bun.spawnSync(["git", "show", "-s", "--format=%H%n%cI", "HEAD"])
  const [source = "", date = ""] = git.stdout.toString().trim().split(/\r?\n/)
  const utc = new Date(date).toISOString().replace(".000Z", "Z")
  const packedBy = {
    holyagent: await Effect.runPromise(packPreview(process.cwd(), "holyagent", 1, source, utc)),
    "pi-holyagent-skills": await Effect.runPromise(
      packPreview(process.cwd(), "pi-holyagent-skills", 1, source, utc),
    ),
  }
  const packed = packedBy.holyagent
  const auth: string[] = []
  let moved = false
  let devHead = source
  let listReads = 0
  let attempt = ""
  let runAttempt = 2
  let receipt: "exact" | "missing" | "retargeted" | "duplicate" | "old-head" = "exact"
  let testResult = "success"
  let runRepository = 1432373627
  let newerAssociation: "none" | "other" | "missing" | "multiple" = "none"
  let packageLookups = 0
  const repository = { id: 1432373627 }
  const base = { ref: "dev", sha: source, repo: repository }
  const sameRepoHead = { ref: "same-repo/pr", sha: source, repo: repository }
  let confirm: PreviewConfirmation | undefined
  const request = (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    const headers = new Headers(init.headers)
    expect(init.redirect).toBe("error")
    const json = (v: unknown) => Promise.resolve(Response.json(v))
    if (new URL(url).origin === "https://registry.npmjs.org") {
      expect(headers.has("authorization")).toBe(false)
      if (
        path === "/-/package/holyagent/dist-tags" ||
        path === "/-/package/pi-holyagent-skills/dist-tags"
      )
        return json({ latest: "0.3.4", pr: packed.version })
      packageLookups++
      const name = previewPackages.find((candidate) => path === `/${candidate}/${packed.version}`)
      if (!name) throw new Error(`Unexpected registry lookup: ${path}`)
      return json({
        name,
        version: packed.version,
        dist: { integrity: packedBy[name].integrity },
      })
    }
    expect(headers.get("authorization")).toBe("Bearer test-token")
    auth.push(path)
    if (path.endsWith("/branches/dev"))
      return json({ name: "dev", protected: true, commit: { sha: devHead } })
    if (path.endsWith("/pulls") || path.endsWith("/pulls/1")) {
      if (path.endsWith("/pulls")) listReads++
      const row = {
        state: "open",
        draft: false,
        base,
      }
      const rows = [
        { ...row, number: 1, head: sameRepoHead },
        {
          ...row,
          number: 2,
          head: { ref: "fork/pr", sha: moved && listReads === 2 ? prior : head, repo: { id: 20 } },
        },
      ]
      return json(path.endsWith("/pulls/1") ? rows[0] : rows)
    }
    if (path.endsWith(`/git/commits/${source}`))
      return json({ sha: source, committer: { date: utc } })
    if (path.endsWith(`/git/commits/${head}`))
      return json({ sha: head, committer: { date: "2099-01-01T00:00:00Z" } })
    if (path.endsWith("/actions/workflows/validation.yml/runs")) {
      const target = { number: 1, head: sameRepoHead, base }
      const other = { number: 99, head: sameRepoHead, base: { ...base, ref: "main" } }
      const original = {
        id: 51,
        run_attempt: runAttempt,
        path: ".github/workflows/validation.yml",
        event: "pull_request",
        head_branch: sameRepoHead.ref,
        head_sha: source,
        repository: { id: runRepository },
        head_repository: repository,
        status: "completed",
        conclusion: "success",
        created_at: now,
        pull_requests: [target],
      }
      const workflow_runs = [original]
      if (newerAssociation !== "none")
        workflow_runs.push({
          ...original,
          id: 52,
          pull_requests:
            newerAssociation === "missing"
              ? []
              : newerAssociation === "multiple"
                ? [target, other]
                : [other],
        })
      return json({ total_count: workflow_runs.length, workflow_runs })
    }
    if (path.includes("/actions/runs/")) {
      attempt = path
      const receiptName = `preview-evidence repo=${repository.id} pr=1 base=${receipt === "retargeted" ? `main:${prior}` : `dev:${source}`} head=${repository.id}:${receipt === "old-head" ? prior : source}`
      const names = [
        "branch-model",
        "check",
        "windows",
        "installers",
        "macos",
        ...(receipt === "missing" ? [] : [receiptName]),
        ...(receipt === "duplicate" ? [receiptName + "-other"] : []),
      ]
      return json({
        total_count: names.length,
        jobs: names.map((name) => ({
          name,
          head_sha: source,
          status: "completed",
          conclusion: name === "check" ? testResult : "success",
        })),
      })
    }
    throw new Error(`Unexpected request: ${path}`)
  }
  const raw = await Effect.runPromise(
    readPreviewEvidence(process.cwd(), "test-token", request, undefined, (verify) => {
      confirm = verify
    }),
  )
  expect(raw.candidates.find((pull) => pull.number === 1)).toMatchObject({
    sha: source,
    committerUtc: utc,
    artifact: {
      sha: source,
      packages: {
        holyagent: {
          expectedIntegrity: packedBy.holyagent.integrity,
          registryIntegrity: packedBy.holyagent.integrity,
        },
        "pi-holyagent-skills": {
          expectedIntegrity: packedBy["pi-holyagent-skills"].integrity,
          registryIntegrity: packedBy["pi-holyagent-skills"].integrity,
        },
      },
    },
  })
  const loaded = await plan(raw)
  // The fork's newer head is not eligible, so only PR 1 is tagged; the stray `pr` is cleared.
  expect(loaded.candidates.find(({ number }) => number === 2)?.status).toBe("ineligible")
  expect(loaded.changes).toEqual(
    previewPackages.flatMap((name): PreviewChange[] => [
      { op: "remove", package: name, tag: "pr", previous: packed.version },
      { op: "add", package: name, tag: "pr-1", version: packed.version },
    ]),
  )
  expect(attempt).toEndWith("/actions/runs/51/attempts/2/jobs")
  expect(auth.some((url) => url.endsWith("/reviews"))).toBe(false)
  if (!confirm) throw new Error("Missing write confirmation")
  await Effect.runPromise(confirm(1, source))
  // Dev moving past the checkout before a write is a moved source; the write is refused either way.
  devHead = prior
  const movedBeforeWrite = await Effect.runPromise(Effect.flip(confirm(1, source)))
  expect(movedBeforeWrite).toBeInstanceOf(PreviewSourceMoved)
  expect(movedBeforeWrite).toMatchObject({ detail: "Protected dev moved before the write" })
  devHead = source
  runAttempt = 3
  await expect(Effect.runPromise(confirm(1, source))).rejects.toMatchObject({
    detail: expect.stringContaining("attempt changed"),
  })
  runAttempt = 2
  newerAssociation = "other"
  const withOtherPR = await Effect.runPromise(readPreviewPlan(process.cwd(), "test-token", request))
  for (const name of previewPackages)
    expect(withOtherPR.changes).toContainEqual({
      op: "add",
      package: name,
      tag: "pr-1",
      version: packed.version,
    })
  expect(attempt).toEndWith("/actions/runs/51/attempts/2/jobs")
  for (const unknown of ["missing", "multiple"] as const) {
    newerAssociation = unknown
    const ambiguous = await Effect.runPromise(readPreviewPlan(process.cwd(), "test-token", request))
    expect(ambiguous.candidates.find((candidate) => candidate.number === 1)?.status, unknown).toBe(
      "waiting-validation",
    )
    expect(
      ambiguous.changes.some(({ op }) => op === "add"),
      unknown,
    ).toBe(false)
  }
  newerAssociation = "none"
  const reads = packageLookups
  for (const invalid of ["missing", "retargeted", "duplicate", "old-head"] as const) {
    receipt = invalid
    const reject = await Effect.runPromise(readPreviewPlan(process.cwd(), "test-token", request))
    expect(reject.candidates.find((candidate) => candidate.number === 1)?.status, invalid).toBe(
      "waiting-validation",
    )
    expect(
      reject.changes.some(({ op }) => op === "add"),
      invalid,
    ).toBe(false)
  }
  receipt = "exact"
  testResult = "skipped"
  await expect(Effect.runPromise(confirm(1, source))).rejects.toMatchObject({
    detail: expect.stringContaining("attempt changed"),
  })
  const skipped = await Effect.runPromise(readPreviewPlan(process.cwd(), "test-token", request))
  expect(skipped.changes.some(({ op }) => op === "add")).toBe(false)
  testResult = "success"
  runRepository = 2
  const foreign = await Effect.runPromise(readPreviewPlan(process.cwd(), "test-token", request))
  expect(foreign.changes.some(({ op }) => op === "add")).toBe(false)
  expect(packageLookups).toBe(reads)
  runRepository = repository.id
  moved = true
  listReads = 0
  // The open PR set moving is a block, not a moved source: only dev moving is.
  const prSetMoved = await Effect.runPromise(
    Effect.flip(readPreviewPlan(process.cwd(), "test-token", request)),
  )
  expect(prSetMoved).toMatchObject({
    detail: "Protected main or the open PR set moved during the evidence read",
  })
  expect(prSetMoved).not.toBeInstanceOf(PreviewSourceMoved)
}, 20000)

describe("a protected dev that moves under a run", () => {
  const checkout = Bun.spawnSync(["git", "rev-parse", "HEAD"]).stdout.toString().trim()
  const newer = checkout.startsWith("a") ? "b".repeat(40) : "a".repeat(40)
  /** A read whose dev branch answers with the given heads in turn, the last one for any later call. */
  const readWith = (devHeads: readonly string[]) => {
    let reads = 0
    const request = (url: string) => {
      const path = new URL(url).pathname
      if (path.endsWith("/branches/dev")) {
        const sha = devHeads[Math.min(reads++, devHeads.length - 1)]
        return Promise.resolve(Response.json({ name: "dev", protected: true, commit: { sha } }))
      }
      if (path.endsWith("/pulls")) return Promise.resolve(Response.json([]))
      if (path.endsWith("/dist-tags")) return Promise.resolve(Response.json({ latest: "0.3.4" }))
      throw new Error(`Unexpected request: ${path}`)
    }
    return Effect.runPromise(Effect.flip(readPreviewPlan(process.cwd(), "test-token", request)))
  }

  test("is a moved source when dev is already past the checkout or passes it during the read", async () => {
    for (const heads of [[newer], [checkout, newer]]) {
      const error = await readWith(heads)
      expect(error).toBeInstanceOf(PreviewSourceMoved)
      expect(error._tag).toBe("PreviewBlocked")
    }
  })

  test("a dev that stayed put gets no moved source from a failing read", async () => {
    // No error at all would plan an empty channel; a missing registry answer is a plain block.
    const request = (url: string) => {
      const path = new URL(url).pathname
      if (path.endsWith("/branches/dev"))
        return Promise.resolve(
          Response.json({ name: "dev", protected: true, commit: { sha: checkout } }),
        )
      if (path.endsWith("/pulls")) return Promise.resolve(Response.json([]))
      return Promise.resolve(new Response("unavailable", { status: 503 }))
    }
    const error = await Effect.runPromise(
      Effect.flip(readPreviewPlan(process.cwd(), "test-token", request)),
    )
    expect(error).toMatchObject({ detail: "The public npm dist-tags could not be read" })
    expect(error).not.toBeInstanceOf(PreviewSourceMoved)
  })
})
