import { CAPABILITIES } from "@holyagent/core/config/capabilities.ts"
import { CODEX_CLOUD_SETUP_COMMAND } from "@holyagent/core/setup/settings.ts"

import { SETTINGS_PERMISSION } from "./settings.ts"
import type { Command } from "./types.ts"

const switches: Readonly<Record<string, string>> = {
  version:
    "The published version to install, such as 0.5.1. Without it, the latest stable version is installed.",
  force: "Replace conflicting Codex settings you have reviewed, in the chosen profile.",
  scope: "Choose user, project or local settings.",
  fix: "Run the setup steps behind each failed check, then check again.",
  project: "Change this project's settings file in place of your own.",
  integration: "Read the settings as this integration sees them (claude|pi|codex|agy).",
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
  "t3-code":
    "Also install the plugin in the Antigravity folders T3 Code keeps for its accounts (true|false).",
  settings:
    "The settings to write, by name with commas between them, or none. Without it, they are listed.",
  "subagent-cache-ttl": "Choose the subagent cache window (1h|5m).",
  "git-instructions":
    "Claude Code has Git instructions of its own: keep leaves them on, apply turns them off (apply|keep).",
  "history-days":
    "After how many days Claude Code deletes old conversations on this machine; it uses 30 when nothing is set.",
  compaction:
    "When Claude Code shortens a long conversation: apply uses HolyAgent's values, keep leaves a larger window you chose (apply|keep).",
}

/** Switches whose text names what they act on, keyed by the `setup <target>` command they belong to. */
const targetSwitches: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  claude: { cloud: "Write settings for a claude.ai cloud session: no plugin entries." },
  codex: {
    cloud:
      "Prepare a Codex Cloud environment from its Install script, with no questions (experimental).",
  },
}

/** What a command's help says to a person where its own text is written for an agent. */
interface PersonHelp {
  readonly summary?: string
  readonly usage?: string
  /** The lines under Details; a command without them shows none. */
  readonly details?: ReadonlyArray<string>
}

const personHelp: Readonly<Record<string, PersonHelp>> = {
  setup: {
    summary:
      "Set up HolyAgent for T3 Code with Pi, Claude Code, Codex or the Antigravity CLI (alias: install)",
  },
  doctor: {
    summary: "Check that everything HolyAgent needs is installed and set up",
    details: [
      "Each line starts with ok, FAIL or ~. FAIL says what to do about it, and ~ is a note that fails nothing.",
      "It checks T3 Code, Bun, Pi with its packages, Context7 and the council when you turned it on.",
      "--fix never installs Bun, Pi, Node or Pi packages: the line that fails names the command for those.",
      "It exits with 1 when a check fails, so a script can use it.",
    ],
  },
  update: { summary: "Update HolyAgent: its Pi package and its commands, together" },
  settings: {
    summary: "Read and change HolyAgent's settings",
    details: [
      "holyagent settings                                            show the groups of settings",
      "holyagent settings list [group|prefix]                        list settings with their value and source",
      "holyagent settings get <key>                                  show one setting and where its value comes from",
      "holyagent settings set <key> <value> [--scope user|project] [--dry-run]  change a setting",
      "holyagent settings unset <key> [--scope user|project]                    go back to the default",
      "",
      "A key is a path with dots, such as telemetry.enable. holyagent settings help lists every one.",
      SETTINGS_PERMISSION,
    ],
  },
  "settings set": {
    summary: "Change a setting in your settings file, or in the project's with --scope project",
    usage: "settings set <key> <value> [--scope user|project] [--dry-run]",
    details: [
      "The value is checked first, and nothing is written when it is refused.",
      "Give a list with commas (vcs.allowWords=a,b) or as a JSON array, and a structured setting as JSON.",
      "Some settings are yours alone, such as telemetry, so the project's file refuses them.",
      "claude.enable, pi.enable, codex.enable and agy.enable turn an integration on or off. Off also takes back what its setup wrote, except what you changed since.",
      SETTINGS_PERMISSION,
    ],
  },
  "settings unset": {
    summary: "Remove a setting from your settings file, or from the project's with --scope project",
    usage: "settings unset <key> [--scope user|project]",
    details: ["The default applies again, or the value of the other file.", SETTINGS_PERMISSION],
  },
  "settings get": {
    summary: "Show one setting: its value, where it comes from, its type and its default",
  },
  "settings list": {
    details: [
      "Name a group, such as vcs, or the start of a key, such as pi.routes, to list only those.",
    ],
  },
  "settings help": { details: [SETTINGS_PERMISSION] },
}

/** A command as the public program shows it, with what an agent needs to know left out. */
export const forPeople = (command: Command): Command => {
  const { summary, usage, details } = personHelp[command.path.join(" ")] ?? {}
  return {
    ...command,
    summary: summary ?? command.summary,
    usage: usage ?? command.usage,
    notes: details ?? [],
  }
}

/** The switches a command accepts and a person has no use for, which its help leaves out. */
const unlisted = (command: Command): ReadonlySet<string> =>
  new Set(command.path[0] === "settings" ? ["user-answer", "no-tui", "non-interactive"] : [])

/** The help text of a switch, from the target's own wording first. */
const switchText = (name: string, target: string | undefined): string | undefined =>
  (target === undefined ? undefined : targetSwitches[target]?.[name]) ?? switches[name]

const commandUsage = (command: Command) =>
  command.path[0] === "setup"
    ? command.path.length === 1
      ? "setup [pi|claude|codex|agy] [options]"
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
      : Object.entries(command.flags).filter(([name]) => !unlisted(command).has(name))
  const extraSetup = group === "setup" && (command.path.length === 1 || command.path[1] === "pi")
  const rows: ReadonlyArray<readonly [string, string]> = [
    ["-h, --help", "Show this help."],
    ...flags.map(([name, kind]): readonly [string, string] => [
      name === "force" ? "-f, --force" : `--${name}${kind === "string" ? " <value>" : ""}`,
      switchText(name, target) ?? "",
    ]),
    ...(extraSetup
      ? [
          [
            "--<capability> true|false",
            `Turn one Pi capability on or off: ${CAPABILITIES.map(({ name }) => name).join(", ")}.`,
          ] as const,
        ]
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
            "In a terminal, you choose T3 Code with Pi, Claude Code or Codex, and see every change before it is made.",
            "With no terminal to ask in, holyagent setup sets up Pi. For the Antigravity CLI, run holyagent setup agy, and for T3 Code's own settings, holyagent setup t3-code.",
          ]
        : command.path[1] === "claude"
          ? [
              "",
              "Install the HolyAgent plugin through Claude Code before configuring its scope.",
              "This command reviews or updates settings, not the plugin or a running session.",
            ]
          : command.path[1] === "agy"
            ? [
                "",
                "This installs the HolyAgent plugin only. It never installs agy or changes its account or permissions.",
              ]
            : command.path[1] === "t3-code"
              ? [
                  "",
                  "This changes T3 Code's own settings, for every agent you run in it. A value you set yourself stays.",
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
