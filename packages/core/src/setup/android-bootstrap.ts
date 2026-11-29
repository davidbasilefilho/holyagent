import { win32 } from "node:path"

import { Context, Data, Effect, Option } from "effect"

import { fileSystem, type nodeFileSystem } from "../ports/filesystem.ts"
import { type Env, firstNonEmpty } from "./environment.ts"
import { reportSetupActivity } from "./progress.ts"
import { comparableToolPath, toolPathExclusions } from "./shell.ts"

// Google's Windows x64 portable artifact, pinned to the size and SHA-256 verified against
// https://github.com/microsoft/winget-pkgs/blob/master/manifests/g/Google/AndroidCLI/1.1.16919734/Google.AndroidCLI.installer.yaml
const version = "1.1.16919734"
const url = `https://dl.google.com/android/cli/${version}/windows_x86_64/android.exe`
const bytes = 3_177_624
const digest = "a236aa879f63ee7f2e4267047b2fcdc2fa09cd56024803e3844df67ff1789636"

class BootstrapFailure extends Data.TaggedError("BootstrapFailure")<{
  readonly message: string
}> {}

type Artifact = {
  readonly bytes: number
  readonly digest: string
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>
}

/** Test-only injection of a synthetic artifact; public setup always uses the pinned Google one. */
export class AndroidCliArtifact extends Context.Service<AndroidCliArtifact, Artifact>()(
  "holyagent/setup/AndroidCliArtifact",
) {}

const pinned: Artifact = { bytes, digest, fetch: (link, options) => fetch(link, options) }

/** Reports whether the portable CLI was staged, not whether SDK packages or an AVD are ready. */
export type AndroidBootstrapReport =
  | { readonly status: "unavailable"; readonly reason: string }
  | { readonly status: "preview" | "staged" | "cached"; readonly path: string }

type Fs = typeof nodeFileSystem
const failure = (message: string) => new BootstrapFailure({ message })
const fsCall = <A>(operation: () => Promise<A>, message: string) =>
  Effect.tryPromise({ try: operation, catch: () => failure(message) })
const normalize = (path: string) => comparableToolPath(win32, path)
const localDosPath = (path: string) => /^[a-z]:[\\/]/i.test(path) && !/["<>|?*\p{Cc}]/u.test(path)
const samePath = (left: string, right: string) =>
  win32.relative(normalize(left), normalize(right)) === ""
const dosAlias = /^[^\\/:. ]{1,6}~[1-9][0-9]*(?:\.[^\\/:. ]{1,3})?$/i
const within = (parent: string, path: string) => {
  const relative = win32.relative(normalize(parent), normalize(path))
  return relative !== ".." && !relative.startsWith("..\\") && !win32.isAbsolute(relative)
}
const absent = (cause: unknown) =>
  typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT"

const entry = (fs: Fs, path: string) =>
  Effect.tryPromise({
    try: () => fs.lstat(path),
    catch: (cause) => ({ cause }),
  }).pipe(
    Effect.catch(({ cause }) =>
      absent(cause)
        ? Effect.succeed(undefined)
        : Effect.fail(failure("could not inspect the user cache path")),
    ),
  )

// Windows may spell a real profile directory with short DOS names. Resolve one component at a
// time, allowing that spelling only within its already verified physical parent. A junction or
// symbolic link is not a short name, even when it ultimately points inside the profile.
const canonicalDirectory = (fs: Fs, input: string) =>
  Effect.gen(function* () {
    const path = normalize(input)
    const root = win32.parse(path).root
    let lexical = root
    let physical = root
    for (const component of path.slice(root.length).split("\\").filter(Boolean)) {
      lexical = win32.join(lexical, component)
      const stat = yield* entry(fs, lexical)
      if (stat === undefined || !stat.isDirectory() || stat.isSymbolicLink())
        return yield* failure(
          "no verified unredirected LocalAppData directory for Android preparation",
        )
      const real = normalize(
        yield* fsCall(
          () => fs.realpath(lexical),
          "could not verify the local Windows user directory",
        ),
      )
      if (
        !localDosPath(real) ||
        !samePath(win32.dirname(real), physical) ||
        (!samePath(real, win32.join(physical, component)) && !dosAlias.test(component))
      )
        return yield* failure("the Android CLI cache is not a local, unredirected user directory")
      physical = real
    }
    return physical
  })

const directory = (fs: Fs, path: string, create: boolean) =>
  Effect.gen(function* () {
    let stat = yield* entry(fs, path)
    if (create && stat === undefined) {
      // Another setup may have created the same directory. Inspect it instead of following it.
      yield* Effect.tryPromise(() => fs.mkdir(path)).pipe(Effect.ignore)
      stat = yield* entry(fs, path)
    }
    if (stat === undefined) return false
    const real = yield* fsCall(() => fs.realpath(path), "could not verify the user cache path")
    if (!stat.isDirectory() || stat.isSymbolicLink() || !samePath(real, path))
      return yield* failure("the Android CLI cache is not a local, unredirected user directory")
    return true
  })

const verifiedBytes = (data: Uint8Array, artifact: Artifact) =>
  data.byteLength === artifact.bytes &&
  Bun.CryptoHasher.hash("sha256", data, "hex") === artifact.digest

const existing = (fs: Fs, path: string, artifact: Artifact) =>
  Effect.gen(function* () {
    const stat = yield* entry(fs, path)
    if (stat === undefined) return false
    const real = yield* fsCall(() => fs.realpath(path), "could not verify the cached Android CLI")
    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.size !== artifact.bytes ||
      !samePath(real, path)
    )
      return yield* failure("the existing Android CLI cache entry is unverified and was kept")
    const valid = yield* Effect.acquireUseRelease(
      fsCall(() => fs.open(path, "r"), "could not open the cached Android CLI"),
      (handle) =>
        Effect.gen(function* () {
          const data = new Uint8Array(artifact.bytes)
          const opened = yield* fsCall(
            () => handle.stat(),
            "could not inspect the cached Android CLI",
          )
          if (!opened.isFile() || opened.size !== artifact.bytes) return false
          const read = yield* fsCall(
            () => handle.read(data, 0, artifact.bytes, 0),
            "could not read the cached Android CLI",
          )
          return read.bytesRead === artifact.bytes && verifiedBytes(data, artifact)
        }),
      (handle) => Effect.tryPromise(() => handle.close()).pipe(Effect.ignore),
    )
    if (!valid)
      return yield* failure(
        "the existing Android CLI cache entry failed checksum verification and was kept",
      )
    return true
  })

const download = Effect.fn("downloadAndroidCli")(function* (artifact: Artifact) {
  const response = yield* Effect.tryPromise({
    try: (signal) =>
      artifact.fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
        redirect: "error",
        credentials: "omit",
        headers: { "Accept-Encoding": "identity" },
      }),
    catch: () => failure("the pinned Google Android CLI download failed"),
  })
  const body = response.body
  if (
    response.status !== 200 ||
    body === null ||
    (response.headers.has("Content-Length") &&
      response.headers.get("Content-Length") !== String(artifact.bytes))
  ) {
    if (body !== null) void body.cancel().catch(() => undefined)
    return yield* failure("Google did not return the expected Android CLI artifact")
  }
  const reader = body.getReader()
  return yield* Effect.gen(function* () {
    const data = new Uint8Array(artifact.bytes)
    let offset = 0
    for (;;) {
      const part = yield* Effect.tryPromise({
        try: () => reader.read(),
        catch: () => failure("the Android CLI download was interrupted"),
      })
      if (part.done) break
      if (offset + part.value.byteLength > artifact.bytes)
        return yield* failure("the Android CLI download exceeded its pinned size")
      data.set(part.value, offset)
      offset += part.value.byteLength
    }
    if (offset !== artifact.bytes || !verifiedBytes(data, artifact))
      return yield* failure("the Android CLI download failed size or SHA-256 verification")
    return data
  }).pipe(
    Effect.ensuring(
      Effect.sync(() => {
        // Do not wait for a network peer to acknowledge cancellation before returning.
        void reader.cancel().catch(() => undefined)
      }),
    ),
  )
})

/**
 * Stage the verified portable tool only for a selected, absent default Windows SDK. This never
 * starts the tool, creates the SDK, or passes any license input. Explicit SDK locations stay put.
 */
export const stageWindowsAndroidCli = Effect.fn("stageWindowsAndroidCli")(function* (
  env: Env,
  options: { readonly cwd: string; readonly sdk: string; readonly mode: "preview" | "apply" },
): Effect.fn.Return<AndroidBootstrapReport> {
  const fs = yield* fileSystem
  const artifact = Option.getOrElse(yield* Effect.serviceOption(AndroidCliArtifact), () => pinned)
  const plan = Effect.gen(function* () {
    const profile = firstNonEmpty(env.USERPROFILE)
    if (
      profile === undefined ||
      !localDosPath(profile) ||
      samePath(profile, win32.parse(normalize(profile)).root)
    )
      return yield* failure(
        "no verified local Windows user profile for portable Android preparation",
      )
    const localInput = firstNonEmpty(env.LOCALAPPDATA) ?? win32.join(profile, "AppData", "Local")
    if (
      !localDosPath(localInput) ||
      !samePath(options.sdk, win32.join(localInput, "Android", "Sdk")) ||
      firstNonEmpty(env.ANDROID_HOME, env.ANDROID_SDK_ROOT) !== undefined
    )
      return yield* failure(
        "the selected SDK is not the default local user SDK; its location was kept",
      )
    const physicalProfile = yield* canonicalDirectory(fs, profile)
    const local = yield* canonicalDirectory(fs, localInput)
    if (samePath(physicalProfile, local) || !within(physicalProfile, local))
      return yield* failure("LocalAppData resolves outside the current user's profile")
    const packageDir = win32.join(local, "HolyAgent", "AndroidCLI", version)
    const lexicalPackageDir = win32.join(localInput, "HolyAgent", "AndroidCLI", version)
    const excluded = toolPathExclusions(
      win32,
      options.cwd,
      { includeCheckout: true, home: profile },
      fs,
    )
    if (
      excluded === undefined ||
      excluded.some((path) => within(path, lexicalPackageDir) || within(path, packageDir))
    )
      return yield* failure("the local user cache overlaps unverified checkout paths")

    const sdk = win32.join(local, "Android", "Sdk")
    const path = win32.join(packageDir, "android.exe")
    const chain = [
      win32.join(local, "HolyAgent"),
      win32.join(local, "HolyAgent", "AndroidCLI"),
      packageDir,
    ]
    const safeChain = (create: boolean) =>
      Effect.gen(function* () {
        if (!(yield* directory(fs, local, false))) return false
        for (const item of chain) if (!(yield* directory(fs, item, create))) return false
        return true
      })
    if ((yield* safeChain(false)) && (yield* existing(fs, path, artifact)))
      return { status: "cached", path } as const
    if ((yield* entry(fs, sdk)) !== undefined)
      return yield* failure("the selected SDK path is no longer absent; it was kept")
    if (options.mode === "preview") return { status: "preview", path } as const

    yield* reportSetupActivity("Downloading Google's pinned portable Android CLI (3.2 MB)")
    const data = yield* download(artifact).pipe(
      Effect.timeoutOrElse({
        duration: 30_000,
        orElse: () => Effect.fail(failure("the Android CLI download timed out")),
      }),
    )
    if ((yield* entry(fs, sdk)) !== undefined)
      return yield* failure(
        "the SDK appeared during download; it was kept and nothing was published to the CLI cache",
      )
    if (!(yield* safeChain(true)))
      return yield* failure("could not create the verified Android CLI cache")
    if (yield* existing(fs, path, artifact)) return { status: "cached", path } as const

    // Verify before any disk write. Stage beside the target and publish via a no-clobber hard
    // link. Rename can replace an existing file on Windows; never use it for this destination.
    const temp = win32.join(packageDir, `.incoming-${crypto.randomUUID()}`)
    return yield* Effect.acquireUseRelease(
      fsCall(() => fs.open(temp, "wx", 0o600), "could not create the Android CLI staging file"),
      (handle) =>
        Effect.gen(function* () {
          yield* fsCall(() => handle.writeFile(data), "could not stage the verified Android CLI")
          yield* fsCall(() => handle.close(), "could not close the Android CLI staging file")
          if (!(yield* safeChain(false)))
            return yield* failure("the Android CLI cache moved during setup")
          if (!(yield* existing(fs, temp, artifact)))
            return yield* failure("the staged Android CLI could not be reverified")
          const linked = yield* Effect.tryPromise(() => fs.link(temp, path)).pipe(Effect.option)
          if (!(yield* existing(fs, path, artifact)))
            return yield* failure("could not publish the verified Android CLI without overwriting")
          return { status: Option.isSome(linked) ? "staged" : "cached", path } as const
        }),
      (handle) =>
        Effect.gen(function* () {
          yield* Effect.tryPromise(() => handle.close()).pipe(Effect.ignore)
          if (yield* safeChain(false).pipe(Effect.orElseSucceed(() => false)))
            yield* Effect.tryPromise(() => fs.rm(temp, { force: true })).pipe(Effect.ignore)
        }),
    )
  })
  return yield* plan.pipe(
    Effect.catch((error) =>
      Effect.succeed({ status: "unavailable", reason: error.message } as const),
    ),
  )
})
