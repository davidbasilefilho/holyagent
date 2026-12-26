import { readFileSync } from "node:fs"

import { Effect } from "effect"

import { FAMILIES, type Family, familyFile } from "../src/instructions/families.ts"
import { listFamily } from "../src/instructions/requirements.ts"

const listed = new Map(
  await Promise.all(
    FAMILIES.map(async (family) => [family, await Effect.runPromise(listFamily(family))] as const),
  ),
)

/** Every file a family gives below `folder`, its base's included, relative to that folder. */
export const familyPaths = (family: Family, folder = ""): ReadonlyArray<string> => {
  const prefix = folder === "" ? "" : `${folder}/`
  return (listed.get(family) ?? [])
    .filter((path) => path.startsWith(prefix))
    .map((path) => path.slice(prefix.length))
}

/** The text a family gives for `path`, its own or its base's. */
export const readFamily = (family: Family, path: string): string =>
  readFileSync(familyFile(family, path), "utf8")

/** Whether a family is written for Claude Code, whose root names its own tools and CLI. */
export const isClaude = (family: Family): boolean => family.startsWith("claude-")
