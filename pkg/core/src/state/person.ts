import { dirname } from "node:path"

import { Effect } from "effect"

import { PersonalFact } from "../domain/errors.ts"
import { addedFact, type Person, personOf } from "../domain/personal-fact.ts"
import { type Environment, git, type Resolved } from "./tree.ts"

/**
 * Whom this machine works for, where the records are published with the project (the modes `branch`
 * and `work`); undefined in the others, where any text may stand.
 */
export const personHere = (directory: string, env: Environment, resolved: Resolved | undefined) =>
  Effect.gen(function* () {
    if (resolved === undefined || resolved.mode === "local") return undefined
    const config = yield* git(dirname(directory), env, [
      "config",
      "-z",
      "--get-regexp",
      String.raw`^(user\.(name|email)|remote\.origin\.url)$`,
    ])
    const settings = new Map(
      config.stdout.split("\0").map((entry): [string, string] => {
        const end = entry.indexOf("\n")
        return [entry.slice(0, Math.max(end, 0)), entry.slice(end + 1)]
      }),
    )
    return personOf({
      home: env["HOME"] ?? "",
      name: env["GIT_AUTHOR_NAME"] || (settings.get("user.name") ?? ""),
      email: env["GIT_AUTHOR_EMAIL"] || (settings.get("user.email") ?? ""),
      address: settings.get("remote.origin.url") ?? "",
    })
  })

/** Fails when the record `now` says something of the person that `before` did not. */
export const requireImpersonal = (person: Person | undefined, before: unknown, now: unknown) => {
  const added = person === undefined ? undefined : addedFact(person, before, now)
  return added === undefined ? Effect.void : Effect.fail(new PersonalFact(added))
}
