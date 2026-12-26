import { join } from "node:path"

/** The published file of one system: where it is, and the checksum and size of the program in it. */
export interface Build {
  /** The gzip file of the release. */
  readonly url: string
  /** The SHA-256 of the program once unpacked, in hexadecimal. */
  readonly sha256: string
  /** The size of the program once unpacked, in bytes. */
  readonly size: number
}

/**
 * The ahead-of-time builds a plugin accepts, which its scripts carry: made from exactly its own
 * JavaScript, by one Bun.
 */
export interface Builds {
  /** Names the JavaScript and the Bun they were made from (see `buildId`); empty when none fits. */
  readonly id: string
  /** The `Bun.revision` that made them, the only one that runs them. */
  readonly bun: string
  /** The builds by {@link SYSTEM}. */
  readonly systems: Readonly<Record<string, Build>>
}

/** What a plugin carries whose JavaScript has no published build. */
export const NO_BUILDS: Builds = { id: "", bun: "", systems: {} }

/** The system this process runs on, as the builds name it, such as `linux-x64`. */
export const SYSTEM = `${process.platform}-${process.arch}`

/** The environment variable that keeps the plugin on its JavaScript when it is `off`. */
export const AOT_VARIABLE = "HOLYAGENT_AOT"

/** The entry that only answers with its own name, to try a build before it is used. */
export const PROBE = "probe"

/** The scripts that start through the launcher; the JavaScript of each is `<name>.bundle.js`. */
export const LAUNCHED = ["hook", "holyagent", "holyagent-cli", "root-rules", "workflow-hook"]

/** The build this Bun on this system can run, or undefined. */
export const buildFor = ({ bun, systems }: Builds): Build | undefined =>
  Bun.revision === bun ? systems[SYSTEM] : undefined

/** Where the program of `builds` is kept below `folder`. */
export const programFile = (folder: string, { id }: Builds): string => join(folder, `${id}.aot`)

/**
 * Whether `name` is one this code gives a file of the store: a program, its approval, or the
 * temporary file of a write that was cut off.
 */
export const isStored = (name: string): boolean =>
  /^\d+\.\d+\.\d+-[0-9a-f]{12}\.aot(?:\.[0-9a-f]{64}\.[0-9a-z]+\.ok|(?:\.[0-9a-f]{64}\.[0-9a-z]+\.ok)?\.\d+\.[0-9a-f]{8})?$/.test(
    name,
  )

/**
 * The empty file that says this very Bun has run this very program, or undefined when the program
 * is not there whole. Its name holds the checksum and covers the size and the time of both files,
 * so a program that was cut short or written over, or another Bun of the same version (a musl or
 * baseline build, whose programs differ), has none. Only looks at the files, because it runs at
 * every start; damage that keeps the size and the time is for `makeReady` to find.
 */
export const approval = (program: string, { sha256, size }: Build): string | undefined => {
  const file = Bun.file(program)
  if (file.size !== size) return undefined
  const bun = Bun.file(process.execPath)
  const seen = [process.execPath, bun.size, bun.lastModified, size, file.lastModified]
  return `${program}.${sha256}.${Bun.hash(seen.join("\n")).toString(36)}.ok`
}
