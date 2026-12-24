import { describe, expect, test } from "bun:test"

import {
  GROUPS as EXPORT_GROUPS,
  VERSUS as EXPORT_VERSUS,
} from "../../../scripts/benchmark/scores.ts"
import {
  GROUPS,
  GROUP_IDS,
  HUMAN_GROUPS,
  HUMAN_GROUP_IDS,
  VERSUS,
  ALL_GROUPS,
  groupOf,
} from "../src/shared/groups.ts"
import { CRITERION_IDS } from "../src/shared/rubric.ts"

describe("the groups a person scores", () => {
  test("are the groups of the export's schema, so what the site stores is what the file carries", () => {
    expect(GROUPS.map(({ id, label, criteria }) => ({ id, label, criteria }))).toEqual(
      EXPORT_GROUPS.map(({ id, label, criteria }) => ({ id, label, criteria })),
    )
    expect(VERSUS).toEqual(EXPORT_VERSUS)
  })

  test("are five and span every criterion of the judge's rubric once", () => {
    expect(GROUP_IDS).toHaveLength(5)
    expect(GROUPS.flatMap((group) => group.criteria).toSorted()).toEqual(
      [...CRITERION_IDS].toSorted(),
    )
  })

  test("a person scores four of them, without the Brief that needs the brief they are not shown", () => {
    expect(HUMAN_GROUPS.map((group) => group.label)).toEqual(["Look", "Layout", "Adapts", "Feel"])
    expect(HUMAN_GROUP_IDS).toEqual(["look", "arrangement", "adapts", "feel"])
    // The judge keeps all five, in the order of the export's schema.
    expect(GROUP_IDS).toEqual(EXPORT_GROUPS.map((group) => group.id))
    expect(GROUP_IDS).toContain("brief")
  })

  test("say only what counts in each, with no example of a 5, 2½ or 0 star one", () => {
    for (const group of GROUPS) {
      expect(group.counts.length, group.id).toBeGreaterThan(0)
      expect(group.counts, group.id).not.toMatch(/stars?\b|\b2\.5\b|2½|\b0\b|\bno system\b/i)
    }
  })

  test("show a few words in the panel, and keep the full sentence for its detail", () => {
    for (const group of GROUPS) {
      expect(group.gist.length, group.id).toBeGreaterThan(0)
      expect(group.gist.length, group.id).toBeLessThanOrEqual(45)
      expect(group.gist.length, group.id).toBeLessThan(group.counts.length)
    }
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
