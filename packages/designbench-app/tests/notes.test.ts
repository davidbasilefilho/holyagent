import { describe, expect, test } from "bun:test"

import { marksOf, sameSpot } from "../src/lib/marks.ts"
import type { NoteRow } from "../src/shared/evaluation.ts"
import { joinedTo, refsOf, toggleRef } from "../src/shared/refs.ts"

const note = (id: string, words = "", on: Partial<NoteRow> = {}): NoteRow => ({
  id,
  noteId: id,
  evaluator: "1",
  round: "r",
  condition: "holyagent",
  runId: "r1",
  vision: 1,
  criterion: "all",
  element: "Section",
  note: words,
  createdAt: 0,
  updatedAt: 0,
  ...on,
})

describe("the refs of a note", () => {
  test("are its #words, each once and in lower case", () => {
    expect(refsOf("Too low #timer, like #Timer and #bottom-bar")).toEqual(["timer", "bottom-bar"])
  })

  test("are not colors, numbers, links or headings", () => {
    expect(refsOf("#fff on #1a2b3c, note #2, site.com/#top, C#sharp and # title")).toEqual([])
  })

  test("are put at the end and taken out wherever they are", () => {
    expect(toggleRef("Too low", "timer")).toBe("Too low #timer")
    expect(toggleRef("", "timer")).toBe("#timer")
    expect(toggleRef("The #timer is\ntoo low #Timer #timers", "timer")).toBe(
      "The is\ntoo low #timers",
    )
  })

  test("join the notes that share one", () => {
    const notes = [
      note("a", "low #timer"),
      note("b", "small #Timer"),
      note("c", "#timers"),
      note("d"),
    ]
    expect(joinedTo(notes[0]!, notes).map(({ id }) => id)).toEqual(["b"])
    expect(joinedTo(notes[3]!, notes)).toEqual([])
  })
})

describe("the pins of saved notes", () => {
  const region = { x: 1, y: 2, width: 3, height: 4 }
  const notes = [
    note("a", "", { selector: "#card", region }),
    note("b", "", { region }),
    note("c", "", { selector: "#card" }),
    note("d"),
    note("e", "", { region: { ...region } }),
    note("f"),
  ].map((row, position) => ({ number: position + 1, row }))

  test("are one for each component, area and the page, with how many notes it holds", () => {
    expect(marksOf(notes)).toEqual([
      { id: "a", label: "1", count: 2, selector: "#card", region },
      { id: "b", label: "2", count: 2, region },
      { id: "d", label: "4", count: 2 },
    ])
  })

  test("open every note of the same thing", () => {
    expect(sameSpot(notes[2]!.row, notes).map(({ number }) => number)).toEqual([1, 3])
  })
})
