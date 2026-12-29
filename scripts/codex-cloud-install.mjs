// Paste this entire file into a quoted node --input-type=module heredoc in the Install script.
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { constants } from "node:fs"
import {
  accessSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import {
  basename,
  delimiter,
  dirname,
  isAbsolute,
  join,
  normalize,
  relative,
  resolve,
  sep,
} from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const registry = "https://registry.npmjs.org/"
const defaultPrefix = "/workspace/.holyagent-cloud/global/releases"
const exactVersion =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([\da-z-]+(?:\.[\da-z-]+)*))?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i
const receiptName = "install-receipt.json"
const snapshotMarker = "holyagent-codex-cloud-install/v2"
const evidenceProtocol = "holyagent-codex-cloud-evidence/v1"

const evidence = (phase, state, fields = {}) =>
  console.log(
    `HolyAgent evidence ${JSON.stringify({ protocol: evidenceProtocol, phase, state, ...fields })}`,
  )

const fail = (detail) => {
  throw new Error(detail)
}
const status = (path) => {
  try {
    return lstatSync(path)
  } catch (error) {
    if (error.code === "ENOENT") return undefined
    throw error
  }
}
const inside = (root, path) => {
  const suffix = relative(root, path)
  return suffix !== "" && !isAbsolute(suffix) && suffix !== ".." && !suffix.startsWith(`..${sep}`)
}
const plainDirectory = (path) => status(path)?.isDirectory() && realpathSync(path) === path
const boundedJson = (path, limit) => {
  const info = status(path)
  if (!info?.isFile() || info.size > limit) return undefined
  return JSON.parse(readFileSync(path, "utf8"))
}

// Match native setup's canonical directory identity without creating a profile or listing files.
// Resolve existing ancestors even on a fresh profile, so /alias/new and /real/new compare alike.
function canonicalProfile(path) {
  if (typeof path !== "string" || !isAbsolute(path) || /[\p{Cc}\p{Cf}]/u.test(path))
    fail("A profile identifier requires an absolute, single-line directory path.")
  const destination = resolve(path)
  const entry = status(destination)
  if (destination === dirname(destination) || (entry !== undefined && !entry.isDirectory()))
    fail("A profile identifier requires a non-root profile directory, not a file or symlink.")
  let ancestor = destination
  const suffix = []
  while (status(ancestor) === undefined) {
    suffix.unshift(basename(ancestor))
    ancestor = dirname(ancestor)
  }
  const canonical = join(realpathSync(ancestor), ...suffix)
  if (checkoutRoots(canonical).length > 0)
    fail("Use the managed startup profile outside repository checkouts.")
  return canonical
}

/** Identify a supplied canonical profile path for comparison without exposing the path. */
export const cloudProfileId = (path) =>
  createHash("sha256")
    .update("holyagent-codex-profile/v1\0")
    .update(canonicalProfile(path))
    .digest("hex")

const versionMatches = (selection, version) => {
  const exact =
    typeof version === "string" && version.length <= 120 ? exactVersion.exec(version) : null
  if (exact === null) return false
  const prerelease = exact[1]?.split(".")
  if (prerelease?.some((part) => /^0\d+$/.test(part))) return false
  return selection === "latest"
    ? prerelease === undefined
    : selection === "next" || selection === "dev"
      ? prerelease?.[0] === selection
      : selection === version
}

function retentionRoot(input) {
  if (
    !isAbsolute(input) ||
    /[\p{Cc}\p{Cf}]/u.test(input) ||
    input.split(sep).some((part) => part === "." || part === "..")
  )
    fail("HOLYAGENT_CLOUD_PREFIX must be an absolute local directory without dot segments.")
  const root = normalize(input).replace(/\/$/, "")
  if (root === "" || root === "/workspace")
    fail("Choose a dedicated release directory, not the filesystem or workspace root.")
  let current = sep
  for (const component of root.slice(1).split(sep)) {
    current = join(current, component)
    if (status(current) === undefined) {
      try {
        mkdirSync(current, { mode: 0o755 })
      } catch (error) {
        if (error.code !== "EEXIST") throw error
      }
    }
    if (!plainDirectory(current))
      fail("The release path contains a symlink or is not a plain directory.")
  }
  return root
}

const checkoutRoots = (directory) => {
  const roots = []
  for (let current = normalize(directory); ; current = dirname(current)) {
    const marker = join(current, ".git")
    const type = status(marker)
    if (
      (type?.isFile() && type.size > 0) ||
      type?.isSymbolicLink() ||
      (type?.isDirectory() && status(join(marker, "HEAD")) !== undefined)
    )
      roots.push(current)
    if (dirname(current) === current) return roots
  }
}

const onPath = (path, command, checkouts) => {
  const unsuitable = (candidate) =>
    /(?:^|\/)(?:node_modules\/\.bin(?:\/|$)|\.?bunx-[^/]+(?:\/|$)|_npx(?:\/|$))/i.test(candidate) ||
    checkouts.some((root) => root === candidate || inside(root, candidate)) ||
    checkoutRoots(dirname(candidate)).length > 0
  for (const directory of path.split(delimiter)) {
    if (!isAbsolute(directory)) continue
    try {
      const lexical = join(directory, command)
      const candidate = realpathSync(lexical)
      if (unsuitable(lexical) || unsuitable(candidate)) continue
      if (/[\p{Cc}\p{Cf}]/u.test(candidate)) continue
      if (!status(candidate)?.isFile()) continue
      accessSync(candidate, constants.X_OK)
      return candidate
    } catch {
      // A missing or non-executable candidate does not shadow an installed prerequisite.
    }
  }
  return undefined
}

function publicTransport(env) {
  const route = (value) => {
    // Only existing anonymous infrastructure routes, never credentials or custom config files.
    if (
      typeof value !== "string" ||
      value.length > 200 ||
      !/^https?:\/\/(?:[a-z\d.-]+|\[[a-f\d:.]+\])(?::[1-9]\d{0,4})?\/?$/i.test(value)
    )
      return undefined
    try {
      return new URL(value).origin
    } catch {
      return undefined
    }
  }
  const http = route(env.http_proxy) ?? route(env.HTTP_PROXY)
  const https = route(env.https_proxy) ?? route(env.HTTPS_PROXY)
  if (http === undefined && https === undefined) return {}
  const bypass = env.no_proxy ?? env.NO_PROXY
  return {
    ...(http === undefined ? {} : { HTTP_PROXY: http }),
    ...(https === undefined ? {} : { HTTPS_PROXY: https }),
    ...(typeof bypass === "string" &&
    bypass.length <= 2048 &&
    /^[a-z\d.,_:[\]*\-/ ]*$/i.test(bypass)
      ? { NO_PROXY: bypass }
      : {}),
    NODE_USE_ENV_PROXY: "1",
    // Keep TLS verification on. Use the host trust store, never a caller-supplied CA file.
    NODE_USE_SYSTEM_CA: "1",
  }
}

class InstallCommandFailure extends Error {
  constructor(message, kind, exit) {
    super(message)
    this.kind = kind
    this.exit = exit
  }
}

const command = (
  program,
  args,
  env,
  cwd,
  timeout,
  label,
  recovery = "Check prerequisites and public npm registry access, then rerun the same selection.",
) => {
  const result = spawnSync(program, args, {
    env,
    cwd,
    timeout,
    maxBuffer: 512 * 1024,
    killSignal: "SIGKILL",
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  })
  // No raw npm output, environment or process error is disclosed, especially on failure.
  if (result.error?.code === "ETIMEDOUT")
    throw new InstallCommandFailure(`${label} timed out. ${recovery}`, "timeout", result.status)
  if (result.error || result.status !== 0) {
    const stderr = result.stderr ?? ""
    // These classifications describe CLI text, not a captured HTTP response. A CONNECT failure
    // must not be attributed to the public application endpoint.
    const reported = label.startsWith("ctx7 anonymous")
      ? /\bCONNECT tunnel failed\b|\bproxy tunnel\b/i.test(stderr)
        ? "proxy-tunnel-reported"
        : /\b429\b|rate limit/i.test(stderr)
          ? "rate-limit-reported"
          : /\b40[13]\b|unauthori[sz]ed|authentication required/i.test(stderr)
            ? "refusal-reported"
            : undefined
      : undefined
    throw new InstallCommandFailure(
      `${label} failed${result.status === null ? "" : ` (exit ${result.status})`}. ${recovery}`,
      reported ?? (result.error ? "process-error" : "command-failed"),
      result.status,
    )
  }
  return result.stdout.trim()
}

const launcherNames = ["holyagent", "holyagent-cli"]
const binDirectory = (prefix) => join(prefix, "bin")
const launchers = (prefix) =>
  Object.fromEntries(launcherNames.map((name) => [name, join(binDirectory(prefix), name)]))

function localPackage(prefix, manager, name, version) {
  const parents = manager === "bun" ? ["install", "global"] : ["lib"]
  const modules = join(prefix, ...parents, "node_modules")
  const pkg = join(modules, name)
  const ancestors = parents.map((_, index) => join(prefix, ...parents.slice(0, index + 1)))
  if (![prefix, ...ancestors, modules, pkg, binDirectory(prefix)].every(plainDirectory))
    fail(
      "The installation is not a verified global package tree. No existing release was replaced.",
    )
  const manifest = boundedJson(join(pkg, "package.json"), 1024 * 1024)
  if (manifest?.name !== name || manifest.version !== version)
    fail(`The installed ${name} package does not match the resolved version.`)
  return { pkg, manifest }
}

function localLauncher({ pkg, manifest }, name, bin) {
  const entry = manifest.bin?.[name]
  if (typeof entry !== "string" || isAbsolute(entry) || !inside(pkg, resolve(pkg, entry)))
    fail(`The exact package does not declare a usable ${name} launcher.`)
  const target = realpathSync(resolve(pkg, entry))
  if (!inside(pkg, target) || realpathSync(bin) !== target || !status(target)?.isFile())
    fail(`The ${name} launcher did not resolve to the exact local package.`)
}

const reportsVersion = (out, name, version) =>
  [
    version,
    `v${version}`,
    `version: ${version}`,
    `${name} ${version}`,
    `${name} v${version}`,
  ].includes(out)

function verify(prefix, manager, version, env, cwd) {
  const pkg = localPackage(prefix, manager, "holyagent", version)
  for (const [name, bin] of Object.entries(launchers(prefix))) {
    localLauncher(pkg, name, bin)
    const out = command(bin, ["--version"], env, cwd, 20_000, `${name} --version`)
    const byName = command(
      name,
      ["--version"],
      { ...env, PATH: [binDirectory(prefix), env.PATH].join(delimiter) },
      cwd,
      20_000,
      `${name} --version on the staged PATH`,
    )
    if (byName !== out) fail(`${name} did not resolve by name in the staged process.`)
    if (!reportsVersion(out, name, version))
      fail(`${name} --version did not report the exact resolved version.`)
  }
}

const context7Bin = (prefix) => join(binDirectory(prefix), "ctx7")
const context7Receipt = (version, launcher, origin) => ({
  version,
  launcher,
  origin,
  anonymousDocs: "verified",
})
const context7Recovery =
  "Context7 anonymous documentation is blocked. Check public Context7 access, availability and anonymous quota, then rerun. No new ready receipt was written."

function verifyContext7(prefix, manager, selected, env, cwd, annotate) {
  const { version: expected, origin } = selected
  const launcher = origin === "installed" ? context7Bin(prefix) : selected.launcher
  if (origin === "installed")
    localLauncher(localPackage(prefix, manager, "ctx7", expected), "ctx7", launcher)
  const reported = command(
    launcher,
    ["--version"],
    env,
    cwd,
    20_000,
    "ctx7 --version",
    context7Recovery,
  )
  if (!versionMatches(reported, reported) || (expected !== undefined && reported !== expected))
    fail(
      "ctx7 --version did not report the expected exact version. No new ready receipt was written.",
    )
  const request = (args, endpoint, accept) => {
    const fields = { version: reported, check: args[0], expectedHost: "context7.com", endpoint }
    annotate("context7-anonymous", "started", fields)
    try {
      const label = `ctx7 anonymous ${args[0]} lookup`
      const json = command(launcher, [...args, "--json"], env, cwd, 40_000, label, context7Recovery)
      if (!accept(JSON.parse(json))) fail(context7Recovery)
    } catch (error) {
      annotate("context7-anonymous", "failed", {
        ...fields,
        reason: error instanceof InstallCommandFailure ? error.kind : "invalid-response",
        ...(error instanceof InstallCommandFailure && Number.isInteger(error.exit)
          ? { exit: error.exit }
          : {}),
      })
      if (error instanceof InstallCommandFailure) throw error
      fail(context7Recovery)
    }
    annotate("context7-anonymous", "verified", fields)
  }
  // Use just a known public React library ID; search results cannot select
  // another service, executable, path, or command-line option.
  const id = "/reactjs/react.dev"
  request(
    ["library", "react", "useState React 19 API"],
    "/api/v2/libs/search",
    (libraries) => Array.isArray(libraries) && libraries.some((candidate) => candidate?.id === id),
  )
  const hasAnswer = (content) => typeof content === "string" && /\buseState\b/.test(content)
  const snippets = (list) => (Array.isArray(list) ? list : [])
  request(
    ["docs", id, "React useState initial state"],
    "/api/v2/context",
    (docs) =>
      docs &&
      !docs.error &&
      (snippets(docs.infoSnippets).some((entry) => hasAnswer(entry?.content)) ||
        snippets(docs.codeSnippets).some((entry) =>
          snippets(entry?.codeList).some((code) => hasAnswer(code?.code)),
        )),
  )
  return context7Receipt(reported, launcher, origin)
}

const receiptFor = (selection, version, prefix, manager, context7, candidate) => ({
  schemaVersion: 2,
  snapshotMarker,
  package: "holyagent",
  selected: selection,
  version,
  manager,
  globalPrefix: prefix,
  binDirectory: binDirectory(prefix),
  launchers: launchers(prefix),
  context7,
  ...(candidate === undefined ? {} : { candidate }),
  nativeActivation: "unverified",
})

const verifyReceipt = (prefix, version, pathContext7, candidate) => {
  const saved = boundedJson(join(prefix, receiptName), 8192)
  if (saved === undefined || !versionMatches(saved?.selected, version))
    fail(
      "The exact release directory already exists without a matching ready receipt. It was left unchanged.",
    )
  const { context7: ctx, manager } = saved
  if (manager !== "bun" && manager !== "npm")
    fail("The exact release directory does not identify a verified global manager.")
  if (
    !ctx ||
    !versionMatches(ctx.version, ctx.version) ||
    (ctx.origin !== "installed" && ctx.origin !== "on-path")
  )
    fail(
      "The exact release directory does not have a Context7 verification receipt. It was left unchanged.",
    )
  const launcher = ctx.origin === "installed" ? context7Bin(prefix) : pathContext7
  if (launcher === undefined || (ctx.origin === "on-path" && ctx.launcher !== launcher))
    fail(
      "The previously verified Context7 launcher is not on PATH. Existing releases were left unchanged.",
    )
  const wanted = receiptFor(
    saved.selected,
    version,
    prefix,
    manager,
    context7Receipt(ctx.version, launcher, ctx.origin),
    candidate,
  )
  if (JSON.stringify(saved) !== JSON.stringify(wanted))
    fail("The exact release directory has a different ready receipt. It was left unchanged.")
  return wanted
}

/** Install and verify the selected public npm package without changing native Cloud settings. */
export function installCloud(env = process.env, localCandidate, annotate = () => {}) {
  if (process.platform !== "linux") fail("This Install script requires a Linux Codex Cloud host.")
  const [nodeMajor, nodeMinor] = process.versions.node.split(".").map(Number)
  if (nodeMajor < 22 || (nodeMajor === 22 && nodeMinor < 13))
    fail("Node.js 22.13 or newer is required for Context7.")
  if (localCandidate !== undefined && env.HOLYAGENT_CLOUD_VERSION !== undefined)
    fail("A candidate uses its own exact release, not a registry version override.")
  const selection = localCandidate?.version ?? env.HOLYAGENT_CLOUD_VERSION ?? "latest"
  if (!versionMatches(selection, selection) && !["latest", "next", "dev"].includes(selection))
    fail("Set HOLYAGENT_CLOUD_VERSION to latest, next, dev, or one exact npm version.")
  const checkouts = checkoutRoots(realpathSync(process.cwd()))
  const npm = onPath(env.PATH ?? "", "npm", checkouts)
  const bun = onPath(env.PATH ?? "", "bun", checkouts)
  const pathContext7 = onPath(env.PATH ?? "", "ctx7", checkouts)
  if (!bun)
    fail(
      "Bun is required to run HolyAgent even when npm is the package manager. No package was installed.",
    )
  let candidate
  let archive
  if (localCandidate !== undefined) {
    const { revision, sha256, path } = localCandidate
    if (!/^[a-f\d]{40}$/.test(revision) || !/^[a-f\d]{64}$/.test(sha256))
      fail("An exact candidate commit and tarball digest are required.")
    if (!versionMatches(selection, selection))
      fail("A candidate requires an exact package version.")
    const info = status(path)
    if (
      !isAbsolute(path) ||
      !info?.isFile() ||
      info.size > 100 * 1024 * 1024 ||
      realpathSync(path) !== path
    )
      fail("The candidate tarball is not a regular, bounded local file.")
    archive = readFileSync(path)
    if (createHash("sha256").update(archive).digest("hex") !== sha256)
      fail("The candidate tarball digest changed. No package was installed.")
    candidate = { revision, sha256 }
  }
  const root = retentionRoot(
    candidate === undefined
      ? (env.HOLYAGENT_CLOUD_PREFIX ?? defaultPrefix)
      : join(
          retentionRoot(env.HOLYAGENT_CLOUD_PREFIX ?? dirname(defaultPrefix)),
          "candidates",
          candidate.revision,
        ),
  )
  const work = mkdtempSync(join(root, ".install-"))
  try {
    const cwd = join(work, "work")
    const home = join(work, "home")
    mkdirSync(cwd, { mode: 0o700 })
    mkdirSync(home, { mode: 0o700 })
    const user = join(work, "user.npmrc")
    const global = join(work, "global.npmrc")
    writeFileSync(user, "", { flag: "wx", mode: 0o600 })
    writeFileSync(global, "", { flag: "wx", mode: 0o600 })
    // Bun may also look at a per-project .npmrc and user bunfig. Run only in scratch.
    const bunConfig = join(work, "bunfig.toml")
    writeFileSync(bunConfig, "", { flag: "wx", mode: 0o600 })
    const bunFlags = ["--no-env-file", `--config=${bunConfig}`]
    const safeEnv = {
      ...publicTransport(env),
      PATH: [
        dirname(bun),
        dirname(process.execPath),
        ...(npm ? [dirname(npm)] : []),
        "/usr/bin",
        "/bin",
      ].join(delimiter),
      HOME: home,
      TMPDIR: work,
      CI: "1",
      NO_COLOR: "1",
    }
    const context7Env = {
      ...safeEnv,
      XDG_CONFIG_HOME: join(home, ".config"),
      XDG_STATE_HOME: join(home, ".local", "state"),
      XDG_CACHE_HOME: join(home, ".cache"),
      CTX7_TELEMETRY_DISABLED: "1",
    }
    const npmFlags = [
      `--registry=${registry}`,
      `--userconfig=${user}`,
      `--globalconfig=${global}`,
      `--cache=${join(work, "npm-cache")}`,
      "--fetch-retries=0",
      "--fetch-timeout=40000",
      "--strict-ssl=true",
      "--no-audit",
      "--no-fund",
      "--ignore-scripts",
      "--prefer-online",
    ]
    command(bun, ["--version"], safeEnv, cwd, 20_000, "Bun runtime")
    const metadata = (spec) => {
      const label = "Public npm registry version lookup"
      const npmLookup = () =>
        command(npm, ["view", spec, "version", "--json", ...npmFlags], safeEnv, cwd, 55_000, label)
      let answer
      if (npm) {
        try {
          answer = npmLookup()
        } catch {
          // Only fallback for lookup availability, never for an invalid or unexpected version.
        }
      }
      answer ??= command(
        bun,
        [...bunFlags, "info", spec, "version", "--json", `--registry=${registry}`],
        safeEnv,
        cwd,
        55_000,
        label,
      )
      // npm 12 answers with a list, older ones and Bun with the version alone.
      const found = JSON.parse(answer)
      return Array.isArray(found) && found.length === 1 ? found[0] : found
    }
    // Resolve a moving tag once and pin both package managers to its verified exact version.
    const requested = ["latest", "next", "dev"].includes(selection)
    const version = requested ? metadata(`holyagent@${selection}`) : selection
    if (!versionMatches(selection, version))
      fail(
        "Public npm did not return one exact version on the selected channel. No fallback was used.",
      )
    const prefix = join(root, version)
    const receipt = join(prefix, receiptName)
    if (status(prefix) !== undefined) {
      if (!plainDirectory(prefix))
        fail("The exact release path already exists and is not a plain directory.")
      const saved = verifyReceipt(prefix, version, pathContext7, candidate)
      verify(prefix, saved.manager, version, safeEnv, cwd)
      const context7 = verifyContext7(
        prefix,
        saved.manager,
        saved.context7,
        context7Env,
        cwd,
        annotate,
      )
      return { reused: true, ...saved, selection, prefix, receipt, context7 }
    }
    const candidatePath = join(work, "candidate.tgz")
    if (archive !== undefined) writeFileSync(candidatePath, archive, { flag: "wx", mode: 0o600 })
    const packages = [archive === undefined ? `holyagent@${version}` : candidatePath]
    let selectedContext7
    if (pathContext7) {
      selectedContext7 = { origin: "on-path", launcher: pathContext7 }
    } else {
      const pinned = metadata("ctx7@latest")
      if (!versionMatches("latest", pinned))
        fail("Public npm did not return one exact stable Context7 version. No fallback was used.")
      packages.push(`ctx7@${pinned}`)
      selectedContext7 = { version: pinned, origin: "installed" }
    }
    // Reserve the final locations exclusively. Global bin links need not survive relocation.
    // The prefix stays unready until all checks pass and the ready receipt is atomically written.
    const install = (manager) => {
      mkdirSync(prefix, { mode: 0o755 })
      const identity = lstatSync(prefix)
      let installed = false
      try {
        if (manager === "bun") {
          command(
            bun,
            [
              ...bunFlags,
              "add",
              "--global",
              "--exact",
              "--ignore-scripts",
              `--registry=${registry}`,
              ...packages,
            ],
            { ...safeEnv, BUN_INSTALL: prefix, BUN_INSTALL_CACHE_DIR: join(work, "bun-cache") },
            cwd,
            180_000,
            "Bun global exact package install",
          )
        } else {
          command(
            npm,
            ["install", ...packages, "--global", `--prefix=${prefix}`, ...npmFlags],
            safeEnv,
            cwd,
            180_000,
            "npm global exact package install",
          )
        }
        // Bun may return zero without producing a usable installation.
        localLauncher(
          localPackage(prefix, manager, "holyagent", version),
          "holyagent",
          launchers(prefix).holyagent,
        )
        localLauncher(
          localPackage(prefix, manager, "holyagent", version),
          "holyagent-cli",
          launchers(prefix)["holyagent-cli"],
        )
        if (selectedContext7.origin === "installed")
          localLauncher(
            localPackage(prefix, manager, "ctx7", selectedContext7.version),
            "ctx7",
            context7Bin(prefix),
          )
        installed = true
        verify(prefix, manager, version, safeEnv, cwd)
        const context7 = verifyContext7(
          prefix,
          manager,
          selectedContext7,
          context7Env,
          cwd,
          annotate,
        )
        const record = receiptFor(selection, version, prefix, manager, context7, candidate)
        const pending = join(work, receiptName)
        writeFileSync(pending, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx", mode: 0o644 })
        renameSync(pending, receipt)
        return { reused: false, ...record, selection, prefix, receipt }
      } catch (error) {
        const found = status(prefix)
        const owned =
          found?.isDirectory() && found.dev === identity.dev && found.ino === identity.ino
        if (owned) rmSync(prefix, { recursive: true, force: true })
        // An already installed package or anonymous-service failure is not a manager failure.
        if (manager === "bun" && npm && owned && !installed) return undefined
        throw error
      }
    }
    const preferred = install("bun")
    if (preferred !== undefined) return preferred
    const fallback = install("npm")
    return { ...fallback, managerFallback: true }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

function requestedProfile(env) {
  if (env.HOLYAGENT_CLOUD_CONFIGURE_CODEX === undefined) return undefined
  if (env.HOLYAGENT_CLOUD_CONFIGURE_CODEX !== "1")
    fail("Omit HOLYAGENT_CLOUD_CONFIGURE_CODEX or set it to 1 for the verified startup binding.")
  const { CODEX_HOME: profile, HOME: userHome } = env
  if (
    ![profile, userHome].every((path) => path && isAbsolute(path) && !/[\p{Cc}\p{Cf}]/u.test(path))
  )
    fail("Explicit Cloud profile setup requires absolute CODEX_HOME and HOME from the environment.")
  const checkouts = checkoutRoots(realpathSync(process.cwd()))
  if (checkoutRoots(dirname(resolve(profile))).length > 0)
    fail("Use the managed startup profile outside repository checkouts.")
  const bun = onPath(env.PATH ?? "", "bun", checkouts)
  const codex = onPath(env.PATH ?? "", "codex", checkouts)
  if (!bun || !codex)
    fail(
      "Explicit Cloud profile setup requires the installed Bun runtime and platform Codex on PATH.",
    )
  const resolvedProfile = canonicalProfile(profile)
  return {
    profile: resolvedProfile,
    profileId: cloudProfileId(resolvedProfile),
    userHome,
    bun,
    codex,
  }
}

function configureProfile(result, target) {
  if (cloudProfileId(target.profile) !== target.profileId)
    fail("The selected profile changed before apply. No profile setup was attempted.")
  const out = command(
    result.launchers["holyagent-cli"],
    ["setup", "codex", "cloud", "--apply"],
    {
      PATH: [
        dirname(target.codex),
        dirname(target.bun),
        dirname(process.execPath),
        result.binDirectory,
        "/usr/bin",
        "/bin",
      ].join(delimiter),
      HOME: target.userHome,
      CODEX_HOME: target.profile,
      CI: "1",
      NO_COLOR: "1",
    },
    target.userHome,
    120_000,
    "Codex Cloud profile setup",
    "The package receipt covers installation only. Check that its CLI supports --apply and use the same profile's --apply --dry-run to inspect the plan. Do not install another Codex.",
  )
  if (!/^status: profile-configured$/m.test(out) || !/^cloudActivation: unverified$/m.test(out))
    fail(
      "The installed CLI did not confirm native profile setup. Check the installed Cloud command's --help.",
    )
  if (cloudProfileId(target.profile) !== target.profileId)
    fail("The selected profile changed during apply. Inspect the original target before retrying.")
  console.log("Codex profile configured. Managed activation is unverified.")
}

const quote = (path) => `'${path.replaceAll("'", "'\\''")}'`

function requestedTaskBin(env) {
  if (env.HOLYAGENT_CLOUD_LINK_TASK_BIN === undefined) return undefined
  if (env.HOLYAGENT_CLOUD_LINK_TASK_BIN !== "1")
    fail("Omit HOLYAGENT_CLOUD_LINK_TASK_BIN or set it to 1 after verifying the task's user bin.")
  if (!env.HOME || !isAbsolute(env.HOME) || /[\p{Cc}\p{Cf}]/u.test(env.HOME))
    fail("Linking the task CLI requires an absolute HOME from the environment.")
  const directory = join(env.HOME, ".local", "bin")
  const path = env.PATH ?? ""
  const entries = path.split(delimiter)
  if (!entries.includes(directory))
    fail("The selected HOME/.local/bin must already be on PATH. No PATH settings were changed.")
  if (entries.some((entry) => !isAbsolute(entry)))
    fail("The task PATH contains a relative entry that can shadow a stable launcher.")
  const checkouts = checkoutRoots(realpathSync(process.cwd()))
  const bun = onPath(path, "bun", checkouts)
  if (!bun || checkoutRoots(dirname(directory)).length !== 0)
    fail("Linking the task CLI requires trusted Bun and a user bin outside repository checkouts.")
  return { directory, path, bun }
}

function linkTaskBin(result, target) {
  const directory = retentionRoot(target.directory)
  const root = dirname(result.prefix)
  const current = join(root, "task-release")
  const lock = join(directory, ".holyagent-cloud-link.lock")
  const wrapper = (name) =>
    `#!/bin/sh\n# HolyAgent Cloud verified user launcher\nPATH=${quote(dirname(process.execPath))}:${quote(dirname(target.bun))}:"$PATH"\nexport PATH\nexec ${quote(join(current, "bin", name))} "$@"\n`
  const matching = (file, content) => {
    const info = status(file)
    return (
      info?.isFile() &&
      info.size === Buffer.byteLength(content) &&
      readFileSync(file, "utf8") === content
    )
  }
  const testEnv = { HOME: dirname(dirname(directory)), PATH: target.path }
  const entries = target.path.split(delimiter)
  const precedingPath = entries.slice(0, entries.indexOf(directory) + 1).join(delimiter)
  // Resolve the first command without executing it. A skipped untrusted entry in a
  // prerequisite search could otherwise still shadow the launcher on the actual PATH.
  const resolveByName = (name, path = target.path) => {
    const result = spawnSync("/bin/sh", ["-c", 'command -v "$1"', "sh", name], {
      env: { ...testEnv, PATH: path },
      cwd: lock,
      timeout: 5000,
      encoding: "utf8",
      maxBuffer: 4096,
      stdio: ["ignore", "pipe", "ignore"],
    })
    // For a name that is not there, bash answers 1 and dash 127.
    if (result.error || ![0, 1, 127].includes(result.status))
      fail(`Could not check the task PATH for ${name}.`)
    return result.status === 0 ? result.stdout.trim() : undefined
  }
  const switchPointer = (from, to) => {
    const scratch = mkdtempSync(join(root, ".task-link-"))
    try {
      const next = join(scratch, "selected")
      symlinkSync(to, next)
      if (!status(current)?.isSymbolicLink() || readlinkSync(current) !== from)
        fail("The task release pointer changed during selection.")
      renameSync(next, current)
    } finally {
      rmSync(scratch, { recursive: true, force: true })
    }
  }
  mkdirSync(lock, { mode: 0o700 })
  const created = []
  let previous
  let selected = false
  try {
    for (const name of launcherNames) {
      const file = join(directory, name)
      if (status(file) !== undefined && !matching(file, wrapper(name)))
        fail(`The user bin already contains an unmanaged ${name} launcher. It was left unchanged.`)
      const found = resolveByName(name, precedingPath)
      if (found !== undefined && found !== file)
        fail(
          `The task PATH already resolves ${name} elsewhere. Existing launchers were left unchanged.`,
        )
    }
    const existing = status(current)
    if (existing !== undefined) {
      if (!existing.isSymbolicLink()) fail("The existing task release pointer is not managed.")
      previous = readlinkSync(current)
      const release = previous.split(sep).at(-1)
      if (
        dirname(previous) !== root ||
        !versionMatches(release, release) ||
        !plainDirectory(previous) ||
        !launcherNames.every((name) => matching(join(directory, name), wrapper(name)))
      )
        fail("The existing task release pointer does not match a managed installation.")
      const prior = boundedJson(join(previous, receiptName), 8192)
      if (
        prior?.snapshotMarker !== snapshotMarker ||
        prior.globalPrefix !== previous ||
        prior.version !== release
      )
        fail("The existing task release pointer has no matching installation receipt.")
    }
    for (const name of launcherNames) {
      const file = join(directory, name)
      if (status(file) === undefined) {
        writeFileSync(file, wrapper(name), { flag: "wx", mode: 0o755 })
        created.push({ file, name })
      }
    }
    if (previous === undefined) symlinkSync(result.prefix, current)
    else if (previous !== result.prefix) switchPointer(previous, result.prefix)
    selected = true
    for (const name of launcherNames) {
      if (resolveByName(name) !== join(directory, name))
        fail(`The staged task PATH does not resolve the managed ${name} launcher.`)
      const out = command(name, ["--version"], testEnv, lock, 20_000, `${name} on the task PATH`)
      if (!reportsVersion(out, name, result.version))
        fail(`The managed ${name} launcher did not report the exact release.`)
    }
    console.log(
      `Prepared user launchers in ${directory}. Recheck by name on a fresh task's initial PATH.`,
    )
  } catch (error) {
    if (selected && status(current)?.isSymbolicLink() && readlinkSync(current) === result.prefix) {
      if (previous === undefined) rmSync(current)
      else if (previous !== result.prefix) switchPointer(result.prefix, previous)
    }
    for (const { file, name } of created) if (matching(file, wrapper(name))) rmSync(file)
    throw error
  } finally {
    rmSync(lock, { recursive: true, force: true })
  }
}
/** Locate an existing setup tool without using repository-controlled PATH entries. */
export const trustedCloudTool = (env, name) =>
  onPath(env.PATH ?? "", name, checkoutRoots(realpathSync(process.cwd())))

/** Report installation, explicit profile setup and user PATH binding separately. */
export function prepareCloud(env = process.env, candidate) {
  let target
  let taskBin
  try {
    target = requestedProfile(env)
    if (target !== undefined) {
      evidence("profile-resolution", "selected", {
        profileId: target.profileId,
        source: "CODEX_HOME",
      })
    } else {
      let observedProfileId
      try {
        if (env.CODEX_HOME) observedProfileId = cloudProfileId(env.CODEX_HOME)
      } catch {
        // Read-only diagnostics must not make a normal, non-opted-in installation fail.
      }
      evidence("profile-resolution", "not-requested", {
        installProfile: observedProfileId ? "observed" : env.CODEX_HOME ? "unavailable" : "absent",
        ...(observedProfileId ? { observedProfileId } : {}),
      })
      evidence("profile-apply", "not-run", { reason: "not-requested" })
    }
  } catch (error) {
    evidence("profile-resolution", "refused")
    evidence("profile-apply", "not-run", { reason: "profile-preflight-failed" })
    throw error
  }
  let result
  try {
    taskBin = requestedTaskBin(env)
    result = installCloud(env, candidate, evidence)
  } catch (error) {
    evidence("install-receipt", "not-verified")
    if (target !== undefined)
      evidence("profile-apply", "not-run", {
        profileId: target.profileId,
        reason: "installation-not-verified",
      })
    throw error
  }
  evidence("install-receipt", "verified", { version: result.version, reused: result.reused })
  console.log(
    `HolyAgent ${result.reused ? "reused" : "installed"} and verified at ${result.version}.`,
  )
  console.log(`Selection: ${result.selection}`)
  if (result.candidate !== undefined) {
    console.log(`Candidate commit: ${result.candidate.revision}`)
    console.log(`Candidate npm tarball SHA-256: ${result.candidate.sha256}`)
  }
  console.log(
    `Global manager: ${result.manager}${result.managerFallback ? " (Bun global failed)" : ""}`,
  )
  console.log(`Prefix: ${result.prefix}`)
  console.log(`Global bin directory: ${result.binDirectory}`)
  console.log(`Receipt: ${result.receipt}`)
  console.log(`Snapshot marker: ${snapshotMarker}`)
  console.log(`In a new task, run both commands and expect ${result.version}:`)
  for (const path of Object.values(result.launchers)) console.log(`  ${quote(path)} --version`)
  console.log("Also check holyagent and holyagent-cli by name on the new task's unchanged PATH.")
  console.log(`Context7 ${result.context7.version} anonymous public library + docs verified.`)
  console.log(`  ${quote(result.context7.launcher)} --version`)
  if (target !== undefined) {
    evidence("profile-apply", "started", { profileId: target.profileId })
    try {
      configureProfile(result, target)
    } catch (error) {
      evidence("profile-apply", "unverified", {
        profileId: target.profileId,
        ...(error instanceof InstallCommandFailure ? { reason: error.kind } : {}),
      })
      throw error
    }
    evidence("profile-apply", "configured", {
      profileId: target.profileId,
      cloudActivation: "unverified",
    })
  } else console.log("Native plugin installation, loading and activation were not verified.")
  if (taskBin !== undefined) linkTaskBin(result, taskBin)
  return result
}

if (
  ((process.argv.length === 1 || process.argv[1] === "-") &&
    /^\[eval\d*\]$/.test(basename(fileURLToPath(import.meta.url)))) ||
  (process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url)
) {
  try {
    const args = process.argv.slice(2)
    if (args.length === 0) prepareCloud()
    else if (args.length === 2 && args[0] === "--profile-id")
      evidence("provided-profile", "identified", { profileId: cloudProfileId(args[1]) })
    else
      fail(
        "Run the Install script without arguments, or use --profile-id <absolute-directory> for read-only comparison.",
      )
  } catch (error) {
    const detail =
      error.code !== undefined || error instanceof SyntaxError
        ? "The requested install could not be verified. Existing releases were not replaced."
        : error.message
    console.error(`HolyAgent Install script: ${detail}`)
    process.exitCode = 1
  }
}
