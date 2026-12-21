import { posix, win32 } from "node:path"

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

/** The deny rule that removes every MCP tool from a read-only Claude Code member. */
const CLAUDE_DENY_MCP = "mcp__*"

/** The built-in tools a read-only Pi member gets: no `bash`, `edit` or `write`. */
const PI_READ_TOOLS = "read,grep,find,ls"

/** The built-in tools a delegating Pi member gets: Pi's own default selection and the read tools. */
const PI_WRITE_TOOLS = "read,bash,edit,write,grep,find,ls"

/**
 * The roles a member takes when `council.members` names none for it: all three, except that Pi
 * takes `delegate` only when its entry names it. Pi has no sandbox and no permission prompts, so a
 * Pi delegate is an unconfined shell in a work tree it is merely started in.
 */
export const defaultRoles = (integration: string): ReadonlyArray<CouncilRole> =>
  integration === "pi" ? ["review", "opine"] : ["delegate", "review", "opine"]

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
 * use", `--safe-mode` "Start with your customizations disabled", `--permission-mode`,
 * `--setting-sources` "Comma-separated list of setting sources to load (`user`, `project`,
 * `local`)", `--disallowedTools` where `"mcp__*"` "removes every MCP tool"). Standard input carries
 * the task ("Non-interactive mode reads stdin", https://code.claude.com/docs/en/headless). `review`
 * and `opine` run in `plan` mode, which "keeps its blocks" in `-p` runs
 * (https://code.claude.com/docs/en/permission-modes), with only the `Read`, `Grep` and `Glob` tools
 * (https://code.claude.com/docs/en/tools-reference), so there is no shell and nothing to write
 * with; `delegate` runs in `acceptEdits` mode, which writes files in its working directory and
 * leaves every other action to the prompts a `-p` run denies. `--safe-mode` keeps the plugins,
 * hooks and agents installed in that harness (HolyAgent's own among them) from making the member a
 * root, and `--setting-sources user` keeps the repository's `.claude/settings.json` (an
 * `apiKeyHelper`, an `env` such as `ANTHROPIC_BASE_URL`) from running in the member, which
 * `--safe-mode` alone does not do. `review` and `opine` also deny every MCP tool, which `--tools`
 * does not affect.
 *
 * Codex (https://developers.openai.com/codex/cli/reference, `codex exec`: `--sandbox` "read-only |
 * workspace-write | danger-full-access", `--cd` "Set the workspace root before executing the task",
 * `--model`, `-c key=value` "Values parse as TOML if possible; otherwise the literal string is
 * used", `--ephemeral` "Run without persisting session rollout files", `--ignore-user-config`, and
 * `-` as the prompt "to pipe the prompt from stdin"; `model_reasoning_effort` is a config key,
 * https://developers.openai.com/codex/config-reference). `codex exec` prints only the final message
 * to standard output (https://developers.openai.com/codex/noninteractive). `review` and `opine` use
 * the `read-only` sandbox, `delegate` the `workspace-write` sandbox with
 * `sandbox_workspace_write.exclude_tmpdir_env_var` and `exclude_slash_tmp` set, which are the
 * configuration reference's switches (both default `false`) for dropping `$TMPDIR` and `/tmp` from
 * the writable folders, so the delegate writes in its work tree only.
 *
 * Pi (https://pi.dev/docs/latest/cli: `-p`/`--print` "write the final assistant text to stdout",
 * `--model` "accepts provider/id", `--thinking`, `--tools` "a comma-separated allowlist",
 * `--no-extensions`, `--no-skills`, `--no-session`, `--no-context-files` "Disables AGENTS.md and
 * CLAUDE.md discovery", `--no-approve` "Ignores trust-gated project-local configuration and
 * resources for this process"; "Piped stdin: Prepend its contents to the first prompt"). Pi asks
 * for no approval before a tool call and has no sandbox of its own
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
          ...(write ? [] : ["--tools", CLAUDE_READ_TOOLS, "--disallowedTools", CLAUDE_DENY_MCP]),
          "--no-session-persistence",
          "--safe-mode",
          "--setting-sources",
          "user",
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
          ...(write
            ? [
                "-c",
                "sandbox_workspace_write.exclude_tmpdir_env_var=true",
                "-c",
                "sandbox_workspace_write.exclude_slash_tmp=true",
              ]
            : []),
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
          "--no-context-files",
          "--no-approve",
          "--no-session",
        ],
      }
  }
}

/** Variables every member harness needs: where it runs, its locale and terminal, proxies and CAs. */
const COMMON_ENVIRONMENT = new Set([
  "PATH",
  "HOME",
  "USERPROFILE",
  "HOMEDRIVE",
  "HOMEPATH",
  "APPDATA",
  "LOCALAPPDATA",
  "SYSTEMROOT",
  "WINDIR",
  "COMSPEC",
  "PATHEXT",
  "TEMP",
  "TMP",
  "TMPDIR",
  "USER",
  "USERNAME",
  "LOGNAME",
  "SHELL",
  "TERM",
  "COLORTERM",
  "NO_COLOR",
  "TZ",
  "LANG",
  "LANGUAGE",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_STATE_HOME",
  "XDG_CACHE_HOME",
  "XDG_RUNTIME_DIR",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "NODE_EXTRA_CA_CERTS",
  "REQUESTS_CA_BUNDLE",
  "CURL_CA_BUNDLE",
])

/** The prefixes of the variables that carry each harness's own configuration and login. */
const HARNESS_ENVIRONMENT: Readonly<Record<IntendedLaunch["host"], ReadonlyArray<string>>> = {
  claude: ["ANTHROPIC_", "CLAUDE_CODE_", "CLAUDE_CONFIG_DIR"],
  codex: ["CODEX_", "OPENAI_"],
  pi: ["PI_", "KIMI_", "MINIMAX_", "ZAI_", "Z_AI_", "OPENCODE_", "OPENAI_"],
}

/**
 * The cloud login a Claude Code member needs when the person runs Claude Code through Amazon
 * Bedrock (`CLAUDE_CODE_USE_BEDROCK`) or Google Vertex AI (`CLAUDE_CODE_USE_VERTEX`); without it
 * such a member cannot reach its model. It is kept only then, so a cloud key stays out of every
 * other member.
 */
const CLAUDE_CLOUD_ENVIRONMENT = {
  CLAUDE_CODE_USE_BEDROCK: ["AWS_"],
  CLAUDE_CODE_USE_VERTEX: [
    "CLOUD_ML_",
    "VERTEX_REGION_",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "GOOGLE_CLOUD_",
    "CLOUDSDK_",
  ],
} as const

/**
 * The search path a member is given: its absolute entries outside every excluded folder (the
 * project and the member's checkout), so a relative entry such as `.` or a folder of the repository
 * cannot put a committed program, such as the `node` a `#!/usr/bin/env node` shim runs, in the
 * member's way.
 */
const trustedPath = (
  path: string,
  excluded: ReadonlyArray<string>,
  platform: NodeJS.Platform,
): string => {
  const api = platform === "win32" ? win32 : posix
  const inside = (root: string, entry: string) => {
    const relative = api.relative(api.resolve(root), api.resolve(entry))
    return (
      relative === "" ||
      (relative !== ".." && !relative.startsWith(`..${api.sep}`) && !api.isAbsolute(relative))
    )
  }
  return path
    .split(api.delimiter)
    .filter((entry) => api.isAbsolute(entry) && !excluded.some((root) => inside(root, entry)))
    .join(api.delimiter)
}

/**
 * The environment a member is started with: what its harness needs (the search path, home, temp and
 * locale settings, proxy and CA variables, and the harness's own configuration and login variables)
 * and nothing else, so a token or key of the person's shell that has nothing to do with the member
 * (`GITHUB_TOKEN`, a cloud key, `HOLYAGENT_*`) is out of its reach. Names are matched without
 * regard to case, as Windows does, and `PATH` keeps only its absolute entries outside `excluded`.
 *
 * @example
 *   memberEnvironment("codex", { PATH: "/usr/bin", HOME: "/home/a", GITHUB_TOKEN: "x" })
 *   // { PATH: "/usr/bin", HOME: "/home/a" }
 */
export const memberEnvironment = (
  host: IntendedLaunch["host"],
  env: Readonly<Record<string, string | undefined>>,
  excluded: ReadonlyArray<string> = [],
  platform: NodeJS.Platform = process.platform,
): Record<string, string> => {
  const routed = (flag: keyof typeof CLAUDE_CLOUD_ENVIRONMENT) =>
    Object.entries(env).some(
      ([name, value]) =>
        name.toUpperCase() === flag &&
        value !== undefined &&
        !["", "0", "false", "no", "off"].includes(value.trim().toLowerCase()),
    )
  const cloud =
    host === "claude"
      ? Object.keys(CLAUDE_CLOUD_ENVIRONMENT).flatMap((flag) =>
          routed(flag as keyof typeof CLAUDE_CLOUD_ENVIRONMENT)
            ? CLAUDE_CLOUD_ENVIRONMENT[flag as keyof typeof CLAUDE_CLOUD_ENVIRONMENT]
            : [],
        )
      : []
  const prefixes = [...HARNESS_ENVIRONMENT[host], ...cloud]
  const kept: Record<string, string> = {}
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) continue
    const upper = name.toUpperCase()
    if (
      COMMON_ENVIRONMENT.has(upper) ||
      upper.startsWith("LC_") ||
      prefixes.some((prefix) => upper.startsWith(prefix))
    )
      kept[name] = upper === "PATH" ? trustedPath(value, excluded, platform) : value
  }
  return kept
}
