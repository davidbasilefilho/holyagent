import { expect, test } from "bun:test"

// The Blood version is held to the same cases in pkg/state/state_tests.blood.
import table from "../../state/tests/facts.json"
import { type Known, LISTS, neutral, personOf } from "../src/domain/personal-fact.ts"

test("a fact about a person is told from what only looks like one", () => {
  const seen = table.people.flatMap(({ known, cases }) => {
    const person = personOf(known satisfies Known)
    return cases.map(([text = ""]) => {
      const said = neutral(person, text)
      return [text, said.facts.join(" "), said.text]
    })
  })
  const wanted = table.people.flatMap(({ cases }) =>
    cases.map(([text = "", facts = "", without = ""]) => [
      text,
      facts,
      facts === "" ? text : without,
    ]),
  )
  expect(seen).toEqual(wanted)
  expect(table.lists).toEqual(LISTS)
})
