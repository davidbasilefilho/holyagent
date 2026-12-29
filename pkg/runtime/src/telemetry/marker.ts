import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { Data, Effect } from "effect"

/** The file inside the telemetry folder whose presence turns recording off. */
export const OFF_FILE = "off"

/** The marker could not be written or removed. */
export class MarkerFailed extends Data.TaggedError("MarkerFailed")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Telemetry marker failed: ${this.detail}`
  }
}

/**
 * True while the folder holds the {@link OFF_FILE} marker. `telemetry off` used to write it and now
 * writes the `telemetry.enable` setting; the marker an older install made stays honoured, and
 * `telemetry off` falls back to it when the config cannot be written.
 */
export const markerSet = (folder: string): boolean => existsSync(join(folder, OFF_FILE))

/** Writes the marker, which stops recording until {@link clearMarker} removes it. */
export const writeMarker = (folder: string) =>
  Effect.try({
    try: () => {
      mkdirSync(folder, { recursive: true })
      writeFileSync(join(folder, OFF_FILE), "")
    },
    catch: (cause) => new MarkerFailed({ detail: String(cause) }),
  })

/** Removes the marker, so that `telemetry.enable` alone decides again. */
export const clearMarker = (folder: string) =>
  Effect.try({
    try: () => rmSync(join(folder, OFF_FILE), { force: true }),
    catch: (cause) => new MarkerFailed({ detail: String(cause) }),
  })
