/**
 * The pure part of the pin updater: which release a pin moves to and how each kind of pin is read
 * from and written back into its file. It touches no network and no file, so fixtures test it.
 */

/** A stable release, `major.minor.patch`, with no prerelease or build suffix. */
export interface Release {
  readonly major: number
  readonly minor: number
  readonly patch: number
}

const STABLE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

/**
 * Parses a stable release. A prerelease (`1.2.3-rc.1`), a build suffix (`1.2.3+abc`), a leading `v`
 * and anything that is not exactly three numbers give `undefined`: the updater must never move a
 * pin to a version it cannot call stable.
 */
export const parseRelease = (text: string): Release | undefined => {
  const [, major, minor, patch] = STABLE.exec(text) ?? []
  return major === undefined || minor === undefined || patch === undefined
    ? undefined
    : { major: Number(major), minor: Number(minor), patch: Number(patch) }
}

/** Orders two releases: negative when `a` is older than `b`, zero when equal, positive when newer. */
export const compareReleases = (a: Release, b: Release): number =>
  a.major - b.major || a.minor - b.minor || a.patch - b.patch

/** The release as `major.minor.patch`. */
export const formatRelease = ({ major, minor, patch }: Release): string =>
  `${major}.${minor}.${patch}`

/**
 * The newest stable release among some version strings. The newest release decides the release line
 * (the major, or the minor for a `0.x` project, or the patch for `0.0.x`), so the newest release is
 * also the newest one within the newest line. Prereleases and strings that are not versions are
 * ignored; with no stable release the result is `undefined`.
 */
export const newestRelease = (versions: Iterable<string>): string | undefined => {
  let newest: Release | undefined
  for (const text of versions) {
    const release = parseRelease(text)
    if (release !== undefined && (newest === undefined || compareReleases(release, newest) > 0))
      newest = release
  }
  return newest === undefined ? undefined : formatRelease(newest)
}

/**
 * The caret range at the boundary of a release's line: `^X.0.0` for a major of 1 or more, `^0.X.0`
 * for a `0.x` release and `^0.0.X` for a `0.0.x` one. It accepts every later release of the line,
 * and none of the next line.
 */
export const caretRange = (release: string): string => {
  const parsed = parseRelease(release)
  if (parsed === undefined) throw new Error(`${release} is not a stable release`)
  if (parsed.major >= 1) return `^${parsed.major}.0.0`
  if (parsed.minor >= 1) return `^0.${parsed.minor}.0`
  return `^0.0.${parsed.patch}`
}

/**
 * The first release a line admits and the first release of the next line, for the line a stable
 * release is on: `1.4.5` gives `1.0.0` and `2.0.0`, `0.6.14` gives `0.6.0` and `0.7.0`, and `0.0.5`
 * gives `0.0.5` and `0.0.6`. It is the interval every minimum-version specifier of the repository
 * (a zeroed caret, a PyPI range, a mise prefix) denotes.
 */
export const lineBounds = (release: string): { readonly from: string; readonly to: string } => {
  const parsed = parseRelease(release)
  if (parsed === undefined) throw new Error(`${release} is not a stable release`)
  if (parsed.major >= 1) return { from: `${parsed.major}.0.0`, to: `${parsed.major + 1}.0.0` }
  if (parsed.minor >= 1) return { from: `0.${parsed.minor}.0`, to: `0.${parsed.minor + 1}.0` }
  return { from: `0.0.${parsed.patch}`, to: `0.0.${parsed.patch + 1}` }
}

/**
 * Keep the newest line between the registry's stable release and the current range. Normalize the
 * floor within that line; a backport published last must not move a dependency down a line.
 */
export const nextRange = (current: string, release: string): string => {
  const next = caretRange(release)
  const version = current.startsWith("^") ? current.slice(1) : current
  if (parseRelease(version) === undefined) return next
  const previousLine = caretRange(version)
  const from = parseRelease(previousLine.slice(1))
  const to = parseRelease(next.slice(1))
  return from !== undefined && to !== undefined && compareReleases(from, to) > 0
    ? previousLine
    : next
}

/** The stable release a git tag names, given the tag prefix (`v`, or `bun-v`), else `undefined`. */
export const releaseOfTag = (tag: string, prefix: string): string | undefined => {
  if (!tag.startsWith(prefix)) return undefined
  const text = tag.slice(prefix.length)
  return parseRelease(text) === undefined ? undefined : text
}

/** A tag of a repository and the commit it resolves to. */
export interface Tag {
  readonly name: string
  readonly sha: string
}

/**
 * Reads the output of `git ls-remote --tags`. A line is `<sha>\trefs/tags/<name>`, and an annotated
 * tag has a second line `refs/tags/<name>^{}` with the commit it points at; that commit replaces
 * the tag object, because a workflow pins a commit.
 */
export const parseTags = (output: string): ReadonlyArray<Tag> => {
  const tags = new Map<string, string>()
  const peeled = new Map<string, string>()
  for (const line of output.split("\n")) {
    const match = /^([0-9a-f]{40})\trefs\/tags\/(\S+?)(\^\{\})?$/.exec(line.trim())
    if (match === null) continue
    const [, sha = "", name = "", suffix] = match
    ;(suffix === undefined ? tags : peeled).set(name, sha)
  }
  return [...tags].map(([name, sha]) => ({ name, sha: peeled.get(name) ?? sha }))
}

/**
 * The release-age gate of `bunfig.toml` (`[install] minimumReleaseAge` and
 * `minimumReleaseAgeExcludes`), which `bun install` applies to every resolution.
 */
export interface ReleaseGate {
  /** The youngest release `bun install` accepts, in milliseconds; zero or less disables the gate. */
  readonly minimumAgeMs: number
  /** `minimumReleaseAgeExcludes`: a package name, or `name@1.0.0 || 1.0.1` for exact versions. */
  readonly excludes: ReadonlyArray<string>
  /** The time the age is measured against, in milliseconds since the epoch. */
  readonly now: number
}

/** The gate that accepts every release. */
export const NO_RELEASE_GATE: ReleaseGate = { minimumAgeMs: 0, excludes: [], now: 0 }

/**
 * Whether a `minimumReleaseAgeExcludes` entry exempts `version` of `name`, as Bun reads the list: a
 * bare name exempts every version, and `name@1.0.0 || 1.0.1` only those exact versions. An entry
 * whose versions are not exact exempts nothing.
 */
const isExcluded = (excludes: ReadonlyArray<string>, name: string, version: string): boolean =>
  excludes.some((entry) => {
    const at = entry.indexOf("@", 1)
    if (at === -1) return entry === name
    return (
      entry.slice(0, at) === name &&
      entry
        .slice(at + 1)
        .split("||")
        .some((exact) => exact.trim() === version)
    )
  })

/**
 * Whether `bun install` would accept `version` of `name` under `gate`, by the packument's `time`
 * map (version to publish date). It is accepted when the gate is off, when the package or that
 * version is excluded, when `time` has no entry for it (Bun passes a version without a `time`), or
 * when it is at least the minimum age old. A `time` value that is not a date string `Date.parse`
 * reads is refused, because its age is unknown, as Bun refuses it.
 */
export const passesReleaseGate = (
  name: string,
  version: string,
  time: Readonly<Record<string, unknown>> | undefined,
  gate: ReleaseGate,
): boolean => {
  if (gate.minimumAgeMs <= 0 || isExcluded(gate.excludes, name, version)) return true
  const published = time?.[version]
  if (published === undefined) return true
  const at = typeof published === "string" ? Date.parse(published) : Number.NaN
  return !Number.isNaN(at) && gate.now - at >= gate.minimumAgeMs
}

/**
 * The release a package should move to: the newest stable version that is not deprecated and is no
 * higher than the registry's `latest` dist-tag. The tag is the publisher's own statement of the
 * current release, so a version published above it (a canary, say) is not chosen as the range. It
 * caps only that range: `bun update` resolves the lockfile within the range by its own rules and
 * can reach a release above the tag. A `latest` that is not a stable release gives `undefined`, as
 * does no eligible version. `versions` maps each published version to its metadata, where a truthy
 * `deprecated` marks it.
 */
export const newestAllowedRelease = (
  versions: Readonly<Record<string, { readonly deprecated?: unknown }>>,
  latest: string,
): string | undefined => {
  const cap = parseRelease(latest)
  if (cap === undefined) return undefined
  return newestRelease(
    Object.entries(versions).flatMap(([version, metadata]) => {
      const release = parseRelease(version)
      return release !== undefined && !metadata.deprecated && compareReleases(release, cap) <= 0
        ? [version]
        : []
    }),
  )
}

/** One file of a PyPI release, as the JSON API lists it. */
export interface PypiFile {
  /** True when the publisher yanked this file. */
  readonly yanked?: boolean
}

/**
 * The newest stable release of a PyPI project that can still be installed: a version of exactly
 * `major.minor.patch` (a PEP 440 prerelease such as `1.0.0rc1` or `1.0.0a1`, a `.devN` or `.postN`
 * release and anything else that is not three numbers is ignored, as {@link parseRelease} reads
 * it), with at least one file and not every file yanked. `releases` maps each version to its files,
 * as the `releases` of `https://pypi.org/pypi/<name>/json` does. Without such a release the result
 * is `undefined`.
 */
export const newestPypiRelease = (
  releases: Readonly<Record<string, ReadonlyArray<PypiFile>>>,
): string | undefined =>
  newestRelease(
    Object.entries(releases).flatMap(([version, files]) =>
      files.some((file) => file.yanked !== true) ? [version] : [],
    ),
  )

/**
 * The newest stable tag among some tags, with its release: tags that are not `<prefix>X.Y.Z`
 * (floating tags such as `v7`, prereleases, other products' tags) are ignored.
 */
export const newestTag = (
  tags: ReadonlyArray<Tag>,
  prefix: string,
): { readonly release: string; readonly tag: Tag } | undefined => {
  const byRelease = new Map<string, Tag>()
  for (const tag of tags) {
    const release = releaseOfTag(tag.name, prefix)
    if (release !== undefined) byRelease.set(release, tag)
  }
  const release = newestRelease(byRelease.keys())
  const tag = release === undefined ? undefined : byRelease.get(release)
  return release === undefined || tag === undefined ? undefined : { release, tag }
}

/** One external action reference in a workflow: `uses: owner/repo[/path]@<sha> # vX.Y.Z`. */
export interface ActionUse {
  /** `owner/repo`, without any path inside the repository. */
  readonly repository: string
  readonly sha: string
  /** The version in the trailing comment, with its `v`. */
  readonly version: string
}

const ACTION_USE =
  /^(\s*(?:-\s+)?uses:\s*)([\w.-]+\/[\w.-]+)((?:\/[\w./-]+)?)@([0-9a-f]{40})([ \t]*# )(v\d+\.\d+\.\d+)$/gm

/** The pinned external actions of a workflow or action file; local `./` references are not pins. */
export const parseActionUses = (text: string): ReadonlyArray<ActionUse> =>
  [...text.matchAll(ACTION_USE)].map(([, , repository = "", , sha = "", , version = ""]) => ({
    repository,
    sha,
    version,
  }))

const ACTION_LINE = new RegExp(ACTION_USE.source)
const USES_LINE = /^\s*(?:-\s+)?uses:\s*(\S+)/

/**
 * The external `uses:` lines of a workflow or action file that `parseActionUses` cannot read: no
 * full commit SHA, or a trailing comment other than `# vX.Y.Z`. The updater cannot move these, so
 * it reports them instead of letting a stale action pass unnoticed. Local (`./`) and `docker://`
 * references are not pins and are not listed. Each line is trimmed; lines end in LF or CRLF.
 */
export const unreadableActionUses = (text: string): ReadonlyArray<string> =>
  text.split(/\r?\n/).flatMap((line) => {
    const target = USES_LINE.exec(line)?.[1]
    return target === undefined ||
      target.startsWith("./") ||
      target.startsWith("docker://") ||
      ACTION_LINE.test(line)
      ? []
      : [line.trim()]
  })

/**
 * Rewrites every pinned action of a workflow to the commit and version in `latest`, which maps
 * `owner/repo` to the new pin; actions not in the map are left as they are.
 */
export const rewriteActionUses = (
  text: string,
  latest: ReadonlyMap<string, { readonly sha: string; readonly version: string }>,
): string =>
  text.replace(ACTION_USE, (line, head, repository, path, _sha, gap) => {
    const pin = latest.get(repository as string)
    return pin === undefined ? line : `${head}${repository}${path}@${pin.sha}${gap}${pin.version}`
  })

/** The npm CLI archive a workflow downloads: an exact release and the sha512 of its tarball. */
export interface NpmCliPin {
  readonly version: string
  /** The digest in base64, as `openssl base64` prints it, without the `sha512-` of an SRI string. */
  readonly sha512: string
}

const NPM_CLI_PIN =
  /^([ \t]+NPM_CLI_VERSION: )(\d+\.\d+\.\d+)([ \t]*\r?\n[ \t]+NPM_CLI_SHA512: )([A-Za-z0-9+/]{86}==)[ \t]*$/m

/**
 * The npm CLI pin of a workflow, or `undefined` when it has none. The version and the checksum are
 * read as one pair of adjacent lines, so neither can be moved without the other.
 */
export const parseNpmCliPin = (text: string): NpmCliPin | undefined => {
  const [, , version, , sha512] = NPM_CLI_PIN.exec(text) ?? []
  return version === undefined || sha512 === undefined ? undefined : { version, sha512 }
}

/** Rewrites the npm CLI pin of a workflow, its version and its checksum together. */
export const rewriteNpmCliPin = (text: string, pin: NpmCliPin): string =>
  text.replace(
    NPM_CLI_PIN,
    (_line, version, _version, checksum) => `${version}${pin.version}${checksum}${pin.sha512}`,
  )

/** A tool entry of `mise.toml`'s `[tools]` table whose value is a plain string. */
export interface MiseTool {
  readonly name: string
  readonly version: string
}

const TOOLS_SECTION = /^\[tools\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m
const TOOL_ENTRY = /^([A-Za-z][\w-]*)(\s*=\s*")([^"]*)(")/gm

/** The `[tools]` entries of a `mise.toml`, whatever their value (a channel such as `lts` too). */
export const parseMiseTools = (text: string): ReadonlyArray<MiseTool> =>
  [...(TOOLS_SECTION.exec(text)?.[1] ?? "").matchAll(TOOL_ENTRY)].map(
    ([, name = "", , version = ""]) => ({ name, version }),
  )

/** Sets the version of the named `[tools]` entries of a `mise.toml`; other entries stay as they are. */
export const rewriteMiseTools = (text: string, versions: ReadonlyMap<string, string>): string =>
  text.replace(TOOLS_SECTION, (section) =>
    section.replace(TOOL_ENTRY, (entry, name: string, middle, _version, end) => {
      const version = versions.get(name)
      return version === undefined ? entry : `${name}${middle}${version}${end}`
    }),
  )

/**
 * The mise version a `[tools]` entry holds for a release: the major (`1`) for a major of 1 or more,
 * `0.X` for a `0.x` release and `0.0.X` for a `0.0.x` one. Mise reads it as a prefix, so it
 * installs the newest release of the line and admits nothing outside it, as a zeroed caret does.
 */
export const miseVersion = (release: string): string => {
  const { from } = lineBounds(release)
  const [major = "0", minor = "0"] = from.split(".")
  return major !== "0" ? major : minor !== "0" ? `0.${minor}` : from
}

const MISE_VERSION = /^(?:[1-9]\d*|0\.[1-9]\d*|0\.0\.\d+)$/

/**
 * Whether a `[tools]` version is a major or minor prefix at its line boundary ({@link
 * miseVersion}).
 */
export const isMiseVersion = (version: string): boolean => MISE_VERSION.test(version)

/** The release a mise version prefix starts at (`1` is `1.0.0`, `0.6` is `0.6.0`), else `undefined`. */
const miseFloor = (version: string): string | undefined => {
  const parts = version.split(".")
  return parts.length <= 3 && parts.every((part) => /^\d+$/.test(part))
    ? [...parts, "0", "0"].slice(0, 3).join(".")
    : undefined
}

/**
 * The mise version a `[tools]` entry moves to: {@link miseVersion} of `release`, unless the entry is
 * already on a newer line, which stays, so a source that is behind never moves a tool down. An
 * exact release (`1.4.5`) is replaced by the prefix of its line. Anything that is not a version,
 * such as the `lts` channel, is kept.
 */
export const nextMiseVersion = (current: string, release: string): string => {
  const next = miseVersion(release)
  const floor = miseFloor(current)
  if (floor === undefined) return current
  const from = parseRelease(lineBounds(floor).from)
  const to = parseRelease(lineBounds(release).from)
  return from !== undefined && to !== undefined && compareReleases(from, to) > 0
    ? miseVersion(floor)
    : next
}

/**
 * The PyPI specifier of the line a release is on, `>=X.0.0,<X+1.0.0` (`>=0.X.0,<0.X+1.0` and
 * `>=0.0.X,<0.0.X+1` below 1.0): the lower bound is the minimum version and the upper one is the
 * next line, the interval of the zeroed caret. The compatible-release form `~=` cannot say it for
 * `0.0.X` (`~=0.0.5` admits every later `0.0.x`), so the pair of bounds is used for every line.
 */
export const pypiRange = (release: string): string => {
  const { from, to } = lineBounds(release)
  return `>=${from},<${to}`
}

const PYPI_RANGE = /^>=(\d+\.\d+\.\d+),<(\d+\.\d+\.\d+)$/

/**
 * The release a PyPI specifier starts at when it is exactly the {@link pypiRange} of that release's
 * line. Any other specifier (an exact `==` or bare version, a wider or narrower interval, an
 * unbounded one) gives `undefined`.
 */
export const parsePypiRange = (specifier: string): string | undefined => {
  const from = PYPI_RANGE.exec(specifier)?.[1]
  return from !== undefined && parseRelease(from) !== undefined && pypiRange(from) === specifier
    ? from
    : undefined
}

/** Whether a PyPI specifier is a minimum-version range at a line boundary ({@link pypiRange}). */
export const isPypiRange = (specifier: string): boolean => parsePypiRange(specifier) !== undefined

/**
 * The PyPI specifier a project moves to: {@link pypiRange} of `release`, unless the current one is
 * already on a newer line, which stays. A current value that is not a {@link pypiRange}, such as a
 * bare exact version of an older table, starts at its own release.
 */
export const nextPypiRange = (current: string, release: string): string => {
  const next = pypiRange(release)
  const floor =
    parsePypiRange(current) ?? (parseRelease(current) === undefined ? undefined : current)
  if (floor === undefined) return next
  const from = parseRelease(lineBounds(floor).from)
  const to = parseRelease(lineBounds(release).from)
  return from !== undefined && to !== undefined && compareReleases(from, to) > 0
    ? pypiRange(floor)
    : next
}

/** Whether a Pi package range is a zeroed caret: `^X.0.0` for X of 1 or more, `^0.X.0` or `^0.0.X`. */
export const isCaretBoundary = (range: string): boolean =>
  /^\^(?:[1-9]\d*\.0\.0|0\.[1-9]\d*\.0|0\.0\.\d+)$/.test(range)

/**
 * A package table (`pi-packages.json` or `pypi-packages.json`) with its specifiers set from
 * `versions`, by package name, keeping the key order; packages not in the map keep theirs.
 */
export const withPiPackageVersions = (
  table: Readonly<Record<string, string>>,
  versions: ReadonlyMap<string, string>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(table).map(([name, version]) => [name, versions.get(name) ?? version]),
  )

/**
 * The text of a pin table file (`pi-packages.json`, `pypi-packages.json`): two-space JSON and a
 * final newline.
 */
export const renderPiPackages = (table: Readonly<Record<string, string>>): string =>
  `${JSON.stringify(table, null, 2)}\n`

/**
 * The newest release line (by major version) a registry package may move to. solid-js is held at
 * major 1: the newest @opentui/solid (0.9.2) declares a peer dependency on solid-js ^1.9.12, and
 * solid-js 2.0 fails at import time (it removed onMount), so 1.x is the newest usable line.
 *
 * @journeyapps/wa-sqlite is held at major 1: @tanstack/browser-db-sqlite-persistence (designbench)
 * declares a peer dependency on it of ^1.4.1, so 2.x would break that peer. @babel/core is held
 * at major 7: babel-plugin-react-compiler 1.0.0, the newest, builds on @babel/types 7 and under Babel
 * 8 refuses every component with a default in its props pattern ("Expected object property value to
 * be an LVal, got: AssignmentPattern"), so the compiler would skip them. The cap
 * applies both when the registry release is selected and when the range is computed, so a manifest
 * already on a capped-out line moves back down to the capped line.
 */
export const MAJOR_CAP: Readonly<Record<string, number>> = {
  "solid-js": 1,
  "@journeyapps/wa-sqlite": 1,
  "@babel/core": 7,
}

/**
 * The version specifier a package dependency moves to: the caret range of {@link nextRange}, except
 * that a package with a {@link MAJOR_CAP} whose current range is on a higher line moves down to the
 * caret range of the capped release. No dependency is held at an exact version.
 */
export const nextPackageRange = (name: string, current: string, release: string): string => {
  const cap = MAJOR_CAP[name]
  const from = parseRelease(current.startsWith("^") ? current.slice(1) : "")
  if (cap !== undefined && from !== undefined && from.major > cap) return caretRange(release)
  return nextRange(current, release)
}

/** The dependency fields of a `package.json` whose values are version ranges by package name. */
export const DEPENDENCY_FIELDS: ReadonlyArray<string> = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
  "overrides",
  "resolutions",
]

/**
 * The packages Pi supplies to every extension and skill. Pi's package documentation (`packages.md`,
 * "Declare dependencies") has a package list them in `peerDependencies` with the range `*` and not
 * bundle them, so that range is the one exception to the caret-range rule, for these names in that
 * field only.
 */
export const PI_HOST_PACKAGES: ReadonlyArray<string> = [
  "@earendil-works/pi-ai",
  "@earendil-works/pi-agent-core",
  "@earendil-works/pi-coding-agent",
  "@earendil-works/pi-tui",
  "typebox",
]

/** Whether a dependency is a Pi host package declared as Pi requires: a peer with the range `*`. */
export const isPiHostPeer = (field: string, name: string, range: unknown): boolean =>
  field === "peerDependencies" && range === "*" && PI_HOST_PACKAGES.includes(name)

/**
 * Whether a dependency is another package of this repository, which the registry does not have. It
 * is written `*`, because npm refuses `workspace:*` and `pi install git:` runs npm.
 */
export const isSiblingPackage = (name: string, range: unknown): boolean =>
  range === "*" && name.startsWith("@holyagent/")

/** A package dependency read from a manifest. */
export interface PackageDependency {
  readonly field: string
  readonly name: string
  readonly range: string
  /** Table keys below the top-level field, for nested overrides and catalogs. */
  readonly path?: ReadonlyArray<string>
}

const registryName = /^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/i
const registryRange = /^(?:\^?\d+\.\d+\.\d+|\*|latest)$/

const record = (value: unknown): Readonly<Record<string, unknown>> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : {}

/**
 * The registry dependencies of a parsed manifest, including catalogs and nested overrides. Packages
 * of this repository, protocols, aliases, constrained or multi-line peer contracts, prerelease-only
 * ranges and npm's direct dependency references (e.g. "$react") are not rewritten by the stable
 * updater.
 */
export const packageDependencies = (
  manifest: Readonly<Record<string, unknown>>,
): ReadonlyArray<PackageDependency> => {
  const walk = (
    field: string,
    table: unknown,
    path: ReadonlyArray<string> = [],
  ): PackageDependency[] =>
    Object.entries(record(table)).flatMap(([name, range]) => {
      if (typeof range !== "string") return walk(field, range, [...path, name])
      if (
        !registryName.test(name) ||
        !registryRange.test(range) ||
        isPiHostPeer(field, name, range) ||
        isSiblingPackage(name, range)
      )
        return []
      const dependency = { field, name, range }
      return path.length === 0 ? [dependency] : [{ ...dependency, path }]
    })
  return [
    ...[...DEPENDENCY_FIELDS, "catalog", "catalogs"].flatMap((field) =>
      walk(field, manifest[field]),
    ),
    ...["catalog", "catalogs"].flatMap((field) =>
      walk("workspaces", record(manifest["workspaces"])[field], [field]),
    ),
  ]
}

/** Sets dependency ranges in a parsed manifest without mutating siblings or changing key order. */
export const withPackageRanges = (
  manifest: Readonly<Record<string, unknown>>,
  ranges: ReadonlyArray<PackageDependency>,
): Record<string, unknown> => {
  const write = (
    table: Readonly<Record<string, unknown>>,
    keys: ReadonlyArray<string>,
    range: string,
  ): Record<string, unknown> => {
    const [key, ...rest] = keys
    if (key === undefined) return { ...table }
    const value = rest.length === 0 ? range : write(record(table[key]), rest, range)
    return { ...table, [key]: value }
  }
  return ranges.reduce<Record<string, unknown>>(
    (result, { field, name, range, path = [] }) => write(result, [field, ...path, name], range),
    { ...manifest },
  )
}
