import { Database } from "bun:sqlite"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"

import { $ } from "bun"

/**
 * Builds the program written in Blood and gives its path. A test calls it in a `beforeAll` with
 * minutes of time: the first build on a machine compiles Blood's libraries too.
 */
export const bloodProgram = async (): Promise<string> => {
  const repository = join(import.meta.dir, "..")
  await mkdir(join(repository, "dist"), { recursive: true })
  // Blood ends one of two builds of a project at once, and test files run at once. The system frees
  // this lock when its process ends.
  using lock = new Database(join(repository, "dist/build.lock"))
  lock.run("PRAGMA busy_timeout = 300000")
  lock.run("BEGIN EXCLUSIVE")
  await $`bunx --no-install mise run build:blood`.cwd(repository).quiet()
  return join(repository, "dist/holyagent")
}
