import { join } from "node:path"

import { type Context, setup as coreSetup } from "@holyagent/core"
import { booleanFromText } from "@holyagent/core/config/boolean.ts"
import { CAPABILITIES } from "@holyagent/core/config/capabilities.ts"
import { RELEASE_CHANNEL_RULE, ReleaseChannel } from "@holyagent/core/config/release-channel.ts"
import type { PiProviderSelection } from "@holyagent/core/config/schema.ts"
import { DEFAULT_CONFIG } from "@holyagent/core/domain/directive.ts"
import { isSemver, readJson } from "@holyagent/core/platform/index.ts"
import { savedChannel } from "@holyagent/core/setup/channel.ts"
import { cloudPluginCheck, recordCloudRun } from "@holyagent/core/setup/cloud-run.ts"
import type { Env } from "@holyagent/core/setup/environment.ts"
import { errorDetail, SetupFailure } from "@holyagent/core/setup/errors.ts"
import {
  chooseForm,
  FORM_CHOICES,
  localGraphicalHostUnavailable,
} from "@holyagent/core/setup/form.ts"
import {
  type Integration,
  INTEGRATION_LABELS,
  integrationEnabled,
  integrationSwitch,
} from "@holyagent/core/setup/integration.ts"
import {
  type CapabilityChoices,
  isHolyagentSource,
  loadPiConfig,
  loadPiConfigSource,
  piInUse,
  piPresenceFiles,
  piSettingsSources,
  verifyPiAgentDirectory,
} from "@holyagent/core/setup/pi-check.ts"
import { resolveT3PiProfile, withT3PiProfile } from "@holyagent/core/setup/pi-host.ts"
import { channelLine, pluginChannel } from "@holyagent/core/setup/plugin-channel.ts"
import { COMPACTION_ANSWERS, GIT_ANSWERS } from "@holyagent/core/setup/record.ts"
import { fail, hint, pass, type Report } from "@holyagent/core/setup/report.ts"
import {
  describeScope,
  installedScope,
  type ResolvedScope,
  scopeNotices,
  SCOPES,
} from "@holyagent/core/setup/scope.ts"
import { CLOUD_SETUP_COMMAND, CODEX_CLOUD_SETUP_COMMAND } from "@holyagent/core/setup/settings.ts"
import {
  CACHE_TTLS,
  type ClaudeChoices,
  DEFAULT_CACHE_TTL,
  ROOT_EFFORT_WORDS,
} from "@holyagent/core/setup/settings.ts"
import { asStep, installCtx7, type SetupTarget } from "@holyagent/core/setup/steps.ts"
import {
  describeT3Settings,
  installChosenT3Settings,
  offerT3Settings,
  T3_SETTING_GROUPS,
  t3SettingsFile,
  undoChosenT3Settings,
} from "@holyagent/core/setup/t3-settings.ts"
import { inCloudSession } from "@holyagent/core/vcs/identity.ts"
import { Effect, Schema } from "effect"

import { version } from "../../../../package.json" with { type: "json" }
import { councilDoctorLines } from "../council/doctor.ts"
import { checkAgy, setupAgy, undoAgy } from "../setup/agy/setup.ts"
import {
  planTerminalBrowse,
  runTerminalBrowse,
  terminalBrowseUnavailable,
} from "../setup/browse-handoff.ts"
import { defaultCodexHome, setupCodex, undoCodex } from "../setup/codex/setup.ts"
import { effortOverride } from "../setup/gaps.ts"
import { Shell, shellLive } from "../setup/shell.ts"
import { saveSetupResult } from "../setup/tui/result-file.ts"
import { runInteractive } from "../setup/tui/session.ts"
import type { Choices } from "../setup/tui/types.ts"
import {
  applyTelemetryChoices,
  askTelemetryChoices,
  hasTelemetryChoices,
  scheduleStep,
  type TelemetryChoices,
} from "../telemetry/choices.ts"
import { telemetryDecided } from "../telemetry/decided.ts"
import { type Harness, harnessOf } from "../telemetry/folder.ts"
import { savedRemoteProblem } from "../telemetry/remote.ts"
import { booleanFlag, choiceFlag, stringFlag } from "./args.ts"
import { Usage } from "./errors.ts"
import { claudeRootOf } from "./plugin-root.ts"
import { clearSwitch, writeSwitchOff } from "./settings.ts"
import { channelStep } from "./setup-channel.ts"
import {
  COUNCIL_FLAGS,
  COUNCIL_NOTE,
  COUNCIL_USAGE,
  councilChoice,
  councilStep,
  hasCouncilChoice,
} from "./setup-council.ts"
import { type Call, type Command, Presented, Verbatim } from "./types.ts"

const CacheTtlFlag = Schema.Literals(CACHE_TTLS)
const ScopeFlag = Schema.Literals(SCOPES)
const FormFlag = Schema.Literals(FORM_CHOICES)
const BooleanAnswer = Schema.Literals(["true", "false"])

const coreContext = (cwd: string, env: Context["env"]): Context => ({
  cwd,
  env,
  host: "claude",
  execution: DEFAULT_CONFIG,
  authorize: () => true,
})

/** The flags that switch one capability each, `--<name> true|false`, from the registry. */
const CAPABILITY_FLAGS = Object.fromEntries(
  CAPABILITIES.map((capability) => [capability.name, "string" as const]),
)

/**
 * The `~` note that explains a cloud run exiting 0 beside a failed step's `!` line, by the cloud
 * the run prepares. `holyagent doctor` checks the Claude Code settings and ctx7, not a Codex
 * profile, so only the Claude note sends the reader to it.
 */
const CLOUD_FAILURE_NOTES = {
  claude:
    "cloud: a failed step above does not fail this run (exit 0), so the session still starts; `holyagent doctor` reports what is still missing",
  codex:
    "cloud: a failed step above does not fail this run (exit 0), so the environment still starts; fix its cause and run the command again",
} as const

/**
 * A report as the text of stdout, one line each, and exit 1 when any step failed. A `cloud` run
 * exits 0 instead and keeps the `!` lines: an environment's setup script stops the session or task
 * from starting on a non-zero exit, and the step (ctx7 while the public quota is spent, say) can be
 * repaired afterwards.
 */
const printed = (report: Report, cloud?: keyof typeof CLOUD_FAILURE_NOTES) => {
  const lines =
    cloud !== undefined && !report.ok
      ? [...report.lines, hint(CLOUD_FAILURE_NOTES[cloud])]
      : report.lines
  return new Verbatim(`${lines.join("\n")}\n`, "", report.ok || cloud !== undefined ? 0 : 1)
}

/**
 * The scope to work on: the `--scope` value when given, else `local` when the user's own untracked
 * local settings enable the plugin (see `installedScope`), else `user`.
 */
const resolveScope = Effect.fn("resolveScope")(function* (
  flag: string | undefined,
  usage: string,
  cwd: string,
  t3Workflow: boolean,
): Effect.fn.Return<ResolvedScope, Usage | SetupFailure, Shell> {
  if (flag === undefined)
    return t3Workflow
      ? { scope: "user", source: "default", notices: [] }
      : yield* installedScope(cwd)
  const scope = yield* choiceFlag(ScopeFlag, "scope", flag, usage)
  return { scope, source: "flag" }
})

const CLAUDE_CHOICE_USAGE =
  " [--git-instructions apply|keep] [--compaction apply|keep] [--history-days <days>] [--keep-effort]"

// The answers setup asks once and an unattended run takes as flags: the three telemetry choices and
// the release channel. The channel rides on the telemetry names below, so every setup command that
// takes one takes the other.
const TELEMETRY_USAGE =
  " [--telemetry true|false] [--telemetry-remote create|<url>|none] [--telemetry-autosync true|false] [--channel latest|next|dev|<version>]"

/**
 * The flags that carry the telemetry choices, so that an unattended run (a cloud environment's
 * setup script) can pass what the interactive setup asks.
 */
const TELEMETRY_FLAGS = {
  telemetry: "string",
  "telemetry-remote": "string",
  "telemetry-autosync": "string",
  channel: "string",
} as const

/** The help lines that describe the telemetry flags on every setup command. */
const TELEMETRY_NOTES = [
  "telemetry: each of these changes only what it names, and a flag left out changes nothing that is already set; --telemetry true|false turns recording of HolyAgent's own runs on or off (telemetry.enable, true by default); --telemetry-remote create|<url>|none sets the git remote of the telemetry repository: `create` makes a private repository named holyagent-telemetry in the account gh is signed in to on github.com (never a public one) and uses it, a URL must pass the rule of `telemetry remote <url>`, `none` removes the remote; --telemetry-autosync true|false turns the background sync on or off (telemetry.autosync, false by default); while any integration has it on, setup registers one job for the machine with Bun.cron (the user crontab on Linux, a LaunchAgent on macOS, a Task Scheduler task on Windows) that syncs every harness's repository every telemetry.syncInterval minutes (30 by default; 1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60, 120, 180, 240, 360, 480, 720 or 1440), registers it again when that setting changed, and removes it when the sync is turned off or with --undo; it needs Bun with Bun.cron and says so when there is none; in a cloud container no job is registered: records leave at the end of each turn and a loop syncs at that interval. Nothing is sent before a remote is set, and setup sets the remote of the harness it configures. --dry-run describes what would change and never runs gh",
  "a missing or signed-out gh, or a repository name that is taken, prints a `!` line and the rest of setup still runs; the run exits 1 for it, and a cloud run exits 0",
  "--channel latest|next|dev|<version> saves the release the cloud setup lines run as root (releaseChannel in the user config): latest, next and dev follow what is published under that tag at every start of a cloud environment, an exact version such as 0.5.0 never changes; unset, the lines run latest, the recommended default; in a cloud run, next, dev and an exact version also make the settings load that release's plugin (see --cloud). Nothing is saved unasked: a run started as `bunx holyagent@latest`, `@next` or `@dev` only names that release, and the Claude Code setup skill asks once, in a cloud session only (a local session has no cloud setup line)",
] as const

/** Says when the terminal setup asks the telemetry questions; the Claude Code skill asks its own. */
const TELEMETRY_ASK_NOTE =
  "interactive setup in a terminal, once its screen has applied the setup, asks the three telemetry questions (record, where to share the records, background sync) with the recommended answer first, unless a telemetry flag is given or a telemetry choice is already made (telemetry.enable, telemetry.autosync or a remote); when gh is installed and signed in it first looks for the account's private holyagent-telemetry repository and for other machines recorded there, and then confirms them in one line and asks only what is missing; --no-tui, --non-interactive and --dry-run never ask"

const SETUP_USAGE =
  "setup [--scope user|project|local] [--undo] [--dry-run] [--subagent-cache-ttl 1h|5m]" +
  CLAUDE_CHOICE_USAGE +
  " [--skip-ctx7] [--<capability> true|false] [--form headless|normal] [--worktrees true|false] [--device-access true|false] [--no-tui]" +
  TELEMETRY_USAGE +
  COUNCIL_USAGE

// The internal Claude entry (`/holyagent:setup`) also takes --cloud; the public bare and Pi forms do
// not, since a cloud session is Claude Code's.
const INTERNAL_USAGE = SETUP_USAGE.replace(" [--skip-ctx7]", " [--skip-ctx7] [--cloud]")

const CLAUDE_USAGE =
  "setup claude [--scope user|project|local] [--undo] [--dry-run] [--subagent-cache-ttl 1h|5m]" +
  CLAUDE_CHOICE_USAGE +
  " [--skip-ctx7] [--cloud] [--no-tui|--non-interactive]" +
  TELEMETRY_USAGE +
  COUNCIL_USAGE
const PI_USAGE = SETUP_USAGE.replace(" [--subagent-cache-ttl 1h|5m]", "")
  .replace(CLAUDE_CHOICE_USAGE, "")
  .replace(
    "[--no-tui]",
    "[--no-tui|--non-interactive] [--no-open-browse|--browse-browser <id>] [--android-sdk-tools-zip <absolute-file>]",
  )

const CODEX_USAGE =
  "setup codex [--codex-home <absolute-directory>] [--root-only-catalog <absolute-file>] [--force|-f] [--form headless|normal] [--dry-run] [--non-interactive] [--skip-ctx7] [--cloud]" +
  TELEMETRY_USAGE
const PublicManifest = Schema.Struct({ name: Schema.Literal("holyagent"), version: Schema.String })
const installedVersion = (installedPackageRoot: string | undefined) =>
  installedPackageRoot === undefined
    ? Effect.succeed(undefined)
    : Effect.tryPromise((): Promise<unknown> =>
        readJson(join(installedPackageRoot, "package.json")),
      ).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(PublicManifest)),
        Effect.map(({ version }) => (isSemver(version) ? version : undefined)),
        Effect.orElseSucceed(() => undefined),
      )

/** Share the native profile setup across local UI and the explicit managed Cloud command. */
export const codexPlan = (
  args: Parameters<typeof stringFlag>[0],
  env: Env,
  cwd: string,
  installedPackageRoot: string | undefined,
  dryRun: boolean,
  expectedPlan?: string,
  managedInstructions?: "review" | "replace",
  delegation?: Choices["codexDelegation"],
  rootInstructions?: Choices["codexRootInstructions"],
  skipSharedPrerequisites = false,
  managedCloud = false,
) =>
  Effect.gen(function* () {
    const catalog = delegation === "preserve" ? undefined : stringFlag(args, "root-only-catalog")
    const current = defaultCodexHome(env, cwd)
    const home = stringFlag(args, "codex-home") ?? current
    const version = yield* installedVersion(installedPackageRoot)
    const report = yield* setupCodex(env, {
      home,
      alternateProfile: home !== current,
      ...(rootInstructions === "replace" ? { replaceRootInstructions: true as const } : {}),
      ...(delegation === "repair" ? { repairDelegation: true as const } : {}),
      ...(booleanFlag(args, "force") ? { force: true as const } : {}),
      dryRun,
      managedCloud,
      ...(catalog === undefined ? {} : { catalog }),
      ...(version === undefined ? {} : { version }),
      ...(expectedPlan === undefined ? {} : { expectedPlan }),
      ...(managedInstructions === undefined ? {} : { managedInstructions }),
    })
    const reviewed =
      delegation === "preserve" && stringFlag(args, "root-only-catalog") !== undefined
        ? {
            ...report,
            lines: [
              "~ Kept the existing delegation policy instead of applying the requested root-only policy.",
              ...report.lines,
            ],
          }
        : report
    if (!reviewed.ok || skipSharedPrerequisites) return reviewed
    if (booleanFlag(args, "skip-ctx7"))
      return {
        ...reviewed,
        lines: [
          ...reviewed.lines,
          "~ ctx7: explicitly skipped; documentation readiness was not verified",
        ],
      }
    if (dryRun)
      return {
        ...reviewed,
        lines: [
          ...reviewed.lines,
          "~ ctx7: apply will reuse or install the required CLI and check anonymous documentation",
        ],
      }
    const ctx7 = yield* asStep("ctx7", installCtx7(env, false, true, cwd))
    return {
      ...reviewed,
      lines: [...reviewed.lines, ...ctx7],
      ok: !ctx7.some((line) => line.startsWith("! ")),
    }
  }).pipe(
    // Each native probe/apply call supplies its absolute CODEX_HOME explicitly. Remove aliases
    // before merging the child environment so a differently cased Windows key cannot compete.
    Effect.provide(
      shellLive(
        process.platform === "win32"
          ? Object.fromEntries(
              Object.entries(env).filter(([key]) => key.toUpperCase() !== "CODEX_HOME"),
            )
          : env,
      ),
    ),
    Effect.catch((error) =>
      Effect.succeed({ ok: false, lines: [`! Codex setup: ${error.detail}`] }),
    ),
  )

const reviewedCodexPlan = (
  args: Parameters<typeof stringFlag>[0],
  env: Env,
  cwd: string,
  installedPackageRoot: string | undefined,
) => {
  let fingerprint: string | undefined
  let generation = 0
  return (
    dryRun: boolean,
    checkReviewedPlan = false,
    choices?: Choices,
    skipSharedPrerequisites = false,
  ) =>
    Effect.gen(function* () {
      const review = dryRun && !checkReviewedPlan
      const current = review ? ++generation : generation
      if ((!dryRun || checkReviewedPlan) && fingerprint === undefined)
        return { ok: false, lines: ["! Review the Codex setup plan before applying."] }
      const plan = yield* codexPlan(
        args,
        env,
        cwd,
        installedPackageRoot,
        dryRun,
        review ? undefined : fingerprint,
        dryRun ? "review" : "replace",
        choices?.codexDelegation,
        choices?.codexRootInstructions,
        skipSharedPrerequisites,
      )
      if (review && current === generation)
        fingerprint = "fingerprint" in plan ? plan.fingerprint : undefined
      return plan
    })
}

const codexCommand: Command = {
  path: ["setup", "codex"],
  usage: CODEX_USAGE,
  summary: "Prepare the selected native Codex profile and install the HolyAgent plugin",
  output: "The selected profile and the planned or applied setup steps for a new Codex session",
  notes: [
    "Profile selection is --codex-home (an absolute directory), then CODEX_HOME, then the native ~/.codex default.",
    "Apply verifies the native marketplace and plugin commands in your installed Codex CLI. Preview does not require Codex. Setup never installs or updates Codex itself and never changes a running session.",
    "If Codex is missing, install the official stable release with npm install -g @openai/codex@latest, then rerun setup. If it is installed but incompatible, update through your existing installer only when its stable release is newer.",
    "This command configures only Codex. It does not require Pi, T3 Code or Claude Code.",
    "Standard apply installs or reuses ctx7 and checks public documentation without signing in. --skip-ctx7 leaves that readiness unverified.",
    "Ordinary setup uses Codex's native delegation settings and preserves explicit opt-outs. Pass the original Codex 0.172.0 catalog with --root-only-catalog to request audited V1 delegation at depth one.",
    "In a local terminal with a detected ChatGPT desktop app, Codex setup offers a separate optional handoff to the official browser extension store.",
    "--force (-f) opts into replacing conflicting AGENTS.md with a backup and repairing verified legacy HolyAgent delegation keys. Other profile settings are kept.",
    "--dry-run never installs or writes. --form headless and --non-interactive keep line-based setup without opening the extension store.",
    ...TELEMETRY_NOTES,
    TELEMETRY_ASK_NOTE,
    `--cloud prepares a Codex Cloud environment from the script it runs before the agent starts, with no questions: add \`${CODEX_CLOUD_SETUP_COMMAND}\` to the environment's Install script (it runs latest, or the release you chose with --channel, from the home directory; a failed run fails the script, and its log shows why). It applies the profile and plugin like the steps above to CODEX_HOME when the environment sets one, else ~/.codex, uses the platform's Codex CLI and never installs or updates Codex. A failed step prints its \`!\` line and a \`~ cloud:\` note, and the run still exits 0 so that a failed step cannot fail the environment's script; read its log for \`!\` lines, because Codex caches the container once the script has run. Without --cloud a failed step exits 1. Experimental: Codex Cloud's use of that profile is untested, and test and fix pull requests are welcome; see docs/install/codex-cloud.md.`,
  ],
  flags: {
    "codex-home": "string",
    "root-only-catalog": "string",
    force: "boolean",
    form: "string",
    "dry-run": "boolean",
    "non-interactive": "boolean",
    "skip-ctx7": "boolean",
    "no-tui": "boolean",
    cloud: "boolean",
    ...TELEMETRY_FLAGS,
  },
  shortFlags: { force: "f" },
  stateless: true,
  positionals: 0,
  run: ({ args, env, cwd, installedPackageRoot, terminal, setupTui, emit }) =>
    Effect.gen(function* () {
      const dryRun = booleanFlag(args, "dry-run")
      const form = yield* formOf(args, env, CODEX_USAGE)
      const telemetry = yield* telemetryChoices(args, CODEX_USAGE)
      const channel = yield* channelChoice(args, CODEX_USAGE)
      // The telemetry answers are asked once. The release channel is saved when --channel gives it
      // and is never asked: the line it picks is Claude Code's, and Codex Cloud has its own.
      const withTelemetryStep = (report: Report, ask = false) =>
        withTelemetry(report, {
          env,
          harness: "codex",
          choices: telemetry,
          dryRun,
          ask,
          // Codex Cloud gives a process no signal, so the setup line that says it is a cloud run is
          // what marks the home as one (see `inCloud`).
          cloud: booleanFlag(args, "cloud"),
        }).pipe(Effect.flatMap((applied) => withChannel(applied, { env, choice: channel, dryRun })))
      const direct = () =>
        codexPlan(args, env, cwd, installedPackageRoot, dryRun).pipe(
          Effect.flatMap((report) => withTelemetryStep(report)),
          Effect.map(printed),
        )
      if (booleanFlag(args, "cloud")) {
        // Questions cannot be answered from an environment's setup script, so --cloud never opens
        // the screen, whatever other flags come with it. It reuses the managed-profile apply that
        // `setup codex cloud --apply` runs, and like a Claude cloud run it exits 0 beside a failed
        // step so that the environment still starts.
        const report = yield* codexPlan(
          args,
          env,
          cwd,
          installedPackageRoot,
          dryRun,
          undefined,
          undefined,
          undefined,
          undefined,
          false,
          true,
        )
        return printed(
          yield* withTelemetryStep({
            ...report,
            lines: [
              `~ cloud: Codex profile ${stringFlag(args, "codex-home") ?? defaultCodexHome(env, cwd)}; Codex Cloud's use of it is unverified`,
              ...report.lines,
            ],
          }),
          "codex",
        )
      }
      if (
        dryRun ||
        booleanFlag(args, "no-tui") ||
        booleanFlag(args, "non-interactive") ||
        (form.form === "headless" && form.source === "flag")
      )
        return yield* direct()
      const plan = reviewedCodexPlan(args, env, cwd, installedPackageRoot)
      const interactive = yield* runInteractive({
        env,
        cwd,
        scope: "user",
        terminal,
        undo: false,
        dryRun: false,
        t3Workflow: true,
        noTui: false,
        choiceFlag: false,
        form,
        ...(setupTui === undefined ? {} : { load: setupTui }),
        notify: emit,
        apply: () => plan(false),
        combined: {
          codexHome: stringFlag(args, "codex-home") ?? defaultCodexHome(env, cwd),
          onlyCodex: true,
          run: (_target, choices, _capabilities, preview, _skipShared, _replacePi, check) =>
            plan(preview, check, choices),
        },
      })
      if (interactive.kind === "done") return printed(interactive.report)
      if (interactive.kind === "applied")
        // The screen has closed and its setup was applied: the questions go here, on the terminal.
        return yield* saveSetupResult(
          yield* withTelemetryStep(interactive.report, true),
          false,
          env,
        )
      return yield* direct()
    }).pipe(Effect.provide(shellLive(env))),
}

const CAPABILITY_NAMES = CAPABILITIES.map((capability) => capability.name).join(", ")

/**
 * A boolean flag's value (`--worktrees true|false`) as the choice it makes, or `undefined` when not
 * given. The `on`, `off`, `yes` and `no` that 0.4.5 took stay accepted (see
 * {@link booleanFromText}), so scripts and recorded setup lines keep running.
 */
const switchFlag = Effect.fn("switchFlag")(function* (
  args: Parameters<typeof stringFlag>[0],
  name: string,
  usage: string,
) {
  const value = stringFlag(args, name)
  if (value === undefined) return undefined
  const chosen = booleanFromText(value)
  if (chosen === undefined)
    return yield* new Usage({
      message: `Invalid value for --${name}: ${value}`,
      hint: `Usage: holyagent ${usage}`,
    })
  return chosen
})

/**
 * The Claude Code answer flags: `--git-instructions apply|keep`, `--compaction apply|keep` and
 * `--history-days <days>`; an absent flag leaves the compaction and history questions open and
 * keeps Claude Code's git instructions, which setup never asks about. `--keep-effort` is no answer:
 * it makes the run keep the root's effort that the settings already hold.
 */
const CLAUDE_CHOICE_FLAGS = {
  "git-instructions": "string",
  compaction: "string",
  "history-days": "string",
  "keep-effort": "boolean",
} as const

const GitFlag = Schema.Literals(GIT_ANSWERS)
const CompactionFlag = Schema.Literals(COMPACTION_ANSWERS)
const HistoryDaysFlag = Schema.NumberFromString.check(Schema.isInt(), Schema.isGreaterThan(0))

/**
 * The answers `--git-instructions`, `--compaction` and `--history-days` give, as Claude choices; a
 * flag not given adds none.
 */
const claudeChoices = Effect.fn("claudeChoices")(function* (
  args: Parameters<typeof stringFlag>[0],
  usage: string,
) {
  const git = stringFlag(args, "git-instructions")
  const compaction = stringFlag(args, "compaction")
  const history = stringFlag(args, "history-days")
  return {
    ...(git === undefined
      ? {}
      : { gitInstructions: yield* choiceFlag(GitFlag, "git-instructions", git, usage) }),
    ...(compaction === undefined
      ? {}
      : { compaction: yield* choiceFlag(CompactionFlag, "compaction", compaction, usage) }),
    ...(history === undefined
      ? {}
      : {
          historyDays: yield* Schema.decodeUnknownEffect(HistoryDaysFlag)(history).pipe(
            Effect.mapError(
              () =>
                new Usage({
                  message: `Invalid value for --history-days: ${history} (a whole number of days, 1 or more)`,
                  hint: `Usage: holyagent ${usage}`,
                }),
            ),
          ),
        }),
  } satisfies ClaudeChoices
})

/**
 * The capabilities a command line switches: each `--<capability> true|false` given, by its
 * `pi.features` key.
 */
const capabilitySwitches = Effect.fn("capabilitySwitches")(function* (
  args: Parameters<typeof stringFlag>[0],
  usage: string,
) {
  const entries = yield* Effect.forEach(CAPABILITIES, (capability) =>
    switchFlag(args, capability.name, usage).pipe(
      Effect.map((value) => (value === undefined ? [] : [[capability.feature, value] as const])),
    ),
  )
  const choices: CapabilityChoices = Object.fromEntries(entries.flat())
  return choices
})

/**
 * The telemetry choices the command line gives: `--telemetry true|false`, `--telemetry-autosync
 * true|false` and `--telemetry-remote create|none|<url>`. A flag not given adds none, so it changes
 * nothing that is already set. A URL must pass the rule of `telemetry remote`, and the run stops
 * with the usage before anything is written when it does not.
 */
const telemetryChoices = Effect.fn("telemetryChoices")(function* (
  args: Parameters<typeof stringFlag>[0],
  usage: string,
) {
  const enable = yield* switchFlag(args, "telemetry", usage)
  const autosync = yield* switchFlag(args, "telemetry-autosync", usage)
  const given = stringFlag(args, "telemetry-remote")
  const problem = given === undefined ? undefined : savedRemoteProblem(given)
  if (given !== undefined && given !== "create" && given !== "none" && problem !== undefined)
    return yield* new Usage({
      message: `Invalid value for --telemetry-remote: ${given}: ${problem}`,
      hint: `Give create, none, or a git URL (https://host/path, ssh://host/path or user@host:path). Usage: holyagent ${usage}`,
    })
  return {
    ...(enable === undefined ? {} : { enable }),
    ...(given === undefined
      ? {}
      : {
          remote:
            given === "create" || given === "none" ? { kind: given } : { kind: "url", url: given },
        }),
    ...(autosync === undefined ? {} : { autosync }),
  } satisfies TelemetryChoices
})

/**
 * The release channel the command line gives, `--channel latest|next|dev|<version>`, or undefined
 * when the flag is left out. A value that is no channel stops the run with the usage before
 * anything is written, because it goes into the command a cloud environment runs as root.
 */
const channelChoice = Effect.fn("channelChoice")(function* (
  args: Parameters<typeof stringFlag>[0],
  usage: string,
) {
  const given = stringFlag(args, "channel")
  if (given === undefined) return undefined
  return yield* Schema.decodeUnknownEffect(ReleaseChannel)(given).pipe(
    Effect.mapError(
      () =>
        new Usage({
          message: `Invalid value for --channel: ${given}`,
          hint: `${RELEASE_CHANNEL_RULE}. Usage: holyagent ${usage}`,
        }),
    ),
  )
})

/**
 * Adds the release channel step to the report of a setup run (see `channelStep`); a run with
 * nothing to say about it adds no line. A failed save turns the report not ok, like any step.
 */
const withChannel = Effect.fn("withChannel")(function* (
  report: Report,
  options: Parameters<typeof channelStep>[0],
) {
  return withChannelStep(report, yield* channelStep(options))
})

/** The report of a setup run with the lines of an already applied release channel step. */
const withChannelStep = (report: Report, step: Report): Report =>
  step.lines.length === 0
    ? report
    : { ...report, lines: beforeSummary(report.lines, step.lines), ok: report.ok && step.ok }

/** The closing line of a settings report: `no changes`, `added 12` or `dry run: would add 3, ...`. */
const SUMMARY =
  /^(?:no changes|dry run: would .*|(?:added|replaced|removed) \d+(?:, (?:added|replaced|removed) \d+)*)$/

/** The lines of a report with `extra` before its closing summary line, which stays last. */
const beforeSummary = (lines: ReadonlyArray<string>, extra: ReadonlyArray<string>) => {
  const last = lines.at(-1)
  return last !== undefined && SUMMARY.test(last)
    ? [...lines.slice(0, -1), ...extra, last]
    : [...lines, ...extra]
}

/** What the telemetry step of a setup run is given. */
interface TelemetryStepOptions {
  readonly env: Env
  readonly harness: Harness
  readonly choices: TelemetryChoices
  readonly dryRun: boolean
  readonly ask?: boolean
  readonly remind?: boolean
  /** The run takes the machine's background sync job away (`--undo` at user scope). */
  readonly undo?: boolean
  /** The run is a cloud setup run (`--cloud`, or a claude.ai cloud session). */
  readonly cloud?: boolean
}

/**
 * Adds the telemetry step to the report of a setup run: the choices the flags gave or the questions
 * answered (see {@link withTelemetryChoices}), then the machine's background sync job brought in
 * line with the settings (see `scheduleStep`): registered with Bun.cron while `telemetry.autosync`
 * is on, registered again for a changed `telemetry.syncInterval`, removed when the sync is off or
 * the run is `--undo`, and in a cloud container started as a loop. That second part runs whether or
 * not a telemetry flag was given, and says nothing when there is no job wanted and none there. With
 * `--dry-run` and a pending `--telemetry-autosync` it is left to the line that says the sync would
 * turn on or off, since the setting is not written yet.
 */
const withTelemetry = Effect.fn("withTelemetry")(function* (
  report: Report,
  options: TelemetryStepOptions,
) {
  const chosen = yield* withTelemetryChoices(report, options)
  if (options.dryRun && options.choices.autosync !== undefined) return chosen
  const step = yield* scheduleStep(options.env, {
    ...(options.undo === true ? { undo: true } : {}),
    ...(options.cloud === true ? { cloud: true } : {}),
    ...(options.dryRun ? { dryRun: true } : {}),
  })
  return step.lines.length === 0
    ? chosen
    : {
        ...chosen,
        lines: beforeSummary(chosen.lines, step.lines),
        ok: chosen.ok && step.ok,
      }
})

/**
 * Adds the telemetry choices to the report of a setup run: the choices the flags gave, or, when the
 * run is interactive (`ask`), the answers to the three questions, put once while the user config
 * holds no choice about recording yet and no telemetry flag was given. A run with neither changes
 * nothing, so setup stays silent about telemetry; only the run the Claude Code skill makes
 * (`remind`) says in one `~` line that the choices are still open, which is the skill's cue to ask.
 * A failed step turns the report not ok, as for any step; a cloud run still exits 0 (see
 * `printed`).
 */
const withTelemetryChoices = Effect.fn("withTelemetryChoices")(function* (
  report: Report,
  options: TelemetryStepOptions,
) {
  const { env, harness, choices, dryRun } = options
  const open =
    !dryRun && !hasTelemetryChoices(choices) && (options.ask === true || options.remind === true)
      ? !(yield* telemetryDecided(env))
      : false
  const questions =
    open && options.ask === true && report.ok ? yield* askTelemetryChoices(env, harness) : undefined
  const applied = questions?.choices ?? choices
  const reminder =
    open && options.remind === true && report.ok
      ? [
          hint(
            "telemetry: not chosen yet; recording is on by default and nothing leaves this machine until a remote is set. Choose with --telemetry true|false, --telemetry-remote create|<url>|none and --telemetry-autosync true|false",
          ),
        ]
      : []
  if (!hasTelemetryChoices(applied) && (questions?.notes.length ?? 0) === 0)
    return reminder.length === 0
      ? report
      : { ...report, lines: beforeSummary(report.lines, reminder) }
  const step = yield* applyTelemetryChoices(env, harness, applied, dryRun)
  return {
    ...report,
    lines: beforeSummary(report.lines, [...(questions?.notes ?? []), ...step.lines]),
    ok: report.ok && step.ok,
  }
})

/** The form `--form` names, or the one detected from the machine. */
const formOf = Effect.fn("formOf")(function* (
  args: Parameters<typeof stringFlag>[0],
  env: Parameters<typeof chooseForm>[0],
  usage: string,
) {
  const flag = stringFlag(args, "form")
  return chooseForm(
    env,
    flag === undefined ? undefined : yield* choiceFlag(FormFlag, "form", flag, usage),
  )
})
const DOCTOR_USAGE = "doctor [--scope user|project|local] [--form headless|normal] [--fix]"

const setupCommand = (target?: SetupTarget, usage = INTERNAL_USAGE): Command => {
  return {
    path: target === undefined ? ["setup"] : ["setup", target],
    usage,
    summary:
      target === "claude"
        ? "Configure HolyAgent for Claude Code, preserving your settings"
        : "Configure HolyAgent for T3 Code, skipping every step already done",
    output:
      "report lines: `+` added, `=` already in place, `-` skipped (with --undo: removed), `~` kept or needs you, `!` failed; exit 1 when any step failed" +
      (usage.includes("--cloud")
        ? ", except in a cloud run (--cloud, or CLAUDE_CODE_REMOTE=true), which prints the `!` lines and a `~ cloud:` note and exits 0"
        : ""),
    notes: [
      "Pi setup uses user scope by default and checks that T3 Code was opened at least once. It does not change Claude Code settings unless you also select Claude Code in bare interactive setup",
      "installs or reuses the required ctx7 CLI and checks public documentation without signing in. Setup no longer installs external Context7 skills or rules; existing files are left in place",
      "when Pi is in use (HOLYAGENT_HOST=pi, or pi on PATH; not in a cloud session), makes Pi's packages match the HolyAgent config: `pi install npm:<name>@<pin>` for each package the config enables that Pi's settings do not list at that pin, and `pi remove npm:<name>` for each feature package the settings list, the config turns off and setup recorded installing (any other is kept, with a ~ line naming the pi remove command to run by hand); scope user works on Pi's global settings, project and local on the project's .pi/settings.json with -l; nothing runs while pi.enable is false; re-run setup after changing pi.features or pi.web in the config",
      `internal Claude entry only: merges these keys into the settings file of --scope without changing any value already set, except a subagentPromptCacheTtl an earlier setup wrote and the root's effort below: attribution, subagentPromptCacheTtl, agent holyagent:holyagent (the root agent: Claude Code deprecated a plugin setting the session's agent, so the user settings carry it; a different agent you set stays), autoCompactWindow 400000 and env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE 97 (HolyAgent's compaction default, which with them reproduces Claude Code's Auto experiment window in every session), modelSettings effortLevel ${ROOT_EFFORT_WORDS} (the root's effort, which the root agent file cannot set on the main thread; each run of setup sets it, replacing a different value (reporting the replaced one) and adding the key to an entry that /effort auto left without one, except with --keep-effort, which writes it only for a model without a modelSettings entry and is what to use when completing missing settings and not re-applying HolyAgent's defaults; afterwards the model and the effort are yours to change with /model, /effort or by editing modelSettings, since nothing reverts them (doctor --fix keeps them too) and neither the check nor the SessionStart notice reports them, while doctor names a level an earlier setup wrote and HolyAgent has changed since; not in --scope project), extraKnownMarketplaces and enabledPlugins; it removes the modelSettings autoCompactWindow 450000 that earlier versions wrote for the Opus 5.5 root when the record shows setup added it and the value is unchanged (any other value stays)`,
      "internal Claude entry only: in --scope project, the shared .claude/settings.json that every collaborator of the repository reads, the compaction keys are written only for --compaction apply, which records the answer; --compaction keep records it and writes nothing; unanswered, setup prints a `~` note and treats nothing as missing; the other scopes write the compaction keys without asking, and there --compaction apply changes nothing while --compaction keep records the answer for the file (the unset defaults are still written); when the user settings override the 400000 window (a modelSettings autoCompactWindow above it, autoCompactEnabled false, or CLAUDE_CODE_AUTO_COMPACT_WINDOW above it in the settings env), setup prints one `~ compaction:` line that suggests /autocompact auto all or --compaction keep, the SessionStart line says the same until a keep is recorded for the user or local settings, and nothing prints while the default holds",
      "internal Claude entry only: Claude Code's built-in git instructions stay in force by default, because HolyAgent's root follows them where they agree with its own rules and governs only where they differ; setup says nothing about includeGitInstructions and treats it as no required key; --git-instructions apply writes includeGitInstructions false (never over a value already set) and records the answer for a user who wants them dropped, --git-instructions keep writes nothing and records the answer",
      "internal Claude entry only: --history-days <days> writes cleanupPeriodDays where unset, after how many days Claude Code deletes old conversations and session files; never in --scope project, where a `~` line says so; `setup status` asks for it while no settings file of the user or the project sets the key, outside a cloud session",
      "internal Claude entry only: --scope picks the file like Claude Code's scopes: user is CLAUDE_CONFIG_DIR/settings.json, else ~/.claude/settings.json; project is .claude/settings.json and local is .claude/settings.local.json, both in the git top-level of the current directory when that is the current directory or above it and holds a .git entry, else in the current directory (a `~` line says so, outside a repository too); project and local refuse a symlinked settings file or .claude folder with a `!` line; ctx7 is installed for the user whatever the scope",
      "internal Claude entry only: without --scope the scope is user, for the Claude Code settings and the Pi packages alike, unless your own uncommitted .claude/settings.local.json sets holyagent@holyagent to true under enabledPlugins, in a git work tree where git does not track that file, which makes both local (a tracked file, or a folder that is not a trusted git work tree, keeps user and a `~ scope:` line names the file and says --scope local targets it); an explicit false there stops the search and keeps user; a committed .claude/settings.json that enables the plugin never changes the scope, and a `~ scope:` line names the file and says --scope project targets it; the output starts with a `~ scope:` line naming the scope and, when inferred, the file; a symlinked local or project file is not read (a `~ scope:` line says so for local); a local file that is not a JSON object fails with a `!` line naming it and nothing runs",
      "internal Claude settings: setup records their keys, per settings file, in holyagent/setup-records.json under CLAUDE_CONFIG_DIR (else ~/.claude), outside the project",
      "--undo removes from the --scope file only what that record says setup added, and only while the value still equals what setup wrote: a changed value, and a key with no record (set before setup or by an earlier version), is kept and reported with `~`, so remove it by hand; permissions.deny loses only the entries setup added (earlier versions recorded WebSearch and WebFetch there, which --undo still takes back), and parent objects left empty are dropped; removed keys print `-` lines (`= nothing to remove` when absent); the file's record is cleared; at user scope it also removes the machine's background telemetry sync job with Bun.cron.remove, together with its launcher (the telemetry settings stay as they are); ctx7 and the Pi packages stay installed; honors --dry-run",
      "a failed step is reported and the rest still run, and setup exits 1; in a claude.ai cloud session (CLAUDE_CODE_REMOTE=true) ctx7 is installed like anywhere else, while the Pi steps are skipped and settings are merged without extraKnownMarketplaces and enabledPlugins on the latest channel or none, because claude.ai syncs the plugin itself from main (so does --cloud outside one), and with them on the dev channel or an exact version, so the session loads that release's plugin; a cloud run, with --cloud or in a cloud session, prints the `!` line of a failed step and a `~ cloud:` note but exits 0, because the claude.ai environment's setup script stops the session from starting on a non-zero exit, and holyagent doctor still fails for what is missing",
      `capabilities: ${CAPABILITY_NAMES}; each is one switch of pi.features with the packages, tool settings and doctor check that follow from it (docs/pi/configuration.md); \`--<capability> true|false\` turns one on or off by writing pi.features.<key> to the HolyAgent config of the scope (the user's config.json for user, the project's .holyagent/config.json for project and local), only for a value that differs from what the config decides, and the Pi step then installs or removes its packages in the same run; a capability flag applies directly, without the screen, and is refused with --undo`,
      "--form headless|normal picks the form every capability is applied in; without it setup detects the machine (CI set, a claude.ai cloud session, or no DISPLAY or WAYLAND_DISPLAY on Linux means headless, else normal) and prints a `~ form:` line; the headless form does not offer the desktop capability; the normal form uses the official Cua Driver on PATH and does not install a Pi desktop package",
      "the T3 Code part of setup (the Pi provider, device access, new threads in worktrees and the keys it always applies) has two choices, new threads in worktrees and agent device access; the Pi provider is always on while pi.enable is true; public local setup offers simulator preparation even when prerequisites are missing, without selecting it for you",
      "in a terminal, when Pi is in use and the config loads with pi.enable true (or the T3 part has work: scope user, T3 Code installed), setup shows an interactive screen with a row for each capability and, with T3 work, the two T3 choices, a review of what will change and the keys it always applies, and applies on confirm; up/down or j/k move, Enter changes the focused option, Review choices opens the plan, and Esc or Ctrl-C cancels without writing; the installed public CLI loads the renderer from its own package",
      "in graphical Pi setup, open browser-use to enable or disable it and mark compatible detected browsers. If nothing was saved, only a compatible detected system default is selected. Apply saves the selection. Setup runs the pinned Browse CLI with the HolyAgent package runner after review and closing the screen. Pairing requires entering the one-time code in the selected browser profile. Dry-run and non-interactive setup do not run Browse",
      ...TELEMETRY_NOTES,
      COUNCIL_NOTE,
      TELEMETRY_ASK_NOTE,
      "--worktrees true|false and --device-access true|false make a choice without the screen and apply directly, leaving the other choice true, and so does a capability flag; --no-tui keeps the screen out and does not authorize simulator downloads on its own; the line-based setup runs too, with one `~ t3 tui:` line saying why, when stdin or stdout is not a terminal, CI is set, TERM is dumb, or a flag above was given; if the selected public renderer fails, setup stops without applying defaults",
    ],
    flags: {
      scope: "string",
      undo: "boolean",
      "dry-run": "boolean",
      "subagent-cache-ttl": "string",
      ...CLAUDE_CHOICE_FLAGS,
      "skip-ctx7": "boolean",
      cloud: "boolean",
      worktrees: "string",
      "device-access": "string",
      "no-tui": "boolean",
      form: "string",
      ...CAPABILITY_FLAGS,
      ...TELEMETRY_FLAGS,
      ...COUNCIL_FLAGS,
    },
    stateless: true,
    positionals: 0,
    run: ({
      args,
      env,
      cwd,
      root,
      emit,
      terminal,
      setupTui,
      t3Workflow,
      installedPackageRoot,
      surface,
    }) =>
      Effect.gen(function* () {
        // The Claude entries are the ones that take --cloud, which a claude.ai cloud session implies.
        const cloudRun =
          (target === "claude" || target === undefined) &&
          (booleanFlag(args, "cloud") || inCloudSession(env))
        // A cloud run leaves a record of its outcome for the next session to read: its script ends
        // in `|| true`, so a failure would otherwise go unseen. Only the environment's script writes
        // it: a run from inside a session (Claude Code sets CLAUDECODE=1 for its commands) would
        // replace a failed script run with its own clean one.
        const scriptRun = cloudRun && env.CLAUDECODE !== "1"
        // Only that apply run exits 0 on failure: a run from inside a session, `--undo` and
        // `--dry-run` report their failures as any other setup run does, since nothing about them
        // can make the environment's script stop the session from starting.
        const finish = (report: Report) =>
          scriptRun && !booleanFlag(args, "dry-run") && !booleanFlag(args, "undo")
            ? recordCloudRun(env, version, report.lines).pipe(Effect.as(printed(report, "claude")))
            : Effect.succeed(printed(report))
        const resolved = yield* resolveScope(
          stringFlag(args, "scope"),
          usage,
          cwd,
          target === "pi" || (target === undefined && t3Workflow),
        ).pipe(Effect.catchTag("SetupFailure", (error) => Effect.succeed(error)))
        if (resolved instanceof SetupFailure) {
          return yield* finish({ lines: [`! scope: ${resolved.message}`], ok: false })
        }
        const subagentCacheTtl = yield* choiceFlag(
          CacheTtlFlag,
          "subagent-cache-ttl",
          stringFlag(args, "subagent-cache-ttl") ?? DEFAULT_CACHE_TTL,
          usage,
        )
        const claude = yield* claudeChoices(args, usage)
        const telemetry = yield* telemetryChoices(args, usage)
        const channel = yield* channelChoice(args, usage)
        const council = yield* councilChoice(args, usage)
        if (booleanFlag(args, "undo") && hasCouncilChoice(council))
          return yield* new Usage({
            message: "--undo takes no council flag",
            hint: `Usage: holyagent ${usage}`,
          })
        if (booleanFlag(args, "undo") && hasTelemetryChoices(telemetry))
          return yield* new Usage({
            message: "--undo takes no telemetry flag",
            hint: `Usage: holyagent ${usage}`,
          })
        if (booleanFlag(args, "undo") && channel !== undefined)
          return yield* new Usage({
            message: "--undo takes no channel flag",
            hint: `Usage: holyagent ${usage}`,
          })
        const telemetryHarness: Harness =
          target === "claude" || target === "pi" ? target : harnessOf(env)
        // The telemetry answers are asked once. The release channel is never asked here: it picks
        // the line of a claude.ai environment, so only a cloud session is asked, through the setup
        // skill (see `setupGaps`).
        // A cloud run's plugin entries follow the saved channel, so `--channel` is applied before the
        // settings step and its lines are kept for the report: the step runs once, whichever comes
        // first (see `apply`).
        const channelOptions = {
          env,
          choice: channel,
          dryRun: booleanFlag(args, "dry-run"),
          // Only a cloud run says what it runs when nothing is chosen: a local session has no cloud
          // setup line to pick a release for, so it is never asked.
          remind: cloudRun,
          ...(installedPackageRoot === undefined ? {} : { installedPackageRoot }),
        }
        let channelApplied: Report | undefined
        const channelOnce = Effect.fn("channelOnce")(function* () {
          channelApplied ??= yield* channelStep(channelOptions)
          return channelApplied
        })
        const withTelemetryStep = (report: Report, ask = false) =>
          withTelemetry(report, {
            env,
            harness: telemetryHarness,
            choices: telemetry,
            dryRun: booleanFlag(args, "dry-run"),
            ask,
            // The machine's job belongs to the user, so only an undo of the user scope takes it away.
            undo: booleanFlag(args, "undo") && resolved.scope === "user",
            cloud: cloudRun,
            // The Claude Code skill asks through the ask tool and takes its cue from this line.
            remind:
              telemetryHarness === "claude" &&
              !t3Workflow &&
              !cloudRun &&
              !booleanFlag(args, "undo"),
          }).pipe(
            Effect.flatMap((applied) =>
              booleanFlag(args, "undo")
                ? Effect.succeed(applied)
                : Effect.map(channelOnce(), (step) => withChannelStep(applied, step)),
            ),
            // The council answers, which `setup status` asks for, are saved like the other answers.
            Effect.flatMap((applied) =>
              Effect.map(
                councilStep({ env, choice: council, dryRun: booleanFlag(args, "dry-run") }),
                (step) => withChannelStep(applied, step),
              ),
            ),
          )
        const flagged = {
          worktrees: yield* switchFlag(args, "worktrees", usage),
          deviceAccess: yield* switchFlag(args, "device-access", usage),
        }
        const capabilities = yield* capabilitySwitches(args, usage)
        const form = yield* formOf(args, env, usage)
        const skipBrowse = booleanFlag(args, "no-open-browse")
        const browseBrowser = stringFlag(args, "browse-browser")
        if (skipBrowse && !booleanFlag(args, "no-tui"))
          return yield* new Usage({
            message: "--no-open-browse requires --no-tui",
            hint: `Usage: holyagent ${usage}`,
          })
        if (skipBrowse && (booleanFlag(args, "open-browse") || browseBrowser !== undefined))
          return yield* new Usage({
            message: "--no-open-browse cannot be combined with --open-browse or --browse-browser",
            hint: `Usage: holyagent ${usage}`,
          })
        const openBrowse =
          !skipBrowse &&
          surface === "public" &&
          target === "pi" &&
          booleanFlag(args, "no-tui") &&
          capabilities.browserUse === true
        if ((booleanFlag(args, "open-browse") || browseBrowser !== undefined) && !openBrowse)
          return yield* new Usage({
            message: "--browse-browser and --open-browse require --no-tui and --browser-use true",
            hint: `Usage: holyagent ${usage}`,
          })
        if (openBrowse && stringFlag(args, "browser-executable") !== undefined)
          return yield* new Usage({
            message: "Terminal Browse selects a detected browser by id, not --browser-executable",
            hint: `Usage: holyagent ${usage}`,
          })
        const browseUnavailable = openBrowse
          ? terminalBrowseUnavailable(env, {
              terminal,
              form,
              dryRun: booleanFlag(args, "dry-run"),
              nonInteractive: booleanFlag(args, "non-interactive"),
            })
          : undefined
        if (
          booleanFlag(args, "undo") &&
          (Object.keys(capabilities).length > 0 || stringFlag(args, "form") !== undefined)
        )
          return yield* new Usage({
            message: "--undo takes no capability flag and no --form",
            hint: `Usage: holyagent ${usage}`,
          })
        const androidSdkArchive = stringFlag(args, "android-sdk-tools-zip")
        if (
          androidSdkArchive !== undefined &&
          (androidSdkArchive.trim() === "" ||
            surface !== "public" ||
            target !== "pi" ||
            process.platform !== "win32" ||
            process.arch !== "x64" ||
            resolved.scope !== "user" ||
            flagged.deviceAccess !== true ||
            terminal?.stdin !== true ||
            !terminal.stdout ||
            form.form !== "normal" ||
            localGraphicalHostUnavailable(env) !== undefined ||
            booleanFlag(args, "undo") ||
            booleanFlag(args, "non-interactive"))
        )
          return yield* new Usage({
            message:
              "--android-sdk-tools-zip requires local interactive Windows x64 user setup and --device-access true",
            hint: `Usage: holyagent ${usage}`,
          })
        const configuredPiProfile = () => resolveT3PiProfile(env, t3SettingsFile(env))
        let reviewedPiProfile: string | undefined
        let piReviewGeneration = 0
        const apply = (
          choices: {
            readonly worktrees?: boolean | undefined
            readonly deviceAccess?: boolean | undefined
            readonly piProviders?: PiProviderSelection
          },
          chosen: CapabilityChoices,
          notes: ReadonlyArray<string> = [],
          selected?: {
            readonly target: SetupTarget
            readonly dryRun: boolean
            readonly skipSharedPrerequisites: boolean
            readonly replacePiRegistration?: boolean
            readonly reviewPiProfile?: "capture" | "compare"
          },
        ) =>
          Effect.gen(function* () {
            const selectedTarget = selected?.target ?? target
            // A cloud run writes the plugin entries of the saved channel, so `--channel` is saved
            // first. A dry run saves nothing, so its preview shows the saved channel's entries.
            const cloudApply = selected === undefined && cloudRun && !booleanFlag(args, "undo")
            if (cloudApply) yield* channelOnce()
            const preview =
              cloudApply &&
              booleanFlag(args, "dry-run") &&
              channel !== undefined &&
              channel !== (yield* savedChannel(env))
                ? [
                    hint(
                      `cloud: this preview shows the plugin entries of the saved channel, not of --channel ${channel}; a run without --dry-run saves it first`,
                    ),
                  ]
                : []
            const capture = selected?.reviewPiProfile === "capture"
            const generation = capture ? ++piReviewGeneration : piReviewGeneration
            if (capture) reviewedPiProfile = undefined
            const expectedT3PiProfile = capture
              ? ((yield* configuredPiProfile())?.directory ?? "")
              : selected?.reviewPiProfile === "compare"
                ? reviewedPiProfile
                : undefined
            if (selected?.reviewPiProfile === "compare" && expectedT3PiProfile === undefined)
              return { ok: false, lines: ["! Review the current T3 Pi profile before applying."] }
            const prepareDevices =
              surface === "public" &&
              (selectedTarget === "pi" || (selectedTarget === undefined && t3Workflow)) &&
              resolved.scope === "user" &&
              choices.deviceAccess !== false &&
              !booleanFlag(args, "undo")
            const devicePreparation = !prepareDevices
              ? undefined
              : (selected?.dryRun ?? booleanFlag(args, "dry-run")) ||
                  booleanFlag(args, "non-interactive") ||
                  form.form !== "normal" ||
                  localGraphicalHostUnavailable(env) !== undefined
                ? "preview"
                : choices.deviceAccess === true &&
                    (selected !== undefined || flagged.deviceAccess === true)
                  ? "apply"
                  : "inspect"
            const report = yield* coreSetup.setup(coreContext(cwd, env), {
              scope: resolved.scope,
              ...(selectedTarget === undefined ? { t3Workflow } : { target: selectedTarget }),
              ...(selectedTarget === "claude" || installedPackageRoot === undefined
                ? {}
                : { installedPackageRoot }),
              ...(selectedTarget !== "claude" && selected?.replacePiRegistration === true
                ? { replacePiRegistration: true }
                : {}),
              ...(expectedT3PiProfile === undefined ? {} : { expectedT3PiProfile }),
              undo: booleanFlag(args, "undo"),
              subagentCacheTtl,
              ...(Object.keys(claude).length === 0 ? {} : { claude }),
              ...((selectedTarget === "claude" || selectedTarget === undefined) &&
              booleanFlag(args, "keep-effort")
                ? { keepEffort: true }
                : {}),
              // The Claude entries take --cloud: `setup claude`, and the plugin's own `setup`, which has
              // no target. A flag the public bare and Pi forms do not declare never reaches here.
              ...((selectedTarget === "claude" || selectedTarget === undefined) &&
              booleanFlag(args, "cloud")
                ? { cloud: true }
                : {}),
              dryRun: selected?.dryRun ?? booleanFlag(args, "dry-run"),
              skipCtx7:
                selected?.skipSharedPrerequisites === true || booleanFlag(args, "skip-ctx7"),
              verifyAnonymousCtx7: selected?.skipSharedPrerequisites !== true,
              ...(choices.worktrees === undefined ? {} : { worktrees: choices.worktrees }),
              ...(devicePreparation !== undefined
                ? { deviceAccess: true, devicePreparation }
                : choices.deviceAccess === undefined
                  ? {}
                  : { deviceAccess: choices.deviceAccess }),
              ...(androidSdkArchive === undefined ? {} : { androidSdkArchive }),
              ...(openBrowse && browseUnavailable === undefined && selected === undefined
                ? { desktopBrowseHandoff: true }
                : {}),
              capabilities: selectedTarget === "claude" ? {} : chosen,
              ...(selectedTarget === "claude" || choices.piProviders === undefined
                ? {}
                : { piProviders: choices.piProviders }),
              form,
            })
            if (capture && generation === piReviewGeneration && report.ok)
              reviewedPiProfile = expectedT3PiProfile
            return {
              ...report,
              lines: [
                hint(`scope: ${describeScope(resolved)}`),
                ...scopeNotices(resolved).map((notice) => hint(`scope: ${notice}`)),
                ...notes,
                ...preview,
                ...report.lines,
              ],
            } satisfies Report
          }).pipe(
            Effect.provide(shellLive(env)),
            Effect.catch((error) =>
              Effect.succeed({ lines: [`! setup: ${error.message}`], ok: false }),
            ),
          )
        if (target === "claude")
          return yield* finish(yield* withTelemetryStep(yield* apply(flagged, capabilities)))
        const reviewedCodex = reviewedCodexPlan(args, env, cwd, installedPackageRoot)
        const browserExecutable = stringFlag(args, "browser-executable")
        const interactive = yield* runInteractive({
          env,
          cwd,
          scope: resolved.scope,
          undo: booleanFlag(args, "undo"),
          dryRun: booleanFlag(args, "dry-run"),
          terminal,
          t3Workflow: t3Workflow || target === "pi",
          ...(surface === "public" && (target === "pi" || target === undefined)
            ? { prepareDevices: true }
            : {}),
          noTui: booleanFlag(args, "no-tui") || booleanFlag(args, "non-interactive"),
          choiceFlag:
            flagged.worktrees !== undefined ||
            flagged.deviceAccess !== undefined ||
            Object.keys(capabilities).length > 0,
          form,
          ...(surface === "public"
            ? {
                browse: {
                  packageRoot: installedPackageRoot,
                  ...(browserExecutable === undefined ? {} : { executable: browserExecutable }),
                },
              }
            : {}),
          ...(setupTui === undefined ? {} : { load: setupTui }),
          notify: emit,
          apply: (choices, chosen, replacePiRegistration) =>
            target === "pi"
              ? apply(choices, chosen, [], {
                  target: "pi",
                  dryRun: booleanFlag(args, "dry-run"),
                  skipSharedPrerequisites: false,
                  replacePiRegistration,
                  reviewPiProfile: "compare",
                })
              : apply(choices, chosen),
          ...(surface === "public" && target === "pi"
            ? {
                previewPi: (choices, chosen, checkReviewedPlan) =>
                  apply(choices, chosen, [], {
                    target: "pi",
                    dryRun: true,
                    skipSharedPrerequisites: false,
                    replacePiRegistration: true,
                    reviewPiProfile: checkReviewedPlan === true ? "compare" : "capture",
                  }),
              }
            : {}),
          ...(surface === "public" && target === undefined
            ? {
                combined: {
                  codexHome: stringFlag(args, "codex-home") ?? defaultCodexHome(env, cwd),
                  integrations: {
                    initial: {
                      pi: yield* integrationEnabled(env, "pi"),
                      claude: yield* integrationEnabled(env, "claude"),
                      codex: yield* integrationEnabled(env, "codex"),
                    },
                    // Off writes the switch first, as `settings set <x>.enable false` does, so doctor
                    // and the session-start notice skip what was just taken back; a dry run writes
                    // nothing.
                    off: (harness, dryRun) =>
                      dryRun
                        ? turnOffReport({ env, cwd, args }, harness, true)
                        : writeSwitchOff({ env, root }, harness).pipe(
                            Effect.flatMap((written) =>
                              turnOffReport({ env, cwd, args }, harness, false).pipe(
                                Effect.map((report): Report => ({
                                  ok: report.ok,
                                  lines: [
                                    written,
                                    ...report.lines,
                                    // The chooser shows no off row for what is off, so name the
                                    // command that runs the undo again.
                                    ...(report.ok
                                      ? []
                                      : [
                                          hint(
                                            `${INTEGRATION_LABELS[harness]}: ${integrationSwitch(harness)} is already false, so part of what it takes back stays; run \`holyagent settings set ${integrationSwitch(harness)} false\` to try again`,
                                          ),
                                        ]),
                                  ],
                                })),
                              ),
                            ),
                            Effect.catch((error) =>
                              Effect.succeed<Report>({
                                ok: false,
                                lines: [`! ${INTEGRATION_LABELS[harness]}: ${errorDetail(error)}`],
                              }),
                            ),
                          ),
                    on: (harness) =>
                      clearSwitch({ env, root }, harness).pipe(
                        Effect.map((): Report => ({
                          ok: true,
                          lines: [
                            hint(
                              `${INTEGRATION_LABELS[harness]} integration turned on (${integrationSwitch(harness)})`,
                            ),
                          ],
                        })),
                        Effect.catch((error) =>
                          Effect.succeed<Report>({
                            ok: false,
                            lines: [`! ${INTEGRATION_LABELS[harness]}: ${errorDetail(error)}`],
                          }),
                        ),
                      ),
                  },
                  run: (
                    harness,
                    choices,
                    chosen,
                    dryRun,
                    skipSharedPrerequisites,
                    replacePiRegistration,
                    checkReviewedPlan,
                  ) =>
                    harness === "codex"
                      ? reviewedCodex(
                          dryRun,
                          checkReviewedPlan,
                          choices,
                          skipSharedPrerequisites,
                        ).pipe(
                          Effect.map((report) => ({
                            ...report,
                            lines: [hint("Setup harness: Codex"), ...report.lines],
                          })),
                        )
                      : apply(
                          choices,
                          chosen,
                          [hint(`Setup harness: ${harness === "pi" ? "Pi" : "Claude Code"}`)],
                          {
                            target: harness,
                            dryRun,
                            skipSharedPrerequisites,
                            replacePiRegistration,
                            ...(harness === "pi"
                              ? {
                                  reviewPiProfile:
                                    dryRun && !checkReviewedPlan ? "capture" : "compare",
                                }
                              : {}),
                          },
                        ),
                },
              }
            : {}),
        })
        if (interactive.kind === "done") return yield* finish(interactive.report)
        if (interactive.kind === "applied") {
          // The screen has closed and its setup was applied: the questions go here, on the terminal.
          const applied = yield* withTelemetryStep(interactive.report, true)
          return surface === "public"
            ? yield* saveSetupResult(applied, booleanFlag(args, "dry-run"), env)
            : yield* finish(applied)
        }
        if (
          surface === "public" &&
          target === undefined &&
          (stringFlag(args, "codex-home") !== undefined ||
            stringFlag(args, "root-only-catalog") !== undefined ||
            booleanFlag(args, "force"))
        )
          return printed({
            ok: false,
            lines: [
              "! Choose Codex in a terminal, or use holyagent setup codex for unattended provisioning.",
            ],
          })
        if (
          surface === "public" &&
          !booleanFlag(args, "undo") &&
          (target === "pi" || (target === undefined && t3Workflow)) &&
          (yield* piInUse(env, { cwd, t3Settings: t3SettingsFile(env) }))
        ) {
          const config = yield* loadPiConfigSource(env, cwd, resolved.scope).pipe(
            Effect.orElseSucceed(() => undefined),
          )
          const pi = config?.written.pi
          if (
            config?.config.pi.enable === true &&
            pi?.provider === undefined &&
            pi?.providers === undefined &&
            !Object.values(pi?.routes ?? {}).some((route) => route.provider !== undefined)
          ) {
            const selectedProfile = yield* configuredPiProfile().pipe(
              Effect.catchTag("SetupFailure", (error) => Effect.succeed(error)),
            )
            if (selectedProfile instanceof SetupFailure)
              return printed({ ok: false, lines: [`! Pi profile: ${selectedProfile.message}`] })
            const piEnv = withT3PiProfile(env, selectedProfile)
            const checked = yield* Effect.result(verifyPiAgentDirectory(piEnv, cwd))
            if (checked._tag === "Failure")
              return printed({ ok: false, lines: [`! Pi profile: ${checked.failure.message}`] })
            const previous = yield* Effect.forEach(
              piPresenceFiles(piEnv, cwd, resolved.scope),
              piSettingsSources,
            ).pipe(
              Effect.map((sources) => sources.flat().some(isHolyagentSource)),
              Effect.catchTag("SetupFailure", (error) => Effect.succeed(error)),
            )
            if (previous instanceof SetupFailure || !previous)
              return printed({
                ok: false,
                lines: [
                  ...interactive.notes,
                  previous instanceof SetupFailure
                    ? `! pi packages: ${previous.message}`
                    : "! Pi model providers: No providers are configured. Run interactive holyagent setup pi to enable one or set pi.providers in the HolyAgent config before unattended setup.",
                ],
              })
          }
        }
        const report = yield* withTelemetryStep(
          yield* apply(flagged, capabilities, [
            ...interactive.notes,
            ...(browseUnavailable === undefined
              ? []
              : [hint(`OpenCode Browse: ${browseUnavailable}`)]),
          ]),
        )
        if (!report.ok || !openBrowse || browseUnavailable !== undefined)
          return yield* finish(report)
        const handoff = yield* Effect.gen(function* () {
          const config = yield* loadPiConfig(env, cwd, resolved.scope)
          if (
            !(yield* piInUse(env, { cwd, t3Settings: t3SettingsFile(env) })) ||
            !config.pi.enable ||
            !config.pi.features.mcp ||
            !config.pi.features.browserUse
          )
            return yield* new SetupFailure({
              message: "enable Pi, MCP and Browser Use before running the desktop handoff",
            })
          const plan = yield* planTerminalBrowse(env, cwd, browseBrowser)
          return yield* runTerminalBrowse(
            env,
            cwd,
            installedPackageRoot,
            browseBrowser,
            plan,
            (line) => emit(`${line.trimEnd()}\n`),
            undefined,
            { reopenPaired: booleanFlag(args, "open-browse") },
          )
        }).pipe(
          Effect.catchTag("SetupFailure", ({ message }) =>
            Effect.succeed({ ok: true, lines: [hint(`OpenCode Browse pending: ${message}`)] }),
          ),
          Effect.provide(Shell.live(env)),
        )
        return printed({ ok: handoff.ok, lines: [...report.lines, ...handoff.lines] })
      }).pipe(Effect.provide(shellLive(env))),
  }
}

const T3_CODE_USAGE = "setup t3-code [--settings <name>,<name>|none] [--undo] [--dry-run]"
const T3SettingGroups = Schema.Array(
  Schema.Literals(Object.keys(T3_SETTING_GROUPS) as Array<keyof typeof T3_SETTING_GROUPS>),
)

/** The T3 Code settings a person chooses, whichever agent runs there. */
const t3CodeCommand: Command = {
  path: ["setup", "t3-code"],
  usage: T3_CODE_USAGE,
  summary: "Choose which T3 Code settings HolyAgent writes, for any agent you run there",
  output: "one line per step, or the list of settings to choose from",
  notes: [
    "Without --settings it lists the settings and writes nothing. --settings writes the named ones where T3 Code still has its default; a value you set stays.",
    "--undo removes what was written and is unchanged. It leaves the Pi provider and model that holyagent setup pi writes.",
  ],
  flags: {
    settings: "string",
    undo: "boolean",
    "dry-run": "boolean",
    "non-interactive": "boolean",
    "no-tui": "boolean",
  },
  stateless: true,
  positionals: 0,
  run: ({ args, env }) =>
    Effect.gen(function* () {
      const dryRun = booleanFlag(args, "dry-run")
      const answer = stringFlag(args, "settings")
      if (booleanFlag(args, "undo")) {
        const lines = yield* undoChosenT3Settings(env, { dryRun })
        return { ok: true, lines: lines.length > 0 ? lines : ["= t3 settings: nothing to remove"] }
      }
      if (answer === undefined) return { ok: true, lines: describeT3Settings(env) }
      const names = answer === "none" ? [] : answer.split(",").map((name) => name.trim())
      const chosen = yield* choiceFlag(T3SettingGroups, "settings", names, T3_CODE_USAGE)
      return { ok: true, lines: yield* installChosenT3Settings(env, chosen, { dryRun }) }
    }).pipe(
      Effect.catchTag("SetupFailure", (error) =>
        Effect.succeed<Report>({ ok: false, lines: [`! t3 settings: ${errorDetail(error)}`] }),
      ),
      Effect.map((report) => printed(report)),
    ),
}

/**
 * Ends a host's setup with the offer of the T3 Code settings, where T3 Code is on the machine and
 * none was chosen. An undo or a run that did not finish offers nothing, and a record that cannot be
 * read is left to `setup t3-code` to report.
 */
const offeringT3Settings = (command: Command): Command => ({
  ...command,
  run: (call) =>
    Effect.gen(function* () {
      const result = yield* command.run(call)
      if (!(result instanceof Verbatim) || result.code !== 0 || booleanFlag(call.args, "undo"))
        return result
      const offer = yield* offerT3Settings(call.env).pipe(Effect.orElseSucceed(() => []))
      return offer.length === 0
        ? result
        : new Verbatim(
            `${result.stdout}${offer.join("\n")}\n`,
            result.stderr,
            result.code,
            result.errorTag,
          )
    }),
})

/** Setup and diagnostics retained for the bundled private host entry. */
export const SETUP_COMMANDS = [
  // Before the bare `setup`, whose path is a prefix of it: the first match runs.
  t3CodeCommand,
  offeringT3Settings(setupCommand()),
  {
    path: ["doctor"],
    usage: DOCTOR_USAGE,
    summary:
      "Check T3 Code readiness, Bun, the Pi backend and feature packages; exit 1 when a check fails",
    output:
      "one line per check, `ok   <name>: …` or `FAIL <name>: …`; exit 1 when any check failed",
    notes: [
      "public T3 Code doctor uses user scope by default and does not check Claude Code settings; open T3 Code once and use the Pi provider",
      "internal Claude entry only: --scope picks the settings file to check, as for setup; without it the scope is user unless your own uncommitted .claude/settings.local.json enables the plugin in a git work tree where git does not track it (then local), the output starts with an `ok   scope:` line naming the scope and, when inferred, the file, with the same `~ scope:` lines as setup; --fix then merges into that file",
      "the Pi checks run when HOLYAGENT_HOST=pi or pi is on PATH and pi.enable is true; in the public workflow missing Pi fails, while the internal entry prints a `~ pi: not in use` hint; a missing Pi package line names its `pi install` command, and `holyagent setup` installs them",
      "the Pi checks include `ok   pi form:` (headless or normal, detected from the machine as setup does, or named by --form) and one `pi capability <name>` line for each capability the config turns on: `ok` with its form and what applies, `FAIL` naming an unmet system need or a package not listed at its pin, or a `~` line when the form does not offer it (computer-use on a headless machine), which fails nothing; the provider and web kit packages are the `pi base packages` line",
      "a `FAIL effort:` line names where CLAUDE_CODE_EFFORT_LEVEL is set (the environment, or the env of the user, project or local settings of the folder), because it overrides the effort of every specialist, which the routes set; --fix leaves it for you to unset",
      "a `plugin update:` line compares the commit of the installed Claude Code plugin with the branch or tag its marketplace follows, asked of its repository with git (when it does not answer within 10 seconds, with the copy fetched last): `ok` when they match, or a `~` line with how to update it (the command, or a new session in the cloud), which fails nothing; it is absent for a plugin that Claude Code did not install from a Git marketplace",
      "one `Antigravity plugin` line for each configuration folder of the Antigravity CLI, T3 Code's own included: `ok`, `FAIL` when the installed plugin is not this version's, or a `~` line when agy is there without it; no line on a machine without agy",
      "with the council on (council.enable in your own config) there is one `council <integration>` line for each configured member: `ok` with the roles it may take, or a `~` line with why it is skipped (it is the root's integration, switched off or not logged in), which fails nothing",
      "--fix runs the setup steps behind a failing check, prints their lines, then checks again; it never installs Bun, Pi, Node or Pi packages. The passive ctx7 check only shows CLI availability. A repair also checks anonymous documentation",
    ],
    flags: { scope: "string", fix: "boolean", form: "string" },
    stateless: true,
    positionals: 0,
    run: ({ args, env, cwd, t3Workflow, surface }) =>
      Effect.gen(function* () {
        const resolved = yield* resolveScope(
          stringFlag(args, "scope"),
          DOCTOR_USAGE,
          cwd,
          t3Workflow,
        ).pipe(Effect.catchTag("SetupFailure", (error) => Effect.succeed(error)))
        if (resolved instanceof SetupFailure) {
          return printed({ lines: [fail("scope", resolved.message)], ok: false })
        }
        const form = yield* formOf(args, env, DOCTOR_USAGE)
        const report = yield* coreSetup.doctor(coreContext(cwd, env), {
          fix: booleanFlag(args, "fix"),
          t3Workflow,
          scope: resolved.scope,
          form,
        })
        // In a claude.ai cloud session on a `dev` or exact-version channel, whether the plugin the
        // session loaded is that channel's release. The plugin's own entry (not the public one, which
        // bunx runs) is the bundle of the loaded plugin, so its version stands in for the manifest.
        const plugin =
          !t3Workflow && (yield* integrationEnabled(env, "claude"))
            ? yield* cloudPluginCheck(env, surface === "public" ? undefined : version)
            : undefined
        const pluginLine =
          plugin === undefined ? [] : [(plugin.ok ? pass : fail)("plugin", plugin.text)]
        // Where the plugin's channel is now, which Claude Code never says. Updating is the person's
        // to do, so the line is a hint and `--fix` leaves it.
        const channel = t3Workflow
          ? undefined
          : yield* pluginChannel(env, { cwd, root: yield* claudeRootOf({ env }), ask: true })
        // The finding is the person's to fix, so `--fix` leaves it and the line stays.
        const effort = t3Workflow ? undefined : yield* effortOverride(env, cwd)
        const effortLine = effort === undefined ? [] : [fail("effort", effort)]
        // The council is optional: its lines appear only while the user has it on, and a member
        // that is skipped is a `~` line, never a failure. It is the user's own config, so the
        // public doctor reports it too.
        const councilLines = yield* councilDoctorLines(env, cwd)
        const agyLines = (yield* integrationEnabled(env, "agy"))
          ? yield* checkAgy(env).pipe(
              Effect.catch((error) =>
                Effect.succeed([fail("Antigravity plugin", errorDetail(error))]),
              ),
            )
          : []
        return printed({
          ...report,
          ok:
            report.ok &&
            plugin?.ok !== false &&
            effort === undefined &&
            !agyLines.some((line) => line.startsWith("FAIL ")),
          lines: [
            pass("scope", describeScope(resolved)),
            ...scopeNotices(resolved).map((notice) => hint(`scope: ${notice}`)),
            ...report.lines,
            ...pluginLine,
            ...(channel === undefined ? [] : [channelLine(channel)]),
            ...effortLine,
            ...agyLines,
            ...councilLines,
          ],
        })
      }).pipe(Effect.provide(shellLive(env))),
  },
] as const satisfies ReadonlyArray<Command>

const publicPiSetup = (target?: "pi"): Command => {
  const command = setupCommand(
    target,
    target === undefined
      ? "setup [pi|claude|codex|agy] [options]"
      : PI_USAGE.replace(/^setup\b/, "setup pi"),
  )
  const {
    "subagent-cache-ttl": _claudeOnly,
    "git-instructions": _gitInstructions,
    compaction: _compaction,
    "history-days": _historyDays,
    "keep-effort": _keepEffort,
    cloud: _cloud,
    ...flags
  } = command.flags
  return {
    ...command,
    summary: target === undefined ? "Configure HolyAgent (alias: install)" : command.summary,
    ...(target === undefined ? { shortFlags: { force: "f" } } : {}),
    flags: {
      ...flags,
      "non-interactive": "boolean",
      "browser-executable": "string",
      ...(target === "pi"
        ? {
            "open-browse": "boolean",
            "no-open-browse": "boolean",
            "browse-browser": "string",
            "android-sdk-tools-zip": "string",
          }
        : {}),
      ...(target === undefined
        ? { "codex-home": "string", "root-only-catalog": "string", force: "boolean" }
        : {}),
    },
    notes: [
      ...(target === undefined
        ? [
            "In a terminal, bare setup opens one review for selected Pi, Claude Code, and native Codex harnesses. Unattended bare setup still targets Pi. See holyagent setup codex --help for the dedicated native startup profile.",
          ]
        : []),
      ...(command.notes?.filter((note) => !/internal Claude|claude\.ai cloud/.test(note)) ?? []),
      "In graphical Pi setup, --browser-executable <absolute-path> adds a portable browser candidate without launching it. Only confirmed Browse-compatible profiles can be selected for automatic pairing.",
      "--no-tui and --non-interactive use line-based setup. Neither reads stdin for answers. --non-interactive never opens a browser. Interactive setup remains the default in a terminal.",
      ...(target === "pi"
        ? [
            "In a local graphical terminal, --no-tui --browser-use true opens Browse after Pi setup. Use --browse-browser <id> to choose. Without a saved choice, only a verified system default is considered. Setup waits briefly for you to install the extension, then starts pairing. Use --no-open-browse to skip this handoff and keep Browser Use enabled.",
            "The older --open-browse flag is optional. It can reopen the extension Options without replacing an existing pairing.",
            "Select T3 Device Simulator in local setup, or use --device-access true, to authorize preparation. On fresh Windows x64, review Google's download terms yourself, then supply the original command-line tools ZIP with --android-sdk-tools-zip <absolute-file>. Setup verifies the pinned ZIP and imports the SDK Manager; it does not answer its license prompts. Rerun --device-access true after your license review to install missing packages. SDK packages, AVD, acceleration and ffmpeg/libx264 are checked separately. Nothing installs in preview or strict unattended mode.",
          ]
        : []),
    ],
  }
}

/**
 * Turning an integration off: takes back what its setup wrote and recorded, and nothing else (see
 * `turnOffIntegration` for Claude Code and Pi, `undoAgy` for agy and `undoCodex` for Codex, whose
 * profile is `--codex-home`, else `CODEX_HOME`, else `~/.codex`). The lines say what was removed,
 * what stayed because the user changed it or setup never recorded it (`~`, remove it by hand), and
 * what the integration shares with the others (the CLI, ctx7). A dry run writes and runs nothing.
 * The switch is the caller's to write. A step that fails is a `!` line and `ok` is false.
 */
export const turnOffReport = (
  call: Pick<Call, "env" | "cwd" | "args">,
  integration: Integration,
  dryRun: boolean,
): Effect.Effect<Report> => {
  const failure = (error: unknown): Report => ({
    ok: false,
    lines: [`! ${INTEGRATION_LABELS[integration]}: ${errorDetail(error)}`],
  })
  const run: Effect.Effect<Report, unknown, Shell> =
    integration === "codex"
      ? undoCodex({
          home: stringFlag(call.args, "codex-home") ?? defaultCodexHome(call.env, call.cwd),
          dryRun,
        })
      : integration === "agy"
        ? undoAgy(call.env, dryRun)
        : coreSetup.turnOff(coreContext(call.cwd, call.env), { integration, dryRun })
  return run.pipe(
    Effect.catch((error) => Effect.succeed(failure(error))),
    Effect.provide(shellLive(call.env)),
  )
}

/**
 * Turning an integration on from its switch: runs the integration's own setup, unattended, as the
 * user would (`holyagent setup <integration> --non-interactive --skip-ctx7`), so it is installed
 * again as setup does today. ctx7 is shared and stays installed through turning an integration off,
 * so it is not checked again here. The lines are the setup's own; `ok` is false when it exits
 * non-zero.
 */
export const turnOnReport = (call: Call, integration: Integration): Effect.Effect<Report> =>
  Effect.gen(function* () {
    const command = PUBLIC_SETUP_COMMANDS.find(
      ({ path }) => path.join(" ") === `setup ${integration}`,
    )
    if (command === undefined)
      return { ok: false, lines: [`! ${INTEGRATION_LABELS[integration]}: no setup command`] }
    const result = yield* command.run({
      ...call,
      args: { positionals: [], flags: { "non-interactive": true, "skip-ctx7": true } },
    })
    const text =
      result instanceof Verbatim ? result.stdout : result instanceof Presented ? result.text : ""
    return {
      ok: !(result instanceof Verbatim) || result.code === 0,
      lines: text.split("\n").filter((line) => line !== ""),
    }
  }).pipe(
    Effect.catch((error) =>
      Effect.succeed<Report>({
        ok: false,
        lines: [`! ${INTEGRATION_LABELS[integration]}: ${errorDetail(error)}`],
      }),
    ),
  )

/**
 * An explicit setup of an integration that is off turns it on first, as setup is the user's word
 * that they want it: a `~` line says so, the switch leaves the user file (the default is on) and
 * setup runs as it does today. `--undo` leaves the switch alone, and `--dry-run` only says it would
 * turn it on.
 */
const turningOn = (command: Command, integration: Integration): Command => ({
  ...command,
  run: (call) =>
    Effect.gen(function* () {
      const off =
        !booleanFlag(call.args, "undo") && !(yield* integrationEnabled(call.env, integration))
      if (off) {
        const dryRun = booleanFlag(call.args, "dry-run")
        yield* call.emit(
          `${hint(
            `${INTEGRATION_LABELS[integration]} integration was off (${integrationSwitch(integration)}); ${dryRun ? "setup would turn it on" : "turned it on"}`,
          )}\n`,
        )
        if (!dryRun) yield* clearSwitch(call, integration)
      }
      return yield* command.run(call)
    }),
})

const AGY_USAGE = "setup agy [--t3-code true|false] [--undo] [--dry-run]"

const agyCommand: Command = {
  path: ["setup", "agy"],
  usage: AGY_USAGE,
  summary: "Install the HolyAgent plugin for the Antigravity CLI",
  output: "one line per step, with what was written, kept or removed",
  notes: [
    "Setup writes the plugin into ~/.gemini/config/plugins/holyagent, where agy reads it from the next conversation on, and records each file there. It does not need agy, never installs it and touches no other setting.",
    "T3 Code runs agy on a configuration folder of its own for each account, so the plugin in ~/.gemini does not reach a T3 Code thread. --t3-code true installs it there too; without it setup names the folders and leaves them alone. A folder that already has the plugin is updated either way.",
    "Start agy with --agent holyagent to run the root with its own instructions. Any other conversation, a T3 Code thread included, is told by the plugin's session hook to read them first.",
    "A file you changed stays and is named. --undo removes the recorded files that are unchanged, in every folder. --dry-run writes nothing.",
  ],
  flags: {
    "t3-code": "string",
    undo: "boolean",
    "dry-run": "boolean",
    "non-interactive": "boolean",
    "skip-ctx7": "boolean",
    "no-tui": "boolean",
  },
  stateless: true,
  positionals: 0,
  run: ({ args, env }) =>
    Effect.gen(function* () {
      const dryRun = booleanFlag(args, "dry-run")
      const t3Code = yield* choiceFlag(
        BooleanAnswer,
        "t3-code",
        stringFlag(args, "t3-code") ?? "false",
        AGY_USAGE,
      )
      const report = yield* (
        booleanFlag(args, "undo")
          ? undoAgy(env, dryRun)
          : setupAgy(env, { dryRun, t3Code: t3Code === "true" })
      ).pipe(
        Effect.catch((error) =>
          Effect.succeed<Report>({
            ok: false,
            lines: [`! ${INTEGRATION_LABELS.agy}: ${errorDetail(error)}`],
          }),
        ),
      )
      return printed(report)
    }),
}

/** Explicit harness selectors share the public setup handler and precede the bare command. */
export const PUBLIC_SETUP_COMMANDS: ReadonlyArray<Command> = [
  t3CodeCommand,
  turningOn(offeringT3Settings(codexCommand), "codex"),
  turningOn(offeringT3Settings(agyCommand), "agy"),
  turningOn(publicPiSetup("pi"), "pi"),
  turningOn(
    offeringT3Settings({
      ...setupCommand("claude", CLAUDE_USAGE),
      summary: "Configure HolyAgent for Claude Code, preserving your settings",
      flags: {
        scope: "string",
        undo: "boolean",
        "dry-run": "boolean",
        "subagent-cache-ttl": "string",
        ...CLAUDE_CHOICE_FLAGS,
        "skip-ctx7": "boolean",
        cloud: "boolean",
        "no-tui": "boolean",
        "non-interactive": "boolean",
        ...TELEMETRY_FLAGS,
        ...COUNCIL_FLAGS,
      },
      notes: [
        "Install the Claude Code plugin separately. Setup adds missing settings and keeps existing values, except the root's effort below.",
        `setup also writes the root agent, agent holyagent:holyagent, where unset, in every scope (a different agent you set stays), and HolyAgent's compaction default where unset: autoCompactWindow 400000 and env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE 97, in the user and local scopes, and the root's effort, modelSettings effortLevel ${ROOT_EFFORT_WORDS}, in the same scopes. A value you set stays, except the root's effort, which each setup run sets again and reports with \`~ ... replaced\` (--keep-effort leaves a model's existing entry alone); between runs the model and the effort stay yours to change. --undo removes these only while they still hold what setup wrote, and cannot restore a replaced value.`,
        "--scope project writes the compaction default to the shared .claude/settings.json only when you answer --compaction apply; --compaction keep records that you declined, and an unanswered question is a note, never a missing setting. When your user settings override the 400000 window (a larger modelSettings autoCompactWindow, autoCompactEnabled false, or a larger CLAUDE_CODE_AUTO_COMPACT_WINDOW in the settings env), setup prints one note that suggests /autocompact auto all, or --compaction keep to hold the larger window and stop the session-start reminder; it prints nothing while the default holds.",
        `--cloud (chosen automatically when CLAUDE_CODE_REMOTE=true) writes the settings for a claude.ai cloud session. On the latest channel, or with none chosen, that is no extraKnownMarketplaces and enabledPlugins, because claude.ai syncs the plugin itself from main. With --channel dev (or a saved dev channel) it writes extraKnownMarketplaces.holyagent as the GitHub repository at ref dev and enabledPlugins holyagent@holyagent true and holyagent@synced false, so the session loads the dev plugin and not the copy claude.ai syncs; with an exact version the ref is that release's tag, holyagent-<version>. A value you set stays, \`--undo\` removes only what setup recorded writing, and the cloud setup line carries \`--channel\`, so the run saves the channel first. \`holyagent doctor\` and the SessionStart line report a cloud session whose loaded plugin is not that channel's release; if the synced copy is still the one that loads, turn it off in the claude.ai plugin settings. Add \`${CLOUD_SETUP_COMMAND}\` as the claude.ai environment's setup script (it runs latest, or the release you chose with --channel, from the home directory; its \`|| true\` keeps a failed run from stopping the session, so the run records its outcome in ~/.holyagent/cloud-setup.json and the SessionStart line reports a failed or missing run); it runs before Claude Code starts, so every new session reads the settings. A session that is already running does not, and Claude Code reads the compaction window once at start, so a cloud session that sets none compacts at the model's default window until the script has run; its SessionStart line says so. A cloud run prints the \`!\` line of a failed step (ctx7 while Context7's public quota is spent, say) and a \`~ cloud:\` note but exits 0, because a setup script that exits non-zero stops the session from starting; \`holyagent doctor\` still fails for what is missing. Without --cloud, outside a cloud session, a failed step exits 1.`,
        "Claude Code's built-in git instructions stay in force, and setup never asks about them: HolyAgent's root follows them where they agree with its own rules and governs only where they differ. --git-instructions apply writes includeGitInstructions false where unset, for a user who wants them dropped; --git-instructions keep writes nothing. Either answer is recorded.",
        "--history-days says after how many days Claude Code deletes old conversations and session files on this machine, as cleanupPeriodDays, where unset (Claude Code's own limit is 30 days). It is never written to the shared project settings. Without the flag setup changes nothing, and the next session asks once.",
        "--scope defaults to local when untracked local settings enable the plugin, and user otherwise. --subagent-cache-ttl defaults to 1h. Standard setup reuses or installs ctx7 and checks anonymous documentation. --skip-ctx7 leaves that check unverified.",
        "--undo removes only values recorded by setup that are still unchanged. --dry-run previews without writing. Both are off by default.",
        "Claude Code setup runs without a TUI or stdin prompts. --non-interactive and --no-tui are accepted for scripts.",
        ...TELEMETRY_NOTES,
        COUNCIL_NOTE,
        "/holyagent:setup asks the three telemetry questions once, in a first setup, and passes the answers as these flags; a claude.ai environment's setup script appends them to its line.",
        "Manage native browser access with Claude Code's /chrome and macOS computer-use with /mcp. Setup never selects a browser, grants OS permissions, or registers OpenCode Browse for Claude Code.",
        'An integration can be switched off with `holyagent settings set claude.enable false --user-answer "<their words>"` (also pi.enable, codex.enable and agy.enable): that takes back what its setup recorded, as --undo does, and doctor and the session-start notice stop checking it. Setting up a switched-off integration turns it on again.',
      ],
    }),
    "claude",
  ),
  publicPiSetup(),
]
