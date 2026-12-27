import { readdir, stat } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Schema } from "effect"

import { decodeAnswer, GitHub } from "../vcs/github.ts"
import { inCloudSession } from "../vcs/identity.ts"
import type { StateConfigReadOnly, StateIo, StateLocked, StateModeRefused } from "./errors.ts"
import { CONFIG_FILE, STATE_DIRECTORY, TRACKED_STATE_PATHSPEC } from "./layout.ts"
import type { StateMode } from "./mode.ts"
import type { SettingSource } from "./settings.ts"
import {
  type Environment,
  git,
  readStateBranch,
  readStateMode,
  requireRepository,
  setStateMode,
  type SettingScope,
} from "./tree.ts"

/** One option the agent presents to the user when only the person can decide. */
export interface StateModeOption {
  readonly option: string
  readonly leadsTo: string
  readonly command?: string
}

/** What to ask the user when automatic signals did not settle the state mode. */
export interface StateModeQuestion {
  readonly ask: string
  /**
   * `first` when the first option is recommended; `none` when the user chooses with no
   * recommendation.
   */
  readonly recommend: "first" | "none"
  readonly options: ReadonlyArray<StateModeOption>
  /** Offered in the same question only when the repository is the user's own and has an origin. */
  readonly projectFile?: string
}

/** The result of choosing the state mode for a repository. */
export interface StateModeChoice {
  /** Whether the mode was already configured, recorded now, or left to the user or agent. */
  readonly decision: "configured" | "recorded" | "ask"
  /** The mode in effect (`local` is the fallback while unset). */
  readonly mode: StateMode
  /** True when a layer names the mode. */
  readonly configured: boolean
  /** The layer that supplies the mode, or `unset`. */
  readonly source: SettingSource
  /** The resolved state branch name, when relevant. */
  readonly branch?: string
  /** The `.holyagent` folder the commands use in this mode. */
  readonly directory: string
  /** True when this call recorded the mode into git config. */
  readonly recorded: boolean
  /** The signal that settled the mode, or why no signal settled it. */
  readonly signal: string
  /** Where a recorded mode was written (`user` or `clone` git config). */
  readonly written?: string
  /** Present when a clone setting outranks a user-wide write. */
  readonly overridden?: string
  /** Present when `local` succeeded but git config could not be written. */
  readonly notPersisted?: string
  /** How to make the recorded mode the project's default for everyone (owned repos with an origin). */
  readonly projectFile?: string
  /** Present when `git ls-remote` could not reach `origin`. */
  readonly remoteCheck?: string
  /** Tracked paths under `.holyagent/` (excluding `config.json`), when found. */
  readonly trackedState?: ReadonlyArray<string>
  /**
   * Project guidance files found (`CONTRIBUTING*`, `AGENTS.md`, `CLAUDE.md`) that may ask for
   * independent pull requests from the base; judging their prose is left to the agent.
   */
  readonly guidanceFiles?: ReadonlyArray<string>
  /** What the agent checks in `guidanceFiles` before asking the user. */
  readonly checkBeforeAsking?: string
  /** What to ask the user when only the person can decide. */
  readonly question?: StateModeQuestion
  /** Facts the agent should keep in mind or tell the user when asking. */
  readonly tell?: ReadonlyArray<string>
  /** What is left to do next. */
  readonly next: string
}

type Origin =
  | { readonly kind: "none" }
  | { readonly kind: "local" }
  | { readonly kind: "github"; readonly slug: string }
  | { readonly kind: "remote"; readonly host: string }

type Ownership =
  | { readonly kind: "owned"; readonly detail: string }
  | {
      readonly kind: "unowned"
      readonly reason: "fork" | "no-push" | "other-owner"
      readonly detail: string
    }
  | { readonly kind: "unknown"; readonly detail: string }

type RemoteBranch =
  | { readonly status: "absent"; readonly branch: string }
  | { readonly status: "present"; readonly how: "fetched" | "ls-remote"; readonly branch: string }
  | { readonly status: "unreachable"; readonly branch: string; readonly detail: string }

const RepoInfo = Schema.Struct({
  fork: Schema.Boolean,
  owner: Schema.Struct({
    login: Schema.String,
    type: Schema.optionalKey(Schema.String),
  }),
  permissions: Schema.optionalKey(
    Schema.Struct({
      admin: Schema.optionalKey(Schema.Boolean),
      push: Schema.optionalKey(Schema.Boolean),
    }),
  ),
})

const ViewerInfo = Schema.Struct({
  login: Schema.String,
})

const MAX_TRACKED_LISTED = 20

const NONINTERACTIVE_GIT: Environment = {
  GIT_TERMINAL_PROMPT: "0",
  GIT_ASKPASS: "",
  GCM_INTERACTIVE: "never",
  SSH_ASKPASS_REQUIRE: "never",
}

const sourceLabel = (source: SettingSource) => {
  switch (source) {
    case "clone":
      return "this clone's git config"
    case "user":
      return "your global git config for this project"
    case "project":
      return `${STATE_DIRECTORY}/${CONFIG_FILE} on origin/HEAD`
    case "unset":
      return "no layer"
  }
}

const projectFileNote = (mode: StateMode) =>
  `for everyone, set "stateMode": "${mode}" under "vcs" in ${STATE_DIRECTORY}/${CONFIG_FILE} on the default branch through a PR`

const scopeFlagOf = (scope: SettingScope | undefined, origin: Origin) =>
  scope === "clone" || (scope === undefined && origin.kind === "none") ? " --scope clone" : ""

const applyModeCommand = (mode: StateMode, scope: SettingScope | undefined, origin: Origin) =>
  `holyagent-cli state mode ${mode}${scopeFlagOf(scope, origin)}`

const applyBranchCommand = (scope: SettingScope | undefined, origin: Origin) =>
  `holyagent-cli state branch <name>${scopeFlagOf(scope, origin)} && ${applyModeCommand("branch", scope, origin)}`

/**
 * Classifies `origin`'s URL: absent, a local filesystem path (`file://`, relative or absolute
 * path), a `github.com/<owner>/<repo>` repository, or another network host.
 */
const classifyOrigin = (raw: string | undefined): Origin => {
  const text = raw?.trim() ?? ""
  if (text === "") return { kind: "none" }
  if (/^file:\/\//i.test(text) || /^[a-z]:[\\/]/i.test(text) || /^[./\\]/.test(text))
    return { kind: "local" }

  const scheme = /^([a-z][a-z0-9+.-]*):\/\/(?:[^/@]*@)?([^/:]+)(?::\d*)?(\/.*)?$/i.exec(text)
  const scp = scheme === null ? /^(?:[^/@:]+@)?([^/:]+):(?!\/\/)(.*)$/.exec(text) : null
  if (scheme === null && scp === null) return { kind: "local" }

  const host = (scheme !== null ? (scheme[2] ?? "") : (scp?.[1] ?? "")).toLowerCase()
  const path = (scheme !== null ? (scheme[3] ?? "") : (scp?.[2] ?? ""))
    .replace(/^\/+|\/+$/g, "")
    .replace(/\.git$/i, "")
  if (host === "github.com") {
    const parts = path.split("/")
    const [owner = "", repo = ""] = parts
    const dots = new Set([".", ".."])
    if (
      parts.length === 2 &&
      !dots.has(owner) &&
      !dots.has(repo) &&
      /^[\w.-]+\/[\w.-]+$/.test(`${owner}/${repo}`)
    )
      return { kind: "github", slug: `${owner}/${repo}` }
  }
  return { kind: "remote", host }
}

/** Checks whether the account owner controls `origin` (Step 2 of the state-mode rules). */
const checkOwnership = (origin: Origin): Effect.Effect<Ownership, never, GitHub> => {
  if (origin.kind === "none")
    return Effect.succeed({ kind: "owned", detail: "local repository with no origin remote" })
  if (origin.kind === "local")
    return Effect.succeed({ kind: "owned", detail: "origin is a local path on this machine" })
  if (origin.kind === "remote")
    return Effect.succeed({
      kind: "unknown",
      detail: `origin is on ${origin.host}, where repository ownership is not checked automatically`,
    })
  const { slug } = origin
  return Effect.gen(function* () {
    const [repoResult, viewerResult] = yield* Effect.all(
      [
        GitHub.use((github) => github.rest({ method: "GET", path: `repos/${slug}` })).pipe(
          Effect.flatMap((answer) => decodeAnswer(RepoInfo, `GET repos/${slug}`, answer)),
          Effect.result,
        ),
        GitHub.use((github) => github.rest({ method: "GET", path: "user" })).pipe(
          Effect.flatMap((answer) => decodeAnswer(ViewerInfo, "GET user", answer)),
          Effect.result,
        ),
      ],
      { concurrency: "unbounded" },
    )
    if (repoResult._tag === "Failure")
      return {
        kind: "unknown",
        detail: `could not verify ownership of origin (${slug}) via gh (${repoResult.failure.reason})`,
      } satisfies Ownership
    const repo = repoResult.success
    if (repo.fork)
      return {
        kind: "unowned",
        reason: "fork",
        detail: `origin (${slug}) is a fork`,
      } satisfies Ownership
    if (repo.permissions?.push === false)
      return {
        kind: "unowned",
        reason: "no-push",
        detail: `no push access to origin (${slug})`,
      } satisfies Ownership
    if (viewerResult._tag === "Success") {
      const login = viewerResult.success.login
      if (repo.owner.login.toLowerCase() === login.toLowerCase())
        return {
          kind: "owned",
          detail: `origin (${slug}) is owned by your GitHub account (${login})`,
        } satisfies Ownership
      if (repo.owner.type === "Organization" && repo.permissions?.admin === true)
        return {
          kind: "owned",
          detail: `origin (${slug}) is an organization repository you administer`,
        } satisfies Ownership
      return {
        kind: "unowned",
        reason: "other-owner",
        detail: `origin (${slug}) belongs to ${repo.owner.login}, not your GitHub account (${login})`,
      } satisfies Ownership
    }
    if (repo.owner.type === "Organization" && repo.permissions?.admin === true)
      return {
        kind: "owned",
        detail: `origin (${slug}) is an organization repository you administer`,
      } satisfies Ownership
    return {
      kind: "unknown",
      detail: `could not verify the signed-in GitHub account for origin (${slug}) via gh (${viewerResult.failure.reason})`,
    } satisfies Ownership
  })
}

/** Lists files under `.holyagent/` tracked by git, excluding `.holyagent/config.json`. */
const trackedStateFiles = (top: string, env: Environment) =>
  git(top, env, ["ls-files", "-z", "--", ...TRACKED_STATE_PATHSPEC]).pipe(
    Effect.map((ran) =>
      ran.code === 0 ? ran.stdout.split("\0").filter((path) => path !== "") : [],
    ),
  )

const summarizeTracked = (paths: ReadonlyArray<string>) => {
  const shown = paths.slice(0, 3).join(", ")
  return paths.length <= 3 ? shown : `${shown} and ${paths.length - 3} more`
}

/**
 * Checks whether `origin` holds the state branch: first the clone's own remote-tracking ref
 * (offline), then `git ls-remote --exit-code origin refs/heads/<branch>`.
 */
const checkRemoteStateBranch = (
  top: string,
  env: Environment,
  origin: Origin,
  branch: string,
): Effect.Effect<RemoteBranch, StateIo> => {
  if (origin.kind === "none") return Effect.succeed({ status: "absent", branch })
  return Effect.gen(function* () {
    const fetched = yield* git(top, env, [
      "show-ref",
      "--verify",
      "--quiet",
      `refs/remotes/origin/${branch}`,
    ])
    if (fetched.code === 0)
      return { status: "present", how: "fetched", branch } satisfies RemoteBranch
    const remote = yield* git(top, { ...NONINTERACTIVE_GIT, ...env }, [
      "ls-remote",
      "--exit-code",
      "origin",
      `refs/heads/${branch}`,
    ])
    if (remote.code === 0)
      return { status: "present", how: "ls-remote", branch } satisfies RemoteBranch
    if (remote.code === 2) return { status: "absent", branch } satisfies RemoteBranch
    const detail =
      `${remote.stderr}\n${remote.stdout}`.trim().split("\n")[0] ?? `exit ${remote.code}`
    return { status: "unreachable", branch, detail } satisfies RemoteBranch
  })
}

const isGuidanceName = (name: string, root: boolean) => {
  const lower = name.toLowerCase()
  if (root && (lower === "agents.md" || lower === "claude.md")) return true
  return lower === "contributing" || lower.startsWith("contributing.")
}

const listMatchingFiles = (dir: string, prefix: string, root: boolean) =>
  Effect.tryPromise({
    try: () => readdir(dir),
    catch: () => undefined,
  }).pipe(
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
    Effect.flatMap((names) =>
      Effect.forEach(
        names.filter((name) => isGuidanceName(name, root)),
        (name) =>
          Effect.tryPromise({
            try: () => stat(join(dir, name)),
            catch: () => undefined,
          }).pipe(
            Effect.map((info) => (info.isFile() ? `${prefix}${name}` : undefined)),
            Effect.orElseSucceed(() => undefined),
          ),
      ),
    ),
    Effect.map((paths) => paths.filter((path): path is string => path !== undefined)),
  )

/** Finds existing `CONTRIBUTING*`, `.github/CONTRIBUTING*`, `AGENTS.md` and `CLAUDE.md` files. */
const findGuidanceFiles = (top: string): Effect.Effect<ReadonlyArray<string>> =>
  Effect.all([
    listMatchingFiles(top, "", true),
    listMatchingFiles(join(top, ".github"), ".github/", false),
  ]).pipe(
    Effect.map(([rootFiles, githubFiles]) =>
      [...rootFiles, ...githubFiles].toSorted((a, b) => a.localeCompare(b)),
    ),
  )

const standardOptions = (
  branch: string,
  cloud: boolean,
  scope: SettingScope | undefined,
  origin: Origin,
): ReadonlyArray<StateModeOption> => [
  {
    option: `Separate branch named ${branch}`,
    leadsTo: `Records live on ${branch} in one shared worktree, committed by every command and carried to and from origin with \`holyagent-cli state sync\` from every session (cloud sessions included); work branches never carry ${STATE_DIRECTORY}/.`,
    command: applyModeCommand("branch", scope, origin),
  },
  {
    option: "Separate branch with another name",
    leadsTo: `Same as above, using the branch name you choose instead of ${branch}.`,
    command: applyBranchCommand(scope, origin),
  },
  {
    option: "Committed with the work (work)",
    leadsTo: `Records live in ${STATE_DIRECTORY}/ of the work tree and \`vcs commit\` stages changed state files with your work commits and pull requests; no separate state branch is created or pushed.`,
    command: applyModeCommand("work", scope, origin),
  },
  ...(cloud
    ? []
    : [
        {
          option: "Local only (local)",
          leadsTo: `Records stay in ${STATE_DIRECTORY}/ of the work tree, excluded through .git/info/exclude (never .gitignore); nothing is committed, pushed or included in pull requests.`,
          command: applyModeCommand("local", scope, origin),
        },
      ]),
]

const trackedUnownedOptions = (
  ownership: Extract<Ownership, { readonly kind: "unowned" }>,
  branch: string,
  scope: SettingScope | undefined,
  origin: Origin,
): ReadonlyArray<StateModeOption> => [
  ownership.reason !== "fork"
    ? {
        option: "Work in a fork (recommended)",
        leadsTo: `You work in your own fork where you control the copy and keep HolyAgent state out of upstream pull requests; after removing tracked ${STATE_DIRECTORY}/ files on the fork, local mode applies.`,
        command: `fork the repository, untrack ${STATE_DIRECTORY}/ on the fork, then run \`${applyModeCommand("local", scope, origin)}\``,
      }
    : {
        option: "Keep mode unset and leave tracked state untouched (recommended)",
        leadsTo: `Tracked ${STATE_DIRECTORY}/ files stay out of your commits (\`vcs commit\` refuses staged tracked state in local mode while leaving untouched files alone), and nothing of HolyAgent enters upstream pull requests.`,
        command: `leave mode unset, or untrack ${STATE_DIRECTORY}/ on this fork before running \`${applyModeCommand("local", scope, origin)}\``,
      },
  {
    option: "Ask the repository owner",
    leadsTo: `Wait for the owner to either untrack ${STATE_DIRECTORY}/ (so local mode works) or confirm they want state committed with the work.`,
  },
  {
    option: "Use work mode (only if the owner wants records in commits)",
    leadsTo: `Records stay in ${STATE_DIRECTORY}/ and \`vcs commit\` stages changed state files into commits and pull requests.`,
    command: applyModeCommand("work", scope, origin),
  },
  {
    option: `Keep state on an unpushed local branch (${branch})`,
    leadsTo: `Records live in a separate state worktree on ${branch} instead of the work tree without modifying tracked ${STATE_DIRECTORY}/ files; never push ${branch} to a repository you do not control.`,
    command: "holyagent-cli state mode branch --scope clone",
  },
]

const offerProjectFileNote = `In the same question, ask whether to save the choice only in your global git config for this project, or also in ${STATE_DIRECTORY}/${CONFIG_FILE} on the default branch through a pull request ("vcs": { "stateMode": "<mode>" }) so it holds across machines and for everyone.`

const USER_WORDS_FIRST =
  "the user's words come first; if they already named a mode, run `holyagent-cli state mode <mode>` instead of asking"

const BRANCH_CONSENT_FACT =
  "do not recommend an option: choosing branch creates a branch and pushes it from every session (cloud sessions included), and choosing it is the user's yes to those pushes (for the state branch alone)"

const remoteCheckNote = (remote: RemoteBranch): string | undefined =>
  remote.status === "unreachable"
    ? `could not reach origin to check refs/heads/${remote.branch} (${remote.detail})`
    : undefined

const configuredNext = (mode: StateMode, branch: string, fetched: boolean) => {
  if (mode === "branch")
    return fetched
      ? `Run \`holyagent-cli state sync\` to stay current with origin/${branch}, then take up the open Intent that matches (or create one).`
      : `This clone has not fetched origin/${branch}; run \`holyagent-cli state sync\` to bring in any records from origin before creating an Intent.`
  if (mode === "work")
    return `Nothing to change; \`vcs commit\` stages changed ${STATE_DIRECTORY}/ files with the work.`
  return `Nothing to change; state stays in ${STATE_DIRECTORY}/ and out of git.`
}

/**
 * Evaluates the state-mode signals in order for the repository `cwd` is in, records the mode when a
 * signal settles it, and otherwise changes nothing and returns what to check or ask the user.
 *
 * Order of checks for an unset repository (the user's own words always come first, handled by
 * running `state mode <mode>` directly):
 *
 * 1. Already configured in clone, user or project layer -> unchanged.
 * 2. Repository not controlled by the account owner (fork, no push access, another owner) -> records
 *    `local`, unless git already tracks state under `.holyagent/` (changes nothing and reports
 *    options recommending a fork).
 * 3. `origin` already holds the state branch -> records `branch` (only when ownership is confirmed).
 * 4. Git already tracks state under `.holyagent/` (excluding `config.json`) -> records `work` (only
 *    when ownership is confirmed).
 * 5. Project guidance files (`CONTRIBUTING*`, `AGENTS.md`, `CLAUDE.md`) may ask for independent pull
 *    requests from the base -> leaves judging their prose to the agent before asking.
 * 6. Otherwise -> changes nothing and returns the question, options and facts for the user.
 */
export const chooseStateMode = (
  cwd: string,
  env: Environment,
  explicitScope?: SettingScope,
): Effect.Effect<
  StateModeChoice,
  StateIo | StateLocked | StateModeRefused | StateConfigReadOnly,
  GitHub
> =>
  Effect.gen(function* () {
    const { top } = yield* requireRepository(cwd, env)
    const view = yield* readStateMode(top, env)
    const { branch } = yield* readStateBranch(top, env)

    if (view.configured) {
      const fetched =
        view.mode === "branch"
          ? (yield* git(top, env, [
              "show-ref",
              "--verify",
              "--quiet",
              `refs/remotes/origin/${branch}`,
            ])).code === 0
          : false
      return {
        decision: "configured",
        mode: view.mode,
        configured: true,
        source: view.source,
        ...(view.mode === "branch" ? { branch } : {}),
        directory: view.directory,
        recorded: false,
        signal: `already configured in ${sourceLabel(view.source)}`,
        next: configuredNext(view.mode, branch, fetched),
      }
    }

    const originRan = yield* git(top, env, ["remote", "get-url", "origin"])
    const origin = classifyOrigin(originRan.code === 0 ? originRan.stdout : undefined)
    const writeScope: SettingScope = explicitScope ?? (origin.kind === "none" ? "clone" : "user")
    const cloud = inCloudSession(env)

    const [ownership, tracked] = yield* Effect.all([
      checkOwnership(origin),
      trackedStateFiles(top, env),
    ])
    const listedTracked = tracked.length === 0 ? undefined : tracked.slice(0, MAX_TRACKED_LISTED)

    // Step 2: repository not controlled by the account owner.
    if (ownership.kind === "unowned") {
      if (tracked.length > 0)
        return {
          decision: "ask",
          mode: view.mode,
          configured: false,
          source: view.source,
          branch,
          directory: view.directory,
          recorded: false,
          signal: `${ownership.detail}, and git already tracks state under ${STATE_DIRECTORY}/ (${summarizeTracked(tracked)}); local mode is refused because .git/info/exclude cannot hide tracked files`,
          ...(listedTracked === undefined ? {} : { trackedState: listedTracked }),
          question: {
            ask: `This repository is not yours (${ownership.detail}), and git already tracks HolyAgent state under ${STATE_DIRECTORY}/, so local mode cannot hide it. How should this session handle state?`,
            recommend: "first",
            options: trackedUnownedOptions(ownership, branch, explicitScope, origin),
          },
          tell: [
            USER_WORDS_FIRST,
            "never commit or push HolyAgent state into a repository the user does not control unless the owner wants it",
          ],
          next: "Ask the user with the question tool (recommending the first option), then run the command for their choice.",
        }

      const changed = yield* setStateMode(top, env, "local", writeScope)
      const after = yield* readStateMode(top, env)
      const recorded = changed.notPersisted === undefined
      return {
        decision: "recorded",
        mode: after.mode,
        configured: after.configured,
        source: after.source,
        directory: after.directory,
        recorded,
        signal: ownership.detail,
        ...(changed.notPersisted === undefined
          ? {
              written:
                writeScope === "clone"
                  ? "this clone's git config"
                  : "your global git config, for this project",
            }
          : { notPersisted: changed.notPersisted }),
        ...(changed.overridden ? { overridden: "this clone's own setting outranks it" } : {}),
        next: cloud
          ? `State stays in ${STATE_DIRECTORY}/, excluded through .git/info/exclude; nothing of HolyAgent goes into commits, pull requests or remote branches. Note: in a claude.ai cloud session, local records vanish when the container ends.`
          : `State stays in ${STATE_DIRECTORY}/, excluded through .git/info/exclude; nothing of HolyAgent goes into commits, pull requests or remote branches.`,
      }
    }

    const remoteBranch = yield* checkRemoteStateBranch(top, env, origin, branch)
    const remoteNote = remoteCheckNote(remoteBranch)

    // Ownership could not be verified: report every observed signal and change nothing so a
    // repository the user does not control never gets a state branch or tracked state commits.
    if (ownership.kind === "unknown") {
      if (remoteBranch.status === "present") {
        const localCmd =
          tracked.length > 0
            ? `local is refused while ${STATE_DIRECTORY}/ is tracked; fork or leave mode unset`
            : applyModeCommand("local", explicitScope, origin)
        return {
          decision: "ask",
          mode: view.mode,
          configured: false,
          source: view.source,
          branch,
          directory: view.directory,
          recorded: false,
          signal: `${ownership.detail}; origin already holds refs/heads/${branch} (${remoteBranch.how === "fetched" ? "fetched in this clone" : "found with git ls-remote"})`,
          ...(listedTracked === undefined ? {} : { trackedState: listedTracked }),
          question: {
            ask: `origin already holds the state branch ${branch}, but ownership of this repository could not be verified (${ownership.detail}). Do you control this repository?`,
            recommend: "none",
            options: [
              {
                option: `Yes, I control this repository — use branch (${branch})`,
                leadsTo: `Records live on ${branch} in one shared worktree and \`holyagent-cli state sync\` brings in the remote's existing Intents and pushes updates from every session.`,
                command: `${applyModeCommand("branch", explicitScope, origin)} && holyagent-cli state sync`,
              },
              {
                option: "No (fork, another owner or no push access) — stay local",
                leadsTo:
                  tracked.length > 0
                    ? `Git already tracks ${STATE_DIRECTORY}/, so local mode is refused; keep state out of upstream commits and pull requests.`
                    : `Records stay in ${STATE_DIRECTORY}/ via .git/info/exclude; nothing is committed, pushed or included in pull requests.`,
                command: localCmd,
              },
            ],
          },
          tell: [USER_WORDS_FIRST, ownership.detail],
          next: "Confirm whether the user controls this repository, then run the command for their answer.",
        }
      }

      if (tracked.length > 0)
        return {
          decision: "ask",
          mode: view.mode,
          configured: false,
          source: view.source,
          branch,
          directory: view.directory,
          recorded: false,
          signal: `${ownership.detail}; git already tracks state under ${STATE_DIRECTORY}/ (${summarizeTracked(tracked)})`,
          ...(remoteNote === undefined ? {} : { remoteCheck: remoteNote }),
          ...(listedTracked === undefined ? {} : { trackedState: listedTracked }),
          question: {
            ask: `Git already tracks HolyAgent state under ${STATE_DIRECTORY}/, but ownership of this repository could not be verified (${ownership.detail}). Do you control this repository?`,
            recommend: "none",
            options: [
              {
                option: "Yes, I control this repository — use work mode",
                leadsTo: `Records stay in ${STATE_DIRECTORY}/ and \`vcs commit\` stages changed state files with your work commits and pull requests.`,
                command: applyModeCommand("work", explicitScope, origin),
              },
              {
                option: "No (fork, another owner or no push access) — do not commit state",
                leadsTo: `Local mode is refused while git tracks ${STATE_DIRECTORY}/; leave the mode unset without modifying tracked state, work in a fork where tracked state is removed, or ask the owner.`,
              },
            ],
          },
          tell: [
            USER_WORDS_FIRST,
            ownership.detail,
            "never commit or push HolyAgent state into a repository the user does not control unless the owner wants it",
          ],
          next: "Confirm whether the user controls this repository, then run the command for their answer.",
        }

      const guidance = yield* findGuidanceFiles(top)
      return {
        decision: "ask",
        mode: view.mode,
        configured: false,
        source: view.source,
        branch,
        directory: view.directory,
        recorded: false,
        signal: `${ownership.detail}; no remote state branch or tracked state found`,
        ...(remoteNote === undefined ? {} : { remoteCheck: remoteNote }),
        ...(guidance.length === 0
          ? {}
          : {
              guidanceFiles: guidance,
              checkBeforeAsking: cloud
                ? `If the user controls this repository, read ${guidance.join(", ")} (if not already read); note that in a claude.ai cloud session local records vanish with the container, so still ask the user below.`
                : `If the user controls this repository, read ${guidance.join(", ")} (if not already read). If the project asks for independent pull requests from the base, run \`${applyModeCommand("local", explicitScope, origin)}\` with no question. Otherwise ask the user below.`,
            }),
        question: {
          ask: "Where should HolyAgent keep task records (Intents and Assignments) for this project?",
          recommend: "none",
          options: standardOptions(branch, cloud, explicitScope, origin),
          projectFile: `Offer ${STATE_DIRECTORY}/${CONFIG_FILE} on the default branch only if the repository is the user's own: ${offerProjectFileNote}`,
        },
        tell: [
          USER_WORDS_FIRST,
          `${ownership.detail}; if the repository is not the user's own (a fork, another owner or no push access), use local mode (\`${applyModeCommand("local", explicitScope, origin)}\`) and do not offer ${STATE_DIRECTORY}/${CONFIG_FILE}`,
          BRANCH_CONSENT_FACT,
          ...(cloud
            ? [
                "this is a claude.ai cloud session: local records vanish when the container ends, so local is not offered",
              ]
            : []),
        ],
        next: "Verify whether the user controls this repository; if not, choose local, otherwise ask the user once with the question tool (with no recommendation) and run the command for their choice.",
      }
    }

    // Step 3: owned repository whose origin already holds the state branch.
    if (remoteBranch.status === "present") {
      const changed = yield* setStateMode(top, env, "branch", writeScope)
      const after = yield* readStateMode(top, env)
      return {
        decision: "recorded",
        mode: after.mode,
        configured: after.configured,
        source: after.source,
        branch,
        directory: after.directory,
        recorded: true,
        signal: `origin already holds refs/heads/${branch} (${remoteBranch.how === "fetched" ? "already fetched in this clone" : "found with git ls-remote"})`,
        written:
          writeScope === "clone"
            ? "this clone's git config"
            : "your global git config, for this project",
        ...(changed.overridden ? { overridden: "this clone's own setting outranks it" } : {}),
        projectFile: projectFileNote("branch"),
        next: "Run `holyagent-cli state sync` to bring the remote's records in, then take up the open Intent that matches (or create one if none matches).",
      }
    }

    // Step 4: owned repository where git already tracks state under `.holyagent/` (excluding config.json).
    if (tracked.length > 0) {
      const changed = yield* setStateMode(top, env, "work", writeScope)
      const after = yield* readStateMode(top, env)
      return {
        decision: "recorded",
        mode: after.mode,
        configured: after.configured,
        source: after.source,
        directory: after.directory,
        recorded: true,
        signal: `git already tracks state under ${STATE_DIRECTORY}/ (${summarizeTracked(tracked)})`,
        ...(listedTracked === undefined ? {} : { trackedState: listedTracked }),
        ...(remoteNote === undefined ? {} : { remoteCheck: remoteNote }),
        written:
          writeScope === "clone"
            ? "this clone's git config"
            : "your global git config, for this project",
        ...(changed.overridden ? { overridden: "this clone's own setting outranks it" } : {}),
        ...(origin.kind === "none" ? {} : { projectFile: projectFileNote("work") }),
        next: `Nothing to sync; \`vcs commit\` stages changed ${STATE_DIRECTORY}/ files with the work. Create or take up an Intent.`,
      }
    }

    // Steps 5 & 6: no automatic signal settled it. List any guidance files for the agent to check
    // for an independent-PR rule before asking the user once with no recommendation.
    const guidance = yield* findGuidanceFiles(top)
    return {
      decision: "ask",
      mode: view.mode,
      configured: false,
      source: view.source,
      branch,
      directory: view.directory,
      recorded: false,
      signal:
        guidance.length > 0
          ? "no automatic signal settled the mode; guidance files may ask for independent pull requests from the base"
          : "no signal settled the mode; the user chooses",
      ...(remoteNote === undefined ? {} : { remoteCheck: remoteNote }),
      ...(guidance.length === 0
        ? {}
        : {
            guidanceFiles: guidance,
            checkBeforeAsking: cloud
              ? `Read ${guidance.join(", ")} (if not already read). Even if the project asks for independent pull requests from the base, this is a claude.ai cloud session where local records vanish with the container, so ask the user below instead of choosing local.`
              : `Read ${guidance.join(", ")} (if not already read). If the project asks for independent pull requests from the base, that settles local mode: run \`${applyModeCommand("local", explicitScope, origin)}\` with no question. Otherwise, ask the user the question below.`,
          }),
      question: {
        ask: "Where should HolyAgent keep task records (Intents and Assignments) for this project?",
        recommend: "none",
        options: standardOptions(branch, cloud, explicitScope, origin),
        ...(origin.kind === "none" ? {} : { projectFile: offerProjectFileNote }),
      },
      tell: [
        USER_WORDS_FIRST,
        BRANCH_CONSENT_FACT,
        ...(cloud
          ? [
              "this is a claude.ai cloud session: local records vanish when the container ends, so local is not offered",
            ]
          : []),
        ...(origin.kind === "none"
          ? ["this clone has no origin remote, so pass --scope clone when recording the choice"]
          : []),
      ],
      next:
        guidance.length > 0
          ? `Check ${guidance.join(", ")} for an independent-PR rule first; if none applies, ask the user once with the question tool (with no recommendation) and run the command for their choice.`
          : "Ask the user once with the question tool (with no recommendation), then run the command for their choice.",
    }
  })
