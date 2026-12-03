import { constants } from "node:fs"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, posix, win32 } from "node:path"

import { Context, Effect, Option, Schema } from "effect"

import { cmdExeArguments, isBatchFile } from "../pi/bash/cmd.ts"
import { fileSystem } from "../ports/filesystem.ts"
import { spawn } from "../state/process.ts"
import {
  definedEnv,
  type Env,
  firstNonEmpty,
  nativeEnvValue,
  nativeUserHome,
} from "./environment.ts"
import { SetupFailure } from "./errors.ts"
import { isJsonObject, readJsonObjectSnapshot } from "./json-file.ts"
import { normalizePiProfilePath } from "./pi-profile.ts"
import {
  comparableToolPath,
  pathKey,
  type Shell,
  type ShellResult,
  toolPathExclusions,
} from "./shell.ts"

const PROBE_COMMAND = "holyagent-compatibility-probe"
const PROBE_APIS = [
  "on",
  "registerCommand",
  "registerTool",
  "registerToolRenderer",
  "registerFlag",
  "getFlag",
  "getAllTools",
  "getActiveTools",
  "setActiveTools",
  "getSessionName",
  "exec",
  "registerMcpServer",
]
const PROBE_EXTENSION = `
export default function (pi) {
  if (${JSON.stringify(PROBE_APIS)}.every((name) => typeof pi[name] === "function")) {
    pi.registerCommand(${JSON.stringify(PROBE_COMMAND)}, {
      description: "Temporary offline capability probe",
      handler: () => {}
    });
  }
}
`
const RPC_INPUT =
  '{"id":"ha-state","type":"get_state"}\n{"id":"ha-commands","type":"get_commands"}\n'
const SAFE_FLAGS = ["--offline", "--no-session", "--no-extensions", "--no-approve", "--no-skills"]
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const TIMEOUT_MS = 7_000
const MAX_AUTOMATIC_PROBES = 6
const fail = (message: string) => new SetupFailure({ message })

/** The exact subprocess invocation of the disposable Pi probe. No user config is inherited. */
export interface PiProbeRequest {
  readonly executable: string
  readonly args: ReadonlyArray<string>
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
  readonly stdin?: string
}

/** Test seam for the Pi-only process transport; the production path uses detached subprocesses. */
export class PiProbeTransport extends Context.Service<
  PiProbeTransport,
  {
    readonly run: (request: PiProbeRequest) => Effect.Effect<ShellResult>
    /** Legacy shell fixtures with no on-disk Pi launcher can supply their synthetic path. */
    readonly fixturePath?: () => string | undefined
  }
>()("holyagent/PiProbeTransport") {}

const commandFor = (executable: string, args: ReadonlyArray<string>, env: Env) => {
  if (process.platform !== "win32" || !isBatchFile(executable)) return { program: executable, args }
  const windows = firstNonEmpty(
    caseInsensitiveEnv(env, "SYSTEMROOT"),
    caseInsensitiveEnv(env, "WINDIR"),
  )
  const wrapped = cmdExeArguments(executable, args)
  return windows !== undefined && /^[a-z]:[/\\]/i.test(windows) && wrapped.ok
    ? { program: win32.join(windows, "System32", "cmd.exe"), args: wrapped.args }
    : undefined
}

/** Call the exact host verified by setup, never a second lookup of pi in another cwd. */
export const runVerifiedPi = (
  shell: Shell["Service"],
  env: Env,
  launcher: VerifiedPiLauncher,
  args: ReadonlyArray<string>,
  options: Parameters<Shell["Service"]["run"]>[2],
) => {
  const call = commandFor(launcher.path, args, env)
  return call === undefined
    ? Effect.succeed({
        exitCode: 127,
        stdout: "",
        stderr: "The verified Pi shim cannot be started safely",
      })
    : shell.run(call.program, call.args, {
        ...options,
        ...(launcher.searchPath === undefined ? {} : { searchPath: launcher.searchPath }),
        ...(process.platform !== "win32"
          ? {}
          : {
              env: { ...options.env, NoDefaultCurrentDirectoryInExePath: "1" },
            }),
      })
}

/** A verified Pi executable, with the same dependency PATH used during verification. */
export interface VerifiedPiLauncher {
  readonly path: string
  readonly searchPath: string | undefined
}

const liveRun = ({ executable, args, cwd, env, stdin }: PiProbeRequest) =>
  Effect.gen(function* () {
    const call = commandFor(executable, args, env)
    if (call === undefined) return { exitCode: 127, stdout: "", stderr: "" }
    const result = yield* spawn(call.program, call.args, { cwd, env, stdin })
    return {
      exitCode: result.code,
      stdout: new TextDecoder().decode(result.stdout),
      stderr: result.stderr,
    }
  }).pipe(Effect.catchDefect(() => Effect.succeed({ exitCode: 127, stdout: "", stderr: "" })))

const caseInsensitiveEnv = (env: Env, name: string) =>
  Object.entries(env).find(([key, value]) => key.toUpperCase() === name && value !== undefined)?.[1]

const pathEntries = (env: Env, windows: boolean) =>
  (env[pathKey(env, windows)] ?? "")
    .split(windows ? ";" : ":")
    .map((entry) =>
      windows && entry.startsWith('"') && entry.endsWith('"') ? entry.slice(1, -1) : entry,
    )

/** Pi candidate discovery is relative to the invocation, not the disposable probe profile. */
interface PiLauncherOptions {
  readonly cwd?: string
  readonly platform?: NodeJS.Platform
  /** The global server settings file when checking T3's default Pi instance. */
  readonly t3Settings?: string
  /** A standalone-compatible host is insufficient if T3 will launch Pi with --agent-dir. */
  readonly requireAgentDir?: boolean
}

type Candidate = { readonly path: string; readonly source: string }

/** A provider profile or binary cannot be read from the T3 settings file. */
export const T3_PI_SETTINGS_UNREADABLE = "could not read T3 Code’s Pi provider settings"

const t3PiInstance = (file: string | undefined) =>
  file === undefined
    ? Effect.succeed(undefined)
    : readJsonObjectSnapshot(file).pipe(
        Effect.map(({ value }) => {
          const instances = value["providerInstances"]
          if (!isJsonObject(instances)) return undefined
          const instance = instances["pi"]
          if (
            !isJsonObject(instance) ||
            (instance["driver"] !== undefined && instance["driver"] !== "pi") ||
            instance["enabled"] === false
          )
            return undefined
          const config = isJsonObject(instance["config"]) ? instance["config"] : undefined
          return config?.["enabled"] === false ? undefined : { instance, config }
        }),
        Effect.mapError(() => fail(T3_PI_SETTINGS_UNREADABLE)),
      )

const configuredLauncher = (file: string | undefined) =>
  t3PiInstance(file).pipe(
    Effect.map((provider) => {
      const config = provider?.config
      if (config === undefined || !Object.hasOwn(config, "binaryPath")) return undefined
      const override = config["binaryPath"]
      if (typeof override !== "string" || override.trim() === "") return false as const
      const command = override.trim()
      return command === "pi" ? undefined : command
    }),
  )

// Match the T3 v0.1.13 argument splitter's quote and escape rules for the profile option.
// These tokens are data only. No launch arguments are forwarded to setup subprocesses.
const t3Tokens = (input: string) => {
  const tokens: string[] = []
  let token = ""
  let quote: "'" | '"' | undefined
  let started = false
  for (let i = 0; i < input.length; i++) {
    const character = input[i]!
    if (character === quote) {
      quote = undefined
    } else if (quote === undefined && (character === "'" || character === '"')) {
      quote = character
      started = true
    } else if (quote === undefined && /[ \t\n\r\f\v]/u.test(character)) {
      if (started) tokens.push(token)
      token = ""
      started = false
    } else {
      const next = input[i + 1]
      if (
        character === "\\" &&
        next !== undefined &&
        (quote === '"'
          ? ['"', "\\", "$", "`"].includes(next)
          : quote === undefined && /[\s'"]/u.test(next))
      ) {
        token += next
        i++
      } else token += character
      started = true
    }
  }
  if (quote !== undefined) return undefined
  if (started) tokens.push(token)
  return tokens
}

/** The explicit profile of T3 Code’s default Pi provider and where it came from. */
export interface T3PiProfile {
  readonly directory: string
  readonly source: "T3 Pi launch arguments" | "T3 Pi provider environment"
}

const profileFlag = "--agent-dir"
const profileVariable = "PI_CODING_AGENT_DIR"
const profileGuidance =
  'Set an absolute directory in T3 Code’s Pi provider using --agent-dir "<absolute-path>" or PI_CODING_AGENT_DIR.'

/** Resolve the canonical Pi instance without resolving secrets or copying other provider variables. */
export const resolveT3PiProfile = Effect.fn("resolveT3PiProfile")(function* (
  env: Env,
  file: string,
) {
  const provider = yield* t3PiInstance(file)
  if (provider === undefined) return undefined
  const launch = provider.config?.["launchArgs"]
  const home = nativeUserHome(env)
  const windows = process.platform === "win32"
  const path = windows ? win32 : posix
  const fullyQualified = (directory: string) =>
    path.isAbsolute(directory) &&
    !/\p{Cc}/u.test(directory) &&
    (!windows || /^(?:[a-z]:[\\/]|\\\\[^\\?.]+\\[^\\]+(?:\\|$))/i.test(directory))
  const environment = provider.instance["environment"]
  const variable = (expected: string) => {
    if (!Array.isArray(environment)) return undefined
    const entry = environment.findLast((item) => {
      if (!isJsonObject(item) || typeof item["name"] !== "string") return false
      const name = item["name"].trim()
      return (windows ? name.toUpperCase() : name) === expected
    })
    return isJsonObject(entry) ? entry : undefined
  }
  const opaque = (entry: Record<string, unknown>) =>
    entry["sensitive"] === true || entry["valueRedacted"] === true || Object.hasOwn(entry, "secret")
  const homeVariable = windows ? "USERPROFILE" : "HOME"
  const homeEntry = variable(homeVariable)
  const providerHome = Effect.gen(function* () {
    if (homeEntry === undefined) return home
    const override = opaque(homeEntry) ? undefined : homeEntry["value"]
    if (typeof override !== "string" || !fullyQualified(override))
      return yield* fail(
        `T3 Pi’s ${homeVariable} override does not identify a verifiable native home. ${profileGuidance}`,
      )
    return path.normalize(override)
  })
  const usesHome = (value: string) =>
    value === "~" || value.startsWith("~/") || (windows && value.startsWith("~\\"))
  const selected = Effect.fnUntraced(function* (value: string, source: T3PiProfile["source"]) {
    const selectedHome = usesHome(value) || value === "" ? yield* providerHome : home
    const directory = yield* Effect.try({
      try: () =>
        value === ""
          ? path.join(selectedHome, ".pi", "agent")
          : normalizePiProfilePath(value, selectedHome),
      catch: () =>
        fail(`Could not resolve the profile configured in ${source}. ${profileGuidance}`),
    })
    if (!fullyQualified(directory))
      return yield* fail(
        `The profile in ${source} may be relative to each T3 worktree. ${profileGuidance}`,
      )
    return { directory: path.normalize(directory), source } satisfies T3PiProfile
  })
  if (typeof launch === "string" && launch.includes(profileFlag)) {
    const args = t3Tokens(launch)
    if (args === undefined)
      return yield* fail(`Could not read the quoted T3 Pi launch arguments. ${profileGuidance}`)
    let argument: string | undefined
    for (let index = 0; index < args.length; index++) {
      const flag = args[index]!
      if (flag === "--") break
      // T3 0.1.13 does not split this option's equals form. Pi 1.7.0 reads only the
      // separate form, and the last separate value wins.
      if (flag.startsWith(`${profileFlag}=`))
        return yield* fail(
          `T3 Code does not reliably pass the equals form of ${profileFlag}. ${profileGuidance}`,
        )
      if (flag !== profileFlag) continue
      argument = args[++index]
      if (argument === undefined || argument === "" || argument.startsWith("-"))
        return yield* fail(
          `The T3 Pi launch argument ${profileFlag} needs a directory. ${profileGuidance}`,
        )
    }
    if (argument !== undefined) return yield* selected(argument, "T3 Pi launch arguments")
  }
  const entry = variable(profileVariable)
  if (entry === undefined) {
    if (homeEntry === undefined) return undefined
    const ambient = firstNonEmpty(nativeEnvValue(env, profileVariable)) ?? ""
    const profile = yield* selected(ambient, "T3 Pi provider environment")
    // A fully qualified inherited profile does not depend on the provider’s home at all.
    return ambient !== "" && !usesHome(ambient) ? undefined : profile
  }
  if (opaque(entry))
    return yield* fail(
      `The T3 Pi profile is configured as a secret and was not resolved. ${profileGuidance}`,
    )
  const value = entry["value"] === undefined ? "" : entry["value"]
  if (typeof value !== "string")
    return yield* fail(`The T3 Pi provider profile is not a path. ${profileGuidance}`)
  return yield* selected(value, "T3 Pi provider environment")
})

/** Apply only the resolved profile variable, replacing equivalent Windows spellings. */
export const withT3PiProfile = (env: Env, profile: T3PiProfile | undefined): Env =>
  profile === undefined
    ? env
    : {
        ...Object.fromEntries(
          Object.entries(env).filter(
            ([key]) => (process.platform === "win32" ? key.toUpperCase() : key) !== profileVariable,
          ),
        ),
        [profileVariable]: profile.directory,
      }

const temporaryLauncher = (file: string) =>
  /(?:^|[\\/])(?:node_modules[\\/]\.bin(?:[\\/]|$)|\.?bunx-\d+(?:[-\\/]|$)|_npx(?:[\\/]|$))/i.test(
    file,
  )

const discoverLaunchers = Effect.fn("discoverPiLaunchers")(function* (
  env: Env,
  options: PiLauncherOptions,
) {
  const override = yield* configuredLauncher(options.t3Settings)
  if (override === false)
    return yield* fail("the configured T3 Pi Binary path is invalid; no fallback was used")
  const transport = yield* Effect.serviceOption(PiProbeTransport)
  const fixture = Option.isSome(transport) ? transport.value.fixturePath : undefined
  if (override === undefined && fixture !== undefined) {
    const path = fixture()
    return {
      candidates: path === undefined ? [] : [{ path, source: "PATH" }],
      notes: [],
      explicit: false,
      path: env[pathKey(env)],
    }
  }

  const windows = (options.platform ?? process.platform) === "win32"
  const api = windows ? win32 : posix
  const f = yield* fileSystem
  const get = (name: string) => (windows ? caseInsensitiveEnv(env, name) : env[name])
  const home =
    (windows ? firstNonEmpty(get("USERPROFILE"), get("HOME")) : undefined) ?? nativeUserHome(env)
  const localAbsolute = (path: string) =>
    api.isAbsolute(path) &&
    !/[\p{Cc}]/u.test(path) &&
    (!windows || /^[a-z]:[\\/][^:]*$/i.test(comparableToolPath(api, path)))
  const scopePath = (path: string) => comparableToolPath(api, path)
  const identity = (path: string) => (windows ? scopePath(path).toLowerCase() : api.normalize(path))
  const inside = (parent: string, child: string) => {
    const relative = api.relative(scopePath(parent), scopePath(child))
    return relative !== ".." && !relative.startsWith(`..${api.sep}`) && !api.isAbsolute(relative)
  }
  const knownHome = yield* Effect.try(() => f.realpathSync(home)).pipe(Effect.option)
  const excluded = toolPathExclusions(
    api,
    options.cwd ?? process.cwd(),
    {
      includeCheckout: true,
      ...(Option.isSome(knownHome) ? { home } : {}),
    },
    f,
  )
  if (excluded === undefined)
    return yield* fail("could not verify the launcher search against this checkout")
  const notes: string[] = []
  const note = (message: string) => {
    if (!notes.includes(message)) notes.push(message)
  }
  const ignored = (path: string) => excluded.some((parent) => inside(parent, path))
  const pathDirs = pathEntries(env, windows)
  const localAppData = get("LOCALAPPDATA")
  const managedNode =
    windows && localAppData !== undefined && localAbsolute(localAppData)
      ? api.join(localAppData, "pi-node", "current")
      : undefined
  const cleanPath = [...pathDirs, ...(managedNode === undefined ? [] : [managedNode])]
    .flatMap((path) => {
      if (!localAbsolute(path) || temporaryLauncher(path) || ignored(path)) return []
      try {
        const physical = f.realpathSync(path)
        if (
          !localAbsolute(physical) ||
          temporaryLauncher(physical) ||
          ignored(physical) ||
          !f.statSync(physical).isDirectory()
        )
          return []
        return [physical]
      } catch {
        return []
      }
    })
    .join(windows ? ";" : ":")
  const verified = (candidate: string) => {
    if (!localAbsolute(candidate) || ignored(candidate)) return undefined
    try {
      f.accessSync(candidate, windows ? constants.F_OK : constants.X_OK)
      if (!f.statSync(candidate).isFile()) return undefined
      const path = f.realpathSync(candidate)
      if (!localAbsolute(path) || ignored(path) || temporaryLauncher(path)) {
        note(
          "skipped a launcher that resolves to a temporary, project-local or unverified location",
        )
        return undefined
      }
      if (windows && !/\.(?:exe|cmd|bat)$/i.test(path)) return undefined
      if (windows && isBatchFile(path) && !cmdExeArguments(path, ["--version"]).ok) return undefined
      return path
    } catch {
      return undefined
    }
  }

  // T3's default name is `pi`; a different name remains explicit and is resolved only on PATH.
  const names = (name: string) =>
    windows && api.extname(name) === "" ? [name + ".exe", name + ".cmd", name + ".bat"] : [name]
  if (override !== undefined && localAbsolute(override)) {
    const path = temporaryLauncher(override) ? undefined : verified(override)
    if (path === undefined)
      return yield* fail(
        "the configured T3 Pi Binary path is not a verified permanent executable; no fallback was used",
      )
    return {
      candidates: [{ path, source: "T3 Binary path" }],
      notes,
      explicit: true,
      path: cleanPath,
    }
  }
  if (override !== undefined && !/^[a-z0-9][a-z0-9._+-]*$/i.test(override))
    return yield* fail(
      "the configured T3 Pi Binary path must name an executable on PATH or use a local absolute path; no fallback was used",
    )

  const directories: { readonly path: string; readonly source: string }[] = []
  const addDir = (path: string | undefined, source: string) => {
    if (path === undefined || !localAbsolute(path)) return
    if (temporaryLauncher(path)) {
      if (names(override ?? "pi").some((name) => f.existsSync(api.join(path, name))))
        note("skipped a temporary package-runner or project dependency entry on PATH")
    } else if (ignored(path)) {
      note("skipped a checkout-local launcher directory")
    } else if (!directories.some((entry) => identity(entry.path) === identity(path))) {
      directories.push({ path, source })
    }
  }
  for (const path of pathDirs) addDir(path, "PATH")
  if (override === undefined) {
    addDir(get("BUN_INSTALL_BIN"), "Bun global bin")
    const bun = get("BUN_INSTALL")
    if (bun !== undefined && localAbsolute(bun)) addDir(api.join(bun, "bin"), "Bun global bin")
    addDir(api.join(home, ".bun", "bin"), "Bun global bin")
    const profile = get("PI_CODING_AGENT_DIR")
    if (profile !== undefined && localAbsolute(profile))
      addDir(api.join(profile, "bin"), "Pi managed install")
    addDir(api.join(home, ".pi", "agent", "bin"), "Pi managed install")
    if (windows) {
      const appData = get("APPDATA")
      if (appData !== undefined && localAbsolute(appData))
        addDir(api.join(appData, "npm"), "npm user bin")
      addDir(api.join(home, "AppData", "Roaming", "npm"), "npm user bin")
    }
  }
  const resolved: Candidate[] = []
  for (const directory of directories) {
    for (const name of names(override ?? "pi")) {
      const path = verified(api.join(directory.path, name))
      if (
        path !== undefined &&
        !resolved.some((entry) => identity(entry.path) === identity(path))
      ) {
        resolved.push({
          path,
          source: override === undefined ? directory.source : "T3 Binary path",
        })
        if (override !== undefined)
          return { candidates: resolved, notes, explicit: true, path: cleanPath }
      }
    }
  }
  if (override !== undefined)
    return yield* fail(
      "the configured T3 Pi Binary path was not found in a verified PATH directory; no fallback was used",
    )
  return { candidates: resolved, notes, explicit: false, path: cleanPath }
})

/** Recognize launchers even when the persistent installation is not yet on PATH. No probes run. */
export const hasPiLauncher = (env: Env, options: PiLauncherOptions = {}) =>
  discoverLaunchers(env, options).pipe(
    Effect.map(
      ({ candidates, notes }) =>
        candidates.length > 0 || (options.t3Settings !== undefined && notes.length > 0),
    ),
    // A broken explicit configuration still needs the explanatory Pi check, not “Pi not in use”.
    Effect.orElseSucceed(() => options.t3Settings !== undefined),
  )

const isolatedEnv = (env: Env, directory: string, path: string | undefined, windows: boolean) =>
  definedEnv({
    [pathKey(env, windows)]: path,
    ...(windows ? { NoDefaultCurrentDirectoryInExePath: "1" } : {}),
    SystemRoot: caseInsensitiveEnv(env, "SYSTEMROOT"),
    WINDIR: caseInsensitiveEnv(env, "WINDIR"),
    PATHEXT: caseInsensitiveEnv(env, "PATHEXT"),
    HOME: directory,
    USERPROFILE: directory,
    APPDATA: directory,
    LOCALAPPDATA: directory,
    XDG_CONFIG_HOME: directory,
    XDG_STATE_HOME: directory,
    XDG_DATA_HOME: directory,
    XDG_CACHE_HOME: directory,
    PI_CODING_AGENT_DIR: directory,
    PI_OFFLINE: "1",
    PI_TELEMETRY: "0",
    NODE_DISABLE_COMPILE_CACHE: "1",
    TEMP: directory,
    TMP: directory,
    TMPDIR: directory,
    TERM: "dumb",
    NO_COLOR: "1",
  })

const RecordValue = Schema.Record(Schema.String, Schema.Unknown)
const Response = Schema.fromJsonString(
  Schema.StructWithRest(
    Schema.Struct({
      id: Schema.String,
      type: Schema.Literal("response"),
      command: Schema.String,
      success: Schema.Literal(true),
      data: RecordValue,
    }),
    [RecordValue],
  ),
)
const State = Schema.StructWithRest(
  Schema.Struct({ sessionId: Schema.NonEmptyString, isStreaming: Schema.Boolean }),
  [RecordValue],
)
const Command = Schema.StructWithRest(Schema.Struct({ name: Schema.String }), [RecordValue])
const Commands = Schema.StructWithRest(Schema.Struct({ commands: Schema.Array(Command) }), [
  RecordValue,
])
const hasState = Schema.is(State)
const hasCommands = Schema.is(Commands)
const parseResponse = Schema.decodeUnknownOption(Response, { onExcessProperty: "error" })

const hasRpc = (text: string) => {
  const replies = text.split(/\r?\n/).flatMap((line) => Option.toArray(parseResponse(line)))
  const state = replies.find(({ id, command }) => id === "ha-state" && command === "get_state")
  const commands = replies.find(
    ({ id, command }) => id === "ha-commands" && command === "get_commands",
  )?.data
  return (
    hasState(state?.data) &&
    hasCommands(commands) &&
    commands.commands.some(({ name }) => name === PROBE_COMMAND)
  )
}

/**
 * Verifies the installed CLI's package commands and a real offline RPC/extension handshake. Failure
 * never upgrades the install. The version is diagnostic, not an eligibility policy.
 */
const probeLauncher = (
  path: string,
  env: Env,
  searchPath: string | undefined,
  windows: boolean,
  requireAgentDir: boolean,
  run: (request: PiProbeRequest) => Effect.Effect<ShellResult>,
) =>
  Effect.acquireUseRelease(
    Effect.tryPromise({
      try: () => mkdtemp(join(tmpdir(), "holyagent-pi-probe-")),
      catch: () => fail("could not create a disposable Pi probe profile"),
    }),
    (directory) =>
      Effect.gen(function* () {
        const childEnv = isolatedEnv(env, directory, searchPath, windows)
        const invoke = (args: ReadonlyArray<string>, stdin?: string) =>
          run({
            executable: path,
            args,
            cwd: directory,
            env: childEnv,
            ...(stdin === undefined ? {} : { stdin }),
          }).pipe(
            Effect.timeoutOption(TIMEOUT_MS),
            Effect.flatMap((result) =>
              Option.isSome(result)
                ? Effect.succeed(result.value)
                : Effect.fail(fail(`isolated Pi ${args[0] ?? "probe"} timed out`)),
            ),
          )
        const versionResult = yield* invoke(["--version"])
        const version = versionResult.stdout.trim()
        if (versionResult.exitCode !== 0 || version.length > 96 || !VERSION.test(version))
          return yield* fail(
            `${path} did not report a version for --version (exit ${versionResult.exitCode})`,
          )
        const helpResult = yield* invoke(["--help"])
        const help = helpResult.stdout
        if (
          helpResult.exitCode !== 0 ||
          !/\bpi install\b[^\r\n]*\[-l\]/.test(help) ||
          !/\bpi remove\b[^\r\n]*\[-l\]/.test(help)
        )
          return yield* fail(
            `${version} at ${path} does not advertise local package install and remove`,
          )
        const options = new Set(help.match(/--[a-z][a-z0-9-]*/g))
        if (![...SAFE_FLAGS, "--mode", "--extension"].every((flag) => options.has(flag)))
          return yield* fail(
            `${version} at ${path} does not advertise isolated RPC and extension options`,
          )
        if (requireAgentDir && !options.has("--agent-dir"))
          return yield* fail(
            `${version} at ${path} does not advertise --agent-dir required by T3 Code’s Pi profile`,
          )
        const extension = join(directory, "probe.mjs")
        yield* Effect.tryPromise({
          try: () => writeFile(extension, PROBE_EXTENSION, { mode: 0o600, flag: "wx" }),
          catch: () => fail("could not stage the disposable Pi probe extension"),
        })
        const rpc = yield* invoke(
          ["--mode", "rpc", ...SAFE_FLAGS, "--extension", extension],
          RPC_INPUT,
        )
        if (rpc.exitCode !== 0 || !hasRpc(rpc.stdout))
          return yield* fail(
            `${version} at ${path} did not complete the isolated RPC/extension capability check`,
          )
        return version
      }),
    (directory) =>
      Effect.tryPromise(() => rm(directory, { force: true, recursive: true, maxRetries: 3 })).pipe(
        Effect.ignore,
      ),
  )

/** Select a compatible installed Pi without trying ephemeral runner or project launchers. */
export const probePiHost = Effect.fn("probePiHost")(function* (
  env: Env,
  options: PiLauncherOptions = {},
) {
  const { candidates, notes, explicit, path: searchPath } = yield* discoverLaunchers(env, options)
  const rejected = [...notes]
  const transport = yield* Effect.serviceOption(PiProbeTransport)
  const run = Option.isSome(transport) ? transport.value.run : liveRun
  for (const candidate of candidates.slice(0, MAX_AUTOMATIC_PROBES)) {
    const result = yield* Effect.result(
      probeLauncher(
        candidate.path,
        env,
        searchPath,
        (options.platform ?? process.platform) === "win32",
        options.requireAgentDir === true,
        run,
      ),
    )
    if (result._tag === "Success") {
      const fallback = rejected.length > 0 || (candidate.source !== "PATH" && !explicit)
      return {
        path: candidate.path,
        searchPath,
        version: result.success,
        notes: fallback
          ? [
              ...rejected,
              `selected ${candidate.path} (${candidate.source}; CLI and RPC compatible) for setup only`,
            ]
          : [],
      }
    }
    if (explicit)
      return yield* fail(
        `${result.failure.message}; the configured T3 Pi Binary path was kept and no fallback was used`,
      )
    rejected.push(result.failure.message)
  }
  if (candidates.length > MAX_AUTOMATIC_PROBES)
    rejected.push(
      "additional installed launchers were not probed; set T3 Code’s Binary path explicitly",
    )
  return yield* fail(rejected.length === 0 ? "not found on PATH" : rejected.join("; "))
})
