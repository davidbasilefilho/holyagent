import { expect, test } from "bun:test"

import { createMemoryHistory, createRouter } from "@tanstack/react-router"

import { PLACES } from "../src/lib/places.ts"
import { routeTree } from "../src/routeTree.gen.ts"

const router = createRouter({ routeTree, history: createMemoryHistory() })

test("Evaluate in the header opens the choice of a round, not a round", () => {
  const evaluate = PLACES.find((place) => place.label === "Evaluate")
  expect(evaluate?.to).toBe("/evaluate")
  const page = router.matchRoutes("/evaluate", {}).at(-1)
  expect(page?.routeId).toBe("/evaluate/")
  expect(page?.params).toEqual({})
})
