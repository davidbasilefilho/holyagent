import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { Schema } from "effect"

import { EVENTS_FOLDER } from "./folder.ts"
import {
  MAX_FILE_BYTES,
  MAX_MACHINES,
  MAX_RUN_FILES,
  sizeOf,
  tooLarge,
  tooMany,
  withinTotal,
} from "./limits.ts"
import { isMachineId, LEGACY_MACHINE } from "./machine.ts"
import { classifyPath } from "./v2/layout.ts"

/**
 * The run files of one machine and day. There are two when a version that still writes below
 * `events` recorded or merged beside one that writes the machine's own folder.
 */
export interface RunFile {
  readonly machine: string
  readonly name: string
  readonly paths: ReadonlyArray<string>
}

/** The run files of a telemetry folder and what was left out of the list. */
export interface RunFiles {
  readonly files: ReadonlyArray<RunFile>
  /** What was skipped for the limits of `limits.ts`. */
  readonly warnings: ReadonlyArray<string>
}

/** The machine folders directly in `folder`, by name. */
export const machineFolders = (folder: string): ReadonlyArray<string> =>
  existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && isMachineId(entry.name))
        .map((entry) => entry.name)
        .toSorted()
    : []

const filesIn = (folder: string): ReadonlyArray<string> =>
  existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
        .map((entry) => entry.name)
    : []

/**
 * The run files of a telemetry folder, oldest day first within each machine: those in each
 * machine's folder, and what older versions wrote below `events`, a folder for each machine and the
 * flat day files of the {@link LEGACY_MACHINE}. Only regular files and folders are listed, so a
 * link in the folder is never followed. A folder beyond the limits and a file over
 * {@link MAX_FILE_BYTES} are left out with a warning, so a remote cannot make a reader load without
 * bound. The files of `own`, this machine, come first and folders with no run file do not count, so
 * nothing a remote adds pushes this machine's records out.
 */
export const scanRunFiles = (folder: string, own?: string): RunFiles => {
  const events = join(folder, EVENTS_FOLDER)
  const byMachine = [...new Set([...machineFolders(folder), ...machineFolders(events)])]
    .toSorted((a, b) => Number(b === own) - Number(a === own) || (a < b ? -1 : 1))
    .map((machine) => {
      const days = new Map<string, Array<string>>()
      const add = (name: string, path: string) => days.set(name, [...(days.get(name) ?? []), path])
      for (const name of filesIn(join(folder, machine)))
        if (classifyPath(`${machine}/${name}`)?.kind === "day")
          add(name, join(folder, machine, name))
      for (const name of filesIn(join(events, machine))) add(name, join(events, machine, name))
      return [...days]
        .map(([name, paths]) => ({ machine, name, paths }))
        .toSorted((a, b) => (a.name < b.name ? -1 : 1))
    })
    .filter((files) => files.length > 0)
  const listed = [
    ...byMachine.slice(0, MAX_MACHINES).flat(),
    ...filesIn(events).map((name) => ({
      machine: LEGACY_MACHINE,
      name,
      paths: [join(events, name)],
    })),
  ]
  const kept = listed.slice(0, MAX_RUN_FILES)
  const left = listed.length - kept.length + Math.max(0, byMachine.length - MAX_MACHINES)
  const largest = (file: RunFile) => Math.max(...file.paths.map(sizeOf))
  const large = kept.filter((file) => largest(file) > MAX_FILE_BYTES)
  const small = withinTotal(
    kept.filter((file) => !large.includes(file)),
    (file) => file.paths.reduce((total, path) => total + sizeOf(path), 0),
  )
  return {
    files: small.kept,
    warnings: [
      ...small.warnings,
      ...(left > 0 ? [tooMany(left)] : []),
      ...large.map((file) => tooLarge(`${file.machine}/${file.name}`, largest(file))),
    ],
  }
}

// Older versions wrote any name below `events`. One Windows reserves for a device (`con`, `nul`,
// `com1`, with any extension) is refused: writing it there would reach the device, not a file.
const OLD_RUN_PATH =
  /^events\/(?:[0-9a-f]{12}\/)?(?!(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$))[^/\0]+\.jsonl$/i

/** A machine's `meta.json`, in its own folder or below `events`; the group is the machine. */
export const META_PATH = /^(?:events\/)?([0-9a-f]{12})\/meta\.json$/

/** Whether a path of the repository is a run file, in a machine's folder or below `events`. */
export const isRunFile = (path: string): boolean =>
  OLD_RUN_PATH.test(path) || classifyPath(path)?.kind === "day"

/** Whether a path of the repository is a file the sync knows: no other one is written or sent. */
export const isKnownFile = (path: string): boolean =>
  isRunFile(path) || META_PATH.test(path) || classifyPath(path) !== undefined

/** The lines of `added` that `text` does not hold yet, blank ones left out. */
export const newLines = (text: string, added: string): ReadonlyArray<string> => {
  const known = new Set(text.split("\n"))
  return added.split("\n").filter((line) => line.trim() !== "" && !known.has(line))
}

/** The lines of a day, a record that both of its files hold counted once. */
export const runLines = (file: RunFile): ReadonlyArray<string> =>
  file.paths
    .map((path) => readFileSync(path, "utf8"))
    .reduce<ReadonlyArray<string>>(
      (lines, text) =>
        lines.length === 0 ? text.split("\n") : [...lines, ...newLines(lines.join("\n"), text)],
      [],
    )

/**
 * Reads the name in a machine's `meta.json`. A version of HolyAgent that may be newer than this one
 * writes it, on a machine this one does not control, so extra fields are accepted, and whoever
 * shows the name checks it.
 */
export const decodeMachineMeta = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ name: Schema.String })),
)
