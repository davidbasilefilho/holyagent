/**
 * Where a task would land while it is being moved: by pointer (start is null while the pointer is
 * off the rim) or by keyboard (always a start).
 */
export interface Preview {
  readonly id: string
  readonly start: number | null
  readonly mode: "pointer" | "keys"
}

/** A row lifted by the pointer, offset from its place in the list. */
export interface Lift {
  readonly id: string
  readonly dx: number
  readonly dy: number
}

/** Everything a part of the dial can do to today's tasks; each action also speaks its result. */
export interface DialActions {
  readonly select: (id: string | null) => void
  readonly place: (id: string, start: number) => void
  readonly placeNext: (id: string) => void
  readonly unschedule: (id: string) => void
  readonly toggleDone: (id: string) => void
  readonly startFocus: (id: string) => void
  readonly pauseFocus: () => void
  readonly resumeFocus: () => void
  readonly stopFocus: () => void
  readonly openEditor: (id: string | null) => void
  readonly askRemove: (id: string) => void
  /** Pointer moving: the time under the pointer, or null off the rim. */
  readonly previewPointer: (id: string, start: number | null) => void
  readonly cancelPointer: () => void
  readonly lift: (lift: Lift | null) => void
  /** Keyboard moving. */
  readonly pickUp: (id: string) => void
  readonly moveCarry: (delta: number) => void
  readonly dropCarry: () => void
  readonly cancelCarry: () => void
}
