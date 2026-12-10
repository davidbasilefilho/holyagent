import { CODEX_CLOUD_SETUP_COMMAND } from "../setup/settings.ts"
import type { Command } from "./types.ts"

const switches: Readonly<Record<string, string>> = {
  force: "Resolve reviewed Codex integration conflicts in the selected profile.",
  scope: "Choose user, project or local settings.",
  undo: "Remove only unchanged settings recorded by setup.",
  "dry-run": "Preview changes without writing.",
  form: "Choose headless or normal setup.",
  "non-interactive": "Run without prompts or browser handoff.",
  "no-tui": "Use line-based setup.",
  worktrees: "Enable or disable new threads in worktrees (on|off).",
  "device-access": "Enable or disable device setup (on|off).",
  "skip-ctx7": "Skip Context7 preparation.",
  cloud:
    "Set up from a cloud environment's setup script: claude.ai (no plugin entries) or Codex Cloud.",
  "codex-home": "Choose an explicit absolute Codex profile.",
  "root-only-catalog": "Select the reviewed native root-only catalog.",
  "browser-executable": "Add a portable browser executable to the graphical chooser.",
  "browse-browser": "Choose the verified OpenCode Browse profile by id.",
  "open-browse": "Open the Browse handoff after an eligible Pi setup.",
  "no-open-browse": "Skip the Browse handoff.",
  "subagent-cache-ttl": "Choose the subagent cache window (1h|5m).",
  "git-instructions": "Answer the Claude Code git recommendation: apply or keep (apply|keep).",
  compaction:
    "Answer the compaction question: write HolyAgent's keys to the shared project settings, or keep a larger window you chose (apply|keep).",
}

const commandUsage = (command: Command) =>
  command.path[0] === "setup"
    ? command.path.length === 1
      ? "setup [pi|claude|codex] [options]"
      : `${command.path.join(" ")} [options]`
    : command.usage

/** Human help for the public executable only. Internal help remains a separate protocol. */
export const publicCommandHelp = (command: Command): string => {
  const group = command.path[0]
  const basic = command.path.length === 1 && group === "setup"
  const flags =
    group === "setup"
      ? Object.entries(command.flags).filter(([name]) => Object.hasOwn(switches, name))
      : Object.entries(command.flags)
  const extraSetup =
    group === "setup" && command.path[1] !== "codex" && command.path[1] !== "claude"
  const rows: ReadonlyArray<readonly [string, string]> = [
    ["-h, --help", "Show this help."],
    ...flags.map(([name, kind]): readonly [string, string] => [
      name === "force" ? "-f, --force" : `--${name}${kind === "string" ? " <value>" : ""}`,
      switches[name] ?? "",
    ]),
    ...(extraSetup ? [["--<capability> on|off", "Change a named Pi capability."] as const] : []),
  ]
  // The description column starts two spaces after the longest label, and never before column 32.
  const width = Math.max(30, ...rows.map(([label]) => label.length + 2))
  const options = rows.map(([label, text]) => `  ${label.padEnd(width)}${text}`.trimEnd())
  const examples = basic
    ? ["holyagent setup", "holyagent setup codex --dry-run", "holyagent setup pi --help"]
    : group === "setup"
      ? [`holyagent ${command.path.join(" ")} --dry-run`]
      : []
  return [
    command.summary,
    "",
    "Usage:",
    `  holyagent ${commandUsage(command)}`,
    "",
    "Options:",
    ...options,
    ...(examples.length ? ["", "Examples:", ...examples.map((example) => `  ${example}`)] : []),
    ...(group === "setup"
      ? basic
        ? [
            "",
            "The interactive screen lets you choose T3 Code/Pi, Claude Code or Codex and review changes.",
            "Unattended bare setup targets Pi.",
          ]
        : command.path[1] === "claude"
          ? [
              "",
              "Install the HolyAgent plugin through Claude Code before configuring its scope.",
              "This command reviews or updates settings, not the plugin or a running session.",
            ]
          : command.path[1] === "codex"
            ? [
                "",
                "Codex Cloud: add this line as the environment's setup script. It uses CODEX_HOME, else ~/.codex.",
                `  ${CODEX_CLOUD_SETUP_COMMAND}`,
                "This route is untested in a real Codex Cloud environment.",
              ]
            : []
      : (command.notes?.length ?? 0) > 0
        ? ["", "Details:", ...(command.notes ?? [])]
        : []),
  ].join("\n")
}
