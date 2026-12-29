import { describe, expect, test } from "bun:test"

import { comparisonOf, previousOf } from "../src/lib/rounds.ts"
import type { RoundRow } from "../src/shared/data.ts"

const round = (id: string, type: RoundRow["type"], startedAt: string): RoundRow => ({
  id,
  type,
  invalid: null,
  verdict: "tie",
  verdictSource: "judge",
  margin: 25,
  judge: null,
  scores: { baseline: null, holyagent: null },
  gates: { baseline: null, holyagent: null },
  holyagent: null,
  judgeKit: null,
  origins: [],
  startedAt,
  contentHash: id,
})

describe("the rounds a comparison sets side by side", () => {
  const rounds = [
    round("2026-12-web-1", "web", "2026-12-15T00:00:00Z"),
    round("2026-12-tui-1", "tui", "2026-12-16T00:00:00Z"),
    round("2026-12-web-2", "web", "2026-12-17T00:00:00Z"),
    round("2026-12-tui-2", "tui", "2026-12-18T00:00:00Z"),
  ]

  test("follow the previous round of their own type", () => {
    expect(previousOf("2026-12-tui-2", rounds)?.id).toBe("2026-12-tui-1")
    expect(previousOf("2026-12-web-2", rounds)?.id).toBe("2026-12-web-1")
    expect(previousOf("2026-12-tui-1", rounds)).toBeUndefined()
  })

  test("leave out the rounds of another type than the newest picked one", () => {
    expect(comparisonOf(["2026-12-tui-2"], rounds).map((entry) => entry.id)).toEqual([
      "2026-12-tui-1",
      "2026-12-tui-2",
    ])
    expect(
      comparisonOf(["2026-12-web-1", "2026-12-tui-1", "2026-12-tui-2"], rounds).map(
        (entry) => entry.id,
      ),
    ).toEqual(["2026-12-tui-1", "2026-12-tui-2"])
  })
})
