import type { CouncilRole } from "../domain/council.ts"
import type { IntendedLaunch } from "../domain/route.ts"

/** The program and argument vector one council member run starts: never a shell line. */
export interface MemberCommand {
  readonly program: string
  readonly args: ReadonlyArray<string>
}

/** Whether a role may change files: only `delegate` does; `review` and `opine` only read. */
export const writesFiles = (role: CouncilRole): boolean => role === "delegate"

/**
 * What the Claude Code run is told on its command line: the task itself arrives on standard input
 * (see `memberCommand`), so no record text is ever part of the argument vector.
 */
const CLAUDE_INSTRUCTION = "Do the task given on standard input and answer with its result."

/** The built-in tools a read-only Claude Code member gets: no shell, no editing tool. */
const CLAUDE_READ_TOOLS = "Read,Grep,Glob"

/** The built-in tools a read-only Pi member gets: no `bash`, `edit` or `write`. */
const PI_READ_TOOLS = "read,grep,find,ls"

/** The built-in tools a delegating Pi member gets: Pi's own default selection and the read tools. */
const PI_WRITE_TOOLS = "read,bash,edit,write,grep,find,ls"

/**
 * A model, provider or effort that is one plain word, never one a flag parser could take as an
 * option.
 */
const PLAIN_WORD = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]*$/

/**
 * What is wrong with a launch's provider, model or effort for a command line, or undefined when
 * each is one plain word. They come from configuration, so a value that starts with a dash or holds
 * a space or a quote is refused instead of passed to the member's command line.
 */
export const launchProblem = (launch: IntendedLaunch): string | undefined => {
  for (const [name, value] of [
    ["provider", launch.provider],
    ["model", launch.model],
    ["effort", launch.effort],
  ] as const)
    if (!PLAIN_WORD.test(value))
      return `the launch's ${name} ${JSON.stringify(value)} is not a plain name (letters, digits and . _ : / @ + -, not starting with a dash)`
  return undefined
}

/**
 * The command that runs one council member's own non-interactive mode, as a fixed argument vector.
 * The task goes to the program on standard input, which the caller supplies, and `directory` is the
 * folder the member works in: the project for `review` and `opine`, the member's own work tree for
 * `delegate`. No role uses a mode that skips the member harness's permission prompts or sandbox.
 * Each flag is from the vendor's documentation, read on 2026-12-21:
 *
 * Claude Code (https://code.claude.com/docs/en/cli-reference, `-p`/`--print` "Print response
 * without interactive mode", `--model`, `--effort` "low, medium, high, xhigh, max",
 * `--no-session-persistence` "Print mode only", `--tools` "Restrict which built-in tools Claude can
 * use", `--safe-mode` "Start with your customizations disabled", `--permission-mode`). Standard
 * input carries the task ("Non-interactive mode reads stdin",
 * https://code.claude.com/docs/en/headless). `review` and `opine` run in `plan` mode, which "keeps
 * its blocks" in `-p` runs (https://code.claude.com/docs/en/permission-modes), with only the
 * `Read`, `Grep` and `Glob` tools (https://code.claude.com/docs/en/tools-reference), so there is no
 * shell and nothing to write with; `delegate` runs in `acceptEdits` mode, which writes files in its
 * working directory and leaves every other action to the prompts a `-p` run denies. `--safe-mode`
 * keeps the plugins, hooks and agents installed in that harness (HolyAgent's own among them) from
 * making the member a root.
 *
 * Codex (https://developers.openai.com/codex/cli/reference, `codex exec`: `--sandbox` "read-only |
 * workspace-write | danger-full-access", `--cd` "Set the workspace root before executing the task",
 * `--model`, `-c key=value` "Values parse as TOML if possible; otherwise the literal string is
 * used", `--ephemeral` "Run without persisting session rollout files", `--ignore-user-config`, and
 * `-` as the prompt "to pipe the prompt from stdin"; `model_reasoning_effort` is a config key,
 * https://developers.openai.com/codex/config-reference). `codex exec` prints only the final message
 * to standard output (https://developers.openai.com/codex/noninteractive). `review` and `opine` use
 * the `read-only` sandbox, `delegate` the `workspace-write` sandbox.
 *
 * Pi (https://pi.dev/docs/latest/cli: `-p`/`--print` "write the final assistant text to stdout",
 * `--model` "accepts provider/id", `--thinking`, `--tools` "a comma-separated allowlist",
 * `--no-extensions`, `--no-skills`, `--no-session`; "Piped stdin: Prepend its contents to the first
 * prompt"). Pi asks for no approval before a tool call and has no sandbox of its own
 * (https://pi.dev/docs/latest/security), so `review` and `opine` are held read-only by the tool
 * allowlist (`read`, `grep`, `find`, `ls`) and `delegate` has Pi's file and shell tools in its work
 * tree, where it is started but not confined.
 *
 * @example
 *   memberCommand(
 *     {
 *       host: "codex",
 *       provider: "openai",
 *       model: "gpt-6.3-astra",
 *       effort: "xhigh",
 *       profile: "normal",
 *     },
 *     "review",
 *     "/work/project",
 *   )
 *   // { program: "codex", args: ["exec", "--sandbox", "read-only", "--cd", "/work/project",
 *   //   "--model", "gpt-6.3-astra", "-c", "model_reasoning_effort=xhigh", "--ephemeral",
 *   //   "--ignore-user-config", "-"] }
 */
export const memberCommand = (
  launch: IntendedLaunch,
  role: CouncilRole,
  directory: string,
): MemberCommand => {
  const write = writesFiles(role)
  switch (launch.host) {
    case "claude":
      return {
        program: "claude",
        args: [
          "-p",
          CLAUDE_INSTRUCTION,
          "--model",
          launch.model,
          "--effort",
          launch.effort,
          "--permission-mode",
          write ? "acceptEdits" : "plan",
          ...(write ? [] : ["--tools", CLAUDE_READ_TOOLS]),
          "--no-session-persistence",
          "--safe-mode",
        ],
      }
    case "codex":
      return {
        program: "codex",
        args: [
          "exec",
          "--sandbox",
          write ? "workspace-write" : "read-only",
          "--cd",
          directory,
          "--model",
          launch.model,
          "-c",
          `model_reasoning_effort=${launch.effort}`,
          "--ephemeral",
          "--ignore-user-config",
          "-",
        ],
      }
    case "pi":
      return {
        program: "pi",
        args: [
          "--print",
          "--model",
          `${launch.provider}/${launch.model}`,
          "--thinking",
          launch.effort,
          "--tools",
          write ? PI_WRITE_TOOLS : PI_READ_TOOLS,
          "--no-extensions",
          "--no-skills",
          "--no-session",
        ],
      }
  }
}
