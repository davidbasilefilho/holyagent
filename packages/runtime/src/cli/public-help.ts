import { CODEX_CLOUD_SETUP_COMMAND } from "@holyagent/core/setup/settings.ts"

import type { Command } from "./types.ts"

const switches: Readonly<Record<string, string>> = {
  version:
    "The published version to install, such as 0.5.1. Without it, the latest stable version is installed.",
  force: "Replace conflicting Codex settings you have reviewed, in the chosen profile.",
  scope: "Choose user, project or local settings.",
  undo: "Remove the settings that setup wrote and nobody changed since.",
  "dry-run": "Show what would change and write nothing.",
  form: "Choose headless or normal setup.",
  "non-interactive": "Ask nothing and open no browser.",
  "no-tui": "Ask the questions line by line, with no full-screen interface.",
  worktrees: "Enable or disable new threads in worktrees (true|false).",
  "device-access": "Enable or disable device setup (true|false).",
  "skip-ctx7": "Do not set up Context7, which looks up library documentation.",
  "codex-home": "The full path of the Codex profile to use.",
  "root-only-catalog":
    "The full path of a downloaded Codex model catalog, so that only the root agent delegates.",
  "browser-executable":
    "Add a browser that is not installed, by its path, to the ones you can choose.",
  "browse-browser": "The id of the browser profile that OpenCode Browse uses.",
  "open-browse": "Open the browser after setup to finish OpenCode Browse there.",
  "no-open-browse": "Do not open the browser after setup.",
  "subagent-cache-ttl": "Choose the subagent cache window (1h|5m).",
  "git-instructions":
    "Claude Code's built-in git instructions stay in force; apply drops them, keep records that they stay (apply|keep).",
  compaction:
    "Answer the compaction question: write HolyAgent's keys to the shared project settings, or keep a larger window you chose (apply|keep).",
}

/** Switches whose text names what they act on, keyed by the `setup <target>` command they belong to. */
const targetSwitches: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  claude: { cloud: "Write settings for a claude.ai cloud session: no plugin entries." },
  codex: {
    cloud:
      "Prepare a Codex Cloud environment from its Install script, with no questions (experimental).",
  },
}

/** The help text of a switch, from the target's own wording first. */
const switchText = (name: string, target: string | undefined): string | undefined =>
  (target === undefined ? undefined : targetSwitches[target]?.[name]) ?? switches[name]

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
  const target = group === "setup" ? command.path[1] : undefined
  const flags =
    group === "setup"
      ? Object.entries(command.flags).filter(([name]) => switchText(name, target) !== undefined)
      : Object.entries(command.flags)
  const extraSetup =
    group === "setup" && command.path[1] !== "codex" && command.path[1] !== "claude"
  const rows: ReadonlyArray<readonly [string, string]> = [
    ["-h, --help", "Show this help."],
    ...flags.map(([name, kind]): readonly [string, string] => [
      name === "force" ? "-f, --force" : `--${name}${kind === "string" ? " <value>" : ""}`,
      switchText(name, target) ?? "",
    ]),
    ...(extraSetup
      ? [["--<capability> true|false", "Change a named Pi capability."] as const]
      : []),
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
                "Codex Cloud: add this line to the environment's Install script. It uses CODEX_HOME, else ~/.codex.",
                `  ${CODEX_CLOUD_SETUP_COMMAND}`,
                "A failed step prints its ! line and a ~ cloud: note, and the run exits 0 so the environment still starts.",
                "This route is experimental and untested in a real Codex Cloud environment; test and fix pull requests are welcome.",
              ]
            : []
      : (command.notes?.length ?? 0) > 0
        ? ["", "Details:", ...(command.notes ?? [])]
        : []),
  ].join("\n")
}
