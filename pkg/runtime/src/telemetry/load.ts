import { existsSync } from "node:fs"
import { join } from "node:path"

import { isMachineName } from "@holyagent/core/config/machine-name.ts"
import { readText } from "@holyagent/core/platform/index.ts"
import { Effect } from "effect"

import { EVENTS_FOLDER } from "./folder.ts"
import { MAX_META_BYTES, sizeOf } from "./limits.ts"
import { LEGACY_MACHINE, MACHINE_META_FILE } from "./machine.ts"
import { decodeRecords, type MachineInfo, type ReportRecord } from "./report.ts"
import { TelemetryFailed } from "./repository.ts"
import { decodeMachineMeta, runLines, scanRunFiles } from "./runs.ts"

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

const unreadable = (cause: unknown) => new TelemetryFailed({ step: "read", detail: String(cause) })

const text = (file: string) => Effect.tryPromise({ try: () => readText(file), catch: unreadable })

/** A machine and the name in its `meta.json`, in its own folder or where older versions wrote it. */
const machineInfo = (folder: string, id: string): Effect.Effect<MachineInfo> => {
  const own = join(folder, id, MACHINE_META_FILE)
  const file = existsSync(own) ? own : join(folder, EVENTS_FOLDER, id, MACHINE_META_FILE)
  if (sizeOf(file) > MAX_META_BYTES) return Effect.succeed({ id, name: id })
  return text(file).pipe(
    Effect.map((body): MachineInfo => {
      const meta = decodeMachineMeta(body)
      const name = meta._tag === "Some" ? meta.value.name : id
      return { id, name: isMachineName(name) ? name : id }
    }),
    Effect.orElseSucceed((): MachineInfo => ({ id, name: id })),
  )
}

/**
 * Reads every run record of a telemetry folder (see `telemetryFolder`): the run files in `<machine
 * id>/`, one folder for each machine, and what older versions wrote below `events`, a record that
 * both hold counted once (see `scanRunFiles`). A flat `events/<UTC day>.jsonl` belongs to the
 * `legacy` machine. Only regular files and folders are followed, so a link a remote put there is
 * never read. A folder with no run files has no records; a line that cannot be read is counted in
 * `skipped`, and a file over `MAX_FILE_BYTES` or beyond the limits on the number of files and
 * machines is left out with a warning, so a remote cannot make a report load without bound. A
 * machine is shown by the name in its `meta.json` when that is a plain name, else by its id; `self`
 * (this machine's id and its current `telemetry.machineName`) wins for this machine, because the
 * setting may have changed since the last sync. Only local files are read. Fails with
 * {@link TelemetryFailed} when a file cannot be read.
 */
export const loadRecords = (
  folder: string,
  self?: MachineInfo,
): Effect.Effect<LoadedRecords, TelemetryFailed> =>
  Effect.gen(function* () {
    const { files, warnings } = yield* Effect.try({
      try: () => scanRunFiles(folder, self?.id),
      catch: unreadable,
    })
    const decoded = yield* Effect.forEach(files, (file) =>
      Effect.try({ try: () => runLines(file), catch: unreadable }).pipe(
        Effect.map((lines) => {
          const { records, skipped } = decodeRecords(lines)
          return {
            records: records.map((record) => ({ ...record, machine: file.machine })),
            skipped,
          }
        }),
      ),
    )
    const present = [...new Set(decoded.flatMap(({ records }) => records.map((r) => r.machine)))]
    const machines = yield* Effect.forEach(present.toSorted(), (id) =>
      id === LEGACY_MACHINE
        ? Effect.succeed<MachineInfo>({ id, name: LEGACY_MACHINE })
        : self !== undefined && id === self.id
          ? Effect.succeed(self)
          : machineInfo(folder, id),
    )
    return {
      records: decoded.flatMap(({ records }) => records),
      skipped: decoded.reduce((total, { skipped }) => total + skipped, 0),
      warnings,
      machines,
    }
  })
