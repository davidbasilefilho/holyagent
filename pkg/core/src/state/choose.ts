import { readdir } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Schema } from "effect"

import { repoSlug } from "../vcs/git.ts"
import { decodeAnswer, GitHub } from "../vcs/github.ts"
import { inCloudSession } from "../vcs/identity.ts"
import type { StateIo, StateLocked } from "./errors.ts"
import { TRACKED_STATE_PATHSPEC } from "./layout.ts"
import type { StateMode } from "./mode.ts"
import {
  type Environment,
  git,
  readStateBranch,
  readStateMode,
  requireRepository,
  type SettingScope,
  type StateModeView,
} from "./tree.ts"

/** One option shown when only the user can decide the state mode. */
export interface StateModeOption {
  readonly option: string
  readonly leadsTo: string
  readonly command?: string
}

/** What `state mode --choose` decided without mutating git config itself. */
export type StateModeDecision =
  | {
      readonly kind: "configured"
      readonly view: StateModeView
      readonly signal: string
      readonly next?: string
    }
  | {
      readonly kind: "record"
      readonly mode: StateMode
      readonly scope: SettingScope
      readonly signal: string
      readonly next?: string
    }
  | {
      readonly kind: "ask"
      readonly view: StateModeView
      readonly signal: string
      readonly guidanceFiles?: ReadonlyArray<string>
      readonly checkBeforeAsking?: string
      readonly ask: string
      readonly recommend?: "first"
      readonly options: ReadonlyArray<StateModeOption>
      readonly projectFile?: string
      readonly next: string
    }

type Origin =
  | { readonly kind: "none" }
  | { readonly kind: "local" }
  | { readonly kind: "github"; readonly slug: string }
  | { readonly kind: "remote"; readonly host: string }

type Ownership = "owned" | "unowned" | "unknown"

const RepoInfo = Schema.Struct({
  fork: Schema.Boolean,
  private: Schema.optionalKey(Schema.Boolean),
  permissions: Schema.optionalKey(Schema.Struct({ admin: Schema.optionalKey(Schema.Boolean) })),
})

const NONINTERACTIVE: Environment = {
  GIT_TERMINAL_PROMPT: "0",
  GIT_ASKPASS: "",
  GCM_INTERACTIVE: "never",
  SSH_ASKPASS_REQUIRE: "never",
}

const LOCAL_HOSTS = new Set(["github.com", "127.0.0.1", "localhost"])

/** Classifies `origin`: absent, local path, GitHub (including a cloud local proxy), or other host. */
const classifyOrigin = (raw: string | undefined): Origin => {
  const text = raw?.trim() ?? ""
  if (text === "") return { kind: "none" }
  if (/^file:\/\//i.test(text) || /^[a-z]:[\\/]/i.test(text) || /^[./\\]/.test(text))
    return { kind: "local" }

  const scheme = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/@]*@)?([^/:]+)(?::\d*)?(?:\/.*)?$/i.exec(text)
  const scp = scheme === null ? /^(?:[^/@:]+@)?([^/:]+):(?!\/\/)/.exec(text) : null
  if (scheme === null && scp === null) return { kind: "local" }

  const host = (scheme?.[1] ?? scp?.[1] ?? "").toLowerCase()
  const slug = LOCAL_HOSTS.has(host) ? repoSlug(text) : undefined
  return slug === undefined ? { kind: "remote", host } : { kind: "github", slug }
}

/** Checks ownership with one GitHub repo call: not a fork and `permissions.admin` true is owned. */
const checkOwnership = (
  origin: Origin,
): Effect.Effect<
  { readonly status: Ownership; readonly detail: string; readonly isPublic: boolean },
  never,
  GitHub
> => {
  if (origin.kind === "none")
    return Effect.succeed({ status: "owned", detail: "no origin remote", isPublic: false })
  if (origin.kind === "local")
    return Effect.succeed({ status: "owned", detail: "origin is a local path", isPublic: false })
  if (origin.kind === "remote")
    return Effect.succeed({
      status: "unknown",
      detail: `origin is on ${origin.host}; ownership cannot be verified automatically`,
      isPublic: false,
    })
  const { slug } = origin
  return GitHub.use((github) => github.rest({ method: "GET", path: `repos/${slug}` })).pipe(
    Effect.flatMap((answer) => decodeAnswer(RepoInfo, `GET repos/${slug}`, answer)),
    Effect.match({
      onFailure: (error) => ({
        status: "unknown" as const,
        detail: `could not verify ownership of ${slug} (${error.reason})`,
        isPublic: false,
      }),
      onSuccess: (repo) => {
        const isPublic = repo.private === false
        if (repo.fork) return { status: "unowned" as const, detail: `${slug} is a fork`, isPublic }
        if (repo.permissions?.admin === true)
          return { status: "owned" as const, detail: `you administer ${slug}`, isPublic }
        if (repo.permissions?.admin === false)
          return { status: "unowned" as const, detail: `you do not own ${slug}`, isPublic }
        return {
          status: "unknown" as const,
          detail: `could not verify ownership of ${slug} (no permissions in answer)`,
          isPublic,
        }
      },
    }),
  )
}

/** True when `origin` holds the state branch (already fetched or via `git ls-remote`). */
const hasRemoteStateBranch = (
  top: string,
  env: Environment,
  origin: Origin,
  branch: string,
): Effect.Effect<boolean, StateIo> => {
  if (origin.kind === "none") return Effect.succeed(false)
  return Effect.gen(function* () {
    const fetched = yield* git(top, env, [
      "show-ref",
      "--verify",
      "--quiet",
      `refs/remotes/origin/${branch}`,
    ])
    if (fetched.code === 0) return true
    const remote = yield* git(top, { ...NONINTERACTIVE, ...env }, [
      "ls-remote",
      "--exit-code",
      "origin",
      `refs/heads/${branch}`,
    ])
    return remote.code === 0
  })
}

const isGuidance = (name: string, root: boolean) => {
  const lower = name.toLowerCase()
  return (
    (root && (lower === "agents.md" || lower === "claude.md")) ||
    lower === "contributing" ||
    lower.startsWith("contributing.")
  )
}

const scanDir = (dir: string, prefix: string, root: boolean) =>
  Effect.tryPromise({
    try: () => readdir(dir, { withFileTypes: true }),
    catch: () => undefined,
  }).pipe(
    Effect.map((entries) =>
      entries
        .filter((e) => (e.isFile() || e.isSymbolicLink()) && isGuidance(e.name, root))
        .map((e) => `${prefix}${e.name}`),
    ),
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
  )

/** Finds existing `CONTRIBUTING*`, `.github/CONTRIBUTING*`, `AGENTS.md` and `CLAUDE.md` files. */
const findGuidanceFiles = (top: string) =>
  Effect.all([scanDir(top, "", true), scanDir(join(top, ".github"), ".github/", false)]).pipe(
    Effect.map(([a, b]) => [...a, ...b].toSorted((x, y) => x.localeCompare(y))),
  )

const flagFor = (scope: SettingScope | undefined, origin: Origin) =>
  scope === "clone" || (scope === undefined && origin.kind === "none") ? " --scope clone" : ""

const unsettledOptions = (
  branch: string,
  cloud: boolean,
  flag: string,
  isPublic: boolean,
): ReadonlyArray<StateModeOption> => {
  const local: StateModeOption = {
    option: "Local only (local)",
    leadsTo: "Stays in .holyagent/ via .git/info/exclude; never committed or pushed.",
    command: `holyagent-cli state mode local${flag}`,
  }
  const shared: ReadonlyArray<StateModeOption> = [
    {
      option: `Separate branch (${branch})`,
      leadsTo: `Shared state worktree on ${branch}, synced with \`state sync\` from every session (cloud included); never on work branches.`,
      command: `holyagent-cli state mode branch${flag}`,
    },
    {
      option: "Separate branch (other name)",
      leadsTo: "Same as above on a branch name the user chooses.",
      command: `holyagent-cli state branch <name>${flag} && holyagent-cli state mode branch${flag}`,
    },
    {
      option: "Committed with the work (work)",
      leadsTo: "Lives in .holyagent/ and `vcs commit` stages changes with work commits.",
      command: `holyagent-cli state mode work${flag}`,
    },
  ]
  if (cloud) return shared
  return isPublic ? [local, ...shared] : [...shared, local]
}

/**
 * Evaluates the ordered state-mode signals for the repository `cwd` is in and returns either the
 * mode to record or what to check and ask the user. Writes nothing itself.
 */
export const chooseStateMode = (
  cwd: string,
  env: Environment,
  explicitScope?: SettingScope,
): Effect.Effect<StateModeDecision, StateIo | StateLocked, GitHub> =>
  Effect.gen(function* () {
    const { top } = yield* requireRepository(cwd, env)
    const view = yield* readStateMode(top, env)
    const { branch } = yield* readStateBranch(top, env)

    if (view.configured)
      return {
        kind: "configured",
        view,
        signal: `already configured in ${view.source}`,
        ...(view.mode === "branch"
          ? { next: "Run `holyagent-cli state sync` to bring in any remote records." }
          : {}),
      }

    const originRan = yield* git(top, env, ["remote", "get-url", "origin"])
    const origin = classifyOrigin(originRan.code === 0 ? originRan.stdout : undefined)
    const scope: SettingScope = explicitScope ?? (origin.kind === "none" ? "clone" : "user")
    const flag = flagFor(explicitScope, origin)
    const cloud = inCloudSession(env)

    const [ownership, trackedRan] = yield* Effect.all([
      checkOwnership(origin),
      git(top, env, ["ls-files", "-z", "--", ...TRACKED_STATE_PATHSPEC]),
    ])
    const tracked = trackedRan.code === 0 && trackedRan.stdout.length > 0

    // Step 2: repository not controlled by the account owner.
    if (ownership.status === "unowned") {
      if (!tracked) return { kind: "record", mode: "local", scope, signal: ownership.detail }
      return {
        kind: "ask",
        view,
        signal: `${ownership.detail} and git already tracks .holyagent/ state, so local mode is refused`,
        ask: "This repository is not yours and git already tracks .holyagent/ state, so local mode cannot hide it. How should we proceed?",
        recommend: "first",
        options: [
          {
            option: "Work in a fork (recommended)",
            leadsTo:
              "Work in your own fork where local mode applies once tracked .holyagent/ files are removed.",
          },
          {
            option: "Ask the repository owner",
            leadsTo:
              "Wait for the owner to untrack .holyagent/ or confirm they want records committed (`holyagent-cli state mode work`).",
          },
        ],
        next: "The user's words come first; otherwise ask once recommending a fork.",
      }
    }

    const remoteBranch = yield* hasRemoteStateBranch(top, env, origin, branch)

    // Step 3 & Step 4: only auto-record when ownership is confirmed.
    if (ownership.status === "owned") {
      if (remoteBranch)
        return {
          kind: "record",
          mode: "branch",
          scope,
          signal: `origin already holds refs/heads/${branch}`,
          next: "Run `holyagent-cli state sync` to bring in its records and take up a matching open Intent.",
        }
      if (tracked)
        return {
          kind: "record",
          mode: "work",
          scope,
          signal: "git already tracks state under .holyagent/",
        }
    }

    // Steps 5 & 6 (and ownership unknown): one question, plus any guidance files to check first.
    const guidance = remoteBranch || tracked ? [] : yield* findGuidanceFiles(top)
    const unknown = ownership.status === "unknown"
    const extra = remoteBranch
      ? `; origin holds refs/heads/${branch}`
      : tracked
        ? "; git tracks .holyagent/ state"
        : ""
    const signal = unknown
      ? `${ownership.detail}${extra}`
      : guidance.length > 0
        ? "no automatic signal settled the mode; check guidance files for an independent-PR rule"
        : "no signal settled the mode"

    const isPublic = ownership.isPublic
    const recommendLocal = isPublic && !cloud
    const nextParts = [
      ...(unknown
        ? [
            `Confirm whether the user controls this repository; if not, run \`holyagent-cli state mode local${flag}\` (unless .holyagent/ is tracked)${remoteBranch ? `, and if they do, run \`holyagent-cli state mode branch${flag}\` then \`state sync\`` : tracked ? `, and if they do, run \`holyagent-cli state mode work${flag}\`` : ""}.`,
          ]
        : []),
      recommendLocal
        ? "The user's words come first; otherwise ask once recommending local so task records stay off the public history, and run the command for their choice."
        : "The user's words come first; otherwise ask once with no recommendation and run the command for their choice.",
      ...(cloud
        ? [
            "In a claude.ai cloud session local records vanish with the container, so local is omitted.",
          ]
        : []),
    ]

    const askPrefix = isPublic
      ? "This repository is public, so a state branch or work mode publishes every task record and its history to everyone. "
      : ""

    return {
      kind: "ask",
      view,
      signal,
      ...(guidance.length === 0
        ? {}
        : {
            guidanceFiles: guidance,
            checkBeforeAsking: cloud
              ? "Read these if not already read; in a cloud session local records vanish, so still ask below."
              : `Read these if not already read; if the project asks for independent PRs from the base, run \`holyagent-cli state mode local${flag}\` with no question.`,
          }),
      ask: `${askPrefix}Where should HolyAgent keep task records for this project? (Choosing branch is your yes to creating and pushing it from every session, cloud included.)`,
      ...(recommendLocal ? { recommend: "first" as const } : {}),
      options: unsettledOptions(branch, cloud, flag, isPublic),
      ...(origin.kind === "none"
        ? {}
        : {
            projectFile: unknown
              ? "Only if the user controls this repository, ask in the same question whether to also save it in .holyagent/config.json on the default branch through a PR."
              : "In the same question, ask whether to also save it in .holyagent/config.json on the default branch through a PR so it holds everywhere.",
          }),
      next: nextParts.join(" "),
    }
  })
