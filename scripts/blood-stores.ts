import { readdir, rm, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { basename, join } from "node:path"

import { $ } from "bun"

/**
 * Removes what the Blood compiler kept for work trees that are gone, about 100 MB each: it takes no
 * folder inside a checkout for it, so it does not go away with the work tree.
 */

const DAY_MS = 86_400_000
const stores = join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "holyagent-blood")
const listed = await $`git worktree list --porcelain`
  .cwd(import.meta.dir)
  .nothrow()
  .text()
const trees = listed
  .split("\n")
  .filter((line) => line.startsWith("worktree "))
  .map((line) => basename(line.slice("worktree ".length)))

if (trees.length > 0)
  for (const name of await readdir(stores).catch(() => [])) {
    if (trees.includes(name.replace(/-state-trial$/, ""))) continue
    const store = join(stores, name)
    // One that changed today may be of another clone, whose work trees are not in this list.
    const { mtimeMs } = await stat(store)
    if (Date.now() - mtimeMs > DAY_MS) await rm(store, { recursive: true, force: true })
  }
