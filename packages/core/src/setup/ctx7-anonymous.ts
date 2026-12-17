import { execFile } from "node:child_process"
import { lstat, mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, dirname, isAbsolute, join, posix, relative, win32 } from "node:path"
import { promisify } from "node:util"

import { Context, Effect, Option, Schema } from "effect"

import { cmdExeArguments, isBatchFile } from "../pi/bash/cmd.ts"
import { isBun, spawnProcess } from "../platform/index.ts"
import { managedCtx7Prefix } from "./context7.ts"
import { type Env, firstNonEmpty, homeDirectory } from "./environment.ts"
import { SetupFailure } from "./errors.ts"
import { isOutsideToolCheckouts, Shell, type ShellResult, toolPathExclusions } from "./shell.ts"

const fail = (message: string) => new SetupFailure({ message })
const knownLibrary = "/reactjs/react.dev"
const docsQuestion = "React useState initial state"
const props = Schema.Record(Schema.String, Schema.Unknown)
const Library = Schema.StructWithRest(Schema.Struct({ id: Schema.String }), [props])
const Libraries = Schema.fromJsonString(Schema.Array(Library))
const InfoSnippet = Schema.StructWithRest(Schema.Struct({ content: Schema.String }), [props])
const Code = Schema.StructWithRest(Schema.Struct({ code: Schema.String }), [props])
const CodeSnippet = Schema.StructWithRest(Schema.Struct({ codeList: Schema.Array(Code) }), [props])
const Docs = Schema.fromJsonString(
  Schema.StructWithRest(
    Schema.Struct({
      codeSnippets: Schema.Array(CodeSnippet),
      infoSnippets: Schema.Array(InfoSnippet),
    }),
    [props],
  ),
)

/**
 * A Context7 smoke request has only fixed, read-only arguments and an explicit isolated
 * environment.
 */
interface ProbeRequest {
  readonly executable: string
  readonly args: ReadonlyArray<string>
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
  readonly timeoutMs?: number
}

/** An injectable boundary for testing anonymous Context7 request outcomes. */
export class Context7ProbeTransport extends Context.Service<
  Context7ProbeTransport,
  { readonly run: (request: ProbeRequest) => Effect.Effect<ShellResult> }
>()("holyagent/Context7ProbeTransport") {}

const exec = promisify(execFile)
const outputLimit = 512 * 1024
const output = (stream: ReadableStream<Uint8Array>) =>
  Effect.tryPromise(async () => {
    const reader = stream.getReader()
    const chunks: Array<Uint8Array> = []
    let bytes = 0
    try {
      for (;;) {
        const next = await reader.read()
        if (next.done) break
        bytes += next.value.length
        if (bytes > outputLimit) throw new Error("ctx7 output exceeded its bound")
        chunks.push(next.value)
      }
      return Buffer.concat(chunks, bytes).toString("utf8")
    } finally {
      reader.releaseLock()
    }
  })

const liveRun = ({ executable, args, cwd, env, timeoutMs = 7_000 }: ProbeRequest) => {
  const windows = process.platform === "win32"
  const systemRoot = env["SystemRoot"] ?? ""
  const systemTools = windows && /^[a-z]:[/\\]/i.test(systemRoot)
  const batch = windows && isBatchFile(executable)
  const cmd = batch ? cmdExeArguments(executable, args) : undefined
  const unavailable = { exitCode: 127, stdout: "", stderr: "" }
  if (batch && (cmd?.ok !== true || !systemTools)) return Effect.succeed(unavailable)
  return Effect.acquireUseRelease(
    Effect.try(() =>
      spawnProcess({
        cmd:
          cmd?.ok === true
            ? [win32.join(systemRoot, "System32", "cmd.exe"), ...cmd.args]
            : [executable, ...args],
        cwd,
        env,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
        windowsHide: true,
      }),
    ),
    (child) =>
      Effect.all([Effect.promise(() => child.exited), output(child.stdout), output(child.stderr)], {
        concurrency: "unbounded",
      }).pipe(
        Effect.timeoutOption(timeoutMs),
        Effect.map((result): ShellResult => {
          if (Option.isNone(result)) return { ...unavailable, stderr: "ctx7 operation timed out" }
          const [exitCode, stdout, stderr] = result.value
          return { exitCode, stdout, stderr }
        }),
      ),
    (child) =>
      Effect.gen(function* () {
        if (child.exitCode !== null) return
        // A Windows shim can start Node instead of exec'ing it in place. Stop the verified
        // subprocess tree, never a taskkill picked up from the ambient PATH.
        if (systemTools && Number.isInteger(child.pid) && child.pid > 1) {
          yield* Effect.tryPromise(() =>
            exec(
              win32.join(systemRoot, "System32", "taskkill.exe"),
              ["/pid", String(child.pid), "/T", "/F"],
              {
                cwd,
                env,
                timeout: 1_000,
                maxBuffer: 4096,
                killSignal: "SIGKILL",
                windowsHide: true,
              },
            ),
          ).pipe(Effect.ignore)
        }
        if (child.exitCode === null)
          yield* Effect.try(() => child.kill("SIGKILL")).pipe(Effect.ignore)
        yield* Effect.promise(() => child.exited).pipe(Effect.timeoutOption(500))
      }),
  ).pipe(Effect.catch(() => Effect.succeed(unavailable)))
}

const transportEnvironment = (env: Env) =>
  Object.fromEntries(
    ["HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "no_proxy"].flatMap(
      (key) => {
        const value = firstNonEmpty(env[key])
        if (value === undefined) return []
        // Retain anonymous network routing for the public endpoint, never proxy credentials.
        if (/^no_proxy$/i.test(key)) return [[key, value]]
        const proxy = URL.parse(value)
        return proxy !== null &&
          /^https?:$/.test(proxy.protocol) &&
          proxy.username === "" &&
          proxy.password === "" &&
          proxy.pathname === "/" &&
          proxy.search === "" &&
          proxy.hash === ""
          ? [
              [key, value],
              ["NODE_USE_ENV_PROXY", "1"],
            ]
          : []
      },
    ),
  )

const absolute = (path: string) =>
  isAbsolute(path) &&
  !/\p{Cc}/u.test(path) &&
  (process.platform !== "win32" || /^[a-z]:[/\\]/i.test(path))

const system = (env: Env) => firstNonEmpty(env["SystemRoot"], env["SYSTEMROOT"], env["WINDIR"])
const systemExecutables = process.platform === "win32" ? [] : ["/usr/bin", "/bin"]
const smokeEnvironment = (env: Env, directory: string, search: string) => {
  const windowsRoot = system(env)
  return {
    ...transportEnvironment(env),
    PATH: search,
    HOME: directory,
    USERPROFILE: directory,
    XDG_CONFIG_HOME: directory,
    XDG_STATE_HOME: directory,
    XDG_DATA_HOME: directory,
    XDG_CACHE_HOME: directory,
    APPDATA: directory,
    LOCALAPPDATA: directory,
    TMP: directory,
    TEMP: directory,
    TMPDIR: directory,
    CI: "1",
    NODE_USE_SYSTEM_CA: "1",
    CTX7_TELEMETRY_DISABLED: "1",
    NO_COLOR: "1",
    ...(windowsRoot === undefined
      ? {}
      : { SystemRoot: windowsRoot, WINDIR: windowsRoot, NoDefaultCurrentDirectoryInExePath: "1" }),
  }
}

const inScratch = <A, R>(work: (directory: string) => Effect.Effect<A, SetupFailure, R>) =>
  Effect.acquireUseRelease(
    Effect.tryPromise(() => mkdtemp(join(tmpdir(), "holyagent-ctx7-"))).pipe(
      Effect.mapError(() => fail("could not isolate the ctx7 operation")),
    ),
    work,
    (directory) =>
      Effect.tryPromise(() => rm(directory, { recursive: true, force: true })).pipe(Effect.ignore),
  )

const createManagedPrefix = async (prefix: string) => {
  const tools = dirname(prefix)
  const state = dirname(tools)
  const root = dirname(state)
  const pathApi = process.platform === "win32" ? win32 : posix
  const physical = await realpath(root)
  if (!isOutsideToolCheckouts(pathApi, [prefix, join(physical, relative(root, prefix))]))
    throw new Error("outside the user-owned installation boundary")
  for (const directory of [state, tools]) {
    await mkdir(directory, { mode: 0o700 }).catch((error: unknown) => {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error
    })
    if (!(await lstat(directory)).isDirectory()) throw new Error("non-directory in tool prefix")
  }
  // Do not reopen an existing package graph or read its local npm config, even after a poor install.
  await mkdir(prefix, { mode: 0o700 })
}

/** Install only the public package in a fresh HolyAgent-owned prefix without inheriting auth. */
export const installCtx7Anonymously = Effect.fn("installCtx7Anonymously")(function* (
  env: Env,
  bunConfig: string,
) {
  const prefix = managedCtx7Prefix(env)
  if (!absolute(prefix)) return yield* fail("the ctx7 install prefix is not an absolute path")
  const transport = yield* Effect.serviceOption(Context7ProbeTransport)
  const run = Option.isSome(transport) ? transport.value.run : liveRun
  // This host entry is already running in Bun; never resolve a second launcher from project PATH.
  if (Option.isNone(transport) && !isBun())
    return yield* fail(
      "ctx7 is installed with the Bun that runs this CLI, and this CLI runs on Node: install Bun from https://bun.sh and run setup again",
    )
  if (Option.isNone(transport) && !absolute(process.execPath))
    return yield* fail("the current Bun runtime is not available for ctx7 installation")
  const install = inScratch((directory) =>
    run({
      executable: process.execPath,
      args: [
        "--no-env-file",
        `--config=${bunConfig}`,
        "add",
        "-g",
        "--ignore-scripts",
        "--registry",
        "https://registry.npmjs.org/",
        "ctx7",
      ],
      cwd: directory,
      env: {
        ...smokeEnvironment(
          env,
          directory,
          [dirname(process.execPath), ...systemExecutables].join(delimiter),
        ),
        BUN_INSTALL: prefix,
      },
      timeoutMs: 45_000,
    }).pipe(
      Effect.flatMap(({ exitCode }) =>
        exitCode === 0
          ? Effect.void
          : Effect.fail(
              fail(
                "public ctx7 installation failed; check registry access without adding credentials",
              ),
            ),
      ),
    ),
  )
  if (Option.isSome(transport)) return yield* install
  yield* Effect.tryPromise(() => createManagedPrefix(prefix)).pipe(
    Effect.mapError(() =>
      fail(
        "could not create a fresh user-owned ctx7 install directory; check the setup destination",
      ),
    ),
  )
  return yield* install.pipe(
    Effect.onError(() =>
      Effect.tryPromise(() => rm(prefix, { recursive: true, force: true })).pipe(Effect.ignore),
    ),
  )
})

/**
 * Why a failed anonymous ctx7 request failed, as a fixed phrase that repeats nothing the service
 * answered. The CLI prints the service's own message, which for the shared monthly allowance names
 * no status code ("Monthly quota exceeded. Create a free API key ...").
 */
const refusalReason = (diagnostic: string) => {
  if (/\bquota\b/i.test(diagnostic)) return "the public usage quota was exceeded"
  if (/\b429\b|rate limit/i.test(diagnostic)) return "the public rate limit was reached"
  if (/\b40[13]\b|unauthori[sz]ed|authentication required/i.test(diagnostic))
    return "anonymous access was refused by the public service"
  return "the launcher or public endpoint did not respond successfully"
}

/** Require a public library lookup and real documentation payload without any current account. */
export const verifyCtx7Anonymous = Effect.fn("verifyCtx7Anonymous")(function* (
  env: Env,
  executable: string,
  cwd: string,
) {
  const shell = yield* Shell
  const transport = yield* Effect.serviceOption(Context7ProbeTransport)
  const run = Option.isSome(transport) ? transport.value.run : liveRun
  let command = executable
  let search = ""
  if (Option.isNone(transport)) {
    if (!absolute(command)) return yield* fail("ctx7 is not at a verified absolute path")
    const pathApi = process.platform === "win32" ? win32 : posix
    const paths = [
      command,
      yield* Effect.tryPromise(() => realpath(command)).pipe(
        Effect.mapError(() => fail("could not verify the ctx7 launcher path")),
      ),
    ]
    const excluded = toolPathExclusions(pathApi, cwd, {
      includeCheckout: true,
      home: homeDirectory(env),
    })
    if (
      excluded === undefined ||
      !isOutsideToolCheckouts(pathApi, paths) ||
      paths.some((candidate) =>
        excluded.some((root) => {
          const within = relative(root, candidate)
          return (
            within === "" ||
            (within !== ".." &&
              !within.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) &&
              !isAbsolute(within))
          )
        }),
      )
    )
      return yield* fail("ctx7 resolves inside the checkout; use a trusted installation")
    const node = yield* shell.which("node", { strict: { cwd, excludeCheckout: true } })
    if (Option.isNone(node) || !absolute(node.value))
      return yield* fail("a trusted Node.js installation is required for the ctx7 check")
    const realNode = yield* Effect.tryPromise(() => realpath(node.value)).pipe(
      Effect.mapError(() => fail("could not verify the Node.js launcher path for ctx7")),
    )
    if (!isOutsideToolCheckouts(pathApi, [node.value, realNode]))
      return yield* fail("a trusted Node.js installation is required for the ctx7 check")
    search = [dirname(node.value), ...systemExecutables].join(delimiter)
    // Keep the launcher path (a managed shim can depend on its location), not a lookup of its name.
    command = paths[0]!
  }
  return yield* inScratch((directory) =>
    Effect.gen(function* () {
      const verifiedEnv = smokeEnvironment(env, directory, search)
      const invoke = (label: string, args: ReadonlyArray<string>) =>
        run({ executable: command, args, cwd: directory, env: verifiedEnv }).pipe(
          Effect.flatMap((result) => {
            if (result.exitCode === 0) return Effect.succeed(result.stdout)
            const diagnostic = result.stderr
            if (diagnostic === "ctx7 operation timed out")
              return Effect.fail(fail(`anonymous ctx7 ${label} timed out`))
            return Effect.fail(fail(`anonymous ctx7 ${label} failed: ${refusalReason(diagnostic)}`))
          }),
        )
      const version = (yield* invoke("version check", ["--version"])).trim()
      if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)*$/.test(version))
        return yield* fail("ctx7 did not report a recognized CLI version")
      const libraries = yield* Schema.decodeUnknownEffect(Libraries)(
        yield* invoke("library lookup", ["library", "react", "useState React 19 API", "--json"]),
      ).pipe(Effect.mapError(() => fail("anonymous ctx7 lookup did not return library JSON")))
      if (!libraries.some(({ id }) => id === knownLibrary))
        return yield* fail("anonymous ctx7 lookup did not resolve the expected public library")
      const docs = yield* Schema.decodeUnknownEffect(Docs)(
        yield* invoke("documentation query", ["docs", knownLibrary, docsQuestion, "--json"]),
      ).pipe(Effect.mapError(() => fail("anonymous ctx7 query did not return documentation JSON")))
      const hasAnswer = (text: string) => /\buseState\b/.test(text)
      if (
        docs["error"] ||
        !(
          docs.infoSnippets.some(({ content }) => hasAnswer(content)) ||
          docs.codeSnippets.some(({ codeList }) => codeList.some(({ code }) => hasAnswer(code)))
        )
      )
        return yield* fail("anonymous ctx7 query returned no matching documentation")
      return version
    }),
  )
})
