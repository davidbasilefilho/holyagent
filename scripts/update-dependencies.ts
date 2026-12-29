import { join } from "node:path"

import { $ } from "bun"
import { Console, Data, Effect, Schema } from "effect"

import {
  compareReleases,
  MAJOR_CAP,
  newestAllowedRelease,
  newestPypiRelease,
  newestTag,
  NO_RELEASE_GATE,
  nextMiseVersion,
  nextPackageRange,
  nextPypiRange,
  nextRange,
  type NpmCliPin,
  packageDependencies,
  type PackageDependency,
  parseActionUses,
  parseMiseTools,
  parseNpmCliPin,
  parseRelease,
  parseTags,
  passesReleaseGate,
  type ReleaseGate,
  renderPiPackages,
  rewriteActionUses,
  rewriteMiseTools,
  rewriteNpmCliPin,
  type Tag,
  unreadableActionUses,
  withPackageRanges,
  withPiPackageVersions,
} from "./dependency-pins.ts"

/** A registry, a git remote or a download could not be reached or answered something unusable. */
export class SourceError extends Data.TaggedError("SourceError")<{
  readonly source: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.source}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}

/** A file could not be read, decoded or written. */
export class FileError extends Data.TaggedError("FileError")<{
  readonly file: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.file}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}

/** A command that the updater runs exited with a failure. */
export class CommandError extends Data.TaggedError("CommandError")<{
  readonly command: string
  readonly exitCode: number
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.command} exited with ${this.exitCode}`
  }
}

/** One or more pins are behind the newest stable release (the `--check` mode). */
export class PinsBehind extends Data.TaggedError("PinsBehind")<{ readonly count: number }> {
  /** The description shown to the user. */
  override get message() {
    return `${this.count} pin(s) are behind; run mise run deps:update`
  }
}

/**
 * `mise.lock` does not match `mise.toml` (the `--check` mode): `mise lock --check` reports that a
 * locked install would reject it, or could not run.
 */
export class LockStale extends Data.TaggedError("LockStale")<{
  readonly problems: ReadonlyArray<string>
}> {
  /** The description shown to the user. */
  override get message() {
    return "mise.lock is not current with mise.toml; run mise run deps:update"
  }
}

/** The command line arguments are not `[--dry-run | --check] [root]`. */
export class Usage extends Data.TaggedError("Usage")<{ readonly args: ReadonlyArray<string> }> {
  /** The description shown to the user. */
  override get message() {
    return `Expected [--dry-run | --check] [root]; got ${this.args.join(" ") || "nothing"}`
  }
}

/**
 * What the updater does: `apply` writes, `dry-run` only prints, `check` fails on a pin behind or on
 * a `mise.lock` that is not current.
 */
export type Mode = "apply" | "dry-run" | "check"

/**
 * The kinds of pin the updater moves. Only an `action` is an exact commit, because a workflow
 * cannot name a range; every other kind is a minimum version at its line boundary: a zeroed caret
 * (`package`, `pi`), a PyPI bounds pair (`pypi`) or a mise prefix (`mise`). The Pkl schema URL of
 * `hk.pkl` is a `mise` pin too, an exact release because a Pkl package URL cannot name a range, and
 * the npm CLI of the preview workflow (`npm`) is one because a checksum names a single archive.
 */
export type PinKind = "action" | "mise" | "npm" | "package" | "pi" | "pypi"

/** One pin: where it is, what it is now and what it would become. */
export interface Pin {
  readonly kind: PinKind
  readonly name: string
  readonly file: string
  readonly current: string
  readonly next: string
}

/** A pin is behind when it would change. */
export const isBehind = (pin: Pin): boolean => pin.current !== pin.next

/** The result of looking at every pin without writing anything. */
export interface Survey {
  readonly pins: ReadonlyArray<Pin>
  /** Pins the updater found but cannot move, each with its reason. */
  readonly skipped: ReadonlyArray<string>
  readonly actions: ReadonlyMap<string, { readonly sha: string; readonly version: string }>
  /** The major or minor prefix every tool of `mise.toml` should have, by tool name. */
  readonly mise: ReadonlyMap<string, string>
  /** The exact newest hk release, which the Pkl schema import of `hk.pkl` names; none when unread. */
  readonly hkSchema?: string
  /** The npm CLI release and checksum the preview workflow should have; none when unread. */
  readonly npmCli?: NpmCliPin
  /** The range every registry dependency should have, by manifest. */
  readonly packages: ReadonlyMap<string, ReadonlyArray<PackageDependency>>
  /** The zeroed caret every Pi package of `pi-packages.json` should have, by npm name. */
  readonly piPackages: ReadonlyMap<string, string>
  /** The bounds pair every PyPI package of `pypi-packages.json` should have, by PyPI name. */
  readonly pypiPackages: ReadonlyMap<string, string>
}

const strict = { onExcessProperty: "error" } as const

// A registry answers with many fields this program does not own. Excess properties are errors, so
// each response is decoded as a record of unknown values, which has none, with the fields the
// program reads named in a struct with an explicit open rest.
const Fields = Schema.Record(Schema.String, Schema.Unknown)
const open = <S extends Schema.Struct.Fields>(fields: S) =>
  Schema.StructWithRest(Schema.Struct(fields), [Fields])
const Packument = open({
  "dist-tags": open({ latest: Schema.String }),
  versions: Schema.Record(Schema.String, open({ deprecated: Schema.optionalKey(Schema.Unknown) })),
  // The publish date of each version. Only the full packument has it, not the abbreviated one.
  time: Schema.optionalKey(Schema.Unknown),
})
const PypiProject = open({
  releases: Schema.Record(
    Schema.String,
    Schema.Array(open({ yanked: Schema.optionalKey(Schema.Boolean) })),
  ),
})
const VersionManifest = open({ dist: open({ integrity: Schema.String }) })
const REGISTRY = "https://registry.npmjs.org"
const PYPI = "https://pypi.org"

/** How long a registry request may take, from the request to the last byte of the answer. */
export const REGISTRY_TIMEOUT_MS = 60_000

const GITHUB = "https://github.com"

/** The mise tools whose releases are tags of a GitHub repository. */
export const MISE_SOURCES: Record<string, { repository: string; prefix: string }> = {
  arbitre: { repository: "jdx/arbitre", prefix: "v" },
  blood: { repository: "anomalyco/blood", prefix: "v" },
  bun: { repository: "oven-sh/bun", prefix: "bun-v" },
  hk: { repository: "jdx/hk", prefix: "v" },
}

/** The file that holds the minimum version, a zeroed caret, of every Pi package HolyAgent enables. */
export const PI_PACKAGE_PINS = "pkg/core/src/config/pi-packages.json"

/** The file that holds the minimum version, a bounds pair, of every PyPI package HolyAgent runs. */
export const PYPI_PACKAGE_PINS = "pkg/core/src/config/pypi-packages.json"

/** The workflow that downloads an exact npm CLI and compares its checksum before it uses it. */
export const NPM_CLI_WORKFLOW = ".github/workflows/pr.yml"

const readText = (root: string, file: string) =>
  Effect.tryPromise({
    try: () => Bun.file(join(root, file)).text(),
    catch: (cause) => new FileError({ file, cause }),
  })

const writeText = (root: string, file: string, text: string) =>
  Effect.tryPromise({
    try: () => Bun.write(join(root, file), text),
    catch: (cause) => new FileError({ file, cause }),
  })

const scan = (root: string, pattern: string, dot: boolean) =>
  Effect.tryPromise({
    try: () => Array.fromAsync(new Bun.Glob(pattern).scan({ cwd: root, onlyFiles: true, dot })),
    catch: (cause) => new FileError({ file: pattern, cause }),
  }).pipe(Effect.map((files) => files.map((file) => file.replaceAll("\\", "/")).toSorted()))

const tagsOf = (repository: string) =>
  Effect.tryPromise({
    try: () =>
      $`git ls-remote --tags ${`${GITHUB}/${repository}`}`
        .env({ ...process.env, GIT_TERMINAL_PROMPT: "0" })
        .quiet()
        .text(),
    catch: (cause) => new SourceError({ source: `${GITHUB}/${repository}`, cause }),
  }).pipe(Effect.map(parseTags))

/**
 * The release a package moves to: the newest stable, non-deprecated version no higher than the
 * registry's `latest` dist-tag. A package with a {@link MAJOR_CAP} moves to the newest stable
 * version within the capped line instead, so an incompatible newer line is never selected. A
 * release that `gate` (the `bunfig.toml` release-age gate, see {@link readReleaseGate}) would make
 * `bun install` refuse is skipped, so the range written is one that installs. A registry that takes
 * longer than `timeoutMs` to answer fails with a `SourceError`, so a stalled connection cannot hang
 * the update.
 */
export const releaseOf = (
  name: string,
  registry: string = REGISTRY,
  timeoutMs: number = REGISTRY_TIMEOUT_MS,
  gate: ReleaseGate = NO_RELEASE_GATE,
) =>
  Effect.gen(function* () {
    const source = `${registry}/${name.replace("/", "%2F")}`
    const response = yield* Effect.tryPromise({
      try: () =>
        fetch(source, {
          signal: AbortSignal.timeout(timeoutMs),
        }),
      catch: (cause) => new SourceError({ source, cause }),
    })
    if (!response.ok)
      return yield* Effect.fail(new SourceError({ source, cause: `answered ${response.status}` }))
    const body = yield* Effect.tryPromise({
      try: () => response.json() as Promise<unknown>,
      catch: (cause) => new SourceError({ source, cause }),
    })
    const packument = yield* Schema.decodeUnknownEffect(
      Packument,
      strict,
    )(body).pipe(Effect.mapError((cause) => new SourceError({ source, cause })))
    const latest = packument["dist-tags"].latest
    const cap = MAJOR_CAP[name]
    const time =
      typeof packument.time === "object" &&
      packument.time !== null &&
      !Array.isArray(packument.time)
        ? (packument.time as Readonly<Record<string, unknown>>)
        : undefined
    const eligible = Object.fromEntries(
      Object.entries(packument.versions).filter(([version]) => {
        const parsed = parseRelease(version)
        return (
          (cap === undefined || (parsed !== undefined && parsed.major <= cap)) &&
          passesReleaseGate(name, version, time, gate)
        )
      }),
    )
    const release = newestAllowedRelease(eligible, latest)
    return release === undefined
      ? yield* Effect.fail(
          new SourceError({
            source,
            cause: `no stable, non-deprecated release at or below ${latest} that passes the release-age gate`,
          }),
        )
      : release
  })

/**
 * The release a PyPI package moves to, from the JSON API of the index at `index` (the base URL, so
 * a test can serve a fixture): the newest stable release that has an installable file, so
 * prereleases (`rc`, `a`, `b`, `dev`), post releases and yanked releases are skipped. A project
 * that takes longer than `timeoutMs` to answer fails with a `SourceError`.
 */
export const pypiReleaseOf = (
  name: string,
  index: string = PYPI,
  timeoutMs: number = REGISTRY_TIMEOUT_MS,
) =>
  Effect.gen(function* () {
    const source = `${index}/pypi/${name}/json`
    const response = yield* Effect.tryPromise({
      try: () => fetch(source, { signal: AbortSignal.timeout(timeoutMs) }),
      catch: (cause) => new SourceError({ source, cause }),
    })
    if (!response.ok)
      return yield* Effect.fail(new SourceError({ source, cause: `answered ${response.status}` }))
    const body = yield* Effect.tryPromise({
      try: () => response.json() as Promise<unknown>,
      catch: (cause) => new SourceError({ source, cause }),
    })
    const project = yield* Schema.decodeUnknownEffect(
      PypiProject,
      strict,
    )(body).pipe(Effect.mapError((cause) => new SourceError({ source, cause })))
    const release = newestPypiRelease(project.releases)
    return release === undefined
      ? yield* Effect.fail(
          new SourceError({ source, cause: "no stable release that is not yanked" }),
        )
      : release
  })

const newestOrFail = (source: string, tags: ReadonlyArray<Tag>, prefix: string) => {
  const found = newestTag(tags, prefix)
  return found === undefined
    ? Effect.fail(new SourceError({ source, cause: `no stable ${prefix}X.Y.Z tag` }))
    : Effect.succeed(found)
}

const short = (sha: string): string => sha.slice(0, 7)

/** A map from each distinct key to the effect that resolves it, run a few at a time. */
const resolveAll = <K, V, E>(keys: Iterable<K>, resolve: (key: K) => Effect.Effect<V, E>) =>
  Effect.forEach(
    [...new Set(keys)],
    (key) => resolve(key).pipe(Effect.map((v) => [key, v] as const)),
    {
      concurrency: 4,
    },
  ).pipe(Effect.map((entries) => new Map(entries)))

const surveyActions = (root: string) =>
  Effect.gen(function* () {
    const files = yield* scan(root, ".github/**/*.{yml,yaml}", true)
    const texts = yield* Effect.forEach(files, (file) =>
      readText(root, file).pipe(Effect.map((text) => ({ file, text }))),
    )
    const uses = texts.flatMap(({ file, text }) =>
      parseActionUses(text).map((use) => ({ file, ...use })),
    )
    const skipped = texts.flatMap(({ file, text }) =>
      unreadableActionUses(text).map(
        (line) => `action ${file}: "${line}" is not pinned as @<sha> # vX.Y.Z`,
      ),
    )
    const latest = yield* resolveAll(
      uses.map((use) => use.repository),
      (repository) =>
        tagsOf(repository).pipe(
          Effect.flatMap((tags) => newestOrFail(`${GITHUB}/${repository}`, tags, "v")),
          Effect.map(({ release, tag }) => ({ sha: tag.sha, version: `v${release}` })),
        ),
    )
    const pins = [
      ...new Map(
        uses.map((use) => {
          const next = latest.get(use.repository)
          return [
            `${use.file} ${use.repository} ${use.sha} ${use.version}`,
            {
              kind: "action",
              name: use.repository,
              file: use.file,
              current: `${use.version} (${short(use.sha)})`,
              next: `${next?.version} (${short(next?.sha ?? "")})`,
            } satisfies Pin,
          ] as const
        }),
      ).values(),
    ]
    return { pins, latest, skipped }
  })

const surveyMise = (root: string) =>
  Effect.gen(function* () {
    const tools = parseMiseTools(yield* readText(root, "mise.toml"))
    const skipped: Array<string> = []
    const known = tools.filter((tool) => {
      const reason = !/^\d+(?:\.\d+){0,2}$/.test(tool.version)
        ? `"${tool.version}" is a channel, not a version`
        : MISE_SOURCES[tool.name] === undefined
          ? "no release source is known for this tool"
          : undefined
      if (reason !== undefined) skipped.push(`mise ${tool.name} (mise.toml): ${reason}`)
      return reason === undefined
    })
    const newest = yield* resolveAll(
      known.map((tool) => tool.name),
      (name) => {
        const { repository, prefix } = MISE_SOURCES[name] ?? { repository: "", prefix: "" }
        return tagsOf(repository).pipe(
          Effect.flatMap((tags) => newestOrFail(`${GITHUB}/${repository}`, tags, prefix)),
          Effect.map(({ release }) => release),
        )
      },
    )
    const pins = known.map((tool): Pin => {
      const release = newest.get(tool.name)
      return {
        kind: "mise",
        name: tool.name,
        file: "mise.toml",
        current: tool.version,
        next: release === undefined ? tool.version : nextMiseVersion(tool.version, release),
      }
    })
    // A Pkl package URL cannot name a range, so the schema import of `hk.pkl` stays an exact
    // release that follows the newest hk release.
    const hkRelease = newest.get("hk")
    const hkCurrent = parseHkSchema(
      yield* readText(root, "hk.pkl").pipe(Effect.orElseSucceed(() => "")),
    )
    const schema: Pin | undefined =
      hkRelease === undefined || hkCurrent === undefined
        ? undefined
        : {
            kind: "mise",
            name: "hk (Pkl schema)",
            file: "hk.pkl",
            current: hkCurrent,
            next: hkRelease,
          }
    return {
      pins: schema === undefined ? pins : [...pins, schema],
      versions: new Map(pins.map(({ name, next }) => [name, next])),
      hkSchema: schema?.next,
      skipped,
    }
  })

/**
 * The `package.json` files of the repository: the root one and one in each folder that a
 * `workspaces` glob of the root names, relative to `root`. Nothing under `node_modules` is read.
 */
export const manifestFiles = (root: string) =>
  Effect.gen(function* () {
    const text = yield* readText(root, "package.json")
    const WorkspaceGlobs = Schema.Array(Schema.String)
    const { workspaces } = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(
        open({
          workspaces: Schema.optionalKey(
            Schema.Union([WorkspaceGlobs, open({ packages: Schema.optionalKey(WorkspaceGlobs) })]),
          ),
        }),
      ),
      strict,
    )(text).pipe(Effect.mapError((cause) => new FileError({ file: "package.json", cause })))
    const globs: ReadonlyArray<string> =
      workspaces === undefined
        ? []
        : "packages" in workspaces
          ? (workspaces.packages ?? [])
          : Array.isArray(workspaces)
            ? (workspaces as ReadonlyArray<string>)
            : []
    const included = globs.filter((glob) => !glob.startsWith("!"))
    const excluded = globs
      .filter((glob) => glob.startsWith("!"))
      .map((glob) => new Bun.Glob(glob.slice(1)))
    const found = (yield* Effect.forEach(included, (glob) =>
      scan(root, `${glob.replace(/\/$/, "")}/package.json`, false),
    )).map((files) =>
      files.filter(
        (file) =>
          !file.split("/").includes("node_modules") &&
          !excluded.some(
            (glob) => glob.match(file) || glob.match(file.replace(/\/package\.json$/, "")),
          ),
      ),
    )
    return ["package.json", ...new Set(found.flat())].toSorted()
  })

/** Removes the npm mise wrapper; use native mise. */
export const withoutNpmMise = (
  manifest: Readonly<Record<string, unknown>>,
): Record<string, unknown> => {
  const result = { ...manifest }
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
    const table = result[field]
    if (table !== null && typeof table === "object" && !Array.isArray(table) && "mise" in table) {
      const { mise: _mise, ...rest } = table as Record<string, unknown>
      result[field] = rest
    }
  }
  if (Array.isArray(result["trustedDependencies"]))
    result["trustedDependencies"] = result["trustedDependencies"].filter((name) => name !== "mise")
  return result
}

const BunfigGate = open({
  install: Schema.optionalKey(
    open({
      minimumReleaseAge: Schema.optionalKey(Schema.Number),
      minimumReleaseAgeExcludes: Schema.optionalKey(Schema.Array(Schema.String)),
    }),
  ),
})

/** The file that holds the release-age gate `bun install` applies and the updater follows. */
export const BUNFIG = "bunfig.toml"

/**
 * The release-age gate of `bunfig.toml` (`[install] minimumReleaseAge` in seconds, and
 * `minimumReleaseAgeExcludes`), measured against `now`, so the updater picks only releases that
 * `bun install` accepts and the file stays the one source of the age and the exclusions. A missing
 * file or a missing `minimumReleaseAge` leaves the gate off, as in Bun.
 */
export const readReleaseGate = (root: string, now: number = Date.now()) =>
  Effect.gen(function* () {
    const fail = (cause: unknown) => new FileError({ file: BUNFIG, cause })
    const present = yield* Effect.tryPromise({
      try: () => Bun.file(join(root, BUNFIG)).exists(),
      catch: fail,
    })
    if (!present) return { ...NO_RELEASE_GATE, now } satisfies ReleaseGate
    const text = yield* readText(root, BUNFIG)
    const parsed = yield* Effect.try({ try: () => Bun.TOML.parse(text), catch: fail })
    const { install } = yield* Schema.decodeUnknownEffect(
      BunfigGate,
      strict,
    )(parsed).pipe(Effect.mapError(fail))
    return {
      minimumAgeMs: (install?.minimumReleaseAge ?? 0) * 1000,
      excludes: install?.minimumReleaseAgeExcludes ?? [],
      now,
    } satisfies ReleaseGate
  })

const surveyPackages = (root: string) =>
  Effect.gen(function* () {
    const gate = yield* readReleaseGate(root)
    const files = yield* manifestFiles(root)
    const manifests = yield* Effect.forEach(files, (file) =>
      readText(root, file).pipe(
        Effect.flatMap((text) =>
          Schema.decodeUnknownEffect(Schema.fromJsonString(Fields), strict)(text),
        ),
        Effect.mapError((cause) => new FileError({ file, cause })),
        Effect.map((manifest) => ({
          file,
          dependencies: packageDependencies(withoutNpmMise(manifest)),
        })),
      ),
    )
    const releases = yield* resolveAll(
      manifests.flatMap(({ dependencies }) => dependencies.map(({ name }) => name)),
      (name) => releaseOf(name, REGISTRY, REGISTRY_TIMEOUT_MS, gate),
    )
    const pins: Array<Pin> = []
    const ranges = new Map<string, Array<PackageDependency>>(
      manifests.map(({ file }) => [file, []]),
    )
    for (const { file, dependencies } of manifests)
      for (const dependency of dependencies) {
        const next = nextPackageRange(
          dependency.name,
          dependency.range,
          releases.get(dependency.name) ?? "0.0.0",
        )
        pins.push({
          kind: "package",
          name: `${dependency.name} (${[dependency.field, ...(dependency.path ?? [])].join(".")})`,
          file,
          current: dependency.range,
          next,
        })
        ranges.set(file, [...(ranges.get(file) ?? []), { ...dependency, range: next }])
      }
    return { pins, ranges }
  })

const readPiPins = (root: string) =>
  readText(root, PI_PACKAGE_PINS).pipe(
    Effect.flatMap((text) =>
      Schema.decodeUnknownEffect(
        Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
        strict,
      )(text).pipe(Effect.mapError((cause) => new FileError({ file: PI_PACKAGE_PINS, cause }))),
    ),
  )

/**
 * The minimum-version ranges of `pi-packages.json`, each looked up in the registry like a package
 * range: the zeroed caret of the newest stable, non-deprecated release no higher than `latest` that
 * passes the `bunfig.toml` release-age gate, never moving a range down a line. `registry` is the
 * registry base URL, so a test can serve a fixture.
 */
export const surveyPiPackages = (root: string, registry: string = REGISTRY) =>
  Effect.gen(function* () {
    const table = yield* readPiPins(root)
    const gate = yield* readReleaseGate(root)
    const releases = yield* resolveAll(Object.keys(table), (name) =>
      releaseOf(name, registry, REGISTRY_TIMEOUT_MS, gate),
    )
    const pins: Array<Pin> = []
    const latest = new Map<string, string>()
    for (const [name, current] of Object.entries(table)) {
      const release = releases.get(name)
      const next = release === undefined ? current : nextRange(current, release)
      latest.set(name, next)
      pins.push({ kind: "pi", name, file: PI_PACKAGE_PINS, current, next })
    }
    return { pins, latest }
  })

/**
 * The sha512 the registry publishes for the archive of one npm release, in base64. An answer
 * without a sha512 fails, so the updater never writes a version beside a checksum it did not read.
 */
const npmCliDigest = (version: string, registry: string) =>
  Effect.gen(function* () {
    const source = `${registry}/npm/${version}`
    const fail = (cause: unknown) => new SourceError({ source, cause })
    const response = yield* Effect.tryPromise({
      try: () => fetch(source, { signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS) }),
      catch: fail,
    })
    if (!response.ok) return yield* Effect.fail(fail(`answered ${response.status}`))
    const body = yield* Effect.tryPromise({
      try: () => response.json() as Promise<unknown>,
      catch: fail,
    })
    const { dist } = yield* Schema.decodeUnknownEffect(
      VersionManifest,
      strict,
    )(body).pipe(Effect.mapError(fail))
    const digest = /^sha512-([A-Za-z0-9+/]{86}==)$/.exec(dist.integrity)?.[1]
    return digest === undefined
      ? yield* Effect.fail(fail(`"${dist.integrity}" is not one sha512 checksum`))
      : digest
  })

/**
 * The exact npm CLI of the preview workflow ({@link NPM_CLI_WORKFLOW}): the newest stable release
 * that passes the `bunfig.toml` release-age gate, never an older one than the pin, with the
 * checksum the registry publishes for it. `registry` is the registry base URL, so a test can serve
 * a fixture.
 */
export const surveyNpmCli = (root: string, registry: string = REGISTRY) =>
  Effect.gen(function* () {
    const file = NPM_CLI_WORKFLOW
    const current = parseNpmCliPin(yield* readText(root, file))
    if (current === undefined)
      return yield* Effect.fail(
        new FileError({ file, cause: "no NPM_CLI_VERSION line followed by its NPM_CLI_SHA512" }),
      )
    const gate = yield* readReleaseGate(root)
    const release = yield* releaseOf("npm", registry, REGISTRY_TIMEOUT_MS, gate)
    const from = parseRelease(current.version)
    const to = parseRelease(release)
    const next =
      from !== undefined && to !== undefined && compareReleases(to, from) > 0
        ? { version: release, sha512: yield* npmCliDigest(release, registry) }
        : current
    const pin: Pin = {
      kind: "npm",
      name: "npm CLI",
      file,
      current: current.version,
      next: next.version,
    }
    return { pin, next }
  })

const readPypiPins = (root: string) =>
  readText(root, PYPI_PACKAGE_PINS).pipe(
    Effect.flatMap((text) =>
      Schema.decodeUnknownEffect(
        Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
        strict,
      )(text).pipe(Effect.mapError((cause) => new FileError({ file: PYPI_PACKAGE_PINS, cause }))),
    ),
  )

/**
 * The minimum-version ranges of `pypi-packages.json`, each looked up in the index's JSON API (see
 * {@link pypiReleaseOf}) and written as the bounds pair of the newest release's line (`pypiRange`),
 * never moved down a line. `index` is the index base URL, so a test can serve a fixture.
 */
export const surveyPypiPackages = (root: string, index: string = PYPI) =>
  Effect.gen(function* () {
    const table = yield* readPypiPins(root)
    const releases = yield* resolveAll(Object.keys(table), (name) => pypiReleaseOf(name, index))
    const pins: Array<Pin> = []
    const latest = new Map<string, string>()
    for (const [name, current] of Object.entries(table)) {
      const release = releases.get(name)
      const next = release === undefined ? current : nextPypiRange(current, release)
      latest.set(name, next)
      pins.push({ kind: "pypi", name, file: PYPI_PACKAGE_PINS, current, next })
    }
    return { pins, latest }
  })

/**
 * Looks at every pin without writing anything: the external actions of the workflows (a tag
 * resolved to its commit), the mise tools, the ranges of every `package.json`, the ranges of the Pi
 * packages and of the PyPI packages, and the npm CLI of the preview workflow. Each pin moves to the
 * line of the newest stable release, written as a minimum version; a prerelease is never chosen.
 */
export const survey = (root: string) =>
  Effect.gen(function* () {
    const actions = yield* surveyActions(root)
    const mise = yield* surveyMise(root)
    const packages = yield* surveyPackages(root)
    const pi = yield* surveyPiPackages(root)
    const pypi = yield* surveyPypiPackages(root)
    const npmCli = yield* surveyNpmCli(root)
    return {
      pins: [...actions.pins, ...mise.pins, ...packages.pins, ...pi.pins, ...pypi.pins, npmCli.pin],
      skipped: [...actions.skipped, ...mise.skipped],
      actions: actions.latest,
      mise: mise.versions,
      ...(mise.hkSchema === undefined ? {} : { hkSchema: mise.hkSchema }),
      packages: packages.ranges,
      piPackages: pi.latest,
      pypiPackages: pypi.latest,
      npmCli: npmCli.next,
    } satisfies Survey
  })

const run = (command: string, execute: () => Promise<{ readonly exitCode: number }>) =>
  Effect.tryPromise({
    try: execute,
    catch: (cause) => new SourceError({ source: command, cause }),
  }).pipe(
    Effect.flatMap(({ exitCode }) =>
      exitCode === 0 ? Effect.void : Effect.fail(new CommandError({ command, exitCode })),
    ),
  )

/** The text of each manifest of a survey with its ranges set; nothing is written. */
const renderRanges = (root: string, packages: Survey["packages"]) =>
  Effect.forEach([...packages], ([file, ranges]) =>
    Effect.gen(function* () {
      const text = yield* readText(root, file)
      const manifest = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(Fields),
        strict,
      )(text).pipe(Effect.mapError((cause) => new FileError({ file, cause })))
      return [
        file,
        `${JSON.stringify(withoutNpmMise(withPackageRanges(manifest, ranges)), null, 2)}\n`,
      ] as const
    }),
  )

/** The text of `pi-packages.json` with the ranges of a survey set; nothing is written. */
export const renderPiPins = (root: string, versions: Survey["piPackages"]) =>
  readPiPins(root).pipe(
    Effect.map((table) => renderPiPackages(withPiPackageVersions(table, versions))),
  )

/** The text of `pypi-packages.json` with the ranges of a survey set; nothing is written. */
export const renderPypiPins = (root: string, versions: Survey["pypiPackages"]) =>
  readPypiPins(root).pipe(
    Effect.map((table) => renderPiPackages(withPiPackageVersions(table, versions))),
  )

const HK_SCHEMA =
  /package:\/\/github\.com\/jdx\/hk\/releases\/download\/v([\d.]+)\/hk@[\d.]+#\/Config\.pkl/

/** The hk release the Pkl import of an `hk.pkl` names, or `undefined` when it has none. */
export const parseHkSchema = (text: string): string | undefined => HK_SCHEMA.exec(text)?.[1]

/**
 * Keep hk's embedded Pkl import on the newest hk release. The import is an exact release because a
 * Pkl package URL cannot name a range; the `hk` entry of `mise.toml` is a major prefix.
 */
export const rewriteHkSchema = (text: string, version: string): string =>
  text.replace(
    new RegExp(HK_SCHEMA.source, "g"),
    `package://github.com/jdx/hk/releases/download/v${version}/hk@${version}#/Config.pkl`,
  )

/**
 * The text of each workflow a survey moves, with its actions and, in {@link NPM_CLI_WORKFLOW}, the
 * npm CLI set; nothing is written.
 */
export const renderWorkflows = (root: string, found: Survey) =>
  Effect.forEach(
    [
      ...new Set(
        found.pins.filter(({ kind }) => kind === "action" || kind === "npm").map((p) => p.file),
      ),
    ],
    (file) =>
      readText(root, file).pipe(
        Effect.map((text) => {
          const moved = rewriteActionUses(text, found.actions)
          return [
            file,
            file === NPM_CLI_WORKFLOW && found.npmCli !== undefined
              ? rewriteNpmCliPin(moved, found.npmCli)
              : moved,
          ] as const
        }),
      ),
  )

/**
 * Writes the moves a survey found. Everything that can fail on the network or on a file is done
 * first: the new texts of the workflows, `mise.toml`, the manifests and the Pi and PyPI package
 * pins are computed. Only then is anything written, and `bun update` then refreshes the lockfile
 * within the new ranges. The installs run with `--ignore-scripts`, so no install script runs during
 * the update; a later plain `bun install` runs the trusted ones. A failure after the first write
 * leaves the tree half moved.
 */
export const applySurvey = (root: string, found: Survey) =>
  Effect.gen(function* () {
    const workflows = yield* renderWorkflows(root, found)
    const mise = rewriteMiseTools(yield* readText(root, "mise.toml"), found.mise)
    const hk =
      found.hkSchema === undefined
        ? undefined
        : rewriteHkSchema(yield* readText(root, "hk.pkl"), found.hkSchema)
    const ranges = yield* renderRanges(root, found.packages)
    const piPins = yield* renderPiPins(root, found.piPackages)
    const pypiPins = yield* renderPypiPins(root, found.pypiPackages)
    for (const [file, text] of workflows) yield* writeText(root, file, text)
    yield* writeText(root, "mise.toml", mise)
    if (hk !== undefined) yield* writeText(root, "hk.pkl", hk)
    for (const [file, text] of ranges) yield* writeText(root, file, text)
    yield* writeText(root, PI_PACKAGE_PINS, piPins)
    yield* writeText(root, PYPI_PACKAGE_PINS, pypiPins)
    // `bun update --recursive` moves the lockfile to the newest release within each range of every
    // workspace (without it the Pi host, a devDependency of a workspace, stays where it was), but
    // it also writes that release into package.json as the range. The ranges are written back, and `bun install`
    // then records them in the lockfile.
    yield* run("bun update --recursive --ignore-scripts", () =>
      $`bun update --recursive --ignore-scripts`.cwd(root).nothrow(),
    )
    for (const [file, text] of ranges) yield* writeText(root, file, text)
    yield* run("bun install --ignore-scripts", () =>
      $`bun install --ignore-scripts`.cwd(root).nothrow(),
    )
  })

const MiseSettings = open({
  settings: Schema.optionalKey(
    open({ lockfile_platforms: Schema.optionalKey(Schema.Array(Schema.String)) }),
  ),
})

/**
 * The platforms `mise.lock` records, from `lockfile_platforms` in the `[settings]` of `mise.toml`
 * (the platforms CI runs on). The updater passes them to `mise lock` explicitly, because mise adds
 * the current platform to this list otherwise, and the result would depend on the machine.
 */
export const lockPlatforms = (root: string) =>
  Effect.gen(function* () {
    const text = yield* readText(root, "mise.toml")
    const fail = (cause: unknown) => new FileError({ file: "mise.toml", cause })
    const parsed = yield* Effect.try({ try: () => Bun.TOML.parse(text), catch: fail })
    const { settings } = yield* Schema.decodeUnknownEffect(
      MiseSettings,
      strict,
    )(parsed).pipe(Effect.mapError(fail))
    const platforms = settings?.lockfile_platforms ?? []
    return platforms.length === 0
      ? yield* Effect.fail(fail("[settings] lockfile_platforms names no platform"))
      : platforms
  })

/**
 * Moves `mise.lock` to the newest release each request of `mise.toml` allows (`mise lock --bump`,
 * as `bun update` does for `bun.lock`) on every platform of {@link lockPlatforms}. Run after
 * `mise.toml` is written, so a tool whose prefix moved is locked at its new line.
 */
export const refreshMiseLock = (root: string) =>
  Effect.gen(function* () {
    const platforms = (yield* lockPlatforms(root)).join(",")
    yield* run(`mise lock --bump --platform ${platforms}`, () =>
      $`mise lock --bump --platform ${platforms}`.cwd(root).nothrow(),
    )
  })

/** Keeps `.claude/skills/blood` on the version of Blood that `mise.toml` and `mise.lock` name. */
export const copyBloodSkill = (root: string) =>
  run("mise run skill:blood", () => $`mise run skill:blood`.cwd(root).nothrow())

/**
 * The problems a failed `mise lock --check` printed: the `- ` lines of its error, else every line
 * it printed (a trust or parse error has none), else its exit code.
 */
const lockProblems = (output: string, exitCode: number): ReadonlyArray<string> => {
  const lines = output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
  const listed = lines.filter((line) => line.startsWith("- ")).map((line) => line.slice(2))
  return listed.length > 0
    ? listed
    : lines.length > 0
      ? lines
      : [`mise lock --check exited with ${exitCode}`]
}

/**
 * Fails with {@link LockStale} when `mise lock --check` finds that `mise.lock` is behind `mise.toml`
 * on a platform of {@link lockPlatforms}: a request without a matching locked version, or an entry a
 * locked install would reject. The check reads only the lockfile, so it needs no network.
 */
export const checkMiseLock = (root: string) =>
  Effect.gen(function* () {
    const platforms = (yield* lockPlatforms(root)).join(",")
    const command = `mise lock --check --platform ${platforms}`
    const result = yield* Effect.tryPromise({
      try: () => $`mise lock --check --platform ${platforms}`.cwd(root).nothrow().quiet(),
      catch: (cause) => new SourceError({ source: command, cause }),
    })
    if (result.exitCode !== 0)
      return yield* Effect.fail(
        new LockStale({
          problems: lockProblems(
            result.stderr.toString() || result.stdout.toString(),
            result.exitCode,
          ),
        }),
      )
  })

const describePin = (pin: Pin): string =>
  `${pin.kind.padEnd(8)}${pin.name} (${pin.file}): ${pin.current} -> ${pin.next}${isBehind(pin) ? "" : "  [current]"}`

const parseArguments = (args: ReadonlyArray<string>) => {
  const flags = args.filter((arg) => arg.startsWith("--"))
  const positional = args.filter((arg) => !arg.startsWith("--"))
  const mode: Mode | undefined =
    flags.length === 0
      ? "apply"
      : flags.length === 1 && flags[0] === "--dry-run"
        ? "dry-run"
        : flags.length === 1 && flags[0] === "--check"
          ? "check"
          : undefined
  return mode === undefined || positional.length > 1
    ? Effect.fail(new Usage({ args }))
    : Effect.succeed({ mode, root: positional[0] ?? join(import.meta.dir, "..") })
}

/** Refreshes workspace links while retaining the currently locked external package versions. */
export const refreshWorkspaceLock = (root: string) =>
  run("bun install --lockfile-only --ignore-scripts", () =>
    $`bun install --lockfile-only --ignore-scripts`.cwd(root).nothrow(),
  )

/** The steps of a run that touch the network and the tree, so a test can stand in for them. */
export interface Steps {
  readonly survey: (root: string) => Effect.Effect<Survey, FileError | SourceError>
  readonly apply: (
    root: string,
    found: Survey,
  ) => Effect.Effect<void, CommandError | FileError | SourceError>
  /** Fails with `LockStale` when `mise.lock` is behind `mise.toml`; reads no network. */
  readonly checkLock: (root: string) => Effect.Effect<void, FileError | LockStale | SourceError>
  /** Moves `mise.lock` to the newest release each request of `mise.toml` allows. */
  readonly refreshLock: (
    root: string,
  ) => Effect.Effect<void, CommandError | FileError | SourceError>
  /** Copies the Blood skill of the version the lock now names into the repository. */
  readonly copySkill: (root: string) => Effect.Effect<void, CommandError | SourceError>
}

/**
 * Runs `[--dry-run | --check] [root]` on `root` (the repository root by default). `--dry-run`
 * prints `current -> next` for every pin and writes nothing; `--check` prints the pins that are
 * behind and fails with `PinsBehind` when there are any, and prints the problems of a `mise.lock`
 * that is behind `mise.toml` and fails with `LockStale`; with neither, the updater moves every pin,
 * refreshes `bun.lock`, moves `mise.lock` to the `mise.toml` it has just written and copies the
 * Blood skill of that version. Only the apply mode calls `steps.apply` and the steps after it.
 */
export const execute = (
  args: ReadonlyArray<string>,
  steps: Steps = {
    survey,
    apply: applySurvey,
    checkLock: checkMiseLock,
    refreshLock: refreshMiseLock,
    copySkill: copyBloodSkill,
  },
) =>
  Effect.gen(function* () {
    if (args[0] === "--workspace-lock-only" && args.length <= 2) {
      yield* refreshWorkspaceLock(args[1] ?? join(import.meta.dir, ".."))
      return
    }
    const { mode, root } = yield* parseArguments(args)
    const found = yield* steps.survey(root)
    const behind = found.pins.filter(isBehind)
    for (const pin of mode === "dry-run" ? found.pins : behind) yield* Console.log(describePin(pin))
    for (const note of found.skipped) yield* Console.log(`skipped ${note}`)
    if (mode === "check") {
      const stale = yield* steps
        .checkLock(root)
        .pipe(Effect.as(undefined), Effect.catchTag("LockStale", Effect.succeed))
      for (const problem of stale?.problems ?? []) yield* Console.log(`mise.lock: ${problem}`)
      if (behind.length > 0) return yield* Effect.fail(new PinsBehind({ count: behind.length }))
      if (stale !== undefined) return yield* Effect.fail(stale)
      return yield* Console.log(
        "every pin is on the newest stable release and mise.lock is current",
      )
    }
    if (mode === "dry-run")
      return yield* Console.log(`${behind.length} of ${found.pins.length} pins are behind`)
    yield* steps.apply(root, found)
    yield* steps.refreshLock(root)
    yield* steps.copySkill(root)
    yield* Console.log(`moved ${behind.length} of ${found.pins.length} pins`)
  })

/** Runs `execute`, prints a failure and sets a failing exit code. */
export const main = (args: ReadonlyArray<string>, steps?: Steps) =>
  execute(args, steps).pipe(
    Effect.catch((error) =>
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
