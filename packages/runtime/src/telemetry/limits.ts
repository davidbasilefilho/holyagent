import { fileSize } from "../../../core/src/platform/index.ts"
/**
 * The most a run file may hold before it is skipped with a warning. A day of one machine is a few
 * hundred kilobytes at most; a remote can carry anything, and every reader loads a file whole.
 */
export const MAX_FILE_BYTES = 16 * 1024 * 1024

/**
 * The most bytes of run files that a reader loads in all, in the order it lists them; the rest is
 * left out with a warning. A remote can fill the folder with many files each under the per-file
 * limit.
 */
export const MAX_TOTAL_BYTES = 256 * 1024 * 1024

/** The largest `meta.json` that is read; it holds an id and a short name. */
export const MAX_META_BYTES = 4096

/** The longest line of a run file that is read; a record is about two hundred characters. */
export const MAX_LINE_CHARS = 4096

/** The most run files that are read, oldest machine and day first. */
export const MAX_RUN_FILES = 20_000

/** The most machine folders that are read. */
export const MAX_MACHINES = 1_000

/** The size of a file in bytes; a file that cannot be examined counts as empty. */
export const sizeOf = (path: string): number => fileSize(path)

/** The warning for a run file that is skipped for its size. */
export const tooLarge = (name: string, size: number): string =>
  `${name} is ${size} bytes, over the limit of ${MAX_FILE_BYTES}, and was skipped`

/** The warning for run files left out because the folder holds more than the limits allow. */
export const tooMany = (left: number): string =>
  `${left} run files or machine folders beyond the limits (${MAX_RUN_FILES} files, ${MAX_MACHINES} machines) were skipped`

/**
 * The files of a list that fit in {@link MAX_TOTAL_BYTES} together, taken in order, and the warning
 * for those left out (there is none when all fit).
 */
export const withinTotal = <T>(
  files: ReadonlyArray<T>,
  size: (file: T) => number,
): { readonly kept: ReadonlyArray<T>; readonly warnings: ReadonlyArray<string> } => {
  let total = 0
  const kept: Array<T> = []
  for (const file of files) {
    total += size(file)
    if (total > MAX_TOTAL_BYTES) break
    kept.push(file)
  }
  return {
    kept,
    warnings:
      kept.length === files.length
        ? []
        : [
            `${files.length - kept.length} run files beyond the total of ${MAX_TOTAL_BYTES} bytes were skipped`,
          ],
  }
}

/**
 * What is wrong with the events folder a remote holds, from `git ls-tree -r -l -z` of it: more
 * files than {@link MAX_RUN_FILES} and {@link MAX_MACHINES} allow, or more bytes than
 * {@link MAX_TOTAL_BYTES}. Undefined when it is within the limits.
 */
export const treeProblem = (listing: string): string | undefined => {
  const entries = listing.split("\0").filter((entry) => entry !== "")
  const total = entries.reduce((sum, entry) => {
    const size = Number(/^\S+ \S+ \S+ +(\d+)\t/.exec(entry)?.[1] ?? 0)
    return sum + size
  }, 0)
  if (entries.length > MAX_RUN_FILES + MAX_MACHINES)
    return `its events folder holds ${entries.length} files, over the limit of ${MAX_RUN_FILES + MAX_MACHINES}`
  if (total > MAX_TOTAL_BYTES)
    return `its events folder holds ${total} bytes, over the limit of ${MAX_TOTAL_BYTES}`
  return undefined
}
