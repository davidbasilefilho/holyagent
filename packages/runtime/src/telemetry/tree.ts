import { EVENTS_FOLDER } from "./folder.ts"
import {
  MAX_MACHINE_FILES,
  MAX_MACHINES,
  MAX_RUN_FILES,
  MAX_TOTAL_BYTES,
  MAX_TREE_BYTES,
  MAX_TREE_FILES,
} from "./limits.ts"
import { isMachineId } from "./machine.ts"
import { isKnownFile } from "./runs.ts"
import { ROOT_README } from "./v2/layout.ts"

/** The folder at the root of the repository that a path is in; empty for a file at the root. */
const folderOf = (path: string): string => path.slice(0, Math.max(0, path.indexOf("/")))

const ENTRY = /^(\S+) \S+ \S+ +(\d+|-)\t([^]*)$/

/** A path as a file system that ignores case reads it; a page's own name has capitals. */
const foldedPath = (given: string) => given.toLowerCase().replace(/^readme\.md$/, ROOT_README)

const isKnown = (given: string) => isKnownFile(given) || isKnownFile(foldedPath(given))

/**
 * What is wrong with the place of one entry of a tree. What has the place of a file the sync writes
 * has to be a plain file, and what has the name of a folder a folder: a submodule or a link there
 * would stop this machine from recording.
 */
const placeProblem = (mode: string, given: string): string | undefined => {
  const path = foldedPath(given)
  for (let at = path.indexOf("/"); at >= 0; at = path.indexOf("/", at + 1))
    if (isKnown(given.slice(0, at))) return "it has a folder where a telemetry file belongs"
  if (path === EVENTS_FOLDER || isMachineId(path))
    return "it has a file where a telemetry folder belongs"
  return isKnown(given) && !mode.startsWith("100")
    ? "it has a link where a telemetry file belongs"
    : undefined
}

/**
 * The paths in a tree, from `git ls-tree -r -l -z` of it, that {@link treeProblem} refuses for their
 * place. Of a folder where a file belongs it is the folder: what is in it can have any name, also
 * one that is no text.
 */
export const misplacedPaths = (listing: string): ReadonlyArray<string> => [
  ...new Set(
    listing.split("\0").flatMap((entry) => {
      const [, mode = "", , given] = ENTRY.exec(entry) ?? []
      if (given === undefined || placeProblem(mode, given) === undefined) return []
      const parts = given.split("/")
      const above = parts.map((_, index) => parts.slice(0, index).join("/")).find(isKnown)
      return [above ?? given]
    }),
  ),
]

/**
 * What is wrong with a tree, from `git ls-tree -r -l -z` of it, or undefined when it may be merged
 * or pushed. Bounded are the files in all ({@link MAX_TREE_FILES}, because git reads every one in a
 * merge) and the folders the sync writes to disk: `events`, with the {@link MAX_RUN_FILES} and
 * {@link MAX_MACHINES} it always had, each machine's folder ({@link MAX_MACHINE_FILES}), and all of
 * them together with the pages at the root ({@link MAX_TREE_BYTES}). Each entry also has to have a
 * place of its own ({@link placeProblem}). Names are compared without regard to case, as some file
 * systems do.
 */
export const treeProblem = (listing: string): string | undefined => {
  const found = new Map<string, { files: number; bytes: number }>()
  let files = 0
  for (const entry of listing.split("\0")) {
    const [, mode = "", size, given] = ENTRY.exec(entry) ?? []
    if (given === undefined) continue
    files += 1
    if (files > MAX_TREE_FILES) return `it holds more than the limit of ${MAX_TREE_FILES} files`
    const misplaced = placeProblem(mode, given)
    if (misplaced !== undefined) return misplaced
    const path = foldedPath(given)
    const folder = folderOf(path)
    if (folder !== EVENTS_FOLDER && !isMachineId(folder) && !isKnown(given)) continue
    const before = found.get(folder) ?? { files: 0, bytes: 0 }
    found.set(folder, { files: before.files + 1, bytes: before.bytes + (Number(size) || 0) })
  }
  let total = 0
  for (const [folder, held] of found) {
    const most = folder === EVENTS_FOLDER ? MAX_RUN_FILES + MAX_MACHINES : MAX_MACHINE_FILES
    if (held.files > most)
      return `its ${folder} folder holds ${held.files} files, over the limit of ${most}`
    if (held.bytes > MAX_TOTAL_BYTES)
      return `its ${folder || "root"} folder holds ${held.bytes} bytes, over the limit of ${MAX_TOTAL_BYTES}`
    total += held.bytes
  }
  return total > MAX_TREE_BYTES
    ? `its folders hold ${total} bytes, over the limit of ${MAX_TREE_BYTES}`
    : undefined
}
