import { constants } from "node:fs"
import { posix, win32 } from "node:path"

import { Effect, Option, Schema } from "effect"

import { fileSystem } from "../../../core/src/ports/filesystem.ts"
import {
  type DetectedBrowser,
  isChromiumBrowser,
} from "../../../core/src/setup/browser-discovery.ts"
import { inCloudSession } from "../vcs/identity.ts"
import { type BrowseDesktopHost, liveBrowseDesktop } from "./browse-handoff.ts"
import { type Env, firstNonEmpty, homeDirectory } from "./environment.ts"
import { SetupFailure } from "./errors.ts"
import { hasDisplay, inCi } from "./form.ts"
import { hint, present, type Report } from "./report.ts"
import { Shell } from "./shell.ts"

const chromeStoreId = "hehggadaopoacecdllhhajmbjkdcmajg"
const edgeStoreId = "odlomjlbamekndcpllcnffbgeohgkmjh"

/** OpenAI's ChatGPT extension listing for Chrome-compatible stores. */
export const CODEX_CHROME_STORE =
  `https://chromewebstore.google.com/detail/chatgpt/${chromeStoreId}` as const

/** OpenAI's separately listed ChatGPT extension for Microsoft Edge. */
export const CODEX_EDGE_STORE =
  `https://microsoftedge.microsoft.com/addons/detail/chatgpt/${edgeStoreId}` as const

const desktopPlatforms = ["darwin", "win32", "linux"] as const
const decodePlatform = Schema.decodeUnknownOption(Schema.Literals(desktopPlatforms))

type Platform = (typeof desktopPlatforms)[number]

/** Installed desktop app evidence, separate from extension or workspace availability. */
export interface CodexDesktopEvidence {
  readonly platform: Platform
  readonly name: string
  readonly version?: string
}

/** A detected browser and optional existing profile for the extension-store handoff. */
export interface CodexBrowserChoice {
  readonly id: string
  readonly name: string
  readonly executable: string
  /** The fixed store listing selected for this browser, not installation evidence. */
  readonly store: typeof CODEX_CHROME_STORE | typeof CODEX_EDGE_STORE
  /** Setup can open the listing, but the browser is not in OpenAI's documented support list. */
  readonly storeOnly?: true
  /** The profile folder when setup could verify an existing local profile. */
  readonly profile?: { readonly root: string; readonly directory: string }
}

/** An optional handoff to the official extension store, or why it cannot be offered. */
export type CodexBrowserHandoff =
  | {
      readonly status: "candidate"
      readonly desktop: CodexDesktopEvidence
      readonly browsers: ReadonlyArray<CodexBrowserChoice>
      readonly detail: string
      readonly steps: ReadonlyArray<string>
    }
  | {
      readonly status: "unavailable"
      readonly reason: string
      readonly desktop?: CodexDesktopEvidence
    }

/** The setup project and the platform on which the installed applications run. */
export interface CodexBrowserHandoffOptions {
  readonly cwd: string
  readonly platform?: NodeJS.Platform
  readonly open?: CodexBrowserOpen
}

/** The explicit browser launch boundary, never a system URL handler. */
export type CodexBrowserOpen = BrowseDesktopHost["open"]

type Discovered = Pick<
  DetectedBrowser,
  "id" | "name" | "family" | "executable" | "profileDirectory"
>

const windowsDesktop =
  "Get-AppxPackage -Name 'OpenAI.Codex' -ErrorAction Stop | " +
  "Where-Object PackageFamilyName -CEQ 'OpenAI.Codex_2p2nqsd0c76g0' | " +
  "Select-Object -First 1 | ForEach-Object { $_.Version.ToString() }"

const windowsDrivePath = /^[a-z]:[\\/]/i

const powershell = (env: Env) => {
  const root = firstNonEmpty(env["SystemRoot"], env["SYSTEMROOT"], env["WINDIR"])
  return root !== undefined && windowsDrivePath.test(root)
    ? win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    : undefined
}

const powershellArgs = (command: string) =>
  ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command] as const

const versionText = Schema.decodeUnknownOption(
  Schema.String.check(Schema.isPattern(/^\d[\w.+:~-]{0,63}$/)),
)

const versionOf = (output: string): string | undefined =>
  Option.getOrUndefined(versionText(output.trim()))

const desktopEvidence = (
  platform: Platform,
  version: string | undefined,
): CodexDesktopEvidence => ({
  platform,
  name: "ChatGPT desktop app",
  ...(version === undefined ? {} : { version }),
})

// Registration and package metadata are local read-only evidence. The separately distributed
// Codex CLI and the older ChatGPT Classic macOS bundle are not evidence for the desktop app.
const detectDesktop = Effect.fn("detectCodexDesktop")(function* (
  env: Env,
  platform: Platform,
  cwd: string,
) {
  const shell = yield* Shell
  const home = homeDirectory(env)
  const input = { cwd: home }
  if (platform === "win32") {
    const command = powershell(env)
    if (command === undefined) return
    const result = yield* shell.run(command, powershellArgs(windowsDesktop), input)
    const version = versionOf(result.stdout)
    return result.exitCode === 0 && version !== undefined
      ? desktopEvidence(platform, version)
      : undefined
  }
  if (platform === "darwin") {
    for (const directory of ["/Applications", posix.join(home, "Applications")]) {
      for (const app of ["ChatGPT.app", "Codex.app"]) {
        const plist = posix.join(directory, app, "Contents", "Info.plist")
        const read = (key: string) =>
          shell.run("/usr/bin/plutil", ["-extract", key, "raw", "-o", "-", plist], input)
        const id = yield* read("CFBundleIdentifier")
        if (id.exitCode !== 0 || id.stdout.trim() !== "com.openai.codex") continue
        const version = yield* read("CFBundleShortVersionString")
        return desktopEvidence(
          platform,
          version.exitCode === 0 ? versionOf(version.stdout) : undefined,
        )
      }
    }
    return
  }
  // The official Linux packages install the `chatgpt` app. A command name or a browser profile
  // alone cannot distinguish those packages from a CLI-only or unofficial installation.
  const app = yield* shell.which("chatgpt", { strict: { cwd, platform } })
  if (Option.isNone(app)) return
  for (const [command, args, installed] of [
    ["/usr/bin/dpkg-query", ["-W", "-f=${db:Status-Status} ${Version}", "chatgpt"], "installed "],
    ["/usr/bin/rpm", ["-q", "--qf", "chatgpt %{VERSION}-%{RELEASE}", "chatgpt"], "chatgpt "],
    ["/usr/bin/pacman", ["-Q", "chatgpt"], "chatgpt "],
  ] as const) {
    const result = yield* shell.run(command, args, input)
    if (result.exitCode === 0 && result.stdout.startsWith(installed))
      return desktopEvidence(platform, versionOf(result.stdout.slice(installed.length)))
  }
})

const nonlocal = (env: Env, platform: Platform): string | undefined => {
  if (
    inCi(env) ||
    inCloudSession(env) ||
    firstNonEmpty(env["CODEX_CAAS_SESSION_ID"], env["SSH_CONNECTION"], env["SSH_TTY"]) !== undefined
  )
    return "The extension needs a local ChatGPT desktop session."
  if (
    platform === "linux" &&
    firstNonEmpty(env["WSL_DISTRO_NAME"], env["WSL_INTEROP"]) !== undefined
  )
    return "Use the native desktop outside WSL to connect your browser."
  return hasDisplay(env, platform) ? undefined : "No local desktop display was detected."
}

const browserPath = (executable: string | undefined, platform: Platform): executable is string =>
  executable !== undefined &&
  !/[\p{Cc}"]/u.test(executable) &&
  (platform === "win32"
    ? windowsDrivePath.test(executable) && executable.toLowerCase().endsWith(".exe")
    : posix.isAbsolute(executable))

const profileName = Schema.String.check(Schema.isPattern(/^(Default|Profile [0-9]{1,6})$/))
const decodeProfileName = Schema.decodeUnknownOption(profileName)
const UnusedMetadata = Schema.Record(Schema.String, Schema.Unknown)
const ProfileIndex = Schema.fromJsonString(
  Schema.StructWithRest(
    Schema.Struct({
      profile: Schema.StructWithRest(
        Schema.Struct({
          info_cache: Schema.Record(Schema.String, Schema.Unknown),
        }),
        [UnusedMetadata],
      ),
    }),
    [UnusedMetadata],
  ),
)

const absoluteProfileRoot = (root: string, platform: Platform) =>
  !/[\p{Cc}"]/u.test(root) &&
  (platform === "win32" ? windowsDrivePath.test(root) : posix.isAbsolute(root))

const existingProfile = Effect.fn("existingCodexBrowserProfile")(function* (
  root: string,
  directory: string,
  platform: Platform,
) {
  if (!absoluteProfileRoot(root, platform) || Option.isNone(decodeProfileName(directory)))
    return false
  const path = platform === "win32" ? win32 : posix
  const fs = yield* fileSystem
  const folder = path.join(root, directory)
  const rootStats = yield* Effect.tryPromise(() => fs.lstat(root)).pipe(Effect.option)
  const profileStats = yield* Effect.tryPromise(() => fs.lstat(folder)).pipe(Effect.option)
  return (
    Option.isSome(rootStats) &&
    rootStats.value.isDirectory() &&
    Option.isSome(profileStats) &&
    profileStats.value.isDirectory()
  )
})

const readProfiles = Effect.fn("readCodexBrowserProfiles")(function* (
  root: string | undefined,
  platform: Platform,
) {
  if (root === undefined || !absoluteProfileRoot(root, platform)) return []
  const path = platform === "win32" ? win32 : posix
  const fs = yield* fileSystem
  const rootStats = yield* Effect.tryPromise(() => fs.lstat(root)).pipe(Effect.option)
  if (Option.isNone(rootStats) || !rootStats.value.isDirectory()) return []
  const text = yield* readMetadata(path.join(root, "Local State"), 2 * 1024 * 1024)
  const decoded = Schema.decodeUnknownOption(ProfileIndex)(text, { onExcessProperty: "error" })
  const paths = Option.isSome(decoded) ? Object.keys(decoded.value.profile.info_cache) : []
  return yield* Effect.filter(
    paths
      .filter((name) => Option.isSome(decodeProfileName(name)))
      .toSorted((left, right) => left.localeCompare(right, "en", { numeric: true }))
      .slice(0, 32),
    (name) => existingProfile(root, name, platform),
  )
})

const storeFor = (id: string): CodexBrowserChoice["store"] =>
  id === "edge" ? CODEX_EDGE_STORE : CODEX_CHROME_STORE
// https://learn.chatgpt.com/docs/chrome-extension
const documentedBrowsers = new Set(["chrome", "edge", "brave", "opera", "vivaldi"])

const openObject = <const Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.StructWithRest(Schema.Struct(fields), [UnusedMetadata])
const decodeExtensionSettings = Schema.decodeUnknownOption(
  Schema.fromJsonString(openObject({ extensions: openObject({ settings: UnusedMetadata }) })),
)
const decodeExtensionRegistration = Schema.decodeUnknownOption(
  openObject({
    path: Schema.String,
    // Chromium's internal and external CRX locations. Unpacked, command-line and browser
    // component registrations are not evidence of a packed extension in this profile.
    location: Schema.Literals([1, 2, 3, 6, 7, 9]),
    disable_reasons: Schema.optional(Schema.Union([Schema.Int, Schema.Array(Schema.Int)])),
    manifest: Schema.optional(openObject({ version: Schema.String })),
  }),
)
const decodeExtensionManifest = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    openObject({ manifest_version: Schema.Literals([2, 3]), version: Schema.String }),
  ),
)
const versionDirectory = /^(\d{1,5}(?:\.\d{1,5}){0,3})_[0-9]{1,6}$/

/** Reads bounded profile metadata without following a final symlink or exposing other settings. */
const readMetadata = Effect.fn("readCodexBrowserMetadata")(
  function* (path: string, maxBytes: number) {
    const fs = yield* fileSystem
    const entry = yield* Effect.tryPromise(() => fs.lstat(path))
    if (!entry.isFile() || entry.size > maxBytes) return
    return yield* Effect.acquireUseRelease(
      Effect.tryPromise(() =>
        fs.open(
          path,
          constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
        ),
      ),
      (handle) =>
        Effect.gen(function* () {
          const opened = yield* Effect.tryPromise(() => handle.stat())
          if (
            !opened.isFile() ||
            opened.dev !== entry.dev ||
            opened.ino !== entry.ino ||
            opened.size > maxBytes
          )
            return
          const bytes = Buffer.alloc(opened.size + 1)
          let read = 0
          while (read < bytes.length) {
            const { bytesRead } = yield* Effect.tryPromise(() =>
              handle.read(bytes, read, bytes.length - read, read),
            )
            if (bytesRead === 0) break
            read += bytesRead
          }
          return read === opened.size ? bytes.toString("utf8", 0, read) : undefined
        }),
      (handle) => Effect.ignore(Effect.tryPromise(() => handle.close())),
    )
  },
  Effect.orElseSucceed(() => undefined),
)

// Chromium stores packed installs as extensions.settings[id] and points to the versioned
// directory under Extensions. These files can establish local installation, not live extension
// state, publisher attestation, or ChatGPT desktop connection/authorization.
const detectLocalExtension = Effect.fn("detectLocalCodexBrowserExtension")(function* (
  profile: NonNullable<CodexBrowserChoice["profile"]>,
  store: CodexBrowserChoice["store"],
  platform: Platform,
) {
  const path = platform === "win32" ? win32 : posix
  const profileFolder = path.join(profile.root, profile.directory)
  const id = store === CODEX_EDGE_STORE ? edgeStoreId : chromeStoreId
  let registration: unknown
  for (const filename of ["Secure Preferences", "Preferences"]) {
    const text = yield* readMetadata(path.join(profileFolder, filename), 8 * 1024 * 1024)
    const settings = Option.getOrUndefined(decodeExtensionSettings(text))?.extensions.settings
    if (settings !== undefined && Object.hasOwn(settings, id)) {
      registration = settings[id]
      break
    }
  }
  const entry = Option.getOrUndefined(decodeExtensionRegistration(registration))
  if (entry === undefined) return
  const segments = (platform === "win32" ? entry.path.replaceAll("\\", "/") : entry.path).split("/")
  const versionFolder = segments[1]
  const version =
    versionFolder === undefined ? undefined : versionDirectory.exec(versionFolder)?.[1]
  if (
    segments.length !== 2 ||
    segments[0] !== id ||
    versionFolder === undefined ||
    version === undefined ||
    (entry.manifest !== undefined && entry.manifest.version !== version)
  )
    return

  const fs = yield* fileSystem
  let folder = profileFolder
  for (const directory of ["Extensions", id, versionFolder]) {
    folder = path.join(folder, directory)
    const stats = yield* Effect.tryPromise(() => fs.lstat(folder)).pipe(Effect.option)
    if (Option.isNone(stats) || !stats.value.isDirectory()) return
  }
  const manifestText = yield* readMetadata(path.join(folder, "manifest.json"), 1024 * 1024)
  const manifest = Option.getOrUndefined(decodeExtensionManifest(manifestText))
  if (manifest?.version !== version) return
  const reasons = entry.disable_reasons
  return { disabled: typeof reasons === "number" ? reasons !== 0 : (reasons?.length ?? 0) > 0 }
})

const steps = [
  "Add the official ChatGPT extension in the selected profile and review the browser's native permission prompt.",
  "In ChatGPT desktop, use Settings > Computer Use, expand More browsers if needed, and follow any plugin prompt.",
  "Confirm Manage in Computer Use and @-mention that browser and profile in a new Work or Codex chat.",
] as const

/** Finds candidates without launching an app, opening a page, or checking the user's account. */
export const detectCodexBrowserHandoff = Effect.fn("detectCodexBrowserHandoff")(function* (
  env: Env,
  browsers: ReadonlyArray<Discovered>,
  options: CodexBrowserHandoffOptions,
): Effect.fn.Return<CodexBrowserHandoff, never, Shell> {
  const platform = Option.getOrUndefined(decodePlatform(options.platform ?? process.platform))
  if (platform === undefined)
    return {
      status: "unavailable",
      reason: "The local desktop app was not verified on this platform.",
    }
  const reason = nonlocal(env, platform)
  if (reason !== undefined) return { status: "unavailable", reason }
  const desktop = yield* detectDesktop(env, platform, options.cwd)
  if (desktop === undefined)
    return {
      status: "unavailable",
      reason: "No supported local ChatGPT desktop installation was detected.",
    }
  const choices: Array<CodexBrowserChoice> = []
  const seen = new Set<string>()
  for (const browser of browsers) {
    if (
      !isChromiumBrowser(browser) ||
      !browserPath(browser.executable, platform) ||
      seen.has(browser.id)
    )
      continue
    seen.add(browser.id)
    const target = {
      executable: browser.executable,
      store: storeFor(browser.id),
      ...(documentedBrowsers.has(browser.id) ? {} : { storeOnly: true as const }),
    }
    // Chromium can be configured to use a different data root. Do not force our detected root
    // or guess which profile a custom installation is using.
    const root =
      platform === "linux" &&
      firstNonEmpty(env["CHROME_USER_DATA_DIR"], env["CHROME_CONFIG_HOME"]) !== undefined
        ? undefined
        : browser.profileDirectory
    const profiles = yield* readProfiles(root, platform)
    if (root === undefined || profiles.length === 0) {
      choices.push({ ...target, id: browser.id, name: browser.name })
      continue
    }
    for (const directory of profiles)
      choices.push({
        ...target,
        id: profiles.length === 1 ? browser.id : `${browser.id}:${directory}`,
        name: `${browser.name} (${directory})`,
        profile: { root, directory },
      })
  }
  if (choices.length === 0)
    return {
      status: "unavailable",
      desktop,
      reason: "No installed Chromium browser with a local executable was detected.",
    }
  return {
    status: "candidate",
    desktop,
    browsers: choices,
    detail:
      "Setup can open the extension store, not install or confirm a connection. Check browser availability in ChatGPT desktop. Support depends on rollout and your workspace settings.",
    steps,
  }
})

const openExistingBrowser: CodexBrowserOpen = (command, args, options) =>
  Effect.gen(function* () {
    const fs = yield* fileSystem
    // A discovered executable can have been removed or replaced since review. Follow normal
    // browser executable symlinks, but never invoke a directory or another URL handler.
    const stats = yield* Effect.tryPromise(() => fs.stat(command)).pipe(Effect.option)
    if (Option.isNone(stats) || !stats.value.isFile())
      return yield* new SetupFailure({ message: "the selected browser executable was not found" })
    yield* liveBrowseDesktop.open(command, args, options)
  })

/** Detects an existing local install or opens the official store in the reviewed browser. */
export const openCodexBrowserHandoff = Effect.fn("openCodexBrowserHandoff")(function* (
  env: Env,
  offer: CodexBrowserHandoff,
  selected: string | undefined,
  options: CodexBrowserHandoffOptions,
): Effect.fn.Return<Report> {
  if (selected === undefined) return { ok: true, lines: [] }
  const platform = options.platform ?? process.platform
  if (
    offer.status !== "candidate" ||
    offer.desktop.platform !== platform ||
    nonlocal(env, platform) !== undefined
  )
    return {
      ok: false,
      lines: ["! ChatGPT browser extension: the local desktop handoff is unavailable"],
    }
  const target = offer.browsers.find((browser) => browser.id === selected)
  if (target === undefined || !browserPath(target.executable, platform))
    return { ok: false, lines: ["! ChatGPT browser extension: choose a detected browser"] }
  const { profile } = target
  const support = target.storeOnly
    ? [
        hint(
          "ChatGPT browser extension: this browser is not in OpenAI's documented list. The store can open, but desktop support is unverified.",
        ),
      ]
    : []
  const store = target.store === CODEX_EDGE_STORE ? CODEX_EDGE_STORE : CODEX_CHROME_STORE
  const manual = `Open the official store in ${target.name} manually: ${store}`
  if (profile !== undefined && !(yield* existingProfile(profile.root, profile.directory, platform)))
    return {
      ok: false,
      lines: [
        `! ChatGPT browser extension: ${target.name} profile is no longer available. ${manual}`,
      ],
    }
  const installed =
    profile === undefined ? undefined : yield* detectLocalExtension(profile, store, platform)
  if (installed !== undefined)
    return {
      ok: true,
      lines: [
        present(
          `ChatGPT browser extension: installation detected in ${target.name}.${installed.disabled ? " The profile reports it disabled." : ""}`,
        ),
        hint(
          `ChatGPT browser extension: pending connection in ${target.name}. ${installed.disabled ? "Review the extension in that browser profile's extension manager. " : ""}Confirm Manage in ChatGPT desktop Settings > Computer Use, then @-mention that browser and profile in a new Work or Codex chat.`,
        ),
        ...support,
      ],
    }
  const result = yield* (options.open ?? openExistingBrowser)(
    target.executable,
    [...(profile === undefined ? [] : [`--profile-directory=${profile.directory}`]), store],
    { cwd: homeDirectory(env), env },
  ).pipe(Effect.option)
  return Option.isSome(result)
    ? {
        ok: true,
        lines: [
          hint(
            `ChatGPT browser extension: pending in ${target.name}. Requested the official store in the selected browser. ${profile === undefined ? "Verify or switch to the intended browser profile first. " : "Verify the shown profile. "}Choose Add and review the browser's permission prompt, then confirm Manage in ChatGPT desktop Settings > Computer Use. Installation and connection are not verified.`,
          ),
          ...support,
        ],
      }
    : {
        ok: false,
        lines: [
          `! ChatGPT browser extension: could not open the store in ${target.name}. ${manual}`,
        ],
      }
})
