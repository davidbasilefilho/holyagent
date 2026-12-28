import { isAbsolute } from "node:path"

import { looksLikeAgent } from "@holyagent/core/vcs/identity.ts"
import { Context, Effect } from "effect"

import { inCloud } from "./cloud.ts"

type Env = Readonly<Record<string, string | undefined>>

/** The name and email a sync commits under. */
export interface Author {
  readonly name: string
  readonly email: string
}

/** The author of the commits of a person whose own identity is not known. */
export const FALLBACK_AUTHOR: Author = {
  name: "HolyAgent telemetry",
  email: "telemetry@holyagent.invalid",
}

/** The author every git command of a running sync commits under. */
export const CommitAuthor = Context.Reference<Author>("holyagent/telemetry/CommitAuthor", {
  defaultValue: () => FALLBACK_AUTHOR,
})

/**
 * The git settings that make `author` the author and the committer of a commit. `author.*` and
 * `committer.*` are set too, because a person's own ones win over `user.*`.
 */
export const authorSettings = ({ name, email }: Author): ReadonlyArray<string> =>
  ["user", "author", "committer"].flatMap((section) => [
    "-c",
    `${section}.name=${name}`,
    "-c",
    `${section}.email=${email}`,
  ])

// Git refuses a name with no letter or digit in it and drops what it cannot store, so such an
// identity would fail the commit or write another author than the one asked for.
const usable = ({ name, email }: Author): boolean =>
  /[\p{L}\p{N}]/u.test(name) &&
  /^[^\s@]+@[^\s@]+$/.test(email) &&
  !/[<>\p{Cc}]/u.test(name + email) &&
  !looksLikeAgent({ name, email })

/**
 * The identity in the output of `git config -z --get-regexp`, `author.*` before `user.*` as git
 * takes them. The last value of a key wins.
 */
const identityIn = (listed: string): Author | undefined => {
  const values = new Map(
    listed.split("\0").flatMap((entry): ReadonlyArray<[string, string]> => {
      const at = entry.indexOf("\n")
      return at < 0 ? [] : [[entry.slice(0, at), entry.slice(at + 1).trim()]]
    }),
  )
  const found = {
    name: values.get("author.name") ?? values.get("user.name") ?? "",
    email: values.get("author.email") ?? values.get("user.email") ?? "",
  }
  return usable(found) ? found : undefined
}

/**
 * The identity a sync commits under: the person's own, from their global and system git
 * configuration and never from the telemetry repository, whose files a remote can bring. In a cloud
 * container the global one is the platform's, so the author of the project's clone comes first, the
 * one `vcs identity` writes; the project is the hook's `CLAUDE_PROJECT_DIR`, else `cwd`. An
 * identity that is missing, that git would refuse or that is an agent's own is passed over, and
 * {@link FALLBACK_AUTHOR} stands when none is left, so a sync never fails for its author.
 *
 * `git` runs git with the arguments given and gives its output, empty when it fails.
 */
export const commitAuthor = (
  git: (args: ReadonlyArray<string>) => Effect.Effect<string>,
  env: Env,
  cwd: string = process.cwd(),
): Effect.Effect<Author> =>
  Effect.gen(function* () {
    const read = (from: ReadonlyArray<string>) =>
      git([...from, "--includes", "-z", "--get-regexp", "^(author|user)\\.(name|email)$"])
    if (inCloud(env)) {
      const given = env["CLAUDE_PROJECT_DIR"]
      const project = given !== undefined && isAbsolute(given) ? given : cwd
      const own = identityIn(yield* read(["-C", project, "config", "--local"]))
      if (own !== undefined) return own
    }
    const system = yield* read(["config", "--system"])
    const global = yield* read(["config", "--global"])
    return identityIn(system + global) ?? FALLBACK_AUTHOR
  })
