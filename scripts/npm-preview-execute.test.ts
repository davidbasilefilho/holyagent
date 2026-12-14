import { expect, spyOn, test } from "bun:test"

import { Effect } from "effect"

import { executePreview, type PreviewExecution } from "./npm-preview-execute.ts"
import { previewTagArgs, reconcilePreviews, settlePreviews } from "./npm-preview-publisher.ts"
import {
  PreviewBlocked,
  type PreviewEvidence,
  type PreviewPackage,
  previewPackages,
  PreviewSourceMoved,
  previewVersion,
} from "./npm-preview.ts"

const head = "1".repeat(40)
const source = "2".repeat(40)
const time = "2026-11-27T13:18:42Z"
const archives: Record<PreviewPackage, Uint8Array> = {
  holyagent: new Uint8Array([1, 2, 3]),
  "pi-holyagent-skills": new Uint8Array([4, 5, 6]),
}
const integrity = (name: PreviewPackage) =>
  `sha512-${new Bun.CryptoHasher("sha512").update(archives[name]).digest("base64")}`
const version = previewVersion("0.4.0", 172, time, head)
const stage = (name: PreviewPackage) =>
  ({ op: "stage", source, package: name, number: 172, head }) as const
const promote = {
  op: "tag",
  source,
  change: { op: "add", package: "holyagent", tag: "pr-172", version },
} as const
const initialTags = { latest: "0.3.4", dev: "0.4.0-dev.1" }

const fixture = () => {
  let evidence: PreviewEvidence = {
    repository: "davidbasilefilho/holyagent",
    source: { sha: source, checkout: source, protected: true },
    complete: true,
    tags: { holyagent: { ...initialTags }, "pi-holyagent-skills": { ...initialTags } },
    candidates: [
      {
        number: 172,
        open: true,
        draft: false,
        base: "dev",
        head: "fix/setup",
        sha: head,
        sameRepository: true,
        committerUtc: time,
        baseVersion: "0.4.0",
        controls: { source, sha: head, unchanged: true },
        validation: { sha: head, state: "success" },
        artifact: {
          sha: head,
          packages: {
            holyagent: { expectedIntegrity: integrity("holyagent"), registryIntegrity: null },
            "pi-holyagent-skills": {
              expectedIntegrity: integrity("pi-holyagent-skills"),
              registryIntegrity: null,
            },
          },
        },
      },
    ],
  }
  const calls: string[] = []
  const change = (update: (current: PreviewEvidence) => PreviewEvidence) => {
    evidence = update(evidence)
  }
  const io: PreviewExecution = {
    evidence: () => Effect.succeed(evidence),
    pack: (name, number, sha, utc) =>
      Effect.sync(() => {
        calls.push(`pack ${name} ${number} ${sha} ${utc}`)
        return { version, archive: archives[name] }
      }),
    publish: (name, published, bytes, tag) =>
      Effect.sync(() => {
        expect(bytes).toEqual(archives[name])
        expect(tag).toBe(`pr-staged-172-${head}`)
        calls.push(`publish ${name} ${published}`)
        change((snapshot) => ({
          ...snapshot,
          tags: { ...snapshot.tags, [name]: { ...snapshot.tags[name], [tag]: published } },
          candidates: snapshot.candidates.map((candidate) =>
            candidate.artifact
              ? {
                  ...candidate,
                  artifact: {
                    ...candidate.artifact,
                    packages: {
                      ...candidate.artifact.packages,
                      [name]: {
                        expectedIntegrity: integrity(name),
                        registryIntegrity: integrity(name),
                      },
                    },
                  },
                }
              : candidate,
          ),
        }))
      }),
    tag: (operation) =>
      Effect.sync(() => {
        calls.push(`tag ${operation.package} ${operation.tag}`)
        const tags = { ...evidence.tags[operation.package] }
        if (operation.op === "add") tags[operation.tag] = operation.version
        else delete tags[operation.tag]
        change((previous) => ({
          ...previous,
          tags: { ...previous.tags, [operation.package]: tags },
        }))
      }),
  }
  return { io, calls, change, observed: () => evidence }
}

test("immutable publication and verified promotion are separate and isolated from dev/latest", async () => {
  const x = fixture()
  expect(await Effect.runPromise(executePreview(stage("holyagent"), x.io))).toBe("stage-verified")
  expect(await Effect.runPromise(executePreview(stage("pi-holyagent-skills"), x.io))).toBe(
    "stage-verified",
  )
  for (const name of previewPackages) {
    expect(x.observed().tags[name]).not.toHaveProperty("pr")
    expect(x.observed().tags[name]).not.toHaveProperty("pr-172")
    expect(await Effect.runPromise(executePreview(stage(name), x.io))).toBe("already-staged")
  }
  expect(await Effect.runPromise(executePreview(promote, x.io))).toBe("tag-verified")
  expect(x.observed().tags.holyagent).toMatchObject({
    "pr-172": version,
    latest: "0.3.4",
    dev: "0.4.0-dev.1",
  })
  // Promotion is per package: the other package's tag did not move.
  expect(x.observed().tags["pi-holyagent-skills"]).not.toHaveProperty("pr-172")
  const other = {
    ...promote,
    change: { ...promote.change, package: "pi-holyagent-skills" },
  } as const
  expect(await Effect.runPromise(executePreview(other, x.io))).toBe("tag-verified")
  // The floating `pr` is no channel: it cannot be requested on either package.
  for (const name of previewPackages)
    await expect(
      Effect.runPromise(
        executePreview(
          { ...promote, change: { ...promote.change, package: name, tag: "pr" } },
          x.io,
        ),
      ),
    ).rejects.toMatchObject({ detail: expect.stringContaining("no longer matches") })
  for (const name of previewPackages)
    expect(Object.keys(x.observed().tags[name]).sort()).toEqual(
      [...Object.keys(initialTags), "pr-172", `pr-staged-172-${head}`].sort(),
    )
  expect(x.calls.map((line) => line.split(" ")[0])).toEqual([
    "pack",
    "publish",
    "pack",
    "publish",
    "tag",
    "tag",
  ])
})

test("a package is not staged twice and a half-staged candidate is not promotable", async () => {
  const x = fixture()
  await Effect.runPromise(executePreview(stage("holyagent"), x.io))
  // Only one package holds its bytes, so the candidate is still waiting and no tag is planned.
  await expect(Effect.runPromise(executePreview(promote, x.io))).rejects.toMatchObject({
    detail: expect.stringContaining("no longer matches"),
  })
  expect(await Effect.runPromise(executePreview(stage("holyagent"), x.io))).toBe("already-staged")
  expect(x.calls.filter((line) => line.startsWith("publish"))).toHaveLength(1)
})

test("a stale force-push or modified archive never reaches a writer", async () => {
  const x = fixture()
  const original = x.io.pack
  const race = {
    ...x.io,
    pack: (...args: Parameters<PreviewExecution["pack"]>) =>
      original(...args).pipe(
        Effect.tap(() =>
          Effect.sync(() =>
            x.change((before) => ({
              ...before,
              candidates: before.candidates.map((candidate) => ({
                ...candidate,
                sha: "3".repeat(40),
              })),
            })),
          ),
        ),
      ),
  }
  const altered = { ...x.io, pack: () => Effect.succeed({ version, archive: new Uint8Array([0]) }) }
  const swapped = {
    ...x.io,
    // The other package's bytes are never accepted for this one.
    pack: () => Effect.succeed({ version, archive: archives["pi-holyagent-skills"] }),
  }
  for (const io of [altered, swapped])
    await expect(Effect.runPromise(executePreview(stage("holyagent"), io))).rejects.toMatchObject({
      detail: expect.stringContaining("not the validated"),
    })
  await expect(Effect.runPromise(executePreview(stage("holyagent"), race))).rejects.toMatchObject({
    detail: expect.stringContaining("moved while staging"),
  })
  expect(x.calls).toHaveLength(1)
  expect(x.observed().tags).toEqual({
    holyagent: initialTags,
    "pi-holyagent-skills": initialTags,
  })
})

test("pending packages and arbitrary tag names cannot be requested for promotion", async () => {
  const x = fixture()
  await expect(Effect.runPromise(executePreview(promote, x.io))).rejects.toMatchObject({
    detail: expect.stringContaining("no longer matches"),
  })
  for (const name of previewPackages) await Effect.runPromise(executePreview(stage(name), x.io))
  for (const tag of ["latest", "dev", "pr", "pr-171", "arbitrary"]) {
    const request = { ...promote, change: { ...promote.change, tag } }
    await expect(Effect.runPromise(executePreview(request, x.io))).rejects.toMatchObject({
      detail: expect.stringContaining("no longer matches"),
    })
  }
  expect(x.calls.some((line) => line.startsWith("tag "))).toBe(false)
})

test("a failed or misdirected registry write is reported rather than retried or treated as success", async () => {
  const x = fixture()
  const noWrite = { ...x.io, publish: () => Effect.void }
  await expect(
    Effect.runPromise(executePreview(stage("holyagent"), noWrite)),
  ).rejects.toMatchObject({ detail: expect.stringContaining("readback disagreed") })
  // The write landed in the other package's registry entry.
  const wrongPackage = {
    ...x.io,
    publish: (_name: PreviewPackage, published: string, _bytes: Uint8Array, tag: string) =>
      Effect.sync(() =>
        x.change((snapshot) => ({
          ...snapshot,
          tags: {
            ...snapshot.tags,
            "pi-holyagent-skills": { ...snapshot.tags["pi-holyagent-skills"], [tag]: published },
          },
          candidates: snapshot.candidates.map((candidate) =>
            candidate.artifact
              ? {
                  ...candidate,
                  artifact: {
                    ...candidate.artifact,
                    packages: {
                      ...candidate.artifact.packages,
                      "pi-holyagent-skills": {
                        expectedIntegrity: integrity("pi-holyagent-skills"),
                        registryIntegrity: integrity("pi-holyagent-skills"),
                      },
                    },
                  },
                }
              : candidate,
          ),
        })),
      ),
  }
  await expect(
    Effect.runPromise(executePreview(stage("holyagent"), wrongPackage)),
  ).rejects.toMatchObject({ detail: expect.stringContaining("readback disagreed") })
  const fresh = fixture()
  for (const name of previewPackages) await Effect.runPromise(executePreview(stage(name), fresh.io))
  const wrongTag = {
    ...fresh.io,
    tag: () =>
      Effect.sync(() =>
        fresh.change((snapshot) => ({
          ...snapshot,
          tags: { ...snapshot.tags, holyagent: { ...snapshot.tags.holyagent, "pr-171": version } },
        })),
      ),
  }
  await expect(Effect.runPromise(executePreview(promote, wrongTag))).rejects.toMatchObject({
    _tag: "PreviewBlocked",
  })
  expect(fresh.observed().tags.holyagent["pr-172"]).toBeUndefined()
})

test("the reconciler stages every package first, tags only pr-<number> on both, then cleans only its temporary tags", async () => {
  const x = fixture()
  const current = await Effect.runPromise(reconcilePreviews(x.io))
  expect(current.changes).toEqual([])
  const staged = `pr-staged-172-${head}`
  expect(x.calls).toEqual([
    `pack holyagent 172 ${head} ${time}`,
    `publish holyagent ${version}`,
    `pack pi-holyagent-skills 172 ${head} ${time}`,
    `publish pi-holyagent-skills ${version}`,
    "tag holyagent pr-172",
    "tag pi-holyagent-skills pr-172",
    `tag holyagent ${staged}`,
    `tag pi-holyagent-skills ${staged}`,
  ])
  for (const name of previewPackages)
    expect(x.observed().tags[name]).toEqual({ ...initialTags, "pr-172": version })
  const steady = [...x.calls]
  await Effect.runPromise(reconcilePreviews(x.io))
  expect(x.calls).toEqual(steady)
})

test("an operation planned for another protected source is a moved source and writes nothing", async () => {
  const x = fixture()
  const stale = { ...stage("holyagent"), source: "3".repeat(40) }
  await expect(Effect.runPromise(executePreview(stale, x.io))).rejects.toBeInstanceOf(
    PreviewSourceMoved,
  )
  expect(x.calls).toEqual([])
})

test("a run whose protected dev moves ends cleanly with a notice and writes nothing more, while any other block still fails it", async () => {
  const log = spyOn(console, "log").mockImplementation(() => {})
  const notices = () =>
    log.mock.calls.map(([line]) => String(line)).filter((line) => line.startsWith("::notice"))
  try {
    // The first package's archive is staged (reads 1 to 4); dev moves before the next read.
    const moves = fixture()
    let reads = 0
    const moving: PreviewExecution = {
      ...moves.io,
      evidence: () =>
        ++reads > 4
          ? Effect.fail(new PreviewSourceMoved({ detail: "Protected dev moved during the read" }))
          : moves.io.evidence(),
    }
    expect(await Effect.runPromise(settlePreviews(reconcilePreviews(moving)))).toBeUndefined()
    expect(moves.calls).toEqual([
      `pack holyagent 172 ${head} ${time}`,
      `publish holyagent ${version}`,
    ])
    expect(notices()).toEqual([
      expect.stringMatching(
        /^::notice title=Protected dev moved::Protected dev moved during the read; /,
      ),
    ])

    // The same read failing for any other reason, a block of the same class, still fails the run.
    log.mockClear()
    const blocks = fixture()
    reads = 0
    const blocking: PreviewExecution = {
      ...blocks.io,
      evidence: () =>
        ++reads > 4
          ? Effect.fail(new PreviewBlocked({ detail: "The open PR set moved during the read" }))
          : blocks.io.evidence(),
    }
    expect(await Effect.runPromiseExit(settlePreviews(reconcilePreviews(blocking)))).toMatchObject({
      _tag: "Failure",
      cause: {
        reasons: [
          { error: { _tag: "PreviewBlocked", detail: "The open PR set moved during the read" } },
        ],
      },
    })
    expect(notices()).toEqual([])

    // A finished run still returns its plan.
    const done = await Effect.runPromise(settlePreviews(reconcilePreviews(fixture().io)))
    expect(done?.changes).toEqual([])
  } finally {
    log.mockRestore()
  }
})

test("the reconciler clears a stray floating pr tag from either package without touching other tags", async () => {
  const x = fixture()
  x.change((snapshot) => ({
    ...snapshot,
    tags: {
      holyagent: { ...snapshot.tags.holyagent, pr: version },
      "pi-holyagent-skills": { ...snapshot.tags["pi-holyagent-skills"], pr: version },
    },
  }))
  await Effect.runPromise(reconcilePreviews(x.io))
  expect(x.calls.filter((line) => line.startsWith("tag ")).slice(0, 2)).toEqual([
    "tag holyagent pr",
    "tag pi-holyagent-skills pr",
  ])
  for (const name of previewPackages)
    expect(x.observed().tags[name]).toEqual({ ...initialTags, "pr-172": version })
})

test("no npm command can address dev/latest or a stage not owning that immutable version", () => {
  for (const name of previewPackages) {
    for (const tag of ["dev", "latest", "pr", "pr-171", `pr-staged-171-${head}`, "--registry"]) {
      expect(previewTagArgs({ op: "add", package: name, tag, version })).toBeUndefined()
    }
    // Another PR's version cannot be tagged as this PR, nor this version as another PR.
    expect(
      previewTagArgs({
        op: "add",
        package: name,
        tag: "pr-172",
        version: previewVersion("0.4.0", 171, time, head),
      }),
    ).toBeUndefined()
    // The retired floating tag may only be removed.
    expect(previewTagArgs({ op: "remove", package: name, tag: "pr", previous: version })).toEqual([
      "dist-tag",
      "rm",
      name,
      "pr",
    ])
    for (const tag of ["dev", "latest", `pr-staged-171-${head}`, "--registry"]) {
      expect(
        previewTagArgs({ op: "remove", package: name, tag, previous: version }),
      ).toBeUndefined()
    }
    expect(
      previewTagArgs({
        op: "remove",
        package: name,
        tag: `pr-staged-172-${head}`,
        previous: version,
      }),
    ).toEqual(["dist-tag", "rm", name, `pr-staged-172-${head}`])
    expect(previewTagArgs({ op: "add", package: name, tag: "pr-172", version })).toEqual([
      "dist-tag",
      "add",
      `${name}@${version}`,
      "pr-172",
    ])
  }
})
