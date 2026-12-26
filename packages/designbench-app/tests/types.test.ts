import { describe, expect, test } from "bun:test"

import { TYPES } from "../../../scripts/benchmark/types/registry.ts"
import { comparisonOf, pickedWords, pickRound, previousOf } from "../src/lib/rounds.ts"
import type { RoundRow } from "../src/shared/data.ts"
import { scaleAnchorsOf, sizeOf, typeInfo } from "../src/shared/types.ts"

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

describe("a type's gates and sizes", () => {
  test("a window size reads with its height, and every type opens on one of its own sizes", () => {
    expect(typeInfo("desktop").sizes.map((size) => size.label)).toEqual([
      "800x600 px",
      "1280x800 px",
      "1680x1050 px",
    ])
    for (const type of TYPES) {
      const info = typeInfo(type)
      expect(info.sizes.map((size) => size.width)).toContain(info.defaultWidth)
      expect(Object.keys(scaleAnchorsOf(type))).toEqual(["0", "500", "1000"])
    }
  })

  test("name the size a width asks for, or the type's own default for one it has not", () => {
    expect(sizeOf("tui", 160)).toMatchObject({ width: 160, height: 50, unit: "cell" })
    expect(sizeOf("tui", 1280).label).toBe("120x40")
    expect(sizeOf("web", undefined).label).toBe("1280 px")
    expect(sizeOf("web", 80).label).toBe("1280 px")
  })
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

describe("picking rounds in the list", () => {
  const order = ["d", "c", "b", "a"]
  const one = { picked: ["c"], from: "c" }

  test("a plain press picks that round alone, and drops it when it was the only one", () => {
    expect(pickRound({ picked: ["a", "b"], from: "b" }, "c", order)).toEqual(one)
    expect(pickRound(one, "c", order).picked).toEqual([])
  })

  test("Ctrl adds or drops a round and keeps the others", () => {
    const two = pickRound(one, "a", order, { add: true })
    expect(two.picked).toEqual(["c", "a"])
    expect(pickRound(two, "c", order, { add: true }).picked).toEqual(["a"])
  })

  test("Shift picks every round from the last one pressed, either way, and moves with a new end", () => {
    const down = pickRound(one, "a", order, { range: true })
    expect(down.picked).toEqual(["c", "b", "a"])
    expect(pickRound(down, "d", order, { range: true }).picked).toEqual(["d", "c"])
  })

  test("Ctrl with Shift adds the range, and Shift with no round to start from picks one", () => {
    const apart = { picked: ["d", "b"], from: "b" }
    expect(pickRound(apart, "a", order, { add: true, range: true }).picked).toEqual(["d", "b", "a"])
    expect(pickRound({ picked: [] }, "b", order, { range: true }).picked).toEqual(["b"])
  })

  test("the first round of all names itself, not a round that does not exist", () => {
    expect(pickedWords(["z"], [])).toContain("z has no earlier round")
  })
})
