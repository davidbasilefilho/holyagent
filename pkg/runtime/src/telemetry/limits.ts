import { fileSize } from "@holyagent/core/platform/index.ts"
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

/** The most files a remote may hold in one machine's folder: a session is two, a day one. */
export const MAX_MACHINE_FILES = 40_000

/** The most files a remote may hold in all, those that are not written to disk included. */
export const MAX_TREE_FILES = 100_000

/**
 * The most bytes a remote may hold in those folders (1 GiB); one folder has
 * {@link MAX_TOTAL_BYTES}.
 */
export const MAX_TREE_BYTES = 1024 * 1024 * 1024

/** The most bytes of the summary of one other machine that is added to the pages at the root. */
export const MAX_SUMMARY_BYTES = 8 * 1024 * 1024

/** The most bytes of the summaries of all the other machines together. */
export const MAX_SUMMARIES_BYTES = 64 * 1024 * 1024
