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
import { classifyPath } from "./v2/layout.ts"

/** The folder at the root of the repository that a path is in; empty for a file at the root. */
const folderOf = (path: string): string => path.slice(0, Math.max(0, path.indexOf("/")))

/**
 * What is wrong with the tree a remote holds, from `git ls-tree -r -l -z` of it, or undefined when
 * it may be merged. Bounded are the folders the sync writes to disk: `events`, with the
 * {@link MAX_RUN_FILES} and {@link MAX_MACHINES} it always had, each machine's folder
 * ({@link MAX_MACHINE_FILES}), and all of them together ({@link MAX_TREE_FILES},
 * {@link MAX_TREE_BYTES}). Anything else stays in git's objects and is not counted. A folder with
 * the name of a file the sync writes is refused, because git would write everything below it.
 */
export const treeProblem = (listing: string): string | undefined => {
  const found = new Map<string, { files: number; bytes: number }>()
  for (const entry of listing.split("\0")) {
    const [, size, path] = /^\S+ \S+ \S+ +(\d+|-)\t([^]*)$/.exec(entry) ?? []
    if (path === undefined) continue
    for (let at = path.indexOf("/"); at >= 0; at = path.indexOf("/", at + 1))
      if (classifyPath(path.slice(0, at)) !== undefined)
        return "it has a folder where a telemetry file belongs"
    const folder = folderOf(path)
    if (folder !== EVENTS_FOLDER && !isMachineId(folder)) continue
    const known = found.get(folder) ?? { files: 0, bytes: 0 }
    found.set(folder, { files: known.files + 1, bytes: known.bytes + (Number(size) || 0) })
  }
  const all = { files: 0, bytes: 0 }
  for (const [folder, { files, bytes }] of found) {
    const most = folder === EVENTS_FOLDER ? MAX_RUN_FILES + MAX_MACHINES : MAX_MACHINE_FILES
    if (files > most) return `its ${folder} folder holds ${files} files, over the limit of ${most}`
    if (bytes > MAX_TOTAL_BYTES)
      return `its ${folder} folder holds ${bytes} bytes, over the limit of ${MAX_TOTAL_BYTES}`
    all.files += files
    all.bytes += bytes
  }
  if (all.files > MAX_TREE_FILES)
    return `its folders hold ${all.files} files, over the limit of ${MAX_TREE_FILES}`
  if (all.bytes > MAX_TREE_BYTES)
    return `its folders hold ${all.bytes} bytes, over the limit of ${MAX_TREE_BYTES}`
  return undefined
}
