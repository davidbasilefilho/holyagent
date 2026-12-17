import { existsSync } from "node:fs"
import { readdir } from "node:fs/promises"
import { basename, join } from "node:path"

import { isMachineName } from "@holyagent/core/config/machine-name.ts"
import { Effect, Schema } from "effect"

import { readText } from "../../../core/src/platform/index.ts"
import {
  MAX_FILE_BYTES,
  MAX_MACHINES,
  MAX_META_BYTES,
  MAX_RUN_FILES,
  sizeOf,
  tooLarge,
  tooMany,
  withinTotal,
} from "./limits.ts"
import { isMachineId, LEGACY_MACHINE, MACHINE_META_FILE } from "./machine.ts"
import { EVENTS_FOLDER } from "./record.ts"
import { decodeRecords, type MachineInfo, type ReportRecord } from "./report.ts"
import { TelemetryFailed } from "./repository.ts"

/** The records of every machine, each marked with the machine, and the names of the machines. */
export interface LoadedRecords {
  readonly records: ReadonlyArray<ReportRecord>
  /** The lines that could not be read. */
  readonly skipped: number
  /** Files and folders left out for the size limits (see `limits.ts`); empty in the usual case. */
  readonly warnings: ReadonlyArray<string>
  /** The machines that have records, by id, each with the name it is shown by. */
  readonly machines: ReadonlyArray<MachineInfo>
}

// A machine's meta file is written by a version of HolyAgent that may be newer than this one, and
// by a machine this one does not control; extra fields are accepted and the name is checked below.
const decodeMeta = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ name: Schema.String })),
)

const unreadable = (cause: unknown) => new TelemetryFailed({ step: "read", detail: String(cause) })

const entries = (folder: string) =>
  Effect.tryPromise({
    try: () => readdir(folder, { withFileTypes: true }),
    catch: unreadable,
  })

const text = (file: string) => Effect.tryPromise({ try: () => readText(file), catch: unreadable })

/**
 * Reads every run record below the `events` folder of a telemetry folder (see `telemetryFolder`):
 * the run files in `events/<machine id>/`, one folder for each machine, and the flat `events/<UTC
 * day>.jsonl` files an older version wrote, which belong to the `legacy` machine. Only regular
 * files and folders are followed, so a link a remote put there is never read. A folder with no
 * events has no records; a line that cannot be read is counted in `skipped`, and a file over
 * {@link MAX_FILE_BYTES} or beyond the limits on the number of files and machines is left out with
 * a warning, so a remote cannot make a report load without bound. A machine is shown by the name in
 * its `meta.json` when that is a plain name, else by its id; `self` (this machine's id and its
 * current `telemetry.machineName`) wins for this machine, because the setting may have changed
 * since the last sync. Only local files are read. Fails with {@link TelemetryFailed} when a file
 * cannot be read.
 */
export const loadRecords = (
  folder: string,
  self?: MachineInfo,
): Effect.Effect<LoadedRecords, TelemetryFailed> =>
  Effect.gen(function* () {
    const events = join(folder, EVENTS_FOLDER)
    if (!existsSync(events)) return { records: [], skipped: 0, warnings: [], machines: [] }
    const top = yield* entries(events)
    const days = top.filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
    const machineFolders = top
      .filter((entry) => entry.isDirectory() && isMachineId(entry.name))
      .toSorted((a, b) => a.name.localeCompare(b.name))
    const folders = machineFolders.slice(0, MAX_MACHINES)
    const owned = yield* Effect.forEach(folders, ({ name }) =>
      entries(join(events, name)).pipe(
        Effect.map((files) =>
          files
            .filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
            .map((entry) => ({ machine: name, file: join(events, name, entry.name) })),
        ),
      ),
    )
    const listed = [
      ...days.map(({ name }) => ({ machine: LEGACY_MACHINE, file: join(events, name) })),
      ...owned.flat(),
    ].toSorted((a, b) => a.file.localeCompare(b.file))
    const kept = listed.slice(0, MAX_RUN_FILES)
    const left = listed.length - kept.length + (machineFolders.length - folders.length)
    const large = kept.filter(({ file }) => sizeOf(file) > MAX_FILE_BYTES)
    const total = withinTotal(
      kept.filter((source) => !large.includes(source)),
      ({ file }) => sizeOf(file),
    )
    const sources = total.kept
    const warnings = [
      ...total.warnings,
      ...(left > 0 ? [tooMany(left)] : []),
      ...large.map(({ machine, file }) => tooLarge(`${machine}/${basename(file)}`, sizeOf(file))),
    ]
    const decoded = yield* Effect.forEach(sources, ({ machine, file }) =>
      text(file).pipe(
        Effect.map((body) => {
          const { records, skipped } = decodeRecords(body.split("\n"))
          return { records: records.map((record) => ({ ...record, machine })), skipped }
        }),
      ),
    )
    const present = [...new Set(decoded.flatMap(({ records }) => records.map((r) => r.machine)))]
    const machines = yield* Effect.forEach(present.toSorted(), (id) =>
      id === LEGACY_MACHINE
        ? Effect.succeed<MachineInfo>({ id, name: LEGACY_MACHINE })
        : self !== undefined && id === self.id
          ? Effect.succeed(self)
          : sizeOf(join(events, id, MACHINE_META_FILE)) > MAX_META_BYTES
            ? Effect.succeed<MachineInfo>({ id, name: id })
            : text(join(events, id, MACHINE_META_FILE)).pipe(
                Effect.map((body): MachineInfo => {
                  const meta = decodeMeta(body)
                  const name = meta._tag === "Some" ? meta.value.name : id
                  return { id, name: isMachineName(name) ? name : id }
                }),
                Effect.orElseSucceed((): MachineInfo => ({ id, name: id })),
              ),
    )
    return {
      records: decoded.flatMap(({ records }) => records),
      skipped: decoded.reduce((total, { skipped }) => total + skipped, 0),
      warnings,
      machines,
    }
  })
