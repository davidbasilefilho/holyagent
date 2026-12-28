import { Effect, Option } from "effect"

import { Shell } from "../setup/shell.ts"
import { claudeDefaultFolder } from "./folder.ts"
import { gh, LOGIN, REPOSITORY_NAME } from "./gh.ts"
import { isMachineId, readMachineId, sharedMachineFile } from "./machine.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * What setup finds about the person's telemetry repository on GitHub before it asks the telemetry
 * questions:
 *
 * - `NoGh` and `SignedOut`: `gh` is not installed, or not signed in to github.com;
 * - `Unavailable`: `gh` could not tell (a network or permission error), which reads like nothing
 *   found;
 * - `NoRepository`: the account has no repository named `holyagent-telemetry`;
 * - `Found`: it has one. `isPrivate` is its visibility, and `machines` the ids of other machines that
 *   have a folder in it, at the root or below `events/` of older versions, each meaning that
 *   machine records into it.
 */
export type Discovery =
  | { readonly _tag: "NoGh" }
  | { readonly _tag: "SignedOut" }
  | { readonly _tag: "Unavailable"; readonly detail: string }
  | { readonly _tag: "NoRepository"; readonly login: string }
  | {
      readonly _tag: "Found"
      readonly login: string
      readonly slug: string
      readonly url: string
      readonly isPrivate: boolean
      readonly machines: ReadonlyArray<string>
    }

const NOT_FOUND = /could not resolve to a repository|not found|404/i

/** This machine's own id, when it already has one: it is no other machine. */
const ownMachine = (env: Env) =>
  readMachineId(claudeDefaultFolder(env), sharedMachineFile(env)).pipe(
    Effect.orElseSucceed((): string | undefined => undefined),
  )

/**
 * Looks for the `holyagent-telemetry` repository of the account `gh` is signed in to, and for the
 * machines that already record into it. It only reads, and only through `gh` against github.com:
 * `auth status`, `api user` and a repository's own visibility and folder listings, the first two
 * being the calls setup makes to create the repository. Nothing but the account's own repository
 * name is sent, no file is written and nothing is cloned. A repository that is not private is
 * reported as such and never offered. Every failure is a value, never an error, so the questions
 * that follow go on as they would without it.
 */
export const discoverTelemetryRepository = (env: Env): Effect.Effect<Discovery> =>
  Effect.gen(function* () {
    const shell = yield* Shell
    if (Option.isNone(yield* shell.which("gh"))) return { _tag: "NoGh" } as const
    const status = yield* gh(env, ["auth", "status", "--hostname", "github.com"])
    if (status.exitCode !== 0) return { _tag: "SignedOut" } as const
    const account = yield* gh(env, ["api", "--hostname", "github.com", "user", "--jq", ".login"])
    const login = account.stdout.trim()
    if (account.exitCode !== 0 || !LOGIN.test(login))
      return { _tag: "Unavailable", detail: "gh api user failed" } as const
    const slug = `${login}/${REPOSITORY_NAME}`
    const view = yield* gh(env, [
      "repo",
      "view",
      slug,
      "--json",
      "url,isPrivate",
      "--jq",
      '[.url, (.isPrivate | tostring)] | join(" ")',
    ])
    if (view.exitCode !== 0)
      return NOT_FOUND.test(view.stderr)
        ? ({ _tag: "NoRepository", login } as const)
        : ({ _tag: "Unavailable", detail: "gh repo view failed" } as const)
    const [url = "", visibility = ""] = view.stdout.trim().split(" ")
    if (url !== `https://github.com/${slug}`)
      return { _tag: "Unavailable", detail: "gh repo view named another repository" } as const
    const foldersAt = (path: string) =>
      gh(env, [
        "api",
        "--hostname",
        "github.com",
        `repos/${slug}/contents${path}`,
        "--jq",
        '.[] | select(.type == "dir") | .name',
      ]).pipe(
        // An empty repository or one with no `events/` is an error of `gh`: no machine either.
        Effect.map((listed) => (listed.exitCode === 0 ? listed.stdout.split("\n") : [])),
      )
    const own = yield* ownMachine(env)
    const listed = [...(yield* foldersAt("")), ...(yield* foldersAt("/events"))]
    const machines = [...new Set(listed.map((line) => line.trim()))]
      .filter((id) => isMachineId(id) && id !== own)
      .toSorted()
    return { _tag: "Found", login, slug, url, isPrivate: visibility === "true", machines } as const
  }).pipe(Effect.provide(Shell.live(env)))
