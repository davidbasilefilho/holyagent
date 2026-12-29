import type { Mark } from "../frame/protocol.ts"
import type { NoteRow } from "../shared/evaluation.ts"

/** A saved note with the number its pin shows. */
export interface NumberedNote {
  readonly number: number
  readonly row: NoteRow
}

/** What a note is on, as one word: notes with the same one would put their pins on each other. */
const spotOf = ({ selector, region }: NoteRow): string =>
  selector ??
  (region === undefined ? "" : [region.x, region.y, region.width, region.height].join(" "))

/** The notes on the same component, area or page as this one, itself included. */
export const sameSpot = (
  note: NoteRow,
  notes: ReadonlyArray<NumberedNote>,
): ReadonlyArray<NumberedNote> => notes.filter(({ row }) => spotOf(row) === spotOf(note))

/** One pin for each thing the notes are on, with how many notes it stands for. */
export const marksOf = (notes: ReadonlyArray<NumberedNote>): ReadonlyArray<Mark> =>
  [...Map.groupBy(notes, ({ row }) => spotOf(row)).values()].flatMap(([first, ...more]) =>
    first === undefined
      ? []
      : [
          {
            id: first.row.id,
            label: String(first.number),
            count: more.length + 1,
            ...(first.row.selector === undefined ? {} : { selector: first.row.selector }),
            ...(first.row.region === undefined ? {} : { region: first.row.region }),
          },
        ],
  )
