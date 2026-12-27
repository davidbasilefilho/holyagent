import { describe, expect, test } from "bun:test"

import {
  GROUPS as EXPORT_GROUPS,
  VERSUS as EXPORT_VERSUS,
} from "../../../scripts/benchmark/scores.ts"
import { GROUPS, VERSUS } from "../src/shared/groups.ts"

describe("the groups a person scores", () => {
  test("are the groups of the export's schema, so what the site stores is what the file carries", () => {
    expect(GROUPS.map(({ id, label, criteria }) => ({ id, label, criteria }))).toEqual(
      EXPORT_GROUPS.map(({ id, label, criteria }) => ({ id, label, criteria })),
    )
    expect(VERSUS).toEqual(EXPORT_VERSUS)
  })
})
