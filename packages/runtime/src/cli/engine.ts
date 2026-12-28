import { constants, fstatSync, type Stats } from "node:fs"
import { open, stat } from "node:fs/promises"
import { resolve } from "node:path"

import { UnknownRecord } from "@holyagent/core/domain/errors.ts"
import { type AgentHost, type HostWords, wordsFor } from "@holyagent/core/domain/host.ts"
import { AssignmentId, IntentId } from "@holyagent/core/domain/ids.ts"
import { mainScript } from "@holyagent/core/platform/index.ts"
import { withAnswers } from "@holyagent/core/state/answers.ts"
import { StateIo } from "@holyagent/core/state/errors.ts"
import { stateDirectory } from "@holyagent/core/state/layout.ts"
import { Session, WorkTree } from "@holyagent/core/state/local.ts"
import { sessionOf } from "@holyagent/core/state/reminders.ts"
import { updateState } from "@holyagent/core/state/store.ts"
import { resolveState } from "@holyagent/core/state/tree.ts"
import { Cause, Effect, Schema } from "effect"

import { PI_PROJECT_FLAG, projectOf } from "../hooks/pi-project.ts"
import type { SetupResult } from "../setup/tui/result-file.ts"
import type { PublicHelp, TerminalOutputLine } from "../setup/tui/types.ts"
import { encodeRecord } from "../toon.ts"
import { vcsLive } from "../vcs/live.ts"
import type { adaptAgentInput, agentInputHelp } from "./agent-input.ts"
import { INPUT_FLAG, parseArgs, stringFlag } from "./args.ts"
import { agentHostOf, loadConfig } from "./config.ts"
import { decodeInputValueBy, decodeJsonInputBy, readInputBy, readReport } from "./context.ts"
import { describeFailure, plainText, StdinMissing, Usage } from "./errors.ts"
import { suggestCommands } from "./suggest.ts"
import {
  Bare,
  type Call,
  type CliSurface,
  type Command,
  type Host,
  Passed,
  Presented,
  Streamed,
  Verbatim,
  WithTrailer,
} from "./types.ts"
import { cliVersion, shownVersion } from "./version.ts"

/** What one run prints and the exit code it ends with. */
export interface Result {
  readonly stdout: string
  readonly stderr: string
  readonly code: number
  /**
   * The `_tag` of the error the run failed with, for the telemetry record, which keeps it only when
   * it is a listed name (see `errorName`). Never the message.
   */
  readonly errorTag?: string
  /** Public setup presentation data, separate from its plain stdout. */
  readonly setupResult?: SetupResult
  /** Extra layout information for bare public help, independent of its plain stdout. */
  readonly publicHelp?: PublicHelp
  /** The toned lines of a result the public surface presents, whose plain text is `stdout`. */
  readonly presented?: ReadonlyArray<TerminalOutputLine>
}

export { encodeRecord } from "../toon.ts"

/** Renders a structured command result and its optional plain-text trailer. */
export const renderRecord = (output: unknown): string =>
  output instanceof WithTrailer
    ? `${encodeRecord(output.fields)}\n${plainText(output.label)}:\n${plainText(output.text)}\n`
    : `${encodeRecord(output)}\n`

const toon = (output: unknown, code = 0): Result => ({
  stdout: `${encodeRecord(output)}\n`,
  stderr: "",
  code,
})

/** The command with the help text of a host's `words`. */
const forWords = (command: Command, words: HostWords): Command =>
  command.forHost === undefined ? command : { ...command, ...command.forHost(words) }

const help = (command: Command, words: HostWords): string => {
  const { usage, summary, input, output, notes, flags } = forWords(command, words)
  return [
    `${usage}  ${summary}`,
    ...(input === undefined
      ? []
      : [`${INPUT_FLAG in flags ? "input (--input '<json>' or stdin)" : "stdin"}: ${input}`]),
    ...(output === undefined ? [] : [`stdout: ${output}`]),
    ...(notes ?? []).map((note) => `note: ${note}`),
  ].join("\n")
}

/**
 * What one entry supplies besides `argv` and the host: the commands of its surface in the order the
 * help lists them, and the modules only some surfaces use. An entry names exactly what its surface
 * runs, so it loads no more of the CLI than that: a hook never loads the setup screen.
 */
export interface Profile {
  /** The commands the surface can run. */
  readonly commands: ReadonlyArray<Command>
  /** The input adapters of the agent surface, which cannot run without them. */
  readonly agent?: {
    readonly adapt: typeof adaptAgentInput
    readonly help: typeof agentInputHelp
  }
  /** The presentation of the public surface, which cannot run without it. */
  readonly publicView?: {
    readonly isSetupResult: (output: unknown) => output is SetupResult
    readonly render: (result: SetupResult) => string
    readonly commandHelp: (command: Command) => string
  }
}

/** The commands a host's help lists: those that name no hosts, or name this one. */
const listed = (commands: ReadonlyArray<Command>, host: AgentHost) =>
  commands.filter((command) => command.hosts === undefined || command.hosts.includes(host))

const topHelp = (commands: ReadonlyArray<Command>, words: HostWords, surface: CliSurface): string =>
  [
    ...(surface === "public"
      ? [
          "Manage your HolyAgent installation.",
          "Run `holyagent setup` in a terminal to choose integrations.",
          "Run holyagent <command> [options].",
        ]
      : [
          "Run holyagent <command> [args]. Give JSON with --input '<json>' or stdin; results use TOON.",
          "Errors go to stderr with a hint: line. Exit codes: 2 for usage, 3 for refused work, 4 for state or I/O failure.",
        ]),
    ...(surface === "public"
      ? commands
          .filter(({ path }) => path.length === 1)
          .map(({ path, summary }) => `  ${path.join(" ").padEnd(10)}${summary}`)
      : commands.map((command) => {
          const { usage, summary } = forWords(command, words)
          return `${usage}  ${summary}`
        })),
    "Run holyagent help [command] for details.",
  ].join("\n")

const agentCommandHelp = (
  entry: Command,
  words: HostWords,
  detailed: boolean,
  inputHelp: NonNullable<Profile["agent"]>["help"],
) => {
  const command = forWords(entry, words)
  const path = command.path.join(" ")
  const flags = inputHelp(command.path)
  const usage = flags?.usage ?? command.usage
  const output =
    path === "assignment dispatch"
      ? "One TOON document. Use the decoded prompt field as the specialist prompt."
      : command.output
  const notes =
    path === "assignment reports"
      ? [
          "Pass the path of a regular workflow journal or supported session file.",
          "The returned paths can be passed as --report-file to assignment close.",
          ...(words.reportsNote === undefined ? [] : [words.reportsNote]),
        ]
      : (flags?.notes ?? command.notes)
  const summary =
    path === "assignment close"
      ? "Finish an Assignment using the specialist's report file and optionally accept its evidence"
      : path === "assignment accept"
        ? "Accept an Assignment using its stored report or a corrected report file"
        : command.summary
  return {
    usage,
    summary,
    ...(detailed && output !== undefined ? { output } : {}),
    ...(detailed && notes !== undefined ? { notes: notes.map(agentCommandNames) } : {}),
  }
}

// `settings` and `--help` exist in both programs, so the shared text names the person's and the
// agent's copy names its own. Every other command is written with the one program that has it.
const agentCommandNames = (text: string) =>
  text.replaceAll(/(`|Usage: )holyagent (?=settings\b|--help|<command>)/g, "$1holyagent-cli ")

/**
 * Refuses, as a record nobody has, a first argument that cannot be the id its command takes: the
 * answer is the one a well-formed unknown id gets. `assignment reports` takes a path instead.
 */
const refuseBadId = ([group, action]: ReadonlyArray<string>, id: string | undefined) => {
  if ((group !== "intent" && group !== "assignment") || action === "reports") return Effect.void
  if (id === undefined || Schema.is(group === "intent" ? IntentId : AssignmentId)(id))
    return Effect.void
  return Effect.fail(new UnknownRecord({ kind: group, id }))
}

const showHelp = (
  commands: ReadonlyArray<Command>,
  agent: AgentHost,
  surface: CliSurface,
  profile: Profile,
  env: Host["env"],
  path: ReadonlyArray<string> = [],
): Result => {
  const words = wordsFor(agent, env)
  // A group (even one with a single subcommand) lists summaries; a command's own help has notes.
  const detailed = commands.length === 1 && commands[0]?.path.length === path.length
  if (surface === "agent" && profile.agent !== undefined) {
    const inputHelp = profile.agent.help
    return toon({
      usage:
        path.length === 0
          ? "holyagent-cli <command> [flags]"
          : `holyagent-cli ${path.join(" ")} --help`,
      commands: commands.map((command) => agentCommandHelp(command, words, detailed, inputHelp)),
      ...(path.length > 0 && !detailed && commands.length > 0
        ? { notes: [`Run holyagent-cli help ${path.join(" ")} <command> for its details.`] }
        : {}),
      ...(path.length === 0
        ? {
            notes: [
              "Run holyagent-cli help <command> for its flags.",
              "Give --project <dir> before the command to select a different working directory.",
              "Exit codes: 2 for invalid input, 3 for refused operations, 4 for state or I/O errors.",
            ],
          }
        : {}),
    })
  }
  const output =
    path.length === 0
      ? topHelp(commands, words, surface)
      : [
          ...commands.map((command) => {
            const resolved = forWords(command, words)
            if (!detailed) return `${resolved.usage}  ${resolved.summary}`
            return surface === "public" && profile.publicView !== undefined
              ? profile.publicView.commandHelp(resolved)
              : help(command, words)
          }),
          ...(detailed ? [] : [`Run holyagent help ${path.join(" ")} <command> for details.`]),
        ].join("\n")
  return { stdout: `${output}\n`, stderr: "", code: 0 }
}

// Public commands normally return formatted reports. Keep future structured results human too;
// the agent and private host protocols still go through their own encoders.
const publicStatus = (value: unknown): string => {
  if (Array.isArray(value)) return value.map((entry) => "- " + publicStatus(entry)).join("\n")
  if (value === null || value === undefined) return ""
  if (typeof value === "string") return plainText(value)
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint")
    return String(value)
  if (typeof value !== "object") return ""
  return Object.entries(value)
    .filter(([, entry]) => entry !== undefined)
    .map(([key, entry]) => {
      const label = key.replaceAll(/[-_]|(?=[A-Z])/g, " ").trim()
      const text = publicStatus(entry)
      return `${plainText(label.charAt(0).toUpperCase() + label.slice(1))}: ${text}`
    })
    .join("\n")
}

const agentReportError = (path: string, flag = "--report-file") =>
  new Usage({
    message: `Could not read a nonempty regular ${flag === "--report-file" ? "report " : ""}file at ${path}`,
    hint: `Pass a readable file with ${flag}.`,
  })

// The model can invoke the Bun bundle directly. A redirected /dev/stdin may look like a regular
// file. Compare the actual descriptor so alternate spellings and symlinks also refuse it.
const aliasesStdin = (file: Stats) =>
  Effect.try({ try: () => fstatSync(0), catch: () => undefined }).pipe(
    Effect.map((stdin) => stdin.isFile() && stdin.dev === file.dev && stdin.ino === file.ino),
    Effect.orElseSucceed(() => false),
  )

const readAgentReport = (path: string, flag?: string) =>
  Effect.gen(function* () {
    const fail = () => agentReportError(path, flag)
    const file = yield* Effect.tryPromise({ try: () => stat(path), catch: fail })
    if (!file.isFile() || (yield* aliasesStdin(file))) return yield* fail()
    return yield* Effect.acquireUseRelease(
      Effect.tryPromise({
        try: () => open(path, constants.O_RDONLY | constants.O_NONBLOCK),
        catch: fail,
      }),
      (handle) =>
        Effect.gen(function* () {
          const opened = yield* Effect.tryPromise({ try: () => handle.stat(), catch: fail })
          if (!opened.isFile() || (yield* aliasesStdin(opened))) return yield* fail()
          const contents = yield* Effect.tryPromise({
            try: () => handle.readFile("utf8"),
            catch: fail,
          })
          if (contents.trim() === "") return yield* fail()
          return contents
        }),
      (handle) => Effect.tryPromise(() => handle.close()).pipe(Effect.ignore),
    )
  })

const missingReport = Effect.fail(new StdinMissing({ reason: "no report file was given" }))

const callFor = (
  args: Call["args"],
  host: Host,
  emit: Call["emit"],
  command: Command,
  surface: CliSurface,
  input: unknown,
  report: string | undefined,
  fileFlag = "--report-file",
) =>
  Effect.gen(function* () {
    // A stateless command never reads the state, so a git failure must not stop it.
    const { root, directory, resolved } =
      command.stateless === true
        ? { root: host.cwd, directory: stateDirectory(host.cwd), resolved: undefined }
        : yield* resolveState(
            host.cwd,
            host.env,
            command.core === true
              ? "peek"
              : typeof command.state === "function"
                ? command.state(args)
                : (command.state ?? "ifPresent"),
            // A hook runs at session start and on every launch, where a network wait is not worth it.
            command.core !== true && command.path[0] !== "hook",
          )
    const inline = stringFlag(args, INPUT_FLAG)
    const inputBy: Call["inputBy"] = (pick) => {
      if (surface !== "agent") return readInputBy(host, pick, inline)
      if (input !== undefined) return decodeInputValueBy(input, pick, "flags")
      return report === undefined ? missingReport : decodeJsonInputBy(report, pick, fileFlag)
    }
    return {
      args,
      surface,
      cwd: host.cwd,
      env: host.env,
      root,
      directory,
      update: (transition) => updateState(directory, transition, host.env, undefined, resolved),
      config: loadConfig(host.env, root),
      text:
        surface === "agent"
          ? report === undefined
            ? missingReport
            : Effect.succeed(report)
          : readReport(host),
      emit,
      vcs: host.vcs ?? vcsLive(root, host.env),
      terminal: surface === "agent" ? undefined : host.terminal,
      t3Workflow: surface === "public" || (host.t3Workflow ?? false),
      installedPackageRoot: surface === "public" ? host.installedPackageRoot : undefined,
      packageManifest: host.packageManifest,
      setupTui: host.setupTui,
      input: (schema) => inputBy(() => schema),
      inputBy,
    } satisfies Call
  })

// A host setting that cannot be read is no reason to lose the failure being reported or the help
// being asked for: Claude's words stand in for it. Commands that load the config still refuse it.
const hostForText = (env: Host["env"]) =>
  agentHostOf(env).pipe(Effect.orElseSucceed((): AgentHost => "claude"))

/**
 * `help` is `--help` as a word: alone it is the top help, and `help assignment close` is that
 * command's.
 */
const asFlag = (argv: ReadonlyArray<string>): ReadonlyArray<string> =>
  argv[0] === "help" ? (argv.length === 1 ? ["--help"] : [...argv.slice(1), "--help"]) : argv

const isHelp = (arg: string | undefined) => arg === "--help" || arg === "-h"
const requestsHelp = (args: ReadonlyArray<string>) =>
  args.slice(0, args.indexOf("--") < 0 ? args.length : args.indexOf("--")).some(isHelp)

const noninteractiveEnvironment = (env: Host["env"]): Host["env"] => ({
  ...env,
  NO_COLOR: "1",
  FORCE_COLOR: "0",
  CLICOLOR_FORCE: "0",
  GIT_TERMINAL_PROMPT: "0",
  GIT_ASKPASS: "",
  GIT_EDITOR: "false",
  GCM_INTERACTIVE: "never",
  GH_PROMPT_DISABLED: "1",
  SSH_ASKPASS_REQUIRE: "never",
})

const projectContext = (given: ReadonlyArray<string>, host: Host, surface: CliSurface) =>
  Effect.gen(function* () {
    if (surface === "host") return { argv: given, host }
    const { directory, rest } = projectOf(given)
    if (given[0] !== PI_PROJECT_FLAG) return { argv: given, host }
    if (directory === undefined || directory.trim() === "" || directory.startsWith("--"))
      return yield* new Usage({
        message: "Missing project directory",
        hint: `Give a directory after ${PI_PROJECT_FLAG}.`,
      })
    const cwd = resolve(host.cwd, directory)
    const location = yield* Effect.tryPromise({
      try: () => stat(cwd),
      catch: (cause) => new StateIo({ path: cwd, cause }),
    })
    if (!location.isDirectory())
      return yield* new Usage({
        message: `Project is not a directory: ${cwd}`,
        hint: `Give a directory after ${PI_PROJECT_FLAG}.`,
      })
    return { argv: rest, host: { ...host, cwd } }
  })

const execute = (
  given: ReadonlyArray<string>,
  initialHost: Host,
  surface: CliSurface,
  profile: Profile,
) =>
  Effect.gen(function* () {
    // An entry that runs a surface supplies what the surface needs; a missing port is a defect.
    const agentPorts = surface === "agent" ? profile.agent : undefined
    if (
      (surface === "agent" && agentPorts === undefined) ||
      (surface === "public" && profile.publicView === undefined)
    )
      return yield* Effect.die(new Error(`the ${surface} surface has no ports in this entry`))
    const { argv: projectArgs, host } = yield* projectContext(given, initialHost, surface)
    const request = asFlag(projectArgs)
    const argv =
      surface === "public" && request[0] === "install" ? ["setup", ...request.slice(1)] : request
    const [first, second] = argv
    const commands = profile.commands
    if (first === undefined || isHelp(first)) {
      const agent = yield* hostForText(host.env)
      const visible = listed(commands, agent)
      const result = showHelp(visible, agent, surface, profile, host.env)
      return surface === "public" && given.length === 0
        ? {
            ...result,
            publicHelp: {
              commands: visible.flatMap((command) => {
                const [name] = command.path
                return command.path.length === 1 && name !== undefined && name !== "setup"
                  ? [{ name, summary: forWords(command, wordsFor(agent, host.env)).summary }]
                  : []
              }),
            },
          }
        : result
    }
    // `version` is read as `--version` where no command is named so, because agents type it.
    if (
      first === "--version" ||
      first === "-v" ||
      (first === "version" && !commands.some(({ path }) => path[0] === "version"))
    ) {
      if (surface === "agent" && argv.length > 1)
        return yield* new Usage({
          message: "The version flag takes no arguments",
          hint: "Run holyagent-cli --version.",
        })
      const version = shownVersion(yield* cliVersion(host.packageManifest), mainScript())
      return surface === "agent"
        ? toon({ version })
        : { stdout: `${version}\n`, stderr: "", code: 0 }
    }
    const command = commands.find((candidate) =>
      candidate.path.every((word, index) => argv[index] === word),
    )
    if (command === undefined && surface === "agent") {
      const prefix = isHelp(argv.at(-1)) ? argv.slice(0, -1) : argv
      const children = commands.filter(
        ({ path }) =>
          path.length > prefix.length && prefix.every((word, index) => word === path[index]),
      )
      if (children.length > 0) {
        const agent = yield* hostForText(host.env)
        return showHelp(listed(children, agent), agent, surface, profile, host.env, prefix)
      }
    }
    if (command === undefined) {
      const group = commands.filter((candidate) => candidate.path[0] === first)
      if (group.length > 0 && surface !== "agent" && (argv.length === 1 || requestsHelp(argv))) {
        const agent = yield* hostForText(host.env)
        return showHelp(listed(group, agent), agent, surface, profile, host.env, [first])
      }
      const program = surface === "agent" ? "holyagent-cli" : "holyagent"
      const agent = yield* hostForText(host.env)
      const renamed = commands.find(({ formerly }) => formerly === argv.slice(0, 2).join(" "))
      if (renamed !== undefined)
        return yield* new Usage({
          message: `\`${renamed.formerly}\` is now \`${renamed.path.join(" ")}\``,
          hint: `Run \`${program} ${renamed.path.join(" ")} --help\` for its options.`,
        })
      const suggested = suggestCommands(
        argv,
        listed(commands, agent).map(({ path }) => path),
      )
      const closest = suggested.map((path) => `\`${program} ${path}\``)
      return yield* new Usage({
        message: `Unknown command ${argv.slice(0, 2).join(" ")}`,
        hint: [
          ...(closest.length === 0 ? [] : [`Did you mean ${closest.join(" or ")}?`]),
          group.length > 0
            ? `Run \`${program} ${first} --help\` for its commands.`
            : `Run \`${program} --help\` for the commands.`,
        ].join(" "),
      })
    }
    if (
      surface === "public" &&
      first === "setup" &&
      command.path.length === 1 &&
      second !== undefined &&
      !second.startsWith("-")
    )
      return yield* new Usage({
        message: `setup does not know ${second}`,
        hint: "Choose pi, claude or codex. Run `holyagent setup --help` for options.",
      })
    const provided = argv.slice(command.path.length)
    if (requestsHelp(provided)) {
      const agent = yield* hostForText(host.env)
      return showHelp([command], agent, surface, profile, host.env, command.path)
    }
    const adapted =
      agentPorts === undefined ? undefined : yield* agentPorts.adapt(command.path, provided)
    const rest = adapted?.argv ?? provided
    const usage =
      agentPorts === undefined
        ? command.usage
        : (agentPorts.help(command.path)?.usage ?? command.usage)
    const args =
      command.raw === true
        ? { positionals: rest, flags: {} }
        : yield* parseArgs(rest, command.flags, usage, command.shortFlags, command.renamedFlags)
    const count = args.positionals.length
    if (
      command.raw !== true &&
      count !== command.positionals &&
      !(command.optional && count === command.positionals - 1) &&
      !(command.repeats && count > command.positionals)
    )
      return yield* new Usage({
        message: `Expected ${command.positionals} argument(s), got ${count}`,
        hint: `Usage: ${surface === "agent" ? "holyagent-cli" : "holyagent"} ${usage}`,
      })
    for (const id of command.repeats ? args.positionals : args.positionals.slice(0, 1))
      yield* refuseBadId(command.path, id)
    const emitted: Array<string> = []
    const capture = (text: string) => Effect.sync(() => void emitted.push(text))
    const write = surface === "agent" ? capture : (host.emit ?? capture)
    const emit = (text: string) => write(plainText(text))
    const report =
      adapted?.reportFile === undefined
        ? undefined
        : yield* readAgentReport(resolve(host.cwd, adapted.reportFile), adapted.fileFlag)
    if (surface === "agent" && command.path.join(" ") === "assignment reports") {
      const path = resolve(host.cwd, args.positionals[0] ?? "")
      const source = yield* Effect.tryPromise(() => stat(path)).pipe(
        Effect.orElseSucceed(() => undefined),
      )
      if (source !== undefined && (yield* aliasesStdin(source)))
        return yield* agentReportError(path)
    }
    if (report !== undefined && args.flags["report-json"] === true)
      yield* decodeJsonInputBy(report, () => Schema.Unknown, "--report-file")
    const call = yield* callFor(
      args,
      host,
      emit,
      command,
      surface,
      adapted?.input,
      report,
      adapted?.fileFlag,
    )
    // The Intent in use is kept per work tree and per session: every read and write of the run
    // resolves it from here.
    const output = yield* command
      .run(call)
      .pipe(
        Effect.provideService(WorkTree, call.root),
        Effect.provideService(Session, sessionOf(call.env)),
      )
    const view = profile.publicView
    if (surface === "public" && view !== undefined && view.isSetupResult(output))
      return {
        stdout: view.render(output),
        stderr: "",
        code: output.code,
        setupResult: output,
      }
    if (output instanceof Presented)
      return { stdout: output.text, stderr: "", code: 0, presented: output.lines }
    if (output instanceof Passed) return { stdout: "", stderr: "", code: output.code }
    if (output instanceof Bare)
      return { stdout: `${plainText(output.text)}\n`, stderr: "", code: 0 }
    if (surface === "agent") {
      const stdout = emitted.join("")
      if (output instanceof Verbatim)
        return {
          ...toon(
            { exitCode: output.code, stdout: `${stdout}${output.stdout}`, stderr: output.stderr },
            output.code,
          ),
          ...(output.errorTag === undefined ? {} : { errorTag: output.errorTag }),
        }
      if (output instanceof Streamed)
        return toon({ exitCode: output.code, stdout, stderr: "" }, output.code)
      const hints = adapted?.hints === undefined ? {} : { hints: adapted.hints }
      if (output instanceof WithTrailer)
        return toon({ ...output.fields, ...hints, [output.label]: output.text })
      return toon(
        typeof output === "object" && output !== null && !Array.isArray(output)
          ? { ...output, ...hints }
          : output,
      )
    }
    if (output instanceof Verbatim)
      return {
        stdout: plainText(output.stdout),
        stderr: plainText(output.stderr),
        code: output.code,
        ...(output.errorTag === undefined ? {} : { errorTag: output.errorTag }),
      }
    if (output instanceof Streamed)
      return { stdout: emitted.join(""), stderr: "", code: output.code }
    const stdout = surface === "public" ? publicStatus(output) + "\n" : renderRecord(output)
    return { stdout, stderr: "", code: 0 }
  })

const agentHint = (tag: string, hint: string) => {
  if (tag === "StdinMissing") return "Pass a readable file with --report-file."
  if (tag === "InvalidDraft")
    return "Check the typed flags in the command's --help. Unknown fields are refused."
  if (tag === "InsufficientAcceptance")
    return "Save the corrected specialist report to a regular file and pass it with --report-file to assignment close or assignment accept."
  // A usage line in the error of a command names that command, which the agent ran as holyagent-cli.
  return agentCommandNames(hint).replaceAll("Usage: holyagent ", "Usage: holyagent-cli ")
}

const failed = (error: unknown, env: Host["env"], surface: CliSurface) =>
  hostForText(env).pipe(
    Effect.map((agent): Result => {
      const { tag, message, hint, code } = describeFailure(error, wordsFor(agent, env))
      if (surface === "agent")
        return {
          ...toon({ error: { tag, message, hint: agentHint(tag, hint), code } }, code),
          errorTag: tag,
        }
      if (surface === "public")
        return { stdout: "", stderr: `Error: ${message}\n${hint}\n`, code, errorTag: tag }
      return {
        stdout: "",
        stderr: `error: ${tag}: ${message}\nhint: ${hint}\n`,
        code,
        errorTag: tag,
      }
    }),
  )

/**
 * Runs one command line with the selected presentation and the commands of the entry's `profile`.
 * It returns one result, including exit 2 for invalid input, 3 for a refused operation and 4 for
 * state or I/O errors.
 */
export const runWith = (
  argv: ReadonlyArray<string>,
  host: Host,
  surface: CliSurface,
  profile: Profile,
): Effect.Effect<Result> =>
  execute(
    argv,
    surface === "agent" ? { ...host, env: noninteractiveEnvironment(host.env) } : host,
    surface,
    profile,
  ).pipe(
    withAnswers,
    Effect.catch((error) => failed(error, host.env, surface)),
    Effect.catchCause((cause) =>
      failed({ _tag: "Defect", message: Cause.pretty(cause) }, host.env, surface),
    ),
  )
