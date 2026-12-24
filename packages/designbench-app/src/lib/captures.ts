import type { CaptureFile, RunFile, RunRow } from "../shared/data.ts"

/** The picture of a vision at a width (web) or terminal width in cells, if the run has one. */
export const pictureOf = (
  run: RunRow | undefined,
  vision: number,
  width: number,
): CaptureFile | undefined =>
  run?.captures.find((capture) => capture.vision === vision && capture.width === width)

/** The replayable frame of a terminal vision at a size, if the run has one. */
export const frameOf = (
  run: RunRow | undefined,
  vision: number,
  width: number,
): RunFile | undefined =>
  run?.files.find((file) => file.kind === "frame" && file.vision === vision && file.width === width)
