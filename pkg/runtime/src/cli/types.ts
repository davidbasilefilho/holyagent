import type { ExecutionConfig } from "@holyagent/core/domain/directive.ts"
import type { InvalidDraft } from "@holyagent/core/domain/errors.ts"
import type { AgentHost, HostWords } from "@holyagent/core/domain/host.ts"
import type { Env } from "@holyagent/core/setup/environment.ts"
import type { Snapshot, StateChange, updateState } from "@holyagent/core/state/store.ts"
import type { Ensure } from "@holyagent/core/state/tree.ts"
import type { Git } from "@holyagent/core/vcs/git.ts"
import type { GitHub } from "@holyagent/core/vcs/github.ts"
import type { Effect, Layer, Schema } from "effect"

import type { Shell } from "../setup/shell.ts"
import type { TuiUnavailable } from "../setup/tui/load.ts"
import type { Terminal } from "../setup/tui/session.ts"
import type { SetupTuiModule, TerminalOutputLine } from "../setup/tui/types.ts"
import type { FlagSpec, Parsed } from "./args.ts"
import type { StdinMissing, Usage } from "./errors.ts"

/**
 * A result with text the caller copies as it is. The agent surface encodes it as a TOON string
 * field. The retained host protocol prints it verbatim after a line with the label.
 */
export class WithTrailer {
  /** Builds a result from its TOON fields, the trailer label and the verbatim text. */
  constructor(
    readonly fields: Readonly<Record<string, unknown>>,
    readonly label: string,
    readonly text: string,
  ) {}
}

/**
 * A result printed as one bare line of text on every surface, with no TOON record around it, so a
 * shell captures it in a variable (`id=$(holyagent-cli assignment create ... --id-only)`).
 */
export class Bare {
  /** Builds a result from the line to print. */
  constructor(readonly text: string) {}
}

/**
 * A result with its own stdout, stderr and exit code. The agent surface encodes them in TOON; the
 * public and retained host surfaces use the streams directly.
 */
export class Verbatim {
  /**
   * Builds a result from the text of stdout and stderr and the exit code, and the `_tag` of the
   * error it reports when it reports one (kept in the telemetry record by name only).
   */
  constructor(
    readonly stdout: string,
    readonly stderr: string,
    readonly code: number,
    readonly errorTag?: string,
  ) {}
}

/**
 * A result the public surface shows as toned lines: plain text where the output is not a colour
 * terminal, the lines in the setup interface's palette where it is. The agent surface and the
 * retained host protocol never get one; a command returns its record there (see `Call.surface`).
 */
export class Presented {
  /** Builds a result from its lines. */
  constructor(readonly lines: ReadonlyArray<TerminalOutputLine>) {}

  /** The lines as plain text, one per line, ending with a newline. */
  get text(): string {
    return `${this.lines.map(({ text }) => text).join("\n")}\n`
  }
}

/**
 * What a command returns after it printed its own lines through {@link Call.emit}: nothing is
 * encoded, and the run ends with this exit code.
 */
export class Streamed {
  /** Ends the run with the exit code. */
  constructor(readonly code: number) {}
}

/**
 * What a command returns whose child wrote straight to this process's output: nothing is encoded or
 * added on any surface, and the run ends with this exit code.
 */
export class Passed {
  /** Ends the run with the exit code. */
  constructor(readonly code: number) {}
}

/** Loads the setup interface, printing a notice through `notify` before a first install. */
export type SetupTuiLoader = (
  env: Env,
  notify: (text: string) => Effect.Effect<void>,
) => Effect.Effect<SetupTuiModule, TuiUnavailable, Shell>

/** The human installer, the structured agent CLI, or a retained host protocol. */
export type CliSurface = "public" | "agent" | "host"

/** What the CLI needs from the process it runs in; tests supply their own. */
export interface Host {
  readonly cwd: string
  readonly env: Readonly<Record<string, string | undefined>>
  /** The text on stdin, or StdinMissing when stdin is a terminal. */
  readonly stdin: Effect.Effect<string, StdinMissing>
  /** Writes text to stdout as it happens; without it the text joins the output at the end. */
  readonly emit?: (text: string) => Effect.Effect<void>
  /** Git and GitHub for the `vcs` commands; the real ones when absent. */
  readonly vcs?: Layer.Layer<Git | GitHub>
  /**
   * Whether stdin and stdout are terminals, which decides whether `setup` may show its interface;
   * neither is when absent, so a test or a pipe gets the line-based setup.
   */
  readonly terminal?: Terminal
  /** Whether the host offers T3 Code setup alongside other supported targets. */
  readonly t3Workflow?: boolean
  /** The installed package supplied by the public launcher for Pi registration. */
  readonly installedPackageRoot?: string
  /** Manifest beside the packaged public or agent entry. */
  readonly packageManifest?: URL
  /** Loads the setup interface for `setup`; the real loader when absent. A seam for tests. */
  readonly setupTui?: SetupTuiLoader
}

/** Everything a command may use while it runs. */
export interface Call {
  readonly args: Parsed
  /** The entry point that selected this command. */
  readonly surface: CliSurface
  /** The working directory of the process. */
  readonly cwd: string
  /** The environment of the process. */
  readonly env: Host["env"]
  /** The top-level folder of the work tree the command runs in. */
  readonly root: string
  /**
   * The `.holyagent` folder that holds the state: the one in the state worktree, the same from
   * every work tree of the clone.
   */
  readonly directory: string
  /**
   * Applies a transition to the state and commits the changed records on the state branch (see
   * `updateState`), with the environment of the process.
   */
  readonly update: <A extends StateChange, E>(
    transition: (snapshot: Snapshot) => Effect.Effect<A, E>,
  ) => ReturnType<typeof updateState<A, E>>
  /** The execution settings from the environment and the settings files. */
  readonly config: Effect.Effect<ExecutionConfig, Usage>
  /** Reads stdin as raw text; blank input is StdinMissing. */
  readonly text: Effect.Effect<string, StdinMissing>
  /** Prints text now, for a command whose output arrives over time. */
  readonly emit: (text: string) => Effect.Effect<void>
  /** Git and GitHub for the `vcs` commands. */
  readonly vcs: Layer.Layer<Git | GitHub>
  /** Whether stdin and stdout are terminals; see {@link Host.terminal}. */
  readonly terminal: Terminal | undefined
  /** Whether this is the public T3 Code workflow. */
  readonly t3Workflow: boolean
  /** The installed package supplied by the public launcher, when available. */
  readonly installedPackageRoot: string | undefined
  /** The manifest of the executing package; see {@link Host.packageManifest}. */
  readonly packageManifest: URL | undefined
  /** Loads the setup interface; see {@link Host.setupTui}. */
  readonly setupTui: SetupTuiLoader | undefined
  /**
   * Reads the JSON payload, from the inline `--input` flag when the command has it and it was
   * given, else from stdin, and decodes it strictly; unknown fields are refused. With the flag,
   * stdin is not read, so a pipe that never closes cannot block the command.
   */
  readonly input: <S extends Schema.Decoder<unknown>>(
    schema: S,
  ) => Effect.Effect<S["Type"], StdinMissing | Usage | InvalidDraft, S["DecodingServices"]>
  /** Like `input`, with the schema chosen from the parsed JSON, for a command with two shapes. */
  readonly inputBy: <S extends Schema.Decoder<unknown>>(
    pick: (raw: unknown) => S,
  ) => Effect.Effect<S["Type"], StdinMissing | Usage | InvalidDraft, S["DecodingServices"]>
}

/** One CLI command: its words, help and implementation. */
export interface Command {
  readonly path: ReadonlyArray<string>
  /** The usage line without the program name, such as `intent show [id]`. */
  readonly usage: string
  readonly summary: string
  /**
   * The shape of the JSON payload (stdin, or `--input` when the command takes the flag), when the
   * command reads any.
   */
  readonly input?: string
  /** What stdout holds when it is more than TOON, such as a trailer after the fields. */
  readonly output?: string
  /** Further help lines, for what the model must know to use the command without a manual. */
  readonly notes?: ReadonlyArray<string>
  /**
   * The help text that names a host's tools, for that host's `words`; the fields above hold the
   * Claude form. A command whose help names none leaves it out.
   */
  readonly forHost?: (
    words: HostWords,
  ) => Partial<Pick<Command, "summary" | "input" | "output" | "notes">>
  /** The hosts whose help lists the command; every host when absent. It still runs under any. */
  readonly hosts?: ReadonlyArray<AgentHost>
  readonly flags: FlagSpec
  /** The command's earlier name, refused with a pointer to this one. */
  readonly formerly?: string
  /** Earlier flag names without their dashes, each with the spelling that replaced it. */
  readonly renamedFlags?: Readonly<Record<string, string>>
  /** Optional one-letter spelling for a declared flag. */
  readonly shortFlags?: Readonly<Record<string, string>>
  /** True when the command needs neither the state root nor git, so no git runs before it. */
  readonly stateless?: true
  /**
   * How far the command goes to find the state (see {@link Ensure}); `ifPresent` when absent. A
   * function chooses from the parsed arguments, for a command that only sometimes writes.
   */
  readonly state?: Ensure | ((args: Parsed) => Ensure)
  /** True when the command reads its own arguments: they arrive unparsed in `args.positionals`. */
  readonly raw?: true
  /** How many positional arguments the command takes. */
  readonly positionals: number
  /** True when the last positional may be left out. */
  readonly optional?: true
  /** True when the last positional may be given more than once. */
  readonly repeats?: true
  /** This adapter delegates state handling to core; preliminary resolution is read-only. */
  readonly core?: true
  /** Produces the value printed as TOON. */
  readonly run: (call: Call) => Effect.Effect<unknown, unknown>
}
