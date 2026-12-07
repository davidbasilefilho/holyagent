import { existsSync } from "node:fs"
import { readdir } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { EVENTS_FOLDER } from "./record.ts"
import { type DecodedRecords, decodeRecords } from "./report.ts"
import { TelemetryFailed } from "./repository.ts"

/**
 * Reads every run record below the `events` folder of a telemetry folder (see `telemetryFolder`). A
 * folder with no events has no records; a line that cannot be read is counted in `skipped`. Only
 * local files are read. Fails with {@link TelemetryFailed} when a file cannot be read.
 */
export const loadRecords = (folder: string): Effect.Effect<DecodedRecords, TelemetryFailed> =>
  Effect.gen(function* () {
    const events = join(folder, EVENTS_FOLDER)
    if (!existsSync(events)) return { records: [], skipped: 0 }
    const names = yield* Effect.tryPromise({
      try: () => readdir(events),
      catch: (cause) => new TelemetryFailed({ step: "read", detail: String(cause) }),
    })
    const texts = yield* Effect.forEach(
      names.filter((name) => name.endsWith(".jsonl")).toSorted(),
      (name) =>
        Effect.tryPromise({
          try: () => Bun.file(join(events, name)).text(),
          catch: (cause) => new TelemetryFailed({ step: "read", detail: String(cause) }),
        }),
    )
    return decodeRecords(texts.flatMap((text) => text.split("\n")))
  })
