// Paste this entire file into a quoted node --input-type=module heredoc in the Install script.
import { spawnSync } from "node:child_process"
import { constants } from "node:fs"
import {
  accessSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  rmdirSync,
  writeFileSync,
} from "node:fs"
import { delimiter, dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path"
import { pathToFileURL } from "node:url"

const registry = "https://registry.npmjs.org/"
const defaultPrefix = "/workspace/.holyagent-cloud/releases"
const exactVersion =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([\da-z-]+(?:\.[\da-z-]+)*))?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i
const receiptName = "install-receipt.json"
const snapshotMarker = "holyagent-codex-cloud-install/v1"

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

const versionMatches = (selection, version) => {
  const exact =
    typeof version === "string" && version.length <= 120 ? exactVersion.exec(version) : null
  if (exact === null) return false
  const prerelease = exact[1]?.split(".")
  if (prerelease?.some((part) => /^0\d+$/.test(part))) return false
  return selection === "latest"
    ? prerelease === undefined
    : selection === "dev"
      ? prerelease?.[0] === "dev"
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
    fail(`${label} timed out. No release was selected as ready.`)
  if (label.startsWith("ctx7 anonymous") && result.status !== 0) {
    const diagnostic = result.stderr ?? ""
    if (/\b429\b|rate limit/i.test(diagnostic))
      fail(`${label} reached the public rate limit. No release was selected as ready.`)
    if (/\b40[13]\b|unauthori[sz]ed|authentication required/i.test(diagnostic))
      fail(`${label} was refused by the public service. No release was selected as ready.`)
  }
  if (result.error || result.status !== 0)
    fail(`${label} failed${result.status === null ? "" : ` (exit ${result.status})`}. ${recovery}`)
  return result.stdout.trim()
}

const launcherNames = ["holyagent", "holyagent-cli"]
const launchers = (prefix) =>
  Object.fromEntries(
    launcherNames.map((name) => [name, join(prefix, "node_modules", ".bin", name)]),
  )

function localPackage(prefix, name, version) {
  const modules = join(prefix, "node_modules")
  const pkg = join(modules, name)
  if (![prefix, modules, pkg, join(modules, ".bin")].every(plainDirectory))
    fail("The installation is not a verified local package tree. No existing release was replaced.")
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

function verify(prefix, version, env, cwd) {
  const pkg = localPackage(prefix, "holyagent", version)
  for (const [name, bin] of Object.entries(launchers(prefix))) {
    localLauncher(pkg, name, bin)
    const out = command(bin, ["--version"], env, cwd, 20_000, `${name} --version`)
    if (
      out !== version &&
      out !== `v${version}` &&
      out !== `version: ${version}` &&
      out !== `${name} ${version}` &&
      out !== `${name} v${version}`
    )
      fail(`${name} --version did not report the exact resolved version.`)
  }
}

const context7Bin = (prefix) => join(prefix, "node_modules", ".bin", "ctx7")
const context7Receipt = (version, launcher, origin) => ({
  version,
  launcher,
  origin,
  anonymousDocs: "verified",
})
const context7Recovery =
  "Context7 anonymous documentation is blocked. Check public Context7 access, availability and anonymous quota, then rerun. No new ready receipt was written."

function verifyContext7(prefix, selected, env, cwd, smoke) {
  const { version: expected, origin } = selected
  const launcher = origin === "installed" ? context7Bin(prefix) : selected.launcher
  if (origin === "installed")
    localLauncher(localPackage(prefix, "ctx7", expected), "ctx7", launcher)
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
  if (smoke) {
    const request = (args, label) => {
      const json = command(launcher, [...args, "--json"], env, cwd, 40_000, label, context7Recovery)
      try {
        return JSON.parse(json)
      } catch {
        fail(context7Recovery)
      }
    }
    // Use just a known public React library ID; search results cannot select
    // another service, executable, path, or command-line option.
    const id = "/reactjs/react.dev"
    const libraries = request(
      ["library", "react", "useState React 19 API"],
      "ctx7 anonymous library lookup",
    )
    if (!Array.isArray(libraries) || !libraries.some((candidate) => candidate?.id === id))
      fail(context7Recovery)
    const docs = request(["docs", id, "React useState initial state"], "ctx7 anonymous docs lookup")
    const hasAnswer = (content) => typeof content === "string" && /\buseState\b/.test(content)
    const snippets = (list) => (Array.isArray(list) ? list : [])
    if (
      !docs ||
      docs.error ||
      !(
        snippets(docs.infoSnippets).some((entry) => hasAnswer(entry?.content)) ||
        snippets(docs.codeSnippets).some((entry) =>
          snippets(entry?.codeList).some((code) => hasAnswer(code?.code)),
        )
      )
    )
      fail(context7Recovery)
  }
  return context7Receipt(reported, launcher, origin)
}

const receiptFor = (selection, version, prefix, context7) => ({
  schemaVersion: 1,
  snapshotMarker,
  package: "holyagent",
  selected: selection,
  version,
  launchers: launchers(prefix),
  context7,
  nativeActivation: "unverified",
})

const verifyReceipt = (prefix, version, pathContext7) => {
  const saved = boundedJson(join(prefix, receiptName), 8192)
  if (saved === undefined || !versionMatches(saved?.selected, version))
    fail(
      "The exact release directory already exists without a matching ready receipt. It was left unchanged.",
    )
  const ctx = saved.context7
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
    context7Receipt(ctx.version, launcher, ctx.origin),
  )
  if (JSON.stringify(saved) !== JSON.stringify(wanted))
    fail("The exact release directory has a different ready receipt. It was left unchanged.")
  return wanted.context7
}

/** Install and verify the selected public npm package without changing native Cloud settings. */
export function installCloud(env = process.env) {
  if (process.platform !== "linux") fail("This Install script requires a Linux Codex Cloud host.")
  const [nodeMajor, nodeMinor] = process.versions.node.split(".").map(Number)
  if (nodeMajor < 22 || (nodeMajor === 22 && nodeMinor < 13))
    fail("Node.js 22.13 or newer is required for Context7.")
  const selection = env.HOLYAGENT_CLOUD_VERSION ?? "latest"
  if (!versionMatches(selection, selection) && selection !== "latest" && selection !== "dev")
    fail("Set HOLYAGENT_CLOUD_VERSION to latest, dev, or one exact npm version.")
  const checkouts = checkoutRoots(realpathSync(process.cwd()))
  const npm = onPath(env.PATH ?? "", "npm", checkouts)
  const bun = onPath(env.PATH ?? "", "bun", checkouts)
  const pathContext7 = onPath(env.PATH ?? "", "ctx7", checkouts)
  if (!npm || !bun)
    fail(
      "Node, npm and Bun must already be available. Put npm and Bun on PATH before running this script.",
    )
  const root = retentionRoot(env.HOLYAGENT_CLOUD_PREFIX ?? defaultPrefix)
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
    const safeEnv = {
      ...publicTransport(env),
      PATH: [dirname(process.execPath), dirname(bun), dirname(npm), "/usr/bin", "/bin"].join(
        delimiter,
      ),
      HOME: home,
      TMPDIR: work,
      CI: "1",
      NO_COLOR: "1",
    }
    const context7Env = {
      ...safeEnv,
      USERPROFILE: home,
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
    command(npm, ["--version", ...npmFlags], safeEnv, cwd, 20_000, "npm")
    command(bun, ["--version"], safeEnv, cwd, 20_000, "Bun")
    // Ask npm only once about a moving tag, then pin the install independently of the tag.
    const requested = selection === "latest" || selection === "dev"
    let version = selection
    if (requested) {
      const answer = command(
        npm,
        ["view", `holyagent@${selection}`, "version", "--json", ...npmFlags],
        safeEnv,
        cwd,
        55_000,
        "Public npm version lookup",
      )
      try {
        version = JSON.parse(answer)
      } catch {
        fail("Public npm did not return one exact version for the selected channel.")
      }
    }
    if (!versionMatches(selection, version))
      fail(
        "Public npm did not return one exact version on the selected channel. No fallback was used.",
      )
    const prefix = join(root, version)
    const receipt = join(prefix, receiptName)
    if (status(prefix) !== undefined) {
      if (!plainDirectory(prefix))
        fail("The exact release path already exists and is not a plain directory.")
      const priorContext7 = verifyReceipt(prefix, version, pathContext7)
      verify(prefix, version, safeEnv, cwd)
      const context7 = verifyContext7(prefix, priorContext7, context7Env, cwd, true)
      return {
        reused: true,
        selection,
        version,
        prefix,
        receipt,
        launchers: launchers(prefix),
        context7,
      }
    }
    const packages = [`holyagent@${version}`]
    let selectedContext7
    if (pathContext7) {
      selectedContext7 = { origin: "on-path", launcher: pathContext7 }
    } else {
      const result = command(
        npm,
        ["view", "ctx7@latest", "version", "--json", ...npmFlags],
        safeEnv,
        cwd,
        55_000,
        "Public npm Context7 version lookup",
      )
      const pinned = JSON.parse(result)
      if (!versionMatches("latest", pinned))
        fail("Public npm did not return one exact stable Context7 version. No fallback was used.")
      packages.push(`ctx7@${pinned}`)
      selectedContext7 = { version: pinned, origin: "installed" }
    }
    const stage = join(work, "release")
    mkdirSync(stage, { mode: 0o755 })
    command(
      npm,
      [
        "install",
        ...packages,
        `--prefix=${stage}`,
        "--no-global",
        "--no-save",
        "--no-package-lock",
        ...npmFlags,
      ],
      safeEnv,
      cwd,
      180_000,
      "Public npm exact package install",
    )
    verify(stage, version, safeEnv, cwd)
    const stagedContext7 = verifyContext7(stage, selectedContext7, context7Env, cwd, true)
    // Exclusive mkdir reserves the version without replacing even an empty existing directory.
    // Publish readiness only after the absolute, final-prefix launchers pass verification.
    mkdirSync(prefix, { mode: 0o755 })
    const identity = lstatSync(prefix)
    let moved = false
    let context7
    try {
      renameSync(join(stage, "node_modules"), join(prefix, "node_modules"))
      moved = true
      verify(prefix, version, safeEnv, cwd)
      context7 = verifyContext7(prefix, stagedContext7, context7Env, cwd, false)
      const pending = join(work, receiptName)
      writeFileSync(
        pending,
        `${JSON.stringify(receiptFor(selection, version, prefix, context7), null, 2)}\n`,
        { flag: "wx", mode: 0o644 },
      )
      // The ready receipt is last. This directory is new and owned by this invocation.
      renameSync(pending, receipt)
    } catch (error) {
      const found = status(prefix)
      if (found?.isDirectory() && found.dev === identity.dev && found.ino === identity.ino) {
        if (moved) rmSync(join(prefix, "node_modules"), { recursive: true, force: true })
        try {
          rmdirSync(prefix)
        } catch {
          /* Leave any otherwise unexpected entries alone. */
        }
      }
      throw error
    }
    return {
      reused: false,
      selection,
      version,
      prefix,
      receipt,
      launchers: launchers(prefix),
      context7,
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

const quote = (path) => `'${path.replaceAll("'", "'\\''")}'`
if (
  process.argv.length === 1 ||
  process.argv[1] === "-" ||
  (process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url)
) {
  try {
    const result = installCloud()
    console.log(
      `HolyAgent ${result.reused ? "reused" : "installed"} and verified at ${result.version}.`,
    )
    console.log(`Selection: ${result.selection}`)
    console.log(`Prefix: ${result.prefix}`)
    console.log(`Receipt: ${result.receipt}`)
    console.log(`Snapshot marker: ${snapshotMarker}`)
    console.log(`In a new task, run both commands and expect ${result.version}:`)
    for (const path of Object.values(result.launchers)) console.log(`  ${quote(path)} --version`)
    console.log(`Context7 ${result.context7.version} anonymous public library + docs verified.`)
    console.log(`  ${quote(result.context7.launcher)} --version`)
    console.log("Native plugin installation, loading and activation were not verified.")
  } catch (error) {
    const detail =
      error.code !== undefined || error instanceof SyntaxError
        ? "The requested install could not be verified. Existing releases were not replaced."
        : error.message
    console.error(`HolyAgent Install script: ${detail}`)
    process.exitCode = 1
  }
}
