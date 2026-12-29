import { Effect, Option } from "effect"

import { inCloudSession } from "../vcs/identity.ts"
import { savedChannel } from "./channel.ts"
import { CTX7_MISE_UNVERIFIED, lookupCtx7 } from "./context7.ts"
import type { Env } from "./environment.ts"
import { SetupFailure } from "./errors.ts"
import { DEFAULT_FORM_CHOICE, type FormChoice } from "./form.ts"
import { integrationEnabled, integrationOffLine } from "./integration.ts"
import {
  piChecks,
  type PiExecutionSurface,
  piExecutionSurface,
  piInUse,
  verifyPiAgentDirectory,
} from "./pi-check.ts"
import { resolveT3PiProfile, withT3PiProfile } from "./pi-host.ts"
import { checkPiToolSettings } from "./pi-settings.ts"
import { fail, hint, pass, type Report } from "./report.ts"
import { type Scope, settingsFile } from "./scope.ts"
import { agentScreen, describeScreen } from "./screen.ts"
import {
  cloudFix,
  DEFAULT_CACHE_TTL,
  mergeUserSettings,
  missingSettingKeys,
  outdatedSettings,
} from "./settings.ts"
import { Shell } from "./shell.ts"
import { asStep, installCtx7 } from "./steps.ts"
import {
  checkChosenT3Settings,
  checkT3Prerequisites,
  checkT3Settings,
  t3SettingsFile,
} from "./t3-settings.ts"

const FIX = "run /holyagent:setup, or `holyagent doctor --fix`"

const checkBun = Effect.gen(function* () {
  const shell = yield* Shell
  const found = yield* shell.which("bun")
  return Option.isSome(found)
    ? pass("bun", found.value)
    : fail(
        "bun",
        "not found on PATH; install Bun (https://bun.sh), the faster runtime for the HolyAgent CLI, which runs on Node without it but cannot install ctx7 or run the setup interface",
      )
})

/** The screen agents use here. Having none is no fault of the machine. */
const checkScreen = (env: Env) =>
  Effect.sync(() => {
    const screen = agentScreen(env)
    return screen.kind === "none"
      ? hint("screen: none for agents (no display, and the system gives none)")
      : pass("screen", describeScreen(screen))
  })

/** The same availability lookup as setup. An unactivated install still needs a PATH hint. */
const checkCtx7 = (env: Env, fix = FIX) =>
  Effect.gen(function* () {
    const found = yield* lookupCtx7(env)
    switch (found.kind) {
      case "path":
        return pass("ctx7", found.path)
      case "bun":
        return pass("ctx7", `${found.path} (not on PATH; add its directory to PATH)`)
      case "mise":
        return pass(
          "ctx7",
          `${found.path} (installed with mise, not on PATH; add its directory to PATH)`,
        )
      case "managed":
        return pass("ctx7", `${found.path} (HolyAgent tool directory)`)
      case "unverified":
        return fail("ctx7", CTX7_MISE_UNVERIFIED)
      case "missing":
        return fail(
          "ctx7",
          `not found on PATH, in Bun's bin directory, or installed by mise; ${fix}`,
        )
    }
  })

/**
 * The fix for failing settings; a scope other than user is named, or the fix would target user. In
 * a cloud session the user settings are the environment's setup script's to write.
 */
const fixFor = (scope: Scope, cloud: boolean, channel: string | undefined) =>
  scope === "user"
    ? cloud
      ? cloudFix(channel)
      : FIX
    : `run /holyagent:setup --scope ${scope}, or \`holyagent doctor --fix --scope ${scope}\``

const checkSettings = (file: string, scope: Scope, cloud: boolean, channel: string | undefined) =>
  missingSettingKeys(file, cloud, scope === "project", channel).pipe(
    Effect.map((missing) =>
      missing.length === 0
        ? pass("settings", file)
        : fail("settings", `${file} lacks ${missing.join(", ")}; ${fixFor(scope, cloud, channel)}`),
    ),
    Effect.catchTag("SetupFailure", (error) => Effect.succeed(fail("settings", error.message))),
  )

/**
 * A `~` line for the values an earlier setup wrote and HolyAgent has changed since, none when there
 * are none. `doctor --fix` leaves them, because only a run of setup applies the defaults again.
 */
const checkOutdated = (
  env: Env,
  file: string,
  scope: Scope,
  cloud: boolean,
  channel: string | undefined,
) =>
  outdatedSettings(env, file).pipe(
    Effect.map((outdated) =>
      outdated.length === 0
        ? []
        : [
            hint(
              `settings: ${file} holds values an earlier setup wrote: ${outdated.join("; ")}; ${
                cloud && scope === "user"
                  ? cloudFix(channel)
                  : `run \`holyagent setup claude${scope === "user" ? "" : ` --scope ${scope}`}\` to update them`
              }`,
            ),
          ],
    ),
    // An unreadable settings file already fails the settings check.
    Effect.catchTag("SetupFailure", (error) =>
      Effect.succeed([hint(`settings: older values not checked: ${error.message}`)]),
    ),
  )

/** The settings file the Claude Code checks read; undefined while that integration is off. */
interface ClaudeTarget {
  readonly file: string
  readonly scope: Scope
}

const checks = (env: Env, target: ClaudeTarget | undefined, channel: string | undefined) =>
  Effect.all([
    checkBun,
    checkCtx7(
      env,
      inCloudSession(env) ? `run holyagent doctor --fix here, and ${cloudFix(channel)}` : FIX,
    ),
    ...(target === undefined
      ? []
      : [checkSettings(target.file, target.scope, inCloudSession(env), channel)]),
    checkScreen(env),
  ]).pipe(
    Effect.flatMap((lines) =>
      target === undefined
        ? Effect.succeed(lines)
        : checkOutdated(env, target.file, target.scope, inCloudSession(env), channel).pipe(
            Effect.map((outdated) => [...lines, ...outdated]),
          ),
    ),
  )

/**
 * Checks the environment HolyAgent needs, one line per check: `bun` on PATH, Context7 availability
 * and the required keys of the settings of the chosen scope (`user` unless set; `project` and
 * `local` are found from `cwd`, the process directory when absent), with a `~` line for the values
 * an earlier setup wrote and HolyAgent has changed since ({@link outdatedSettings}), then the Pi
 * checks of {@link piChecks} (the form in force and each enabled capability's health included) when
 * Pi is in use and `pi.enable` is true in the HolyAgent config of that scope (the user's file for
 * `user`, so a repository's own config cannot change what doctor expects of the global install; the
 * project's over it for `project` and `local`). A machine without Pi gets one informational line
 * instead, and a cloud session runs no Pi. When Pi is in use, a `~` line follows for each Pi tool
 * settings file that lacks keys setup writes ({@link checkPiToolSettings}), and at scope `user` one
 * line on T3 Code's settings when T3 is installed ({@link checkT3Settings}). With `fix`, the setup
 * steps behind a failing check run first, their lines come before the checks, and the checks then
 * run again; Bun, Pi, Node and the Pi packages are never installed, so the Pi lines are read once
 * and name the command that fixes them. The report is ok when no check fails. In a claude.ai cloud
 * session the plugin entries are required only for a saved `next`, `dev` or exact-version channel
 * (see `cloudPluginDefaults`), and a failing user settings or ctx7 line names the environment setup
 * script that fixes it from the next new session ({@link cloudFix}); `--fix` still repairs the
 * files, which a running session does not reread. An integration that is off (`claude.enable`,
 * `pi.enable`; see {@link integrationEnabled}) is skipped whole, `--fix` included (Claude Code's
 * settings check and repair, or every Pi check), and one `~` line at the end says it is off; `bun`
 * and `ctx7`, which every integration shares, are still checked, and the screen agents use is still
 * named ({@link agentScreen}).
 */
export const doctor = Effect.fn("doctor")(function* (
  env: Env,
  options: {
    readonly fix: boolean
    /** Check the public T3 Code workflow without checking or fixing Claude settings. */
    readonly t3Workflow?: boolean
    /** The Pi runtime selected by the caller; absence leaves unknown routes conditional. */
    readonly piSurface?: PiExecutionSurface
    readonly scope?: Scope
    readonly cwd?: string
    /** The form every capability is checked in; the normal form when absent. */
    readonly form?: FormChoice
  },
) {
  const scope = options.scope ?? "user"
  const cwd = options.cwd ?? process.cwd()
  const form = options.form ?? DEFAULT_FORM_CHOICE
  const cloud = inCloudSession(env)
  const channel = yield* savedChannel(env)
  const surface = piExecutionSurface(env, options.t3Workflow === true ? "t3" : options.piSurface)
  const t3Settings = surface === "t3" ? t3SettingsFile(env) : undefined
  // An integration that is off is skipped whole and named once, last (see integrationOffLine).
  const claudeOn = yield* integrationEnabled(env, "claude")
  const piOn = yield* integrationEnabled(env, "pi", { scope, cwd })
  const offLines = [
    ...(claudeOn ? [] : [integrationOffLine("claude")]),
    ...(piOn ? [] : [integrationOffLine("pi")]),
  ]
  const piUsed =
    piOn &&
    !cloud &&
    (yield* piInUse(env, { cwd, ...(t3Settings === undefined ? {} : { t3Settings }) }))
  const selectedProfile =
    !piUsed || t3Settings === undefined
      ? undefined
      : yield* resolveT3PiProfile(env, t3Settings).pipe(
          Effect.catchTag("SetupFailure", (error) => Effect.succeed(error)),
        )
  if (selectedProfile instanceof SetupFailure)
    return { ok: false, lines: [fail("Pi profile", selectedProfile.message)] } satisfies Report
  const piEnv = withT3PiProfile(env, selectedProfile)
  if (piUsed) {
    const verified = yield* Effect.result(verifyPiAgentDirectory(piEnv, cwd))
    if (verified._tag === "Failure")
      return { ok: false, lines: [fail("Pi profile", verified.failure.message)] } satisfies Report
  }
  const pi =
    cloud || !piOn
      ? []
      : [
          ...(yield* piChecks(piEnv, cwd, scope, form, surface)),
          ...(yield* checkPiToolSettings(piEnv, cwd, scope, form.form, t3Settings)),
          ...(scope === "user" || options.t3Workflow === true
            ? yield* checkT3Settings(env, cwd, { required: options.t3Workflow === true })
            : []),
        ]
  if (options.t3Workflow === true) {
    // The T3 Code workflow is Pi's, so an off Pi has no blockers to name, only the off line.
    const blockers = piOn ? yield* checkT3Prerequisites(env, piUsed) : []
    const ctx7Check = checkCtx7(env, "run holyagent doctor --fix")
    const ctx7 = yield* ctx7Check
    const fixes =
      options.fix && ctx7.startsWith("FAIL ") && blockers.length === 0
        ? yield* asStep("ctx7", installCtx7(env, false, true, cwd))
        : []
    const lines = [
      ...blockers.map((line) => `FAIL ${line}`),
      yield* checkBun,
      ...fixes,
      ...(fixes.length > 0 ? [yield* ctx7Check] : [ctx7]),
      yield* checkScreen(env),
      ...pi,
      ...(piOn ? [] : [integrationOffLine("pi")]),
    ]
    return { lines, ok: lines.every(doctorLineOk) } satisfies Report
  }
  // Where Pi is used, its own line above covers the same file.
  const t3Choice = cloud || (piOn && piUsed) ? [] : yield* checkChosenT3Settings(env)
  // With Claude Code off nothing of its settings is read, checked or fixed: bun and ctx7, which
  // every integration uses, are all that is left of its checks.
  const located = claudeOn
    ? yield* settingsFile(env, scope, cwd).pipe(
        Effect.catchTag("SetupFailure", (error) => Effect.succeed(error)),
      )
    : undefined
  if (located instanceof SetupFailure) {
    // The target is refused (a symlink): report it as the failing settings check, fix nothing.
    const lines = yield* Effect.all([
      checkBun,
      checkCtx7(env),
      Effect.succeed(fail("settings", located.message)),
      checkScreen(env),
    ])
    return {
      lines: [...lines, ...pi, ...t3Choice, ...offLines],
      ok: false,
    } satisfies Report
  }
  const target: ClaudeTarget | undefined =
    located === undefined ? undefined : { file: located.file, scope }
  // Like setup, name a git top-level that was refused; the settings check names the file used.
  const noted = (lines: ReadonlyArray<string>) =>
    located?.notice === undefined ? lines : [hint(`${scope} settings: ${located.notice}`), ...lines]
  const before = yield* checks(env, target, channel)
  const failing = (name: string) => before.some((line) => line.startsWith(`FAIL ${name}:`))
  const fixes =
    options.fix && failing("ctx7") ? yield* asStep("ctx7", installCtx7(env, false, true, cwd)) : []
  const settingsFixes =
    target !== undefined && options.fix && failing("settings")
      ? yield* asStep(
          `${scope} settings`,
          // `--fix` never raises the project's compaction question, which is the user's to answer,
          // and it never sets the root's effort over one the user chose.
          mergeUserSettings({
            env,
            file: target.file,
            subagentCacheTtl: DEFAULT_CACHE_TTL,
            recommend: false,
            reapplyEffort: false,
            cloud,
            ...(channel === undefined ? {} : { channel }),
            shared: scope === "project",
            dryRun: false,
          }),
        )
      : []
  const ran = [...fixes, ...settingsFixes]
  const lines = noted([
    ...(ran.length === 0 ? before : [...ran, ...(yield* checks(env, target, channel))]),
    ...pi,
    ...t3Choice,
    ...offLines,
  ])
  return { lines, ok: lines.every(doctorLineOk) } satisfies Report
})

const doctorLineOk = (line: string) => !line.startsWith("FAIL ") && !line.startsWith("! ")
