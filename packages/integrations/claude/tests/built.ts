import { afterAll } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { build } from "../build.ts"
import { REPOSITORY, ROOT_PLUGIN_DIRECTORY } from "../src/files.ts"

/** Reads a scalar from generated YAML frontmatter, including quoted strings. */
export const field = (text: string, key: string): string | undefined => {
  const header = text.split("\n---\n")[0]
  if (!header) return undefined
  const parsed = Bun.YAML.parse(header)
  if (typeof parsed !== "object" || parsed === null || !(key in parsed)) return undefined
  const value = (parsed as Record<string, unknown>)[key]
  return typeof value === "string" || typeof value === "boolean" ? String(value) : undefined
}

/** The repository root. */
export const ROOT = REPOSITORY

/** The built root plugin of the repository. */
export const PLUGIN = join(ROOT, ROOT_PLUGIN_DIRECTORY)

let made: Promise<string> | undefined

/**
 * A repository root in a temporary folder holding a fresh build. The first test of a file that asks
 * makes it, the others share it, and it is removed after the file.
 */
export const fresh = (): Promise<string> =>
  (made ??= mkdtemp(join(tmpdir(), "holyagent-build-")).then(async (root) => {
    await build(root)
    return root
  }))

afterAll(async () => {
  if (made !== undefined) await rm(await made, { recursive: true, force: true })
  made = undefined
})

/** The built root plugin inside a fresh build. */
export const freshPlugin = async (): Promise<string> => join(await fresh(), ROOT_PLUGIN_DIRECTORY)
