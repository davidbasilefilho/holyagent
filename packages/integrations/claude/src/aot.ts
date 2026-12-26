import { join } from "node:path"

/** The system this process runs on, as the builds name it, such as `linux-x64`. */
export const SYSTEM = `${process.platform}-${process.arch}`

/** The environment variable that keeps the plugin on its JavaScript when it is `off`. */
export const AOT_VARIABLE = "HOLYAGENT_AOT"

/** The entry that only answers with its own name, to try a build before it is used. */
export const PROBE = "probe"

/** The scripts that start through the launcher; the JavaScript of each is `<name>.bundle.js`. */
export const LAUNCHED = ["hook", "holyagent", "holyagent-cli", "root-rules", "workflow-hook"]

/** Whether the build named `id` was made by the version of this Bun; no other runs it. */
export const fitsBun = (id: string): boolean => id.startsWith(`${Bun.version}-`)

/**
 * Where this system's program of the build named `id` is kept below `folder`, which two systems can
 * share.
 */
export const programFile = (folder: string, id: string): string =>
  join(folder, `${id}.${SYSTEM}.aot`)

/** Where the record that program is checked with is kept below `folder`. */
export const recordFile = (folder: string, id: string): string => join(folder, `${id}.json`)

/**
 * Whether `name` is one this code gives a file of the store: a program, its approval, its record,
 * or the temporary file of a write that was cut off.
 */
export const isStored = (name: string): boolean =>
  /^\d+\.\d+\.\d+-[0-9a-f]{12}\.(?:[0-9a-z]+-[0-9a-z]+\.aot(?:\.[0-9a-z]+\.ok)?|json)(?:\.\d+\.[0-9a-f]{8})?$/.test(
    name,
  )

/**
 * The empty file that says this very Bun has run this very program, or undefined when there is no
 * program. Its name covers the size and the time of both files, so a program that was cut short or
 * written over, or another Bun of the same version (a musl or baseline build, whose programs
 * differ), has none. Only looks at the files, because it runs at every start; damage that keeps the
 * size and the time is for `makeReady` to find.
 */
export const approval = (program: string): string | undefined => {
  const { size, lastModified } = Bun.file(program)
  if (size === 0) return undefined
  const bun = Bun.file(process.execPath)
  const seen = [process.execPath, bun.size, bun.lastModified, size, lastModified]
  return `${program}.${Bun.hash(seen.join("\n")).toString(36)}.ok`
}
