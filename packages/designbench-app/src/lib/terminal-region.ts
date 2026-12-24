import type { Region } from "../shared/evaluation.ts"

/** A cell of a terminal frame, counted from the top left at 0. */
export interface Cell {
  readonly col: number
  readonly row: number
}

/** The size of a cell in the terminal pictures: 16 px Geist Mono is 9.6 px wide, on 20 px rows. */
export const CELL_PX = { width: 9.6, height: 20 } as const

const round2 = (value: number) => Math.round(value * 100) / 100

/** `rows 2 to 4`, or `row 2` when it is one. */
const span = (unit: string, from: number, to: number) =>
  from === to ? `${unit} ${from}` : `${unit}s ${from} to ${to}`

/**
 * The area of a terminal frame between two cells, whichever corner the drag began at: its box in
 * pixels of a full-size cell (the size of the pictures, so a region means the same on the site and
 * in the exported file) and the name a note on it carries.
 */
export const regionOfCells = (
  from: Cell,
  to: Cell,
): { readonly region: Region; readonly element: string } => {
  const [left, right] = [Math.min(from.col, to.col), Math.max(from.col, to.col)]
  const [top, bottom] = [Math.min(from.row, to.row), Math.max(from.row, to.row)]
  return {
    region: {
      x: round2(left * CELL_PX.width),
      y: round2(top * CELL_PX.height),
      width: round2((right - left + 1) * CELL_PX.width),
      height: round2((bottom - top + 1) * CELL_PX.height),
    },
    element: `Area, ${span("row", top + 1, bottom + 1)}, ${span("column", left + 1, right + 1)}`,
  }
}
