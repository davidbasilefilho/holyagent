import { constants } from "node:fs"
import { lstat, open, realpath, stat, writeFile } from "node:fs/promises"
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path"

import { Effect } from "effect"

import { hasCode } from "../../../../core/src/state/files.ts"
import { type Env, homeDirectory } from "../environment.ts"
import { SetupFailure } from "../errors.ts"
import { type CodexAsset, CODEX_ASSET_VERSION, codexSkillFiles } from "./assets.ts"
import { defaultCodexHome } from "./setup.ts"

const failed = (message: string) => new SetupFailure({ message })

const portableFiles = (version: string): ReadonlyArray<CodexAsset> => [
  {
    path: "plugin.json",
    content: `${JSON.stringify(
      {
        $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
        name: "holyagent",
        version,
        description: "Scope, ownership and evidence for Codex work.",
        extensions: { "com.openai": { interface: { displayName: "HolyAgent" } } },
      },
      null,
      2,
    )}\n`,
  },
  ...codexSkillFiles,
]

const DOS_EPOCH = 0x21
const UTF8 = 0x800
const MAX_ARCHIVE_CONTENT = 1024 * 1024

// A ZIP32 STORE archive needs only local file records, a central directory and the end record.
// The inputs are the fixed, bounded bundled files above, never a user-supplied tree.
const zip = (files: ReadonlyArray<CodexAsset>): Buffer => {
  const body: Buffer[] = []
  const directory: Buffer[] = []
  let offset = 0
  for (const { path, content } of files) {
    const name = Buffer.from(path)
    const data = Buffer.from(content)
    const local = Buffer.alloc(30 + name.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(UTF8, 6)
    local.writeUInt16LE(DOS_EPOCH, 12)
    local.writeUInt32LE(Bun.hash.crc32(data), 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    name.copy(local, 30)

    const entry = Buffer.alloc(46 + name.length)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(20, 4)
    // Version-needed through file name length have the same layout in both records.
    local.copy(entry, 6, 4, 28)
    entry.writeUInt32LE(offset, 42)
    name.copy(entry, 46)
    directory.push(entry)
    body.push(local, data)
    offset += local.length + data.length
  }
  const central = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...body, central, end])
}

const inside = (root: string, path: string) => {
  const rest = relative(root, path)
  return rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest)
}

const isOrdinaryZip = (path: string) =>
  !/\p{Cc}/u.test(path) &&
  !/[/\\]$/.test(path) &&
  extname(path).toLowerCase() === ".zip" &&
  (process.platform !== "win32" ||
    (!/^[/\\]{2}/.test(path) &&
      !/^\w:(?![/\\])/.test(path) &&
      !/[:<>|?*"]/.test(path.replace(/^[a-z]:/i, "")) &&
      !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(basename(path))))

const existsAt = (path: string, failure: string) =>
  Effect.tryPromise({ try: () => lstat(path).then(() => true), catch: (cause) => cause }).pipe(
    Effect.catch((cause) =>
      hasCode(cause, "ENOENT") ? Effect.succeed(false) : Effect.fail(failed(failure)),
    ),
  )

const canonicalHome = Effect.fn("codexCloudCanonicalHome")(function* (home: string) {
  const failure = "A Codex profile path could not be resolved safely."
  let ancestor = home
  const missing: string[] = []
  while (true) {
    const canonical = yield* Effect.tryPromise({
      try: () => realpath(ancestor),
      catch: (cause) => cause,
    }).pipe(
      Effect.catch((cause) =>
        hasCode(cause, "ENOENT") ? Effect.succeed(undefined) : Effect.fail(failed(failure)),
      ),
    )
    if (canonical !== undefined) return join(canonical, ...missing)
    // A dangling link is not a missing path with a known physical location.
    if (yield* existsAt(ancestor, failure)) return yield* failed(failure)
    const parent = dirname(ancestor)
    if (parent === ancestor) return yield* failed(failure)
    missing.unshift(basename(ancestor))
    ancestor = parent
  }
})

const destination = Effect.fn("codexCloudArchiveDestination")(function* (
  env: Env,
  cwd: string,
  output: string,
) {
  if (!isOrdinaryZip(output)) return yield* failed("Choose a local .zip file after --output.")
  const requested = resolve(cwd, output)
  if (!isOrdinaryZip(requested))
    return yield* failed("Choose a local directory for the plugin ZIP.")
  const directory = yield* Effect.tryPromise({
    try: () => realpath(dirname(requested)),
    catch: () => failed("The output directory must already exist."),
  })
  const metadata = yield* Effect.tryPromise({
    try: () => stat(directory),
    catch: () => failed("The output directory could not be inspected."),
  })
  if (!metadata.isDirectory()) return yield* failed("The output parent must be a directory.")
  if (process.platform === "win32" && directory.startsWith("\\\\"))
    return yield* failed("Choose a local directory for the plugin ZIP.")
  const target = join(directory, basename(requested))
  const homes = [
    join(homeDirectory(env), ".codex"),
    defaultCodexHome(env),
    ...(env["CODEX_HOME"] ? [resolve(cwd, env["CODEX_HOME"])] : []),
  ]
  for (const home of homes) {
    if (inside(home, requested))
      return yield* failed("Choose an output path outside Codex profile directories.")
    const canonical = yield* canonicalHome(home)
    if (inside(canonical, target))
      return yield* failed("Choose an output path outside Codex profile directories.")
  }
  return { directory, metadata, target }
})

const withArchiveDirectory = <A>(
  planned: Effect.Success<ReturnType<typeof destination>>,
  use: (path: string) => Effect.Effect<A, SetupFailure>,
) =>
  Effect.gen(function* () {
    const { directory, metadata, target } = planned
    const changed = failed("The output directory changed or could not be bound safely.")
    const inspect = <B>(read: () => Promise<B>) =>
      Effect.tryPromise({ try: read, catch: () => changed })
    const sameDirectory = (actual: typeof metadata) =>
      actual.isDirectory() && actual.dev === metadata.dev && actual.ino === metadata.ino
    const verifyPath = Effect.gen(function* () {
      if ((yield* inspect(() => realpath(directory))) !== directory) return yield* changed
      if (!sameDirectory(yield* inspect(() => stat(directory)))) return yield* changed
    })
    yield* verifyPath
    const result =
      process.platform !== "linux"
        ? yield* use(target)
        : yield* Effect.acquireUseRelease(
            inspect(() =>
              open(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW),
            ),
            (parent) =>
              Effect.gen(function* () {
                // Pin the validated directory for both reads and writes on managed Linux.
                if (!sameDirectory(yield* inspect(() => parent.stat()))) return yield* changed
                const anchor = join("/proc/self/fd", String(parent.fd))
                if ((yield* inspect(() => realpath(anchor))) !== directory) return yield* changed
                return yield* use(join(anchor, basename(target)))
              }),
            (parent) => Effect.ignore(inspect(() => parent.close())),
          )
    yield* verifyPath
    return result
  })

const verifyExisting = Effect.fn("verifyExistingCodexCloudArchive")(function* (
  path: string,
  expected: Buffer,
) {
  const conflict = failed(
    "The existing output is not a standalone regular archive or does not match the bundled ZIP. It was not changed.",
  )
  const inspect = <A>(read: () => Promise<A>) =>
    Effect.tryPromise({ try: read, catch: () => conflict })
  const entry = yield* inspect(() => lstat(path))
  const sameFile = (opened: typeof entry) =>
    opened.isFile() &&
    opened.nlink === 1 &&
    opened.size === expected.length &&
    opened.dev === entry.dev &&
    opened.ino === entry.ino &&
    opened.mtimeMs === entry.mtimeMs &&
    opened.ctimeMs === entry.ctimeMs
  if (!sameFile(entry)) return yield* conflict
  yield* Effect.acquireUseRelease(
    inspect(() =>
      open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)),
    ),
    (file) =>
      Effect.gen(function* () {
        if (!sameFile(yield* inspect(() => file.stat()))) return yield* conflict
        const buffer = Buffer.alloc(expected.length + 1)
        let read = 0
        while (read < buffer.length) {
          const { bytesRead } = yield* inspect(() =>
            file.read(buffer, read, buffer.length - read, read),
          )
          if (bytesRead === 0) break
          read += bytesRead
        }
        if (read !== expected.length || !expected.equals(buffer.subarray(0, read)))
          return yield* conflict
        if (!sameFile(yield* inspect(() => lstat(path)))) return yield* conflict
      }),
    (file) => Effect.ignore(inspect(() => file.close())),
  )
})

/** A local export receipt, not a Cloud installation or activation receipt. */
export interface CodexCloudExport {
  readonly status: "preview" | "exported" | "reused"
  readonly diskArchive: "absent" | "written" | "verified-identical"
  readonly path: string
  readonly version: string
  readonly sha256: string
  readonly skills: ReadonlyArray<string>
  readonly cloudActivation: "unverified"
  readonly nextSteps: ReadonlyArray<string>
}

/** Builds a private workspace import archive locally and reports the steps still owned by the host. */
export const exportCodexCloud = Effect.fn("exportCodexCloud")(function* (
  env: Env,
  cwd: string,
  output: string,
  dryRun: boolean,
  version = CODEX_ASSET_VERSION,
  reuseIdentical = false,
): Effect.fn.Return<CodexCloudExport, SetupFailure> {
  const planned = yield* destination(env, cwd, output)
  const files = portableFiles(version)
  const size = files.reduce((total, { content }) => total + Buffer.byteLength(content), 0)
  if (size > MAX_ARCHIVE_CONTENT)
    return yield* failed("The bundled plugin exceeds the export limit.")
  const archive = zip(files)
  const exists = yield* withArchiveDirectory(planned, (path) =>
    Effect.gen(function* () {
      const present = yield* existsAt(path, "The output path could not be inspected.")
      if (present) {
        if (!reuseIdentical)
          return yield* failed("The output path already exists. Choose a new .zip file.")
        yield* verifyExisting(path, archive)
      } else if (!dryRun)
        yield* Effect.tryPromise({
          try: () => writeFile(path, archive, { flag: "wx", mode: 0o600 }),
          catch: (cause) =>
            hasCode(cause, "EEXIST")
              ? failed("The output path already exists. Choose a new .zip file.")
              : failed(
                  `Could not write the plugin ZIP at ${planned.target}. If a partial file was created, choose a new output path.`,
                ),
        })
      return present
    }),
  )
  return {
    status: dryRun ? "preview" : exists ? "reused" : "exported",
    diskArchive: exists ? "verified-identical" : dryRun ? "absent" : "written",
    path: planned.target,
    version,
    sha256: Bun.CryptoHasher.hash("sha256", archive, "hex"),
    skills: codexSkillFiles.map(({ path: skillPath }) => skillPath.split("/")[1] ?? skillPath),
    cloudActivation: "unverified",
    nextSteps: [
      "Publishing an environment can preserve this ZIP and the installed CLI, not register a plugin. The Start skill is a service-readiness check.",
      "Check the Personal and Installed tabs on the target account. Only use an exact private HolyAgent release. If absent, an eligible workspace administrator can import the ZIP in Admin console → Plugins → Add → Upload plugin where available.",
      "An Installed workspace policy is not a loading receipt. In a fresh task on the published environment, check the native inventory for this version and source before opening any skill file. If missing and the launcher offers Sources → Use plugins, select HolyAgent and check a new task again.",
      "If the target account or surface offers no eligible import, selection, or inventory, report what is blocked. A repository skill or archive proves neither workspace registration nor managed loading.",
    ],
  }
})
