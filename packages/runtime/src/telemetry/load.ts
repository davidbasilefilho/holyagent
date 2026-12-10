import { existsSync } from "node:fs"
import { readdir } from "node:fs/promises"
import { join } from "node:path"

import { isMachineName } from "@holyagent/core/config/machine-name.ts"
import { Effect, Schema } from "effect"

import { looksLikeCredential } from "./credential.ts"
import { isMachineId, LEGACY_MACHINE, MACHINE_META_FILE } from "./machine.ts"
import { EVENTS_FOLDER } from "./record.ts"
import { decodeRecords, type MachineInfo, type ReportRecord } from "./report.ts"
import { TelemetryFailed } from "./repository.ts"

/** The records of every machine, each marked with the machine, and the names of the machines. */
export interface LoadedRecords {
  readonly records: ReadonlyArray<ReportRecord>
  /** The lines that could not be read. */
  readonly skipped: number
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

const text = (file: string) =>
  Effect.tryPromise({ try: () => Bun.file(file).text(), catch: unreadable })

/**
 * Reads every run record below the `events` folder of a telemetry folder (see `telemetryFolder`):
 * the run files in `events/<machine id>/`, one folder for each machine, and the flat `events/<UTC
 * day>.jsonl` files an older version wrote, which belong to the `legacy` machine. Only regular
 * files and folders are followed, so a link a remote put there is never read. A folder with no
 * events has no records; a line that cannot be read is counted in `skipped`. A machine is shown by
 * the name in its `meta.json` when that is a plain name, else by its id; `self` (this machine's id
 * and its current `telemetry.machineName`) wins for this machine, because the setting may have
 * changed since the last sync. Only local files are read. Fails with {@link TelemetryFailed} when a
 * file cannot be read.
 */
export const loadRecords = (
  folder: string,
  self?: MachineInfo,
): Effect.Effect<LoadedRecords, TelemetryFailed> =>
  Effect.gen(function* () {
    const events = join(folder, EVENTS_FOLDER)
    if (!existsSync(events)) return { records: [], skipped: 0, machines: [] }
    const top = yield* entries(events)
    const days = top.filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
    const folders = top.filter((entry) => entry.isDirectory() && isMachineId(entry.name))
    const owned = yield* Effect.forEach(folders, ({ name }) =>
      entries(join(events, name)).pipe(
        Effect.map((files) =>
          files
            .filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
            .map((entry) => ({ machine: name, file: join(events, name, entry.name) })),
        ),
      ),
    )
    const sources = [
      ...days.map(({ name }) => ({ machine: LEGACY_MACHINE, file: join(events, name) })),
      ...owned.flat(),
    ].toSorted((a, b) => a.file.localeCompare(b.file))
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
          : text(join(events, id, MACHINE_META_FILE)).pipe(
              Effect.map((body): MachineInfo => {
                const meta = decodeMeta(body)
                const name = meta._tag === "Some" ? meta.value.name : id
                return { id, name: isMachineName(name) && !looksLikeCredential(name) ? name : id }
              }),
              Effect.orElseSucceed((): MachineInfo => ({ id, name: id })),
            ),
    )
    return {
      records: decoded.flatMap(({ records }) => records),
      skipped: decoded.reduce((total, { skipped }) => total + skipped, 0),
      machines,
    }
  })
