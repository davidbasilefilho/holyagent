/**
 * A ref is a `#word` in a note. Notes that share one are joined, so what is seen in two places can
 * be read together. It lives in the note's own words, so the export and whoever reads it keep it.
 */
const REF = /(?<![\p{L}\p{N}_/&#])#(\p{L}[\p{L}\p{N}_-]*|\d[\p{L}\p{N}_-]*\p{L}[\p{L}\p{N}_-]*)/gu

/** A color such as `#fff` or `#1a2b3c`, which a note on a design names too. */
const isColor = (word: string): boolean =>
  /^(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(word) &&
  (/\d/.test(word) || /^(.)\1+$/.test(word))

/**
 * The refs in a note, in lower case and each once, in the order they are written.
 *
 * @example
 *   refsOf("Too low #timer, and #fff on white #Timer") // ["timer"]
 */
export const refsOf = (note: string): ReadonlyArray<string> => [
  ...new Set(
    [...note.matchAll(REF)].flatMap(([, word]) =>
      word === undefined || isColor(word) ? [] : [word.toLowerCase()],
    ),
  ),
]

/** The note with a ref added at its end, or with every copy of it taken out when it has it. */
export const toggleRef = (note: string, ref: string): string => {
  if (!refsOf(note).includes(ref)) return `${note.trimEnd()}${note.trim() === "" ? "" : " "}#${ref}`
  return note
    .replaceAll(REF, (match, word: string) => (word.toLowerCase() === ref ? "" : match))
    .replaceAll(/[ \t]{2,}/g, " ")
    .replaceAll(/[ \t]+$/gm, "")
}

/** The other notes that share a ref with this one. */
export const joinedTo = <Note extends { readonly id: string; readonly note: string }>(
  note: Note,
  notes: ReadonlyArray<Note>,
): ReadonlyArray<Note> => {
  const refs = new Set(refsOf(note.note))
  return notes.filter(
    (other) => other.id !== note.id && refsOf(other.note).some((ref) => refs.has(ref)),
  )
}
