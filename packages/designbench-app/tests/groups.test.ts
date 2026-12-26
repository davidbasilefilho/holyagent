import { describe, expect, test } from "bun:test"

import {
  GROUPS as EXPORT_GROUPS,
  VERSUS as EXPORT_VERSUS,
} from "../../../scripts/benchmark/scores.ts"
import { GROUPS, GROUP_IDS, VERSUS, ALL_GROUPS, groupOf } from "../src/shared/groups.ts"
import { CRITERION_IDS } from "../src/shared/rubric.ts"

describe("the groups a person scores", () => {
  test("are the groups of the export's schema, so what the site stores is what the file carries", () => {
    expect(GROUPS.map(({ id, label, criteria }) => ({ id, label, criteria }))).toEqual(
      EXPORT_GROUPS.map(({ id, label, criteria }) => ({ id, label, criteria })),
    )
    expect(VERSUS).toEqual(EXPORT_VERSUS)
  })

  test("do not share an id with a criterion, so a stored score names one or the other", () => {
    for (const id of GROUP_IDS)
      expect((CRITERION_IDS as ReadonlyArray<string>).includes(id)).toBe(false)
  })

  test("place a note under the group of a criterion or of a group id", () => {
    expect(groupOf("motion")).toBe("feel")
    expect(groupOf("feel")).toBe("feel")
    expect(groupOf("layout")).toBe("arrangement")
    expect(groupOf("taste")).toBeUndefined()
    expect(groupOf(ALL_GROUPS)).toBeUndefined()
  })
})
