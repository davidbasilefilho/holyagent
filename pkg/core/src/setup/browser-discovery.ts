import { constants } from "node:fs"
import { posix } from "node:path"

import { Effect, Schema } from "effect"

import { fileSystem } from "../ports/filesystem.ts"
import { browserDirectories } from "./browse.ts"
import { type Env, homeDirectory } from "./environment.ts"
import { Shell } from "./shell.ts"

/** Local evidence for a browser, separate from extension installation and live pairing. */
export interface DetectedBrowser {
  readonly id: string
  readonly name: string
  readonly family: "chromium" | "gecko" | "unknown"
  readonly browseCompatibility: "supported" | "unverified" | "unsupported"
  readonly source: "registry" | "desktop-entry" | "known-path" | "path" | "profile" | "manual"
  /** The exact desktop entry id when an XDG registration supplied the candidate. */
  readonly desktopEntry?: string
  /** An existing executable-shaped file; a profile alone never supplies this field. */
  readonly executable?: string
  /** The standard user-data root for this browser when known, not necessarily a configured profile. */
  readonly profileDirectory?: string
}

/** Shared eligibility for Chromium extension entry points, not proof of pairing or support. */
export const isChromiumBrowser = (browser: Pick<DetectedBrowser, "family">): boolean =>
  browser.family === "chromium"

interface Browser {
  readonly id: string
  readonly name: string
  readonly family?: "gecko"
  readonly app?: string
  readonly macExe?: string
  readonly commands?: readonly string[]
}

const BROWSERS: readonly Browser[] = [
  {
    id: "chrome",
    name: "Google Chrome",
    app: "Google Chrome",
    commands: ["google-chrome", "google-chrome-stable"],
  },
  {
    id: "chrome-beta",
    name: "Google Chrome Beta",
    app: "Google Chrome Beta",
    commands: ["google-chrome-beta"],
  },
  {
    id: "chrome-canary",
    name: "Google Chrome Canary",
    app: "Google Chrome Canary",
  },
  { id: "chrome-unstable", name: "Google Chrome Unstable", commands: ["google-chrome-unstable"] },
  {
    id: "chromium",
    name: "Chromium",
    app: "Chromium",
    commands: ["chromium", "chromium-browser"],
  },
  {
    id: "edge",
    name: "Microsoft Edge",
    app: "Microsoft Edge",
    commands: ["microsoft-edge", "microsoft-edge-stable"],
  },
  {
    id: "brave",
    name: "Brave",
    app: "Brave Browser",
    commands: ["brave", "brave-browser"],
  },
  {
    id: "opera",
    name: "Opera",
    app: "Opera",
    commands: ["opera"],
  },
  {
    id: "vivaldi",
    name: "Vivaldi",
    app: "Vivaldi",
    commands: ["vivaldi", "vivaldi-stable"],
  },
  {
    id: "helium",
    name: "Helium",
    app: "Helium",
    commands: ["helium", "helium-browser"],
  },
  { id: "arc", name: "Arc", app: "Arc" },
  {
    id: "firefox",
    name: "Firefox",
    family: "gecko",
    app: "Firefox",
    macExe: "firefox",
    commands: ["firefox", "firefox-esr"],
  },
  {
    id: "librewolf",
    name: "LibreWolf",
    family: "gecko",
    commands: ["librewolf"],
  },
  {
    id: "waterfox",
    name: "Waterfox",
    family: "gecko",
    commands: ["waterfox"],
  },
]

const localPath = (value: string): string | undefined => {
  if (Array.from(value).some((char) => (char.codePointAt(0) ?? 0) < 0x20)) return undefined
  return value.startsWith("/") ? posix.normalize(value) : undefined
}

const checkFile = (path: string, executable: boolean) =>
  Effect.gen(function* () {
    const fs = yield* fileSystem
    const metadata = yield* Effect.tryPromise(() => fs.stat(path))
    if (!metadata.isFile() || (executable && metadata.size === 0)) return false
    if (executable) yield* Effect.try(() => fs.accessSync(path, constants.X_OK))
    return true
  }).pipe(Effect.orElseSucceed(() => false))

const oneFile = (paths: readonly string[]) =>
  Effect.findFirst([...new Set(paths)], (path) => checkFile(path, true))

const profileRoot = (browser: Browser, env: Env, platform: string) => {
  const home = env["HOME"] ?? homeDirectory(env)
  if (browser.id === "firefox")
    return localPath(
      posix.join(
        home,
        platform === "darwin" ? "Library/Application Support/Firefox" : ".mozilla/firefox",
      ),
    )
  const directory = browserDirectories(env, platform).find(
    ({ name }) => name === browser.name,
  )?.directory
  return directory === undefined ? undefined : localPath(directory)
}

const compatibility = (
  browser: Browser,
  profileDirectory: string | undefined,
): DetectedBrowser["browseCompatibility"] =>
  browser.family === "gecko"
    ? "unsupported"
    : profileDirectory === undefined
      ? "unverified"
      : "supported"

const evidence = (
  browser: Browser,
  source: DetectedBrowser["source"],
  profileDirectory: string | undefined,
  executable?: string,
): DetectedBrowser => ({
  id: browser.id,
  name: browser.name,
  family: browser.family ?? "chromium",
  source,
  browseCompatibility: compatibility(browser, profileDirectory),
  ...(profileDirectory === undefined ? {} : { profileDirectory }),
  ...(executable === undefined ? {} : { executable }),
})

const knownPaths = (browser: Browser, env: Env, platform: string): readonly string[] => {
  const home = homeDirectory(env)
  if (platform === "darwin" && browser.app !== undefined) {
    const app = browser.app
    return ["/Applications", posix.join(home, "Applications")]
      .filter(posix.isAbsolute)
      .map((root) => posix.join(root, `${app}.app`, "Contents/MacOS", browser.macExe ?? app))
  }
  if (platform === "linux")
    return ["/usr/bin", "/usr/local/bin"].flatMap((root) =>
      (browser.commands ?? []).map((command) => posix.join(root, command)),
    )
  return []
}

const pathsOnPath = (browser: Browser, env: Env) =>
  (env["PATH"] ?? "").split(posix.delimiter).flatMap((entry) => {
    const root = localPath(entry)
    return root === undefined ? [] : (browser.commands ?? []).map((exe) => posix.join(root, exe))
  })

const localNames = (directory: string) =>
  Effect.gen(function* () {
    const fs = yield* fileSystem
    return yield* Effect.try(() => fs.readdirSync(directory)).pipe(Effect.orElseSucceed(() => []))
  })

const identityKey = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(/[^a-z\d]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)

const registeredBrowser = Effect.fn("registeredBrowser")(function* (
  key: string,
  name: string,
  executable: string,
): Effect.fn.Return<DetectedBrowser> {
  const folder = posix.dirname(executable)
  const isFile = (file: string) => checkFile(file, false)
  const isLibrary = (base: string) => isFile(posix.join(folder, base))
  const gecko = yield* isLibrary("libxul.so")
  const chromium = gecko
    ? false
    : (yield* isLibrary("resources.pak")) &&
      ((yield* isLibrary("chrome_100_percent.pak")) || (yield* isLibrary("chrome-sandbox")))
  return {
    id: `desktop-${identityKey(key)}`,
    name,
    executable,
    source: "desktop-entry",
    family: gecko ? "gecko" : chromium ? "chromium" : "unknown",
    browseCompatibility: gecko ? "unsupported" : "unverified",
  }
})

const linuxDesktopRoots = (env: Env) => {
  const userData =
    localPath(env.XDG_DATA_HOME ?? "") ?? posix.join(homeDirectory(env), ".local/share")
  const systemData = (env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(":")
  return [...new Set([userData, ...systemData])].flatMap((root) => {
    const local = localPath(root)
    return local === undefined ? [] : [posix.join(local, "applications")]
  })
}

const desktopEntry = (value: string) => /^[\w.-]{1,120}\.desktop$/.test(value)

const linuxDesktopRegistration = Effect.fn("linuxDesktopRegistration")(function* (
  env: Env,
  file: string,
) {
  const fs = yield* fileSystem
  const shell = yield* Shell
  const metadata = yield* Effect.tryPromise(() => fs.stat(file)).pipe(Effect.option)
  // An invalid file can still shadow the same desktop ID in a lower-priority data root.
  if (metadata._tag === "None") return { present: false }
  if (!metadata.value.isFile() || metadata.value.size > 64 * 1024) return { present: true }
  const source = yield* Effect.tryPromise(() => fs.readFile(file, "utf8")).pipe(
    Effect.orElseSucceed(() => ""),
  )
  const group = source.split(/^\[Desktop Entry\]\s*$/m)[1]?.split(/^\[/m)[0] ?? ""
  const values = (field: "Categories" | "MimeType") =>
    group
      .split(/\r?\n/)
      .find((line) => line.startsWith(`${field}=`))
      ?.slice(field.length + 1)
      .split(";") ?? []
  if (
    !/^Type=Application\s*$/m.test(group) ||
    /^Hidden=true\s*$/im.test(group) ||
    (!values("Categories").includes("WebBrowser") &&
      !values("MimeType").some(
        (mimeType) => mimeType === "x-scheme-handler/http" || mimeType === "x-scheme-handler/https",
      ))
  )
    return { present: true }
  const name = /^Name=([^\p{Cc}]{1,100})$/mu.exec(group)?.[1]?.trim()
  const match = /^Exec=(?:"([^"\r\n]+)"|([^\s"=]+))/m.exec(group)
  const binary = match?.[1] ?? match?.[2]
  if (!name || binary === undefined) return { present: true }
  const path = localPath(binary)
  const located =
    path === undefined && /^[\w.-]+$/.test(binary)
      ? yield* shell.which(binary, { strict: { cwd: homeDirectory(env) } })
      : undefined
  const executable = path ?? (located?._tag === "Some" ? located.value : undefined)
  if (
    executable === undefined ||
    ["env", "flatpak", "snap", "sh", "bash", "zsh"].includes(posix.basename(executable)) ||
    !(yield* checkFile(executable, true))
  )
    return { present: true }
  return { present: true, executable, name }
})

const linuxRegistrations = Effect.fn("linuxRegistrations")(function* (env: Env) {
  const seen = new Set<string>()
  const extra: DetectedBrowser[] = []
  for (const root of linuxDesktopRoots(env)) {
    for (const entry of (yield* localNames(root)).filter(desktopEntry).slice(0, 500)) {
      if (seen.has(entry)) continue
      seen.add(entry)
      const { executable, name } = yield* linuxDesktopRegistration(env, posix.join(root, entry))
      if (executable === undefined || name === undefined) continue
      extra.push({
        ...(yield* registeredBrowser(entry.slice(0, -8), name, executable)),
        desktopEntry: entry,
      })
    }
  }
  return extra
})

const macRegistrations = Effect.fn("macRegistrations")(function* (env: Env) {
  const home = homeDirectory(env)
  const extra: DetectedBrowser[] = []
  for (const root of ["/Applications", posix.join(home, "Applications")].filter(posix.isAbsolute)) {
    const bundles = (yield* localNames(root))
      .filter((name) => /^[^/\p{Cc}]{1,120}\.app$/u.test(name))
      .slice(0, 160)
    for (const bundle of bundles) {
      const name = bundle.slice(0, -4)
      if (identityKey(name) === "" || BROWSERS.some(({ app }) => app === name)) continue
      const contents = posix.join(root, bundle, "Contents")
      const resources = posix.join(contents, "Resources")
      const macos = posix.join(contents, "MacOS")
      const executables = (yield* localNames(macos)).filter((entry) =>
        /^[^/\p{Cc}]{1,120}$/u.test(entry),
      )
      const executable = posix.join(
        macos,
        executables.find((entry) => entry.toLowerCase() === name.toLowerCase()) ?? name,
      )
      if (!(yield* checkFile(executable, true))) continue
      const gecko =
        (yield* checkFile(posix.join(macos, "XUL"), false)) &&
        (yield* checkFile(posix.join(resources, "browser", "omni.ja"), false))
      const frameworks = posix.join(contents, "Frameworks")
      const engine = gecko
        ? undefined
        : yield* Effect.findFirst(
            (yield* localNames(frameworks)).filter(
              (entry) =>
                /^[^/\p{Cc}]{1,120} Framework\.framework$/u.test(entry) &&
                entry !== "Electron Framework.framework",
            ),
            (entry) =>
              checkFile(
                posix.join(frameworks, entry, "Versions/Current/Helpers/chrome_crashpad_handler"),
                false,
              ),
          )
      if (gecko || engine?._tag === "Some")
        extra.push({
          id: `app-${identityKey(name)}`,
          name,
          executable,
          source: "known-path",
          family: gecko ? "gecko" : "chromium",
          browseCompatibility: gecko ? "unsupported" : "unverified",
        })
    }
  }
  return extra
})

/**
 * Detect common and registered local browsers without launching them or crawling profile trees. A
 * desktop entry alone establishes no integration compatibility.
 */
export const discoverBrowsers = Effect.fn("discoverBrowsers")(function* (
  env: Env,
  platform: string = process.platform,
): Effect.fn.Return<ReadonlyArray<DetectedBrowser>, never, Shell> {
  if (platform !== "linux" && platform !== "darwin") return []
  const browsers = yield* Effect.forEach(
    BROWSERS,
    (browser) =>
      Effect.gen(function* () {
        const profileDirectory = profileRoot(browser, env, platform)
        const known = yield* oneFile(knownPaths(browser, env, platform))
        if (known._tag === "Some")
          return evidence(browser, "known-path", profileDirectory, known.value)
        const resolved = yield* oneFile(pathsOnPath(browser, env))
        if (resolved._tag === "Some")
          return evidence(browser, "path", profileDirectory, resolved.value)
        if (profileDirectory === undefined) return undefined
        const markers =
          browser.family === "gecko" ? ["profiles.ini"] : ["Local State", "Default/Preferences"]
        for (const marker of markers)
          if (yield* checkFile(posix.join(profileDirectory, marker), false))
            return evidence(browser, "profile", profileDirectory)
        return undefined
      }),
    { concurrency: 4 },
  )
  const extra = platform === "linux" ? yield* linuxRegistrations(env) : yield* macRegistrations(env)
  const found = browsers.filter((browser) => browser !== undefined)
  for (const browser of extra) {
    if (!found.some((entry) => entry.id === browser.id || entry.executable === browser.executable))
      found.push(browser)
  }
  return found
})

const WEB_SCHEMES = ["http", "https"] as const

// Query Launch Services without opening a URL. NSWorkspace resolves the actual bundle location
// even when multiple copies of the same bundle ID are installed.
const MAC_DEFAULT = `
ObjC.import("AppKit");
ObjC.import("Foundation");
function handler(scheme) {
  var url = $.NSURL.URLWithString(scheme + "://example.invalid/");
  var app = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL(url);
  if (!app || app.isNil()) return null;
  var bundle = $.NSBundle.bundleWithURL(app);
  if (!bundle || bundle.isNil()) return null;
  return { path: ObjC.unwrap(app.path), id: ObjC.unwrap(bundle.bundleIdentifier) };
}
JSON.stringify({ http: handler("http"), https: handler("https") });
`
const MacHandler = Schema.Struct({ path: Schema.String, id: Schema.String })
const MacDefault = Schema.fromJsonString(Schema.Struct({ http: MacHandler, https: MacHandler }))

const canonicalPath = (path: string) =>
  fileSystem.pipe(
    Effect.flatMap((fs) => Effect.tryPromise(() => fs.realpath(path))),
    Effect.orElseSucceed(() => undefined),
  )

const matchingBrowser = Effect.fn("matchingBrowser")(function* (
  target: string,
  candidates: ReadonlyArray<DetectedBrowser>,
  identity: (candidate: DetectedBrowser) => string | undefined,
  normalize: (path: string) => string | undefined,
) {
  const key = normalize(target)
  if (key === undefined) return undefined
  const exact = candidates.filter((candidate) => {
    const path = identity(candidate)
    return path !== undefined && normalize(path) === key
  })
  if (exact.length > 0) return exact.length === 1 ? exact[0]?.id : undefined
  const real = yield* canonicalPath(target)
  const realKey = real === undefined ? undefined : normalize(real)
  if (realKey === undefined) return undefined
  const matches = yield* Effect.filter(candidates, (candidate) =>
    Effect.gen(function* () {
      const path = identity(candidate)
      if (path === undefined || normalize(path) === undefined) return false
      const resolved = yield* canonicalPath(path)
      return resolved !== undefined && normalize(resolved) === realKey
    }),
  )
  return matches.length === 1 ? matches[0]?.id : undefined
})

const posixIdentity = (path: string) => localPath(path)

const macBundle = ({ executable }: DetectedBrowser) => {
  if (executable === undefined || posix.basename(posix.dirname(executable)) !== "MacOS")
    return undefined
  const contents = posix.dirname(posix.dirname(executable))
  const app = posix.dirname(contents)
  return posix.basename(contents) === "Contents" && app.endsWith(".app") ? app : undefined
}

const linuxDefaultExecutables = Effect.fn("linuxDefaultExecutables")(function* (
  env: Env,
  cwd: string,
) {
  // XDG tools are desktop-session queries. In WSLg, resolve Linux handlers only; a headless
  // Linux/WSL process cannot claim a default from a different desktop session.
  if (!env.DISPLAY && !env.WAYLAND_DISPLAY) return undefined
  const shell = yield* Shell
  const strict = { cwd, excludeCheckout: true }
  const settings = yield* shell.which("xdg-settings", { strict })
  const mime = yield* shell.which("xdg-mime", { strict })
  const home = homeDirectory(env)
  const session = [
    "DISPLAY",
    "WAYLAND_DISPLAY",
    "XAUTHORITY",
    "DBUS_SESSION_BUS_ADDRESS",
    "DESKTOP_SESSION",
    "XDG_CURRENT_DESKTOP",
    "XDG_SESSION_DESKTOP",
    "XDG_SESSION_TYPE",
    "XDG_RUNTIME_DIR",
    "XDG_CONFIG_HOME",
    "XDG_CONFIG_DIRS",
    "XDG_DATA_HOME",
    "XDG_DATA_DIRS",
    "KDE_FULL_SESSION",
    "KDE_SESSION_VERSION",
    "GNOME_DESKTOP_SESSION_ID",
  ].flatMap((key) => (env[key] === undefined ? [] : [`${key}=${env[key]}`]))
  // The XDG helpers may run other programs. Bound their environment as well as locating the
  // top-level tool outside the checkout. No shell startup file or repository PATH reaches them.
  const query = (tool: string, args: ReadonlyArray<string>) =>
    shell
      .run(
        "/usr/bin/env",
        [
          "-i",
          "PATH=/usr/bin:/bin:/usr/local/bin:/run/current-system/sw/bin",
          `HOME=${home}`,
          ...session,
          tool,
          ...args,
        ],
        { cwd: home, stdin: "closed" },
      )
      .pipe(
        Effect.timeoutOption(4_000),
        Effect.map((value) => (value._tag === "Some" ? value.value : undefined)),
      )
  const result = yield* Effect.forEach(
    WEB_SCHEMES,
    (scheme) =>
      Effect.gen(function* () {
        const specific =
          settings._tag === "Some"
            ? yield* query(settings.value, ["get", "default-url-scheme-handler", scheme])
            : undefined
        const result =
          specific?.exitCode === 0 || mime._tag === "None"
            ? specific
            : yield* query(mime.value, ["query", "default", `x-scheme-handler/${scheme}`])
        const desktop = result?.exitCode === 0 ? result.stdout.trim() : ""
        if (!desktopEntry(desktop)) return undefined
        for (const root of linuxDesktopRoots(env)) {
          const registration = yield* linuxDesktopRegistration(env, posix.join(root, desktop))
          if (registration.present) return registration.executable
        }
        return undefined
      }),
    { concurrency: 2 },
  )
  const [http, https] = result
  return http === undefined || https === undefined ? undefined : { http, https }
})

/** Match agreeing OS web handlers to one installed Chromium. Never launch or change a handler. */
export const systemDefaultBrowser = Effect.fn("systemDefaultBrowser")(function* (
  env: Env,
  cwd: string,
  detected: ReadonlyArray<DetectedBrowser>,
  platform: string = process.platform,
): Effect.fn.Return<string | undefined, never, Shell> {
  const candidates = detected.filter(
    (browser) => browser.executable !== undefined && isChromiumBrowser(browser),
  )
  if (candidates.length === 0) return undefined
  if (platform === "darwin") {
    if (!(yield* checkFile("/usr/bin/osascript", true))) return undefined
    const shell = yield* Shell
    const query = yield* shell
      .run("/usr/bin/osascript", ["-l", "JavaScript", "-e", MAC_DEFAULT], {
        cwd,
        stdin: "closed",
      })
      .pipe(Effect.timeoutOption(4_000))
    if (query._tag === "None") return undefined
    const result = query.value
    if (result.exitCode !== 0 || result.stdout.length > 16_384) return undefined
    const handlers = yield* Schema.decodeUnknownEffect(MacDefault)(result.stdout, {
      onExcessProperty: "error",
    }).pipe(Effect.option)
    if (handlers._tag === "None") return undefined
    const { http, https } = handlers.value
    if (
      http.id !== https.id ||
      !/^[\w.-]{1,256}$/.test(http.id) ||
      !http.path.endsWith(".app") ||
      !https.path.endsWith(".app")
    )
      return undefined
    const left = yield* matchingBrowser(http.path, candidates, macBundle, posixIdentity)
    const right = yield* matchingBrowser(https.path, candidates, macBundle, posixIdentity)
    return left === right ? left : undefined
  }
  const handlers = platform === "linux" ? yield* linuxDefaultExecutables(env, cwd) : undefined
  if (handlers === undefined) return undefined
  const executable = (candidate: DetectedBrowser) => candidate.executable
  const left = yield* matchingBrowser(handlers.http, candidates, executable, posixIdentity)
  const right = yield* matchingBrowser(handlers.https, candidates, executable, posixIdentity)
  return left === right ? left : undefined
})

/**
 * Check one manually selected local file without launching it. A generic filename never proves the
 * browser brand.
 */
export const checkBrowserExecutable = Effect.fn("checkBrowserExecutable")(function* (
  env: Env,
  absolutePath: string,
  platform: string = process.platform,
): Effect.fn.Return<DetectedBrowser | undefined> {
  const clean = localPath(absolutePath)
  if (clean === undefined || !(yield* checkFile(clean, true))) return undefined
  const browser = BROWSERS.find((candidate) =>
    [...knownPaths(candidate, env, platform), ...pathsOnPath(candidate, env)].some(
      (path) => path === clean,
    ),
  )
  return browser === undefined
    ? ({
        id: "manual",
        name: "Manually selected browser",
        family: "unknown",
        executable: clean,
        source: "manual",
        browseCompatibility: "unverified",
      } satisfies DetectedBrowser)
    : evidence(browser, "manual", profileRoot(browser, env, platform), clean)
})
