import {
  COUNCIL_INTEGRATIONS,
  type CouncilIntegration,
  INTEGRATIONS,
  type Integration,
} from "@holyagent/core/config/integrations.ts"
import { loadConfig } from "@holyagent/core/config/load.ts"
import type { Config } from "@holyagent/core/config/schema.ts"
import { defaultRoles } from "@holyagent/core/council/command.ts"
import type { MemberStatus } from "@holyagent/core/council/members.ts"
import { homeDirectory } from "@holyagent/core/setup/environment.ts"
import { INTEGRATION_LABELS } from "@holyagent/core/setup/integration.ts"
import { projectRoots } from "@holyagent/core/setup/scope.ts"
import { stateDirectory } from "@holyagent/core/state/layout.ts"
import { Effect, Option } from "effect"

import { outputDetail, providerReadiness } from "../pi/readiness.ts"
import { Shell, type ShellResult } from "../setup/shell.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The login-status commands of the integrations whose own CLI has one, each exiting 0 when the user
 * is logged in and non-zero otherwise (Claude Code: https://code.claude.com/docs/en/cli-reference,
 * `claude auth status`, "Exits with code 0 if logged in, 1 if not"; Codex:
 * https://developers.openai.com/codex/cli/reference, `codex login status`, "exit with 0 when logged
 * in"; both read on 2026-12-21). Pi has no such command of its own and is asked through `pi auth
 * check` (see `providerReadiness`).
 */
export const LOGIN_COMMANDS = {
  claude: { command: "claude", args: ["auth", "status"], login: "claude auth login" },
  codex: { command: "codex", args: ["login", "status"], login: "codex login" },
} as const

/** The longest a login check waits for a command that does not answer. */
const PROBE_TIMEOUT = "20 seconds"

/**
 * Why an integration is not logged in, or undefined when it is. It runs one non-interactive command
 * (see {@link LOGIN_COMMANDS}, and Pi's readiness check) through the Bun Shell, in the home
 * directory so that no project file steers it and with no input, and never reads a credential.
 */
const notLoggedIn = (
  integration: CouncilIntegration,
  config: Config,
  env: Env,
): Effect.Effect<string | undefined, never, Shell> =>
  Effect.gen(function* () {
    const shell = yield* Shell
    const run = (command: string, args: ReadonlyArray<string>) =>
      shell
        .run(command, args, { cwd: homeDirectory(env), stdin: "closed" })
        .pipe(Effect.timeoutOption(PROBE_TIMEOUT))
    const label = INTEGRATION_LABELS[integration]
    const silent = `${label} did not answer its login check within ${PROBE_TIMEOUT}`
    const program = integration === "pi" ? "pi" : LOGIN_COMMANDS[integration].command
    // Looked up where the run will look (the search path and Bun's global bin), so a program that is
    // not installed is named as that and costs no process.
    if (Option.isNone(yield* shell.which(program, { includeBunBin: true })))
      return `${program} was not found on PATH`
    if (integration === "pi") {
      const readiness = yield* providerReadiness(
        (command, args) =>
          run(command, args).pipe(
            Effect.map(
              Option.getOrElse((): ShellResult => ({ exitCode: 127, stdout: "", stderr: silent })),
            ),
          ),
        config,
      )
      switch (readiness.status) {
        case "ready":
          return undefined
        case "not_ready":
          return `not logged in to Pi's ${readiness.provider} provider: ${readiness.fix}`
        case "invalid":
          return `Pi's ${readiness.provider} provider is not usable: ${readiness.detail}`
      }
    }
    const { command, args, login } = LOGIN_COMMANDS[integration]
    const answer = yield* run(command, args)
    if (Option.isNone(answer)) return silent
    if (answer.value.exitCode === 0) return undefined
    return answer.value.exitCode === 127
      ? `${command} could not be started: ${outputDetail(answer.value, "no error was printed")}`
      : `not logged in (\`${command} ${args.join(" ")}\` exited ${answer.value.exitCode}): run \`${login}\``
  })

/** Whether one integration can take part in the council now, or the reason it cannot. */
export type Eligibility =
  | { readonly eligible: true }
  | { readonly eligible: false; readonly reason: string }

/**
 * Whether an integration can be a council member: its `<integration>.enable` is not false, it is
 * logged in, and it is not `root`, the integration the session's root runs in (the root is never a
 * member of its own council). The cheap checks come first, so a member that is the root or switched
 * off runs no process.
 */
export const eligibility = (
  integration: CouncilIntegration,
  options: { readonly config: Config; readonly env: Env; readonly root: Integration | undefined },
): Effect.Effect<Eligibility, never, Shell> =>
  Effect.gen(function* () {
    const label = INTEGRATION_LABELS[integration]
    if (integration === options.root)
      return { eligible: false, reason: `${label} is the integration this session's root runs in` }
    if (!options.config[integration].enable)
      return {
        eligible: false,
        reason: `${label} is switched off (${integration}.enable is false)`,
      }
    const problem = yield* notLoggedIn(integration, options.config, options.env)
    return problem === undefined ? { eligible: true } : { eligible: false, reason: problem }
  })

/**
 * The status of each configured council member (`council.members`), in the order configured, with
 * the roles it may take (all three when none are listed): eligible, or skipped with the reason.
 */
export const memberStatuses = (options: {
  readonly config: Config
  readonly env: Env
  readonly root: Integration | undefined
}): Effect.Effect<ReadonlyArray<MemberStatus>, never, Shell> =>
  Effect.forEach(
    options.config.council.members,
    (member) =>
      eligibility(member.integration, options).pipe(
        Effect.map((found): MemberStatus => {
          const roles = member.roles ?? defaultRoles(member.integration)
          return found.eligible
            ? { member: member.integration, roles, eligible: true }
            : { member: member.integration, roles, eligible: false, reason: found.reason }
        }),
      ),
    // The checks are independent processes, so they run side by side.
    { concurrency: "unbounded" },
  )

/**
 * Every integration, in order, with whether it could join the council now: the integrations a user
 * could name in `council.members`, for the setup question and for what it says about those that
 * cannot be offered.
 */
export const candidates = (options: {
  readonly config: Config
  readonly env: Env
  readonly root: Integration | undefined
}): Effect.Effect<
  ReadonlyArray<{ readonly integration: CouncilIntegration } & Eligibility>,
  never,
  Shell
> =>
  Effect.forEach(
    COUNCIL_INTEGRATIONS,
    (integration) =>
      eligibility(integration, options).pipe(Effect.map((found) => ({ integration, ...found }))),
    { concurrency: "unbounded" },
  )

/**
 * The integration the session's root runs in: the one `HOLYAGENT_HOST` names, or undefined when it
 * names none (a person's own terminal has no root).
 */
export const sessionRoot = (env: Env): Integration | undefined =>
  INTEGRATIONS.find((integration) => integration === env["HOLYAGENT_HOST"]?.trim())

/**
 * The config of the project the folder belongs to, as the commands that read settings load it (the
 * user's file and the first project file found from `cwd`), or undefined when it cannot be read:
 * the council's reports then say nothing, and the commands that read the config report the file.
 */
export const councilConfig = (env: Env, cwd: string) =>
  Effect.gen(function* () {
    const roots = yield* projectRoots(cwd)
    return yield* loadConfig({ projectDirectories: roots.map(stateDirectory), env })
  }).pipe(Effect.orElseSucceed((): Config | undefined => undefined))
