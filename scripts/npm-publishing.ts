import { $ } from "bun"
import { Console, Data, Effect, Schema } from "effect"

import {
  Comparison,
  isAhead,
  movedDevHead,
  PrereleaseChannel,
  prereleaseChannel,
} from "./dev-head.ts"
import { requestGitHub } from "./github-request.ts"
import { verifyDevPublication } from "./verify-dev-publication.ts"

const RecordOfUnknown = Schema.Record(Schema.String, Schema.Unknown)
const open = <Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.StructWithRest(Schema.Struct(fields), [RecordOfUnknown])
const strict = { onExcessProperty: "error" } as const
const Manifest = open({
  name: Schema.String,
  version: Schema.String,
  repository: Schema.optional(
    open({ type: Schema.String, url: Schema.String, directory: Schema.String }),
  ),
})
const RegistryVersion = open({
  name: Schema.String,
  version: Schema.String,
  dist: open({ integrity: Schema.String }),
})
// npm 12 answers `view --json` with a list, older ones with the version alone.
const RegistryAnswer = Schema.fromJsonString(
  Schema.Union([RegistryVersion, Schema.Tuple([RegistryVersion])]),
)
const registered = (answer: string) =>
  Effect.map(decode(RegistryAnswer, answer), (found) => ("name" in found ? found : found[0]))
const RegistryError = open({ error: open({ code: Schema.Literal("E404") }) })
const GitObject = open({ object: open({ type: Schema.String, sha: Schema.String }) })
const BranchHead = open({
  name: PrereleaseChannel,
  protected: Schema.Literal(true),
  commit: open({ sha: Schema.String }),
})
const ChannelTags = open({
  dev: Schema.optionalKey(Schema.String),
  next: Schema.optionalKey(Schema.String),
})
const isPrereleaseChannel = Schema.is(PrereleaseChannel)

/**
 * Fifteen-second npm dev channel readbacks after an accepted publish. npm made staged versions
 * public 2.5 to 5.5 minutes after the publish step began, so 17 attempts (4.25 minutes) failed two
 * accepted publishes. 40 attempts wait about 10 minutes and fit the 15-minute job timeout.
 */
export const readbackAttempts = 40

/** The folder of the main package, `holyagent`, relative to the repository root. */
export const MAIN_PACKAGE_DIRECTORY = "pkg/integrations/pi/dist"

/**
 * The folder of the standalone skills package, relative to the repository root. It is published in
 * the same run as the main package, and unlike it has no dev channel history to resume from, so a
 * repeated run accepts an exact copy of what the registry already holds.
 */
export const STANDALONE_PACKAGE_DIRECTORY = "pkg/integrations/pi/dist-standalone"

/** The two packages one run publishes to a prerelease channel, always with the same version. */
const DEV_CHANNEL_PACKAGES = ["pi-holyagent-skills", "holyagent"] as const

const PACKAGE_DIRECTORIES: ReadonlyArray<string> = [
  MAIN_PACKAGE_DIRECTORY,
  STANDALONE_PACKAGE_DIRECTORY,
]

/** A publication cannot safely proceed. */
export class PublishError extends Data.TaggedError("PublishError")<{ readonly detail: string }> {}

/**
 * A newer commit replaced this run's commit as the protected dev head before the run itself wrote
 * to npm. The run publishes nothing more, and the newer head's own run publishes the dev channel.
 */
export class Superseded extends Data.TaggedError("Superseded")<{ readonly head: string }> {}

/** The result of an npm invocation. */
export interface NpmResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/** An injectable npm command runner. */
export type NpmRunner = (args: ReadonlyArray<string>) => Effect.Effect<NpmResult, PublishError>

const npm: NpmRunner = (args) =>
  Effect.tryPromise({
    try: async () => {
      const result = await $`npm ${args}`.quiet().nothrow()
      return {
        exitCode: result.exitCode,
        stdout: result.stdout.toString(),
        stderr: result.stderr.toString(),
      }
    },
    catch: (cause) => new PublishError({ detail: `npm failed to start: ${String(cause)}` }),
  })

const decode = <A, I>(schema: Schema.Codec<A, I>, input: unknown) =>
  Schema.decodeUnknownEffect(schema, strict)(input)

/** GitHub context for the tag that the subsequent release job will create. */
export interface TagContext {
  readonly repository: string
  readonly tag: string
  readonly commit: string
  readonly token: string
}

/** Check the exact release tag using authenticated read-only GitHub API requests. */
export const preflightTag = (
  context: TagContext,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
) =>
  Effect.gen(function* () {
    const { repository, tag, commit, token } = context
    if (
      !/^[\w.-]+\/[\w.-]+$/.test(repository) ||
      !/^holyagent-[\w.-]+$/.test(tag) ||
      !/^[a-f0-9]{40}$/.test(commit) ||
      !token
    )
      return yield* new PublishError({ detail: "Invalid GitHub tag preflight context" })
    const get = (path: string) =>
      Effect.tryPromise({
        try: () => requestGitHub(repository, path, { token, redirect: "follow", fetch: request }),
        catch: (cause) =>
          new PublishError({ detail: `GitHub tag lookup failed: ${String(cause)}` }),
      })
    // A ref 404 is meaningful only after confirming the repository is accessible.
    const repo = yield* get("")
    if (!repo.ok)
      return yield* new PublishError({
        detail: `GitHub repository lookup failed: HTTP ${repo.status}`,
      })
    let response = yield* get(`/git/ref/tags/${encodeURIComponent(tag)}`)
    if (response.status === 404) return
    for (let depth = 0; depth < 2; depth++) {
      if (!response.ok)
        return yield* new PublishError({
          detail: `GitHub tag lookup failed: HTTP ${response.status}`,
        })
      const body = yield* Effect.tryPromise({
        try: (): Promise<unknown> => response.json(),
        catch: (cause) =>
          new PublishError({ detail: `Invalid GitHub tag response: ${String(cause)}` }),
      })
      const parsed = yield* decode(GitObject, body).pipe(
        Effect.mapError(() => new PublishError({ detail: "Invalid GitHub tag response" })),
      )
      const object = parsed.object
      if (!/^[a-f0-9]{40}$/.test(object.sha))
        return yield* new PublishError({ detail: "Invalid GitHub tag object SHA" })
      if (object.type === "commit") {
        if (object.sha !== commit)
          return yield* new PublishError({
            detail: `GitHub tag ${tag} conflicts with expected commit ${commit}`,
          })
        return
      }
      if (object.type !== "tag")
        return yield* new PublishError({ detail: "GitHub tag does not resolve to a commit" })
      if (depth === 1)
        return yield* new PublishError({
          detail: "Nested annotated GitHub tags are not supported by the release postcheck",
        })
      response = yield* get(`/git/tags/${object.sha}`)
    }
  })

/** The channel of the run's version, which is also the protected branch it was built from. */
const channelOf = (context: TagContext) => prereleaseChannel(context.tag.slice("holyagent-".length))

const readProtectedDev = (
  context: TagContext,
  request: (url: string, init: RequestInit) => Promise<Response>,
) =>
  Effect.tryPromise({
    try: async (): Promise<unknown> => {
      const branch = channelOf(context)
      if (branch === undefined) throw new Error("Not a prerelease")
      const response = await requestGitHub(context.repository, `/branches/${branch}`, {
        token: context.token,
        timeout: 10000,
        fetch: request,
      })
      if (!response.ok) throw new Error("Branch lookup failed")
      return response.json()
    },
    catch: () =>
      new PublishError({ detail: "Could not confirm the current protected branch head" }),
  }).pipe(
    Effect.flatMap((input) => decode(BranchHead, input)),
    Effect.map(({ commit }) => commit.sha),
  )

const headMoved = () =>
  new PublishError({ detail: "The branch head moved; this build may not set its channel" })

// GitHub compares base...head: "ahead" means the head contains the base and adds commits to it.
const descendsFrom = (
  context: TagContext,
  head: string,
  request: (url: string, init: RequestInit) => Promise<Response>,
) =>
  Effect.tryPromise({
    try: async (): Promise<unknown> => {
      const response = await requestGitHub(
        context.repository,
        `/compare/${context.commit}...${head}`,
        { token: context.token, timeout: 10000, fetch: request },
      )
      if (!response.ok) throw new Error("Comparison failed")
      return response.json()
    },
    catch: headMoved,
  }).pipe(
    Effect.flatMap((input) => decode(Comparison, input)),
    Effect.mapError(headMoved),
    Effect.map(isAhead),
  )

/**
 * The protected dev head when it moved to a descendant of this run's commit, or undefined while it
 * is still the commit. Any other head, or one that cannot be compared, is a failure.
 */
const movedDescendant = (
  context: TagContext,
  request: (url: string, init: RequestInit) => Promise<Response>,
) =>
  movedDevHead(
    context.commit,
    readProtectedDev(context, request),
    (head) => descendsFrom(context, head, request),
    headMoved,
  )

/**
 * Confirm, after this run wrote to npm or found its version there, that the protected dev head is
 * this run's commit or a descendant of it. A newer commit can land during the publication; its own
 * run waits for this one and publishes it next, so the dev channel only moves forward. Any other
 * head, or one that cannot be compared, is a failure.
 */
const currentProtectedDev = (
  context: TagContext,
  request: (url: string, init: RequestInit) => Promise<Response>,
) => movedDescendant(context, request).pipe(Effect.asVoid)

/**
 * Confirm, before any npm write, that this run's commit is still the protected dev head. A head
 * that has moved to a descendant of the commit supersedes the run; any other head, or one that
 * cannot be compared, is a failure.
 */
const beforeDevWrite = (
  context: TagContext,
  request: (url: string, init: RequestInit) => Promise<Response>,
) =>
  movedDescendant(context, request).pipe(
    Effect.flatMap((head) =>
      head === undefined ? Effect.void : Effect.fail(new Superseded({ head })),
    ),
  )

/** Read the version a prerelease channel serves without permitting a registry write. */
export const readDevChannel = (
  name: string,
  channel: PrereleaseChannel,
  request: (url: string, init: RequestInit) => Promise<Response>,
) =>
  Effect.tryPromise({
    try: async (): Promise<unknown> => {
      const response = await request(
        `https://registry.npmjs.org/-/package/${encodeURIComponent(name)}/dist-tags`,
        {
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        },
      )
      if (response.status === 404) return {}
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response.json()
    },
    catch: (cause) =>
      new PublishError({ detail: `npm ${channel} channel readback failed: ${String(cause)}` }),
  }).pipe(
    Effect.flatMap((input) => decode(ChannelTags, input)),
    Effect.map((tags) => tags[channel]),
  )

// A dev version carries its commit's UTC time (capture group 3), so it orders the dev builds.
const DEV_VERSION =
  /^0\.(0|[1-9]\d*)\.(0|[1-9]\d*)-(?:dev|next)\.(\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\.(?:[01]\d|2[0-3])-[0-5]\d-[0-5]\d)\.g[a-f0-9]{7}$/

const isDevArtifact = (name: string, version: string, tag: string, context: TagContext) =>
  tag === prereleaseChannel(version) &&
  name === "holyagent" &&
  context.repository === "davidbasilefilho/holyagent" &&
  context.tag === `holyagent-${version}` &&
  DEV_VERSION.test(version) &&
  version.endsWith(`.g${context.commit.slice(0, 7)}`)

/** Whether `channel` holds a build made after `version`, which the channel cannot go back to. */
const isNewerDev = (channel: string | undefined, version: string) => {
  const stamp = channel === undefined ? undefined : DEV_VERSION.exec(channel)?.[3]
  const own = DEV_VERSION.exec(version)?.[3]
  return stamp !== undefined && own !== undefined && stamp > own
}

const exactStagedConflict = (result: NpmResult, name: string, version: string) => {
  const lines = result.stderr.split(/\r?\n/)
  return (
    lines.includes("npm error code E409") &&
    lines.includes(
      `npm error 409 Conflict - PUT https://registry.npmjs.org/${name} - Cannot publish over previously staged version "${version}".`,
    )
  )
}

const confirmExistingPackage = (
  path: string,
  name: string,
  version: string,
  found: typeof RegistryVersion.Type,
) =>
  Effect.gen(function* () {
    if (found.name !== name || found.version !== version)
      return yield* new PublishError({
        detail: `Registry lookup did not return exact package ${name}@${version}`,
      })
    const integrity = yield* Effect.tryPromise({
      try: async () =>
        `sha512-${new Bun.CryptoHasher("sha512").update(await Bun.file(path).arrayBuffer()).digest("base64")}`,
      catch: (cause) =>
        new PublishError({
          detail: `Cannot read tarball for integrity verification: ${String(cause)}`,
        }),
    })
    if (found.dist.integrity !== integrity)
      return yield* new PublishError({
        detail: `Existing ${name}@${version} has different npm integrity from the packed artifact`,
      })
  })

const observeDevPublication = (
  path: string,
  version: string,
  context: TagContext,
  request: (url: string, init: RequestInit) => Promise<Response>,
  waitForReadback: Effect.Effect<void>,
  verify: typeof verifyDevPublication,
) =>
  Effect.gen(function* () {
    const expected = { repository: context.repository, commit: context.commit, version }
    const name = prereleaseChannel(version)
    if (name === undefined)
      return yield* new PublishError({ detail: `${version} is not a prerelease of dev or next` })
    for (let attempt = 0; attempt < readbackAttempts; attempt++) {
      if (attempt > 0) yield* waitForReadback
      const head = yield* movedDescendant(context, request)
      const channel = yield* readDevChannel("holyagent", name, request)
      if (channel !== version) {
        // A newer head's run waits for this one, so the channel can still reach this version; once
        // a build made after it holds the channel, this version never will.
        if (head !== undefined && isNewerDev(channel, version))
          return yield* new PublishError({
            detail: `The npm ${name} channel already holds ${channel}, made after ${version}; the ${name} head moved to ${head}, so this build may not set the channel`,
          })
        continue
      }
      const confirmed = yield* verify(path, expected).pipe(
        Effect.as(true),
        Effect.catch((error) =>
          error.pending
            ? Effect.succeed(false)
            : Effect.fail(
                new PublishError({ detail: `Cannot reuse holyagent@${version}: ${error.detail}` }),
              ),
        ),
      )
      if (!confirmed) continue
      yield* preflightTag(context, (url, init) =>
        request(url, {
          ...init,
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        }),
      )
      if ((yield* readDevChannel("holyagent", name, request)) !== version)
        return yield* new PublishError({
          detail: `The npm ${name} channel moved during verification of ${version}`,
        })
      yield* currentProtectedDev(context, request)
      return
    }
    return yield* new PublishError({
      detail: `Existing holyagent@${version} was not confirmed on the npm ${name} channel with trusted provenance within the readback window`,
    })
  })

// A staged version is not visible at once: wait for the registry to list it, then check that it is
// the packed artifact.
const observeStandalone = (
  path: string,
  spec: string,
  manifest: { readonly name: string; readonly version: string },
  run: NpmRunner,
  waitForReadback: Effect.Effect<void>,
) =>
  Effect.gen(function* () {
    for (let attempt = 0; attempt < readbackAttempts; attempt++) {
      if (attempt > 0) yield* waitForReadback
      const lookup = yield* run(["view", spec, "--json"])
      if (lookup.exitCode !== 0) continue
      const found = yield* registered(lookup.stdout)
      return yield* confirmExistingPackage(path, manifest.name, manifest.version, found)
    }
    return yield* new PublishError({
      detail: `Staged ${spec} was not listed by the registry within the readback window`,
    })
  })

/**
 * Publishes a fresh packed artifact or verifies an immutable publication on the current dev head.
 * It resolves to whether this call wrote the package with `npm publish`, which an existing or
 * staged version found by this call does not.
 *
 * On the dev channel only the main package waits for npm to show what was written, and it waits for
 * both packages: the standalone one is published just before it, so its own wait would double the
 * time.
 *
 * `afterWrite` says this same run wrote an earlier package: a dev head that moved to a descendant
 * of the run's commit no longer supersedes the run, which finishes its pair. A run that wrote
 * nothing is superseded by such a head, so a stale rerun cannot move the dev channel backwards.
 */
export const publishArtifact = (
  path: string,
  tag: string,
  context: TagContext,
  run: NpmRunner = npm,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
  waitForReadback: Effect.Effect<void> = Effect.sleep("15 seconds"),
  verify: typeof verifyDevPublication = verifyDevPublication,
  afterWrite = false,
) =>
  Effect.gen(function* () {
    if (!path || !/^[a-z][a-z0-9-]*$/.test(tag))
      return yield* new PublishError({ detail: "Expected a tarball path and a dist-tag" })
    const tar = yield* Effect.tryPromise({
      try: () => $`tar -xOzf ${path} package/package.json`.quiet(),
      catch: (cause) =>
        new PublishError({ detail: `Cannot read tarball manifest: ${String(cause)}` }),
    })
    const manifest = yield* decode(Schema.fromJsonString(Manifest), tar.stdout.toString())
    if (!manifest.name || !manifest.version)
      return yield* new PublishError({ detail: "Empty package identity" })
    if (
      manifest.repository?.type !== "git" ||
      manifest.repository.url !== `https://github.com/${context.repository}` ||
      !PACKAGE_DIRECTORIES.includes(manifest.repository.directory)
    )
      return yield* new PublishError({
        detail:
          "Package repository metadata does not match the provenance repository and package directory",
      })
    if (isPrereleaseChannel(tag) && channelOf(context) !== tag)
      return yield* new PublishError({ detail: `${context.tag} is not a build of ${tag}` })
    yield* preflightTag(context, request)
    const spec = `${manifest.name}@${manifest.version}`
    const standalone = manifest.repository.directory === STANDALONE_PACKAGE_DIRECTORY
    const canResume = !standalone && isDevArtifact(manifest.name, manifest.version, tag, context)
    const lookup = yield* run(["view", spec, "--json"])
    if (lookup.exitCode !== 0) {
      const missing = yield* Effect.option(
        decode(Schema.fromJsonString(RegistryError), lookup.stdout),
      )
      if (missing._tag !== "Some")
        return yield* new PublishError({
          detail: `Registry lookup failed: ${lookup.stderr || lookup.stdout}`,
        })
      if (isPrereleaseChannel(tag))
        yield* afterWrite ? currentProtectedDev(context, request) : beforeDevWrite(context, request)
      const published = yield* run([
        "publish",
        path,
        "--tag",
        tag,
        "--provenance",
        ...(isPrereleaseChannel(tag) ? ["--ignore-scripts"] : []),
      ])
      if (published.exitCode !== 0) {
        // An earlier attempt staged this version, so this call wrote nothing.
        if (standalone && exactStagedConflict(published, manifest.name, manifest.version)) {
          yield* observeStandalone(path, spec, manifest, run, waitForReadback)
          return false
        }
        if (canResume && exactStagedConflict(published, manifest.name, manifest.version)) {
          yield* observeDevPublication(
            path,
            manifest.version,
            context,
            request,
            waitForReadback,
            verify,
          )
          return false
        }
        return yield* new PublishError({
          detail: `npm publish failed: ${published.stderr || published.stdout}`,
        })
      }
      // The main package is published right after this one and waits for both, so the run waits for
      // npm once.
      if (isPrereleaseChannel(tag) && !standalone) {
        const postcheck = currentProtectedDev(context, request).pipe(
          Effect.mapError(
            () =>
              new PublishError({
                detail:
                  "npm publish already succeeded but the protected branch head could not be reconfirmed; inspect before retrying",
              }),
          ),
        )
        for (let attempt = 0; attempt < readbackAttempts; attempt++) {
          if (attempt > 0) {
            yield* waitForReadback
            yield* postcheck
          }
          const visible = yield* Effect.forEach(DEV_CHANNEL_PACKAGES, (name) =>
            readDevChannel(name, tag, request),
          ).pipe(Effect.option)
          if (
            visible._tag === "Some" &&
            visible.value.every((channel) => channel === manifest.version)
          ) {
            yield* postcheck
            return true
          }
        }
        return yield* new PublishError({
          detail:
            "npm publish already succeeded but the channel was not confirmed within the readback window; inspect before retrying",
        })
      }
      return true
    }
    const found = yield* registered(lookup.stdout)
    // A repeated run finds the standalone package already published: it is the same artifact when the
    // registry's integrity is the tarball's. Another run wrote it, so this call wrote nothing.
    if (standalone) {
      yield* confirmExistingPackage(path, manifest.name, manifest.version, found)
      return false
    }
    if (canResume) {
      yield* confirmExistingPackage(path, manifest.name, manifest.version, found)
      yield* observeDevPublication(
        path,
        manifest.version,
        context,
        request,
        waitForReadback,
        verify,
      )
      return false
    }
    return yield* new PublishError({
      detail: `Cannot reuse existing ${spec}: trusted provenance cannot currently be established. Investigate the registry and release state before proceeding; no tag changes were made.`,
    })
  })

// The step output file is how one command of the publish step tells the next, and the workflow,
// what it did.
const WRITTEN = "written=true"

const appendOutput = (output: string | undefined, line: string, what: string) =>
  output
    ? Effect.tryPromise({
        try: async () => {
          const file = Bun.file(output)
          const existing = (await file.exists()) ? await file.text() : ""
          await Bun.write(file, `${existing}${line}\n`)
        },
        catch: (cause) => new PublishError({ detail: `Cannot record ${what}: ${String(cause)}` }),
      })
    : Effect.void

/**
 * Report a superseded run as a skipped publication: print a notice and set the step output
 * `superseded=true`, so the workflow skips the steps that need a fresh publication.
 */
export const reportSuperseded = (error: Superseded, output: string | undefined) =>
  Console.log(
    `::notice::The protected branch head moved to ${error.head}; this run publishes nothing and the newer run publishes its channel`,
  ).pipe(Effect.andThen(appendOutput(output, "superseded=true", "the superseded run")))

/**
 * Whether an earlier command of this step recorded that this run itself wrote a package with `npm
 * publish`. A claim from the caller is not evidence: only the recorded write is.
 */
export const wroteEarlier = (output: string | undefined) =>
  output
    ? Effect.tryPromise({
        try: async () => {
          const file = Bun.file(output)
          return (await file.exists()) && (await file.text()).split(/\r?\n/).includes(WRITTEN)
        },
        catch: (cause) =>
          new PublishError({ detail: `Cannot read the step output: ${String(cause)}` }),
      })
    : Effect.succeed(false)

/**
 * Settle a publication for the workflow: a package this call wrote is recorded as the step output
 * `written=true`, which makes a later head that moved to a descendant acceptable for the next
 * package, and a superseded run is reported as skipped.
 */
export const settlePublication = (
  publication: Effect.Effect<boolean, PublishError | Superseded | Schema.SchemaError>,
  output: string | undefined,
) =>
  publication.pipe(
    Effect.flatMap((wrote) =>
      wrote ? appendOutput(output, WRITTEN, "the written package") : Effect.void,
    ),
    Effect.catchTag("Superseded", (error) => reportSuperseded(error, output)),
  )

/**
 * One command of the workflow's publish step. Whether this run already wrote a package is read from
 * the step's output file, where the command that wrote it recorded it, and a package this command
 * writes is recorded there for the next one.
 */
export const runPublishStep = (
  path: string,
  tag: string,
  context: TagContext,
  output: string | undefined,
  run: NpmRunner = npm,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
  waitForReadback: Effect.Effect<void> = Effect.sleep("15 seconds"),
  verify: typeof verifyDevPublication = verifyDevPublication,
) =>
  wroteEarlier(output).pipe(
    Effect.flatMap((afterWrite) =>
      settlePublication(
        publishArtifact(path, tag, context, run, request, waitForReadback, verify, afterWrite),
        output,
      ),
    ),
  )

if (import.meta.main) {
  const [path = "", tag = "", releaseTag = ""] = Bun.argv.slice(2)
  const context = {
    repository: process.env["GITHUB_REPOSITORY"] ?? "",
    commit: process.env["GITHUB_SHA"] ?? "",
    token: process.env["GH_TOKEN"] ?? "",
    tag: releaseTag,
  }
  await Effect.runPromise(
    runPublishStep(path, tag, context, process.env["GITHUB_OUTPUT"]).pipe(
      Effect.catch((error) =>
        Console.error(
          `npm publication failed: ${error instanceof PublishError ? error.detail : String(error)}`,
        ).pipe(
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
