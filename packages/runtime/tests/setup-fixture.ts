import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect, Layer, Option } from "effect"

import { PiProbeTransport, type PiProbeRequest } from "../../core/src/setup/pi-host.ts"
import { applyDefaults } from "../src/setup/json-file.ts"
import { userSettingsDefaults } from "../src/setup/settings.ts"
import { Shell, type ShellResult } from "../src/setup/shell.ts"

/** The reproducible Pi host in bun.lock. This is not a production compatibility requirement. */
export const PI_TEST_HOST_VERSION = "1.5.0"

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
 * Writes the user settings of a Claude Code folder with every required key set, and the git
 * recommendation answered with `includeGitInstructions: false` unless `gitAnswered` is false.
 */
export const writeCompleteSettings = async (
  claudeDirectory: string,
  options: { readonly gitAnswered?: boolean } = {},
): Promise<string> => {
  await mkdir(claudeDirectory, { recursive: true })
  const file = join(claudeDirectory, "settings.json")
  const choices = options.gitAnswered === false ? {} : { gitInstructions: "apply" as const }
  await writeFile(
    file,
    JSON.stringify(applyDefaults({}, userSettingsDefaults("1h", choices)).merged),
  )
  return file
}

/**
 * Makes a home directory look set up: `ctx7` in Bun's global bin directory, the required keys in
 * the user settings and the git recommendation answered. The SessionStart hook then adds no setup
 * line.
 */
export const completeSetup = async (home: string): Promise<void> => {
  await installPrograms(home)
  await writeCompleteSettings(join(home, ".claude"))
}

/** The report lines on `rg` and `fd`, which the tests of the other steps leave out. */
const SEARCH_LINE = /^(?:ok {3}|= |~ )(?:rg|fd): /

/**
 * A report without its `rg` and `fd` lines, for the tests of the other steps; search-tools.test.ts
 * asserts those lines.
 */
export const withoutSearchTools = <T extends { readonly lines: ReadonlyArray<string> }>(
  report: T,
): T => ({ ...report, lines: report.lines.filter((line) => !SEARCH_LINE.test(line)) })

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
