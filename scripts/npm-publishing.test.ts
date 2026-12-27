import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync as createTemp, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Cause, Effect, Exit } from "effect"

import {
  MAIN_PACKAGE_DIRECTORY,
  type NpmResult,
  type NpmRunner,
  publishArtifact,
  PublishError,
  readbackAttempts,
  runPublishStep,
  settlePublication,
  STANDALONE_PACKAGE_DIRECTORY,
  Superseded,
  wroteEarlier,
} from "./npm-publishing.ts"
import { DevPublicationError, type verifyDevPublication } from "./verify-dev-publication.ts"

// Refuse fixtures under an existing repository, even when the system temp directory is overridden.
const mkdtempSync = (prefix: string) => {
  const dir = createTemp(prefix)
  const probe = Bun.spawnSync(["git", "-C", dir, "rev-parse", "--show-toplevel"], {
    stdout: "pipe",
    stderr: "pipe",
  })
  if (probe.exitCode !== 128) {
    rmSync(dir, { recursive: true, force: true })
    throw new Error("Fixture temp directory is inside a Git repository or Git is unavailable")
  }
  return dir
}

const ok = (stdout = "{}"): NpmResult => ({ exitCode: 0, stdout, stderr: "" })
const fail = (stdout: string, stderr = ""): NpmResult => ({ exitCode: 1, stdout, stderr })
const commit = "a".repeat(40)
const other = "b".repeat(40)
const context = {
  repository: "owner/repo",
  tag: "holyagent-0.4.0-dev.0123456",
  commit,
  token: "test",
}
const object = (type: string, sha: string) => Response.json({ object: { type, sha } })
const devHead = (sha = commit, isProtected = true) =>
  Response.json({ name: "dev", protected: isProtected, commit: { sha } })
const devTag = (dev = "0.4.0-dev.0123456") => Response.json({ dev })

describe("packed npm publication", () => {
  test("rejects absent or mismatched repository metadata before network or npm operations", async () => {
    const dir = mkdtempSync(join(tmpdir(), "npm-metadata-"))
    try {
      const valid = {
        type: "git",
        url: "https://github.com/owner/repo",
        directory: "packages/integrations/pi/dist",
      }
      for (const repository of [
        undefined,
        "https://github.com/owner/repo",
        { ...valid, type: "svn" },
        { ...valid, url: "https://github.com/other/repo" },
        { ...valid, directory: "other" },
      ]) {
        writeFileSync(
          join(dir, "package.json"),
          JSON.stringify({ name: "x", version: "1.0.0", repository }),
        )
        expect(
          Bun.spawnSync(["bun", "pm", "pack", "--destination", dir], { cwd: dir }).exitCode,
        ).toBe(0)
        let called = false
        const result = await Effect.runPromiseExit(
          publishArtifact(
            join(dir, "x-1.0.0.tgz"),
            "dev",
            context,
            () => {
              called = true
              return Effect.succeed(ok())
            },
            () => {
              called = true
              return Promise.resolve(new Response("{}"))
            },
          ),
        )
        expect(Exit.isFailure(result)).toBe(true)
        expect(called).toBe(false)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
  test("preflights the exact tag and rejects unsafe registry states without publishing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "npm-publish-test-"))
    try {
      writeFileSync(
        join(dir, "package.json"),
        JSON.stringify({
          name: "test-publish-artifact",
          version: "0.4.0-dev.0123456",
          repository: {
            type: "git",
            url: "https://github.com/owner/repo",
            directory: "packages/integrations/pi/dist",
          },
        }),
      )
      expect(
        Bun.spawnSync(["bun", "pm", "pack", "--destination", dir], { cwd: dir }).exitCode,
      ).toBe(0)
      const path = join(dir, "test-publish-artifact-0.4.0-dev.0123456.tgz")
      const integrity = `sha512-${new Bun.CryptoHasher("sha512").update(await Bun.file(path).arrayBuffer()).digest("base64")}`
      const existing = ok(
        JSON.stringify({
          name: "test-publish-artifact",
          version: "0.4.0-dev.0123456",
          dist: { integrity },
        }),
      )
      const missing = fail(JSON.stringify({ error: { code: "E404" } }))
      const exercise = async (
        github: Response[],
        responses: NpmResult[],
        tag = "dev",
        afterWrite = false,
      ) => {
        const calls: string[][] = []
        const urls: string[] = []
        const run: NpmRunner = (args) => {
          calls.push([...args])
          return Effect.succeed(responses.shift() ?? fail("", "unexpected command"))
        }
        // The standalone package's channel answers from the list and the main package's repeats it.
        let channel: Response | undefined
        const request = (input: string) => {
          if (input.endsWith("/holyagent/dist-tags") && channel !== undefined)
            return Promise.resolve(channel)
          urls.push(input)
          const response = github.shift() ?? new Response("", { status: 500 })
          if (input.endsWith("/dist-tags")) channel = response.clone()
          return Promise.resolve(response)
        }
        const result = await Effect.runPromiseExit(
          publishArtifact(path, tag, context, run, request, Effect.void, undefined, afterWrite),
        )
        return { result, calls, urls }
      }
      const absent = () => [new Response("{}"), new Response("", { status: 404 })]
      const callsAfterNetworkError: string[][] = []
      const networkError = await Effect.runPromiseExit(
        publishArtifact(
          path,
          "dev",
          context,
          (args) => {
            callsAfterNetworkError.push([...args])
            return Effect.succeed(ok())
          },
          () => Promise.reject(new Error("network error")),
        ),
      )
      expect(Exit.isFailure(networkError)).toBe(true)
      expect(callsAfterNetworkError).toEqual([])
      for (const github of [
        absent(),
        [new Response("{}"), object("commit", commit)],
        [new Response("{}"), object("tag", other), object("commit", commit)],
      ]) {
        const result = await exercise([...github, devHead(), devTag(), devHead()], [missing, ok()])
        // The call wrote the package itself, which is what lets the next package finish the pair.
        expect(result.result).toMatchObject({ _tag: "Success", value: true })
        expect(result.urls[1]).toEndWith(`/git/ref/tags/${context.tag}`)
        expect(result.calls).toEqual([
          ["view", "test-publish-artifact@0.4.0-dev.0123456", "--json"],
          ["publish", path, "--tag", "dev", "--provenance", "--ignore-scripts"],
        ])
        expect(result.urls.at(-3)).toEndWith("/branches/dev")
        expect(result.urls.at(-2)).toEndWith("/dist-tags")
        expect(result.urls.at(-1)).toEndWith("/branches/dev")
      }
      for (const stale of [
        devHead(other),
        devHead(commit, false),
        new Response("", { status: 403 }),
      ]) {
        const result = await exercise([...absent(), stale], [missing, ok()])
        expect(Exit.isFailure(result.result)).toBe(true)
        expect(result.calls).toEqual([
          ["view", "test-publish-artifact@0.4.0-dev.0123456", "--json"],
        ])
      }
      // A newer push to dev supersedes the run before it writes: it publishes nothing and is not an
      // error. A head that does not descend from the run's commit, or cannot be compared, still is.
      const superseded = await exercise(
        [...absent(), devHead(other), Response.json({ status: "ahead" })],
        [missing, ok()],
      )
      expect(superseded.result).toMatchObject({
        _tag: "Failure",
        cause: { reasons: [{ error: { _tag: "Superseded", head: other } }] },
      })
      expect(superseded.calls.map(([command]) => command)).toEqual(["view"])
      expect(superseded.urls.at(-1)).toEndWith(`/compare/${commit}...${other}`)
      for (const comparison of [
        Response.json({ status: "diverged" }),
        Response.json({ status: "behind" }),
        new Response("", { status: 404 }),
      ]) {
        const result = await exercise([...absent(), devHead(other), comparison], [missing, ok()])
        expect(result.result).toMatchObject({
          _tag: "Failure",
          cause: {
            reasons: [
              {
                error: {
                  _tag: "PublishError",
                  detail: expect.stringContaining("The branch head moved"),
                },
              },
            ],
          },
        })
        expect(result.calls.map(([command]) => command)).toEqual(["view"])
      }
      const latest = await exercise(
        [...absent(), devHead(other), Response.json({ status: "ahead" })],
        [missing, ok()],
        "latest",
      )
      expect(latest.calls.map(([command]) => command)).toEqual(["view", "publish"])
      const unexpected = await exercise(
        [...absent(), devHead(), devTag("unexpected"), devHead()],
        [missing, ok()],
      )
      expect(Exit.isFailure(unexpected.result)).toBe(true)
      expect(unexpected.calls.map(([command]) => command)).toEqual(["view", "publish"])
      // A newer push can land on dev while the run publishes, which takes minutes. Its own run waits
      // for this one and publishes next, so a head that descends from the run's commit is accepted
      // once npm holds this run's version, at the final check and while the dev channel propagates.
      const landed = await exercise(
        [...absent(), devHead(), devTag(), devHead(other), Response.json({ status: "ahead" })],
        [missing, ok()],
      )
      expect(Exit.isSuccess(landed.result)).toBe(true)
      expect(landed.calls.map(([command]) => command)).toEqual(["view", "publish"])
      expect(landed.urls.at(-1)).toEndWith(`/compare/${commit}...${other}`)
      const landedWhilePropagating = await exercise(
        [
          ...absent(),
          devHead(),
          devTag("previous"),
          devHead(other),
          Response.json({ status: "ahead" }),
          devTag(),
          devHead(other),
          Response.json({ status: "ahead" }),
        ],
        [missing, ok()],
      )
      expect(Exit.isSuccess(landedWhilePropagating.result)).toBe(true)
      // Anything but a verified descendant after the write is still a failure that names the write.
      for (const moved of [
        [devHead(other), Response.json({ status: "diverged" })],
        [devHead(other), Response.json({ status: "behind" })],
        [devHead(other), Response.json({ status: "identical" })],
        [devHead(other), new Response("", { status: 404 })],
        [devHead(other), new Response("not json")],
        [devHead("not-a-sha")],
        [new Response("", { status: 403 })],
        [devHead(commit, false)],
      ]) {
        const result = await exercise([...absent(), devHead(), devTag(), ...moved], [missing, ok()])
        expect(result.result).toMatchObject({
          _tag: "Failure",
          cause: {
            reasons: [
              {
                error: {
                  _tag: "PublishError",
                  detail: expect.stringContaining("protected branch head could not be reconfirmed"),
                },
              },
            ],
          },
        })
        expect(result.calls.map(([command]) => command)).toEqual(["view", "publish"])
      }
      // Once an earlier package of the run is on npm, a head that moved to a descendant no longer
      // supersedes the run: it finishes its pair, and the newer head's run publishes next. Any other
      // head still fails before the write.
      const ahead = () => Response.json({ status: "ahead" })
      const finishing = await exercise(
        [...absent(), devHead(other), ahead(), devTag(), devHead(other), ahead()],
        [missing, ok()],
        "dev",
        true,
      )
      expect(finishing.result).toMatchObject({ _tag: "Success", value: true })
      expect(finishing.calls.map(([command]) => command)).toEqual(["view", "publish"])
      for (const moved of [
        [devHead(other), Response.json({ status: "diverged" })],
        [devHead(other), new Response("", { status: 404 })],
        [devHead("not-a-sha")],
      ]) {
        const result = await exercise([...absent(), ...moved], [missing, ok()], "dev", true)
        expect(result.result).toMatchObject({
          _tag: "Failure",
          cause: {
            reasons: [
              {
                error: {
                  _tag: "PublishError",
                  detail: expect.stringContaining("The branch head moved"),
                },
              },
            ],
          },
        })
        expect(result.calls.map(([command]) => command)).toEqual(["view"])
      }
      const propagated = await exercise(
        [...absent(), devHead(), devTag("previous"), devHead(), devTag(), devHead()],
        [missing, ok()],
      )
      expect(Exit.isSuccess(propagated.result)).toBe(true)
      expect(propagated.calls.map(([command]) => command)).toEqual(["view", "publish"])
      // npm went public 5.5 minutes after the publish step began in the runs that failed on
      // 2026-12-02 and 2026-12-03, which is 22 fifteen-second readbacks.
      const slow = [...absent(), devHead(), devTag("previous")]
      for (let attempt = 1; attempt < 22; attempt++) slow.push(devHead(), devTag("previous"))
      slow.push(devHead(), devTag(), devHead())
      const slowPublication = await exercise(slow, [missing, ok()])
      expect(Exit.isSuccess(slowPublication.result)).toBe(true)
      expect(slowPublication.calls.map(([command]) => command)).toEqual(["view", "publish"])
      for (const github of [
        [new Response("{}"), object("commit", other)],
        [new Response("{}"), object("tag", other), object("commit", other)],
        [new Response("{}"), object("tag", other), new Response("", { status: 500 })],
        [new Response("{}"), new Response("", { status: 500 })],
        [new Response("", { status: 404 })],
        [new Response("{}"), new Response("invalid")],
      ]) {
        const result = await exercise(github, [missing, ok()])
        expect(Exit.isFailure(result.result)).toBe(true)
        expect(result.calls).toEqual([])
      }
      const nested = await exercise(
        [
          new Response("{}"),
          object("tag", other),
          object("tag", "c".repeat(40)),
          object("commit", commit),
        ],
        [missing, ok()],
      )
      expect(nested.calls.some(([command]) => command === "publish")).toBe(false)
      expect(nested.calls).toEqual([])
      expect(Exit.isFailure(nested.result)).toBe(true)
      for (const tag of ["dev", "latest", "custom"]) {
        const result = await exercise(absent(), [existing], tag)
        expect(Exit.isFailure(result.result)).toBe(true)
        if (Exit.isFailure(result.result)) {
          const error = Cause.squash(result.result.cause)
          expect(error).toBeInstanceOf(PublishError)
          if (error instanceof PublishError)
            expect(error.detail).toContain("trusted provenance cannot currently be established")
        }
        expect(result.calls).toEqual([
          ["view", "test-publish-artifact@0.4.0-dev.0123456", "--json"],
        ])
      }
      for (const response of [
        ok("not json"),
        ok(JSON.stringify({ name: 42 })),
        fail(JSON.stringify({ error: { code: "E401" } })),
        fail("", "network error"),
        fail("not json"),
      ]) {
        const result = await exercise(absent(), [response])
        expect(Exit.isFailure(result.result)).toBe(true)
        expect(result.calls).toHaveLength(1)
      }
      expect(
        Exit.isFailure(
          (await exercise([...absent(), devHead()], [missing, fail("", "publish denied")])).result,
        ),
      ).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("the standalone skills package", () => {
  const manifest = {
    name: "pi-holyagent-skills",
    version: "1.2.3",
    repository: {
      type: "git",
      url: "https://github.com/owner/repo",
      directory: "packages/integrations/pi/dist-standalone",
    },
  }
  const missing = fail(JSON.stringify({ error: { code: "E404" } }))
  const absent = () => [new Response("{}"), new Response("", { status: 404 })]
  const pack = async (dir: string) => {
    writeFileSync(join(dir, "package.json"), JSON.stringify(manifest))
    expect(Bun.spawnSync(["bun", "pm", "pack", "--destination", dir], { cwd: dir }).exitCode).toBe(
      0,
    )
    return join(dir, "pi-holyagent-skills-1.2.3.tgz")
  }
  const run = async (path: string, responses: NpmResult[], tag = "latest") => {
    const calls: string[][] = []
    const runner: NpmRunner = (args) => {
      calls.push([...args])
      return Effect.succeed(responses.shift() ?? fail("", "unexpected command"))
    }
    const github = absent()
    const result = await Effect.runPromiseExit(
      publishArtifact(
        path,
        tag,
        { ...context, tag: "holyagent-1.2.3" },
        runner,
        () => Promise.resolve(github.shift() ?? new Response("", { status: 500 })),
        Effect.void,
      ),
    )
    return { result, calls }
  }

  test("is published from its own folder, and a repeated run accepts only an identical copy", async () => {
    const dir = mkdtempSync(join(tmpdir(), "npm-standalone-"))
    try {
      const path = await pack(dir)
      const integrity = `sha512-${new Bun.CryptoHasher("sha512").update(await Bun.file(path).arrayBuffer()).digest("base64")}`
      const published = await run(path, [missing, ok()])
      expect(published.result).toMatchObject({ _tag: "Success", value: true })
      expect(published.calls).toEqual([
        ["view", "pi-holyagent-skills@1.2.3", "--json"],
        ["publish", path, "--tag", "latest", "--provenance"],
      ])
      const again = await run(path, [
        ok(JSON.stringify({ name: manifest.name, version: manifest.version, dist: { integrity } })),
      ])
      // A copy another run published is not this call's write.
      expect(again.result).toMatchObject({ _tag: "Success", value: false })
      expect(again.calls.map(([command]) => command)).toEqual(["view"])
      const changed = await run(path, [
        ok(
          JSON.stringify({
            name: manifest.name,
            version: manifest.version,
            dist: { integrity: "sha512-other" },
          }),
        ),
      ])
      expect(Exit.isFailure(changed.result)).toBe(true)
      expect(changed.calls.map(([command]) => command)).toEqual(["view"])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test("waits for a staged version to be listed, then checks it is the packed artifact", async () => {
    const dir = mkdtempSync(join(tmpdir(), "npm-standalone-staged-"))
    try {
      const path = await pack(dir)
      const integrity = `sha512-${new Bun.CryptoHasher("sha512").update(await Bun.file(path).arrayBuffer()).digest("base64")}`
      const staged = fail(
        "",
        'npm error code E409\nnpm error 409 Conflict - PUT https://registry.npmjs.org/pi-holyagent-skills - Cannot publish over previously staged version "1.2.3".\n',
      )
      const listed = ok(
        JSON.stringify({ name: manifest.name, version: manifest.version, dist: { integrity } }),
      )
      const waited = await run(path, [missing, staged, missing, listed])
      expect(waited.result).toMatchObject({ _tag: "Success", value: false })
      expect(waited.calls.map(([command]) => command)).toEqual(["view", "publish", "view", "view"])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("protected dev publication recovery", () => {
  const version = "0.4.0-dev.2026-11-27.20-54-33.ga371bbd"
  const devCommit = `a371bbd${"a".repeat(33)}`
  const devContext = {
    repository: "davidbasilefilho/holyagent",
    tag: `holyagent-${version}`,
    commit: devCommit,
    token: "test",
  }
  const staged = (
    value = version,
    code = "E409",
    registry = "https://registry.npmjs.org/holyagent",
  ) =>
    fail(
      "",
      `npm error code ${code}\nnpm error 409 Conflict - PUT ${registry} - Cannot publish over previously staged version "${value}".\nnpm error A complete log of this run can be found in: /tmp/npm-debug.log\n`,
    )
  const missing = fail(JSON.stringify({ error: { code: "E404" } }))

  test("only resumes an exact immutable dev publication on the current protected head", async () => {
    const dir = mkdtempSync(join(tmpdir(), "npm-dev-recovery-"))
    try {
      const manifest = {
        name: "holyagent",
        version,
        repository: {
          type: "git",
          url: `https://github.com/${devContext.repository}`,
          directory: "packages/integrations/pi/dist",
        },
      }
      writeFileSync(join(dir, "package.json"), JSON.stringify(manifest))
      expect(
        Bun.spawnSync(["bun", "pm", "pack", "--destination", dir], { cwd: dir }).exitCode,
      ).toBe(0)
      const path = join(dir, `holyagent-${version}.tgz`)
      const contents = await Bun.file(path).arrayBuffer()
      const integrity = `sha512-${new Bun.CryptoHasher("sha512").update(contents).digest("base64")}`
      const metadata = { name: manifest.name, version, dist: { integrity } }
      const existing = ok(JSON.stringify(metadata))
      type Scenario = {
        responses?: NpmResult[]
        channels?: string[]
        branches?: Response[]
        comparisons?: Response[]
        refs?: Response[]
        errors?: DevPublicationError[]
        tag?: string
        context?: typeof devContext
      }
      const exercise = async ({
        responses = [existing],
        channels = [],
        branches = [],
        comparisons = [],
        refs = [],
        errors = [],
        tag = "dev",
        context: target = devContext,
      }: Scenario = {}) => {
        const calls: string[][] = []
        const requests: string[] = []
        const verified: Parameters<typeof verifyDevPublication>[] = []
        let waits = 0
        const run: NpmRunner = (args) => {
          calls.push([...args])
          return Effect.succeed(responses.shift() ?? fail("", "unexpected command"))
        }
        const request = (url: string, init: RequestInit) => {
          expect(init.method ?? "GET").toBe("GET")
          requests.push(url)
          if (url.endsWith("/branches/dev"))
            return Promise.resolve(branches.shift() ?? devHead(devCommit))
          if (url.includes("/compare/"))
            return Promise.resolve(comparisons.shift() ?? new Response("", { status: 500 }))
          if (url.endsWith("/dist-tags"))
            return Promise.resolve(devTag(channels.shift() ?? version))
          if (url.includes("/git/ref/tags/"))
            return Promise.resolve(refs.shift() ?? new Response("", { status: 404 }))
          if (url === `https://api.github.com/repos/${target.repository}`)
            return Promise.resolve(new Response("{}"))
          return Promise.reject(new Error(`Unexpected request ${url}`))
        }
        const verify: typeof verifyDevPublication = (file, identity) => {
          verified.push([file, identity])
          const error = errors.shift()
          return error === undefined
            ? Effect.succeed({ runId: 123, attempt: 1, sha256: "0".repeat(64) })
            : Effect.fail(error)
        }
        const exit = await Effect.runPromiseExit(
          publishArtifact(
            path,
            tag,
            target,
            run,
            request,
            Effect.sync(() => {
              waits++
            }),
            verify,
          ),
        )
        const error = Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined
        return {
          calls,
          error,
          requests,
          verified,
          waits,
          wrote: Exit.isSuccess(exit) && exit.value,
        }
      }
      const view = ["view", `holyagent@${version}`, "--json"]
      const publish = ["publish", path, "--tag", "dev", "--provenance", "--ignore-scripts"]
      const verification: Parameters<typeof verifyDevPublication> = [
        path,
        { repository: devContext.repository, commit: devCommit, version },
      ]
      const retained = await exercise()
      expect(retained.error).toBeUndefined()
      // Resuming an existing publication writes nothing, whoever started it.
      expect(retained.wrote).toBe(false)
      expect(retained.calls).toEqual([view])
      expect(retained.waits).toBe(0)
      expect(retained.verified).toEqual([verification])
      expect(
        retained.requests.filter((url) => url.endsWith(`/git/ref/tags/${devContext.tag}`)),
      ).toHaveLength(2)
      expect(retained.requests.at(-1)).toEndWith("/branches/dev")

      const delayed = await exercise({
        responses: [missing, staged()],
        channels: ["old", version, version, version],
        errors: [
          new DevPublicationError({
            detail: "Exact version still returning HTTP 404",
            pending: true,
          }),
        ],
        refs: [object("commit", devCommit), object("commit", devCommit)],
      })
      expect(delayed.error).toBeUndefined()
      expect(delayed.wrote).toBe(false)
      expect(delayed.calls).toEqual([view, publish])
      expect(delayed.verified).toEqual([verification, verification])
      expect(delayed.waits).toBe(2)

      const invisible = await exercise({
        responses: [missing, staged()],
        channels: Array<string>(readbackAttempts).fill("old"),
      })
      expect(invisible.error).toMatchObject({
        detail: expect.stringContaining("within the readback window"),
      })
      expect(invisible.calls).toEqual([view, publish])
      expect(invisible.verified).toEqual([])
      expect(invisible.waits).toBe(readbackAttempts - 1)

      for (const rejected of [
        staged(`${version}-other`),
        staged(version, "E403"),
        staged(version, "E409", "https://other.example/holyagent"),
        fail("", "npm error code E409\nnpm error 409 arbitrary conflict"),
      ]) {
        const result = await exercise({ responses: [missing, rejected] })
        expect(result.error).toMatchObject({
          detail: expect.stringContaining("npm publish failed"),
        })
        expect(result.calls).toEqual([view, publish])
        expect(result.verified).toEqual([])
        expect(result.requests.filter((url) => url.endsWith("/branches/dev"))).toHaveLength(1)
      }

      for (const candidate of [
        { ...metadata, name: "other" },
        { ...metadata, version: `${version}-other` },
        { ...metadata, dist: { integrity: "sha512-something-else" } },
      ]) {
        const result = await exercise({ responses: [ok(JSON.stringify(candidate))] })
        expect(result.error).toBeInstanceOf(PublishError)
        expect(result.calls).toEqual([view])
        expect(result.verified).toEqual([])
      }

      for (const scenario of [
        { tag: "latest" },
        { tag: "custom" },
        { context: { ...devContext, tag: "holyagent-0.4.0-dev.2026-11-27.20-54-33.gbbbbbbb" } },
        { context: { ...devContext, commit: other } },
      ]) {
        const result = await exercise(scenario)
        expect(result.error).toMatchObject({
          detail: expect.stringContaining("trusted provenance cannot currently be established"),
        })
        expect(result.calls).toEqual([view])
        expect(result.verified).toEqual([])
      }

      const unaudited = await exercise({
        errors: [
          new DevPublicationError({ detail: "signed provenance commit mismatch", pending: false }),
        ],
      })
      expect(unaudited.error).toMatchObject({
        detail: expect.stringContaining("signed provenance commit mismatch"),
      })
      expect(unaudited.calls).toEqual([view])
      expect(unaudited.waits).toBe(0)
      expect(unaudited.verified).toEqual([verification])

      const diverged = () => Response.json({ status: "diverged" })
      for (const scenario of [
        { branches: [devHead(other)], comparisons: [diverged()] },
        { branches: [devHead(other)], comparisons: [new Response("", { status: 404 })] },
        { branches: [devHead("not-a-sha")] },
        { branches: [devHead(devCommit, false)] },
      ]) {
        const result = await exercise(scenario)
        expect(result.error).toBeDefined()
        expect(result.calls).toEqual([view])
        expect(result.verified).toEqual([])
      }

      // The version is already on npm, so a head that moved on to a descendant of the run's commit
      // changes nothing here: the dev channel still has to point at this version.
      const descendant = await exercise({
        branches: [devHead(other), devHead(other)],
        comparisons: [Response.json({ status: "ahead" }), Response.json({ status: "ahead" })],
      })
      expect(descendant.error).toBeUndefined()
      expect(descendant.wrote).toBe(false)
      expect(descendant.calls).toEqual([view])
      expect(descendant.verified).toEqual([verification])
      // Once a build made after this one holds the dev channel, this version never will, so the run
      // fails at once instead of holding the publish queue for the whole readback window.
      const later = "0.4.0-dev.2026-11-27.21-00-00.gbbbbbbb"
      const earlier = "0.4.0-dev.2026-11-27.19-00-00.gccccccc"
      const replaced = await exercise({
        branches: [devHead(other)],
        comparisons: [Response.json({ status: "ahead" })],
        channels: [later],
      })
      expect(replaced.error).toMatchObject({
        detail: expect.stringContaining(`already holds ${later}`),
      })
      expect(replaced.requests.filter((url) => url.endsWith("/dist-tags"))).toHaveLength(1)
      expect(replaced.waits).toBe(0)
      expect(replaced.verified).toEqual([])
      // An earlier build, or a value that is no dev build, may still be replaced by this version while
      // a newer head's run waits for this one.
      const catchingUp = await exercise({
        branches: [devHead(other), devHead(other), devHead(other)],
        comparisons: Array.from({ length: 3 }, () => Response.json({ status: "ahead" })),
        channels: [earlier, "old", version],
      })
      expect(catchingUp.error).toBeUndefined()
      expect(catchingUp.waits).toBe(2)
      expect(catchingUp.verified).toEqual([verification])
      const unrecognized = await exercise({
        branches: [devHead(other)],
        comparisons: [Response.json({ status: "ahead" })],
        channels: Array<string>(readbackAttempts).fill("newer"),
      })
      expect(unrecognized.error).toMatchObject({
        detail: expect.stringContaining("within the readback window"),
      })
      expect(unrecognized.verified).toEqual([])
      // While the head is still this run's commit, the channel holding any other build is only a
      // delay in the registry.
      const delayedByNewer = await exercise({
        channels: [later, version, version, version],
      })
      expect(delayedByNewer.error).toBeUndefined()

      for (const scenario of [
        {
          branches: [devHead(devCommit), devHead(other)],
          comparisons: [diverged()],
          detail: "The branch head moved",
        },
        {
          refs: [object("commit", devCommit), object("commit", other)],
          detail: "conflicts with expected commit",
        },
        { channels: [version, "other"], detail: "The npm dev channel moved" },
      ]) {
        const result = await exercise(scenario)
        expect(result.error).toMatchObject({ detail: expect.stringContaining(scenario.detail) })
        expect(result.calls).toEqual([view])
        expect(result.verified).toEqual([verification])
      }

      const drift = await exercise({
        responses: [missing, staged()],
        channels: ["old"],
        branches: [devHead(devCommit), devHead(devCommit), devHead(other)],
        comparisons: [diverged()],
      })
      expect(drift.error).toMatchObject({
        detail: expect.stringContaining("The branch head moved"),
      })
      expect(drift.calls).toEqual([view, publish])
      expect(drift.verified).toEqual([])
      expect(drift.waits).toBe(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test("a superseded run is reported as skipped and any other failure still fails the step", async () => {
    const dir = mkdtempSync(join(tmpdir(), "npm-settle-"))
    try {
      const output = join(dir, "github-output")
      const superseded = Effect.fail(new Superseded({ head: other }))
      await Effect.runPromise(settlePublication(superseded, output))
      expect(await Bun.file(output).text()).toBe("superseded=true\n")
      const failed = await Effect.runPromiseExit(
        settlePublication(Effect.fail(new PublishError({ detail: "denied" })), output),
      )
      expect(failed).toMatchObject({
        _tag: "Failure",
        cause: { reasons: [{ error: { _tag: "PublishError", detail: "denied" } }] },
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test("a package this call wrote is recorded in the step output, and only a recorded write counts", async () => {
    const dir = mkdtempSync(join(tmpdir(), "npm-written-"))
    try {
      const output = join(dir, "github-output")
      expect(await Effect.runPromise(wroteEarlier(output))).toBe(false)
      expect(await Effect.runPromise(wroteEarlier(undefined))).toBe(false)
      await Effect.runPromise(settlePublication(Effect.succeed(false), output))
      await Effect.runPromise(settlePublication(Effect.succeed(true), undefined))
      expect(await Bun.file(output).exists()).toBe(false)
      for (const lines of ["superseded=true\n", "written=false\n", "xwritten=true\n", ""]) {
        writeFileSync(output, lines)
        expect(await Effect.runPromise(wroteEarlier(output))).toBe(false)
      }
      writeFileSync(output, "earlier=1\n")
      await Effect.runPromise(settlePublication(Effect.succeed(true), output))
      expect(await Bun.file(output).text()).toBe("earlier=1\nwritten=true\n")
      expect(await Effect.runPromise(wroteEarlier(output))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("the dev publication step across its two packages", () => {
  const version = "0.4.0-dev.0123456"
  const missing = fail(JSON.stringify({ error: { code: "E404" } }))
  const staged = fail(
    "",
    `npm error code E409\nnpm error 409 Conflict - PUT https://registry.npmjs.org/pi-holyagent-skills - Cannot publish over previously staged version "${version}".\n`,
  )
  const ahead = () => Response.json({ status: "ahead" })
  const failure = (detail: string) => ({
    _tag: "Failure",
    cause: {
      reasons: [{ error: { _tag: "PublishError", detail: expect.stringContaining(detail) } }],
    },
  })

  // Both tarballs of one run, packed the way the workflow packs them.
  const pack = async (root: string, name: string, directory: string) => {
    const dir = join(root, name)
    mkdirSync(dir)
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({
        name,
        version,
        repository: { type: "git", url: "https://github.com/owner/repo", directory },
      }),
    )
    expect(Bun.spawnSync(["bun", "pm", "pack", "--destination", dir], { cwd: dir }).exitCode).toBe(
      0,
    )
    const path = join(dir, `${name}-${version}.tgz`)
    const digest = new Bun.CryptoHasher("sha512").update(await Bun.file(path).arrayBuffer())
    const published = ok(
      JSON.stringify({ name, version, dist: { integrity: `sha512-${digest.digest("base64")}` } }),
    )
    return { path, published }
  }

  type Packed = Awaited<ReturnType<typeof pack>>
  interface World {
    readonly npm: NpmResult[]
    readonly heads: Response[]
    readonly comparisons: Response[]
    /** What the dev channel of a package holds at each read; this run's version when left out. */
    readonly channels?: (name: string, read: number) => string
  }

  /**
   * Runs the two commands of the workflow's publish step against one output file and one fake
   * registry and GitHub, leaving out the second command after a superseded first one as the
   * workflow does. `scenario` says what the registry holds and what the dev head does.
   */
  const step = async (scenario: (packed: { standalone: Packed; main: Packed }) => World) => {
    const dir = mkdtempSync(join(tmpdir(), "npm-step-"))
    try {
      const standalone = await pack(dir, "pi-holyagent-skills", STANDALONE_PACKAGE_DIRECTORY)
      const main = await pack(dir, "holyagent", MAIN_PACKAGE_DIRECTORY)
      const world = scenario({ standalone, main })
      const output = join(dir, "github-output")
      writeFileSync(output, "")
      const calls: string[][] = []
      const reads: string[] = []
      const run: NpmRunner = (args) => {
        calls.push([...args])
        return Effect.succeed(world.npm.shift() ?? fail("", "unexpected command"))
      }
      const request = (url: string) => {
        if (url.endsWith("/branches/dev")) return Promise.resolve(world.heads.shift() ?? devHead())
        if (url.includes("/compare/"))
          return Promise.resolve(world.comparisons.shift() ?? new Response("", { status: 500 }))
        if (url.endsWith("/dist-tags")) {
          const name = url.split("/").at(-2) ?? ""
          reads.push(name)
          const read = reads.filter((entry) => entry === name).length
          return Promise.resolve(devTag(world.channels?.(name, read) ?? version))
        }
        if (url.includes("/git/ref/tags/"))
          return Promise.resolve(new Response("", { status: 404 }))
        return Promise.resolve(new Response("{}"))
      }
      const publish = (path: string) =>
        Effect.runPromiseExit(
          runPublishStep(path, "dev", context, output, run, request, Effect.void, undefined),
        )
      const exits = [await publish(standalone.path)]
      if (!(await Bun.file(output).text()).split("\n").includes("superseded=true"))
        exits.push(await publish(main.path))
      return {
        exits,
        commands: calls.map(([command]) => command),
        // The tarballs that `npm publish` was asked for.
        published: calls.filter(([command]) => command === "publish").map(([, path]) => path),
        main: main.path,
        output: await Bun.file(output).text(),
        reads,
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  test("a rerun that wrote nothing is superseded by a descendant head and never moves dev back", async () => {
    // The standalone package is already on npm, as the run that published it left it or as an
    // earlier attempt staged it; the main package is not. A newer commit has landed on dev since.
    const published = await step(({ standalone }) => ({
      npm: [standalone.published, missing],
      heads: [devHead(other)],
      comparisons: [ahead()],
    }))
    const resumed = await step(({ standalone }) => ({
      npm: [missing, staged, standalone.published, missing],
      heads: [devHead(), devHead(other)],
      comparisons: [ahead()],
    }))
    for (const result of [published, resumed]) {
      expect(result.exits.every(Exit.isSuccess)).toBe(true)
      expect(result.exits).toHaveLength(2)
      // The main package is never published, so dev keeps pointing at the newer build.
      expect(result.published).not.toContain(result.main)
      expect(result.output).toBe("superseded=true\n")
    }
    expect(published.commands).toEqual(["view", "view"])
    // The staged conflict is the standalone package's refused publish, which wrote nothing.
    expect(resumed.commands).toEqual(["view", "publish", "view", "view"])
  })

  test("a rerun that wrote nothing still publishes while its commit is the dev head", async () => {
    const result = await step(({ standalone }) => ({
      npm: [standalone.published, missing, ok()],
      heads: [],
      comparisons: [],
    }))
    expect(result.exits.every(Exit.isSuccess)).toBe(true)
    expect(result.commands).toEqual(["view", "view", "publish"])
    expect(result.output).toBe("written=true\n")
  })

  test("waits for npm once, after both packages are sent, until it shows both", async () => {
    const result = await step(() => ({
      npm: [missing, ok(), missing, ok()],
      heads: [],
      comparisons: [],
      channels: (name, read) => (name === "pi-holyagent-skills" && read < 3 ? "previous" : version),
    }))
    expect(result.exits.every(Exit.isSuccess)).toBe(true)
    expect(result.commands).toEqual(["view", "publish", "view", "publish"])
    expect(result.reads.filter((name) => name === "pi-holyagent-skills")).toHaveLength(3)
    // The skills package never shows up, so the run cannot report both as published.
    const absent = await step(() => ({
      npm: [missing, ok(), missing, ok()],
      heads: [],
      comparisons: [],
      channels: (name) => (name === "pi-holyagent-skills" ? "previous" : version),
    }))
    expect(absent.exits[1]).toMatchObject(failure("the channel was not confirmed"))
  })

  test("a run that wrote the first package finishes the second although a descendant head landed", async () => {
    const result = await step(() => ({
      npm: [missing, ok(), missing, ok()],
      // Before the first write the head is the run's commit; the newer commit lands after it.
      heads: [devHead(), devHead(other), devHead(other)],
      comparisons: [ahead(), ahead()],
    }))
    expect(result.exits.every(Exit.isSuccess)).toBe(true)
    expect(result.commands).toEqual(["view", "publish", "view", "publish"])
    expect(result.output).toBe("written=true\nwritten=true\n")
  })

  test("a run that wrote the first package still fails on a head that is not a descendant", async () => {
    for (const comparison of [
      Response.json({ status: "diverged" }),
      Response.json({ status: "behind" }),
      new Response("", { status: 404 }),
    ]) {
      const result = await step(() => ({
        npm: [missing, ok(), missing, ok()],
        heads: [devHead(), devHead(other)],
        comparisons: [comparison],
      }))
      expect(result.exits.map(Exit.isSuccess)).toEqual([true, false])
      expect(result.exits[1]).toMatchObject(failure("The branch head moved"))
      expect(result.commands).toEqual(["view", "publish", "view"])
      expect(result.output).toBe("written=true\n")
    }
  })
})
