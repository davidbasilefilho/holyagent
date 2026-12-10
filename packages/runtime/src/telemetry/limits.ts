/**
 * The most a run file may hold before it is skipped with a warning. A day of one machine is a few
 * hundred kilobytes at most; a remote can carry anything, and every reader loads a file whole.
 */
export const MAX_FILE_BYTES = 16 * 1024 * 1024

/** The largest `meta.json` that is read; it holds an id and a short name. */
export const MAX_META_BYTES = 4096

/** The longest line of a run file that is read; a record is about two hundred characters. */
export const MAX_LINE_CHARS = 4096

/** The most run files that are read, oldest machine and day first. */
export const MAX_RUN_FILES = 20_000

/** The most machine folders that are read. */
export const MAX_MACHINES = 1_000

/** The size of a file in bytes; a file that cannot be examined counts as empty. */
export const sizeOf = (path: string): number => Bun.file(path).size

/** The warning for a run file that is skipped for its size. */
export const tooLarge = (name: string, size: number): string =>
  `${name} is ${size} bytes, over the limit of ${MAX_FILE_BYTES}, and was skipped`

/** The warning for run files left out because the folder holds more than the limits allow. */
export const tooMany = (left: number): string =>
  `${left} run files or machine folders beyond the limits (${MAX_RUN_FILES} files, ${MAX_MACHINES} machines) were skipped`
