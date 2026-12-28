import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { applyDefaults } from "@holyagent/core/setup/json-file.ts"
import { userSettingsDefaults } from "@holyagent/core/setup/settings.ts"
import { Effect, Layer, Option } from "effect"

import { PiProbeTransport, type PiProbeRequest } from "../../core/src/setup/pi-host.ts"
import { Shell, type ShellResult } from "../src/setup/shell.ts"

const PI_PACKAGE = "@earendil-works/pi-coding-agent"

/** The version of the installed Pi host, read from its `package.json`. */
const installedPiVersion = async (): Promise<string> => {
  const entry = Bun.resolveSync(PI_PACKAGE, join(import.meta.dir, "../../integrations/pi"))
  let directory = dirname(entry)
  while (!(await Bun.file(join(directory, "package.json")).exists())) {
    const parent = dirname(directory)
    if (parent === directory) throw new Error(`no package.json above ${entry}`)
    directory = parent
  }
  const { version } = (await Bun.file(join(directory, "package.json")).json()) as {
    version: string
  }
  return version
}

/**
 * The reproducible Pi host in bun.lock, read from the installed package so that an update of the
 * lockfile moves it. This is not a production compatibility requirement.
 */
export const PI_TEST_HOST_VERSION = await installedPiVersion()

/** What the stub `gh` answers; see {@link writeGhStub}. */
export interface GhOptions {
  readonly signedIn?: boolean
  readonly login?: string
  /** What `gh repo create` does: succeed, refuse the name as taken, or fail for another reason. */
  readonly create?: "ok" | "taken" | "denied"
  /** The account's holyagent-telemetry repository: none (the default), private or public. */
  readonly repository?: "none" | "private" | "public"
  /** The machine folders under `events/` of that repository; none leaves it without records. */
  readonly machines?: ReadonlyArray<string>
}

/**
 * A `gh` that answers like the real one for the calls setup makes, and logs each call's arguments
 * to `gh.log` in the home so a test can see what ran. POSIX only: the shell script is the program.
 * It goes in `<home>/bin`, which the test puts on the search path.
 */
export const writeGhStub = async (home: string, options: GhOptions = {}) => {
  const { signedIn = true, login = "octo", create = "ok", repository = "none" } = options
  const machines = options.machines ?? []
  const log = join(home, "gh.log")
  const creation = {
    ok: `echo "https://github.com/$3"; exit 0`,
    taken: `echo "GraphQL: Name already exists on this account (createRepository)" >&2; exit 1`,
    denied: `echo "HTTP 403: Resource not accessible by personal access token" >&2; exit 1`,
  }[create]
  const view =
    repository === "none"
      ? `echo "GraphQL: Could not resolve to a Repository with the name '${login}/holyagent-telemetry'. (repository)" >&2; exit 1`
      : `echo "https://github.com/${login}/holyagent-telemetry ${repository === "private"}"; exit 0`
  const events =
    machines.length === 0
      ? `echo "gh: Not Found (HTTP 404)" >&2; exit 1`
      : `printf '%s\\n' ${machines.map((id) => `'${id}'`).join(" ")}; exit 0`
  const script = [
    "#!/bin/sh",
    `printf '%s\\n' "$*" >> '${log}'`,
    'case "$1" in',
    "  auth)",
    signedIn
      ? "    exit 0 ;;"
      : `    echo "You are not logged into any GitHub hosts. To log in, run: gh auth login" >&2; exit 1 ;;`,
    `  api) case "$*" in *contents/events*) ${events} ;; *) echo '${login}'; exit 0 ;; esac ;;`,
    `  repo) case "$2" in view) ${view} ;; *) ${creation} ;; esac ;;`,
    "esac",
    "exit 64",
    "",
  ].join("\n")
  const file = join(home, "bin", "gh")
  await writeFile(file, script)
  await chmod(file, 0o755)
  return async (): Promise<ReadonlyArray<string>> =>
    (await Bun.file(log).exists()) ? (await Bun.file(log).text()).trim().split("\n") : []
}

/** The file name a program has in a bin directory: Windows finds programs by extension. */
export const programName = (name: string): string =>
  process.platform === "win32" ? `${name}.exe` : name

/** Puts an empty, executable `ctx7` file in Bun's global bin directory of a home. */
export const installPrograms = async (home: string): Promise<string> => {
  const bin = join(home, ".bun", "bin")
  await mkdir(bin, { recursive: true })
  await writeFile(join(bin, programName("ctx7")), "", { mode: 0o755 })
  return bin
}

/**
 * Writes the user settings of a Claude Code folder with every required key set, and no
 * `includeGitInstructions`, which setup leaves out unless the user chooses to drop Claude Code's
 * git instructions, and an answer on how long to keep the history. With `cloud`, the keys of a
 * claude.ai cloud session: no marketplace and plugin entries, unless a `dev` or exact-version
 * `channel` loads its own plugin.
 */
export const writeCompleteSettings = async (
  claudeDirectory: string,
  options: { readonly cloud?: boolean; readonly channel?: string } = {},
): Promise<string> => {
  await mkdir(claudeDirectory, { recursive: true })
  const file = join(claudeDirectory, "settings.json")
  await writeFile(
    file,
    JSON.stringify(
      applyDefaults(
        {},
        userSettingsDefaults(
          "1h",
          { historyDays: 30 },
          options.cloud === true,
          false,
          options.channel,
        ),
      ).merged,
    ),
  )
  return file
}

/**
 * Saves the person's answer about recording in the user config of a home, as setup's telemetry
 * questions do: `telemetry.enable` is then a boolean there, and the SessionStart hook no longer
 * asks.
 */
export const answerTelemetry = async (
  home: string,
  enable = true,
  extra: Readonly<Record<string, unknown>> = {},
): Promise<void> => {
  await mkdir(join(home, ".holyagent"), { recursive: true })
  await writeFile(
    join(home, ".holyagent", "config.json"),
    JSON.stringify({ telemetry: { enable }, ...extra }),
  )
}

/** What a cloud setup run of the claude.ai environment's script leaves in the shared home. */
export interface CloudRunFixture {
  /** The channel the run recorded; null while none is chosen. Defaults to `latest`. */
  readonly channel?: string | null
  /** The `!` lines of its failed steps. */
  readonly failed?: ReadonlyArray<string>
  readonly version?: string
}

/**
 * Writes the record a cloud setup run leaves in `~/.holyagent/cloud-setup.json`, as the script line
 * of the environment does before Claude Code starts. A clean one with a channel adds nothing to the
 * SessionStart line.
 */
export const writeCloudRun = async (home: string, run: CloudRunFixture = {}): Promise<void> => {
  await mkdir(join(home, ".holyagent"), { recursive: true })
  await writeFile(
    join(home, ".holyagent", "cloud-setup.json"),
    JSON.stringify({
      at: "2026-12-12T00:00:00.000Z",
      version: run.version ?? "0.5.0",
      channel: run.channel === undefined ? "latest" : run.channel,
      failed: run.failed ?? [],
    }),
  )
}

/**
 * Makes a home directory look set up: `ctx7` in Bun's global bin directory, the required keys in
 * the user settings, the answer about telemetry in the user config and the record of a clean cloud
 * setup run. The SessionStart hook then adds no setup line.
 */
export const completeSetup = async (home: string): Promise<void> => {
  await installPrograms(home)
  await writeCompleteSettings(join(home, ".claude"))
  // The release channel a cloud session is asked for is saved too, so a cloud test finds nothing open.
  await answerTelemetry(home, true, { releaseChannel: "latest" })
  // A clean cloud setup run, so a test that runs in a cloud container (or sets
  // CLAUDE_CODE_REMOTE) finds the environment's script as done as the settings.
  await writeCloudRun(home)
}

/** A temporary directory, removed by the returned function. */
export const scratch = async (prefix: string) => {
  const directory = await mkdtemp(join(tmpdir(), prefix))
  return { directory, remove: () => rm(directory, { recursive: true, force: true }) }
}

/** One command the fake shell was asked to run. */
export interface Ran {
  readonly command: string
  readonly args: ReadonlyArray<string>
  readonly line: string
  /** The working directory the command was asked to run in. */
  readonly cwd: string
  /** Explicit child-only environment, when the caller supplied it. */
  readonly env?: Readonly<Record<string, string | undefined>>
}

/** A successful CLI/RPC reply for a fixture whose host is not the subject under test. */
export const fixturePiProbe = ({ args, stdin }: PiProbeRequest): ShellResult => ({
  exitCode: 0,
  stderr: "",
  stdout:
    args[0] === "--version"
      ? PI_TEST_HOST_VERSION
      : args[0] === "--help"
        ? "pi install <source> [-l]\npi remove <source> [-l]\n--mode --extension --offline --no-session --no-extensions --no-approve --no-skills"
        : stdin === undefined
          ? ""
          : [
              {
                id: "ha-state",
                type: "response",
                command: "get_state",
                success: true,
                data: { sessionId: "fixture", isStreaming: false },
              },
              {
                id: "ha-commands",
                type: "response",
                command: "get_commands",
                success: true,
                data: { commands: [{ name: "holyagent-compatibility-probe" }] },
              },
            ]
              .map((response) => JSON.stringify(response))
              .join("\n"),
})

/** A fake executable for tests using the real public setup process transport. */
export const writePiProbeExecutable = async (bin: string) => {
  const result = (args: ReadonlyArray<string>, stdin?: string) =>
    fixturePiProbe({
      executable: "pi",
      args,
      cwd: bin,
      env: {},
      ...(stdin === undefined ? {} : { stdin }),
    }).stdout
  const version = result(["--version"])
  const help = result(["--help"])
  const rpc = result(["--mode"], "request")
  const script =
    process.platform === "win32"
      ? [
          "@echo off",
          'if "%~1"=="--version" goto version',
          'if "%~1"=="--help" goto help',
          'if "%~1"=="--mode" goto rpc',
          "exit /b 0",
          ":version",
          "echo " + version,
          "exit /b 0",
          ":help",
          ...help
            .replaceAll("<source>", "source")
            .split("\n")
            .map((line) => "echo " + line),
          "exit /b 0",
          ":rpc",
          ...rpc.split("\n").map((line) => "echo " + line),
          "exit /b 0",
        ].join("\r\n")
      : '#!/bin/sh\ncase "$1" in\n' +
        "--version) printf '%s\\n' '" +
        version +
        "' ;;\n" +
        "--help) printf '%s\\n' '" +
        help +
        "' ;;\n" +
        "--mode) printf '%s\\n' '" +
        rpc +
        "' ;;\nesac\n"
  await mkdir(bin, { recursive: true })
  await writeFile(join(bin, process.platform === "win32" ? "pi.cmd" : "pi"), script, {
    mode: 0o755,
  })
}

const packageCommands: Readonly<Record<string, string>> = { ctx7: "ctx7" }

/**
 * A fake {@link Shell} that records every `run` and knows which commands are on PATH. A `bun add -g
 * <package>` makes the package's command available, like the real one. `respond` overrides the
 * result of a command line.
 */
export const fakeShell = (options: {
  readonly commands: ReadonlyArray<string>
  /** Commands found only in Bun's global bin directory, not on PATH. */
  readonly bunBinCommands?: ReadonlyArray<string>
  readonly respond?: (line: string) => Partial<ShellResult> | undefined
  /** Override one isolated Pi compatibility subprocess independently of other shell commands. */
  readonly piProbe?: (request: PiProbeRequest) => Partial<ShellResult> | undefined
}) => {
  const available = new Set(options.commands)
  const inBunBin = new Set(options.bunBinCommands ?? [])
  const calls: Array<Ran> = []
  const shell = Layer.succeed(
    Shell,
    Shell.of({
      which: (command, whichOptions) =>
        Effect.succeed(
          available.has(command)
            ? Option.some(`/fake/bin/${command}`)
            : whichOptions?.includeBunBin && inBunBin.has(command)
              ? Option.some(`/fake/.bun/bin/${command}`)
              : Option.none(),
        ),
      run: (command, args, runOptions) =>
        Effect.sync(() => {
          const line = [command, ...args].join(" ")
          calls.push({
            command,
            args,
            line,
            cwd: runOptions.cwd,
            ...(runOptions.env === undefined ? {} : { env: runOptions.env }),
          })
          const result = { exitCode: 0, stdout: "", stderr: "", ...options.respond?.(line) }
          const add = command === "bun" ? args.indexOf("add") : -1
          const global = add >= 0 && args[add + 1] === "-g" ? args[add + 2] : undefined
          const installed = global === undefined ? undefined : packageCommands[global]
          if (installed !== undefined && result.exitCode === 0) available.add(installed)
          return result
        }),
    }),
  )
  const probe = Layer.succeed(
    PiProbeTransport,
    PiProbeTransport.of({
      fixturePath: () => (available.has("pi") ? "/fake/bin/pi" : undefined),
      run: (request) =>
        Effect.sync(() => {
          const { args, cwd, env } = request
          const line = ["pi", ...args].join(" ")
          calls.push({ command: "pi", args, cwd, env, line })
          return {
            ...fixturePiProbe(request),
            ...options.respond?.(line),
            ...options.piProbe?.(request),
          }
        }),
    }),
  )
  const layer = Layer.merge(shell, probe)
  return { layer, calls, lines: () => calls.map((call) => call.line) }
}

/** A token as opencode browse stores it: 43 base64url characters. */
const BROWSE_TOKEN = "A".repeat(43)

/** When the fixture browser was last seen, in milliseconds since the epoch. */
export const BROWSE_LAST_SEEN = 1_700_000_000_000
/** How doctor and setup print {@link BROWSE_LAST_SEEN}. */
export const BROWSE_LAST_SEEN_TEXT = "2023-11-14T22:13:20.000Z"

/**
 * Makes opencode browse look paired in a home directory: one browser, `Chrome`, in the file browse
 * keeps under `.local/share/browse`, where it looks when no variable relocates it.
 */
export const writeBrowsePairing = async (home: string): Promise<string> => {
  const file = join(home, ".local", "share", "browse", "browser-tokens.json")
  await mkdir(join(home, ".local", "share", "browse"), { recursive: true })
  await writeFile(
    file,
    JSON.stringify({
      Default: {
        token: BROWSE_TOKEN,
        pairedAt: 1_699_000_000_000,
        lastSeen: BROWSE_LAST_SEEN,
        id: "chrome-laptop",
        name: "Chrome",
      },
    }),
  )
  return file
}
