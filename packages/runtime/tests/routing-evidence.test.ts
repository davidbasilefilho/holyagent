import { describe, expect, test } from "bun:test"

import { PROVIDER_ROUTES } from "@holyagent/core/config/schema.ts"
import type { RouteKey } from "@holyagent/core/config/schema.ts"
import { ROUTES } from "@holyagent/core/domain/route.ts"
import { CODEX_ROUTES } from "@holyagent/core/pi/codex/routes.ts"
import {
  BOARDS,
  COST,
  costAt,
  dataLeader,
  derivedEffort,
  e1At,
  E1_CURVES,
  E1_HARNESS,
  effortChoice,
  LIGHT_ROLES,
  MODEL_NAME,
  pointsPerDollar,
  proxyCurve,
  QUALITY_FLOOR,
  renderBoards,
  renderEfforts,
  renderOrders,
  renderRecords,
  ROLE_BOARDS,
  ROWS,
  rowsOf,
} from "@holyagent/core/pi/role-evidence.ts"

import { codexRoleFiles } from "../src/setup/codex/assets.ts"

const DOC = new URL("../../../docs/routing-evidence.md", import.meta.url)

/** The generated regions of docs/routing-evidence.md and what builds each. */
const REGIONS: Readonly<Record<string, () => string>> = {
  boards: renderBoards,
  efforts: renderEfforts,
  orders: renderOrders,
  records: renderRecords,
}

/** A table with its padding removed: the formatter aligns the generated tables, so compare cells. */
const normalized = (text: string): string =>
  text
    .split("\n")
    .map((line) =>
      line.startsWith("|")
        ? line
            .split("|")
            .map((cell) => (/^\s*:?-+:?\s*$/.test(cell) ? "---" : cell.trim()))
            .join("|")
        : line,
    )
    .join("\n")

const region = (name: string) =>
  new RegExp(`(<!-- generated:${name} start -->\\n)([\\s\\S]*?)(\\n<!-- generated:${name} end -->)`)

const keys = Object.keys(CODEX_ROUTES) as ReadonlyArray<RouteKey>
const efforts = ["medium", "high", "xhigh"] as const

describe("docs/routing-evidence.md", () => {
  // Set UPDATE_ROUTING_EVIDENCE=1 to rewrite the regions from the route tables and rows.
  test("its generated regions equal what the route tables and rows produce", async () => {
    let text = await Bun.file(DOC).text()
    const update = Bun.env.UPDATE_ROUTING_EVIDENCE === "1"
    for (const [name, render] of Object.entries(REGIONS)) {
      const found = region(name).exec(text)
      expect(found, `region ${name} is missing`).not.toBeNull()
      if (update)
        text = text.replace(region(name), (_, head, __, tail) => `${head}${render()}${tail}`)
      else expect(normalized(found?.[2] ?? "").trim()).toBe(normalized(render()).trim())
    }
    if (update) await Bun.write(DOC, text)
  })

  test("each source, conflict and unreadable-source heading is present", async () => {
    const text = await Bun.file(DOC).text()
    for (const heading of [
      "## Sources",
      "## Data",
      "## The maintainer's ranking",
      "## Per-domain provider orders",
      "## Per-role records",
      "## Claude Code",
      "## Native Codex",
      "## Conflicts between the ranking and the data",
      "## Settled defaults",
      "## Not readable or missing",
    ])
      expect(text).toContain(`\n${heading}\n`)
    for (const board of Object.values(BOARDS)) expect(text).toContain(board.url)
  })
})

describe("the Codex rows follow the stated rules over the collected data", () => {
  const light = new Set<RouteKey>(LIGHT_ROLES)

  test("a light role takes the best AA points per dollar among runnable rows above the quality floor", () => {
    const candidates = Object.values(MODEL_NAME)
      .filter((name) => E1_HARNESS[name]?.harness === "Codex")
      .filter((name) => (rowsOf(name, "E1")[0]?.score ?? 0) >= QUALITY_FLOOR)
      .flatMap((name) =>
        efforts.map((effort) => ({ name, effort, value: pointsPerDollar(name, effort) })),
      )
      .filter((candidate) => candidate.value !== undefined)
      .toSorted((a, b) => (b.value ?? 0) - (a.value ?? 0))
    expect(candidates[0]).toMatchObject({ name: "GPT-6.2 Sol", effort: "medium" })
    for (const key of LIGHT_ROLES)
      expect(CODEX_ROUTES[key]).toEqual({ model: "gpt-6.2-sol", thinking: "medium" })
  })

  test("GPT-6 Luna is below the floor on both AA harnesses, so no default row uses it", () => {
    expect(rowsOf("GPT-6 Luna", "E1")[0]?.score).toBeLessThan(QUALITY_FLOOR)
    for (const routes of Object.values(PROVIDER_ROUTES))
      for (const row of Object.values(routes)) expect(row.model).not.toBe("gpt-6-luna")
  })

  test("a heavy Sol role runs the effort with the best measured AA index", () => {
    const best = efforts.toSorted(
      (a, b) =>
        (rowsOf("GPT-6.2 Sol", "E1").find((row) => row.effort === b)?.score ?? 0) -
        (rowsOf("GPT-6.2 Sol", "E1").find((row) => row.effort === a)?.score ?? 0),
    )[0]
    expect(best).toBe("xhigh")
    for (const key of keys.filter(
      (key) => !light.has(key) && CODEX_ROUTES[key].model === "gpt-6.2-sol",
    ))
      expect(CODEX_ROUTES[key].thinking).toBe("xhigh")
  })

  test("the writing roles run Terra at the highest effort Pi runs it at", () => {
    expect(dataLeader(ROLE_BOARDS["Librarian.research"], "GPT-6.2 Sol", "GPT-6.1 Terra")).toBe(
      "GPT-6.1 Terra",
    )
    for (const key of ["Librarian.research", "Reviewer.artifact"] as const)
      expect(CODEX_ROUTES[key]).toEqual({ model: "gpt-6.1-terra", thinking: "xhigh" })
  })

  test("the visual roles run Sol, which leads Terra on WebDev and 3D", () => {
    expect(dataLeader(ROLE_BOARDS["Worker.visual"], "GPT-6.2 Sol", "GPT-6.1 Terra")).toBe(
      "GPT-6.2 Sol",
    )
    for (const key of ["Worker.visual", "Reviewer.visual"] as const)
      expect(CODEX_ROUTES[key].model).toBe("gpt-6.2-sol")
  })

  test("the roles where the data leans to Terra are exactly the ones the ranking overrides", () => {
    const overridden = keys.filter(
      (key) =>
        !light.has(key) &&
        dataLeader(ROLE_BOARDS[key], "GPT-6.2 Sol", "GPT-6.1 Terra") === "GPT-6.1 Terra" &&
        CODEX_ROUTES[key].model === "gpt-6.2-sol",
    )
    expect(overridden).toEqual([
      "root",
      "Explorer.trace",
      "Worker.implementation",
      "Worker.integration",
      "Worker.debugging",
      "Reviewer.code",
      "Reviewer.testing",
      "Reviewer.audit",
      "Reviewer.security",
    ])
  })
})

describe("the Claude Code roles follow the same rules", () => {
  const light = new Set<RouteKey>(LIGHT_ROLES)
  const sonnet = "Claude Sonnet 5.5"
  const haiku = "Claude Haiku 5.5"

  test("light roles and Reviewer.audit (by R-ROUTE) run Haiku, which clears the floor at its top row, and the rest run Sonnet", () => {
    expect(rowsOf(haiku, "E1")[0]?.score).toBeGreaterThanOrEqual(QUALITY_FLOOR)
    expect(rowsOf(sonnet, "E1")[0]?.score).toBeGreaterThan(rowsOf(haiku, "E1")[0]?.score ?? 0)
    for (const { roleTask, model } of ROUTES)
      expect(model).toBe(light.has(roleTask) || roleTask === "Reviewer.audit" ? "haiku" : "sonnet")
  })

  test("AA measured Sonnet and Haiku only at max, so their other efforts scale the Fable 5.2 curve", () => {
    for (const name of [sonnet, haiku]) {
      expect(rowsOf(name, "E1").map((row) => row.effort)).toEqual(["max"])
      expect(proxyCurve(name)?.model).toBe("Fable 5.2")
    }
    expect(e1At(sonnet, "max")).toEqual({ score: 56, proxy: false })
    expect(e1At(sonnet, "xhigh")).toEqual({ score: 58, proxy: true })
    expect(e1At(sonnet, "high")).toEqual({ score: 58, proxy: true })
    expect(e1At(sonnet, "medium")).toEqual({ score: 53, proxy: true })
    expect(e1At(haiku, "high")?.score).toBeCloseTo((30 * 58) / 56, 10)
    expect(e1At(haiku, "medium")?.score).toBeCloseTo((30 * 53) / 56, 10)
    expect(e1At(haiku, "medium")?.proxy).toBe(true)
  })

  test("each route's effort is the one the evidence derives for its role and model", () => {
    for (const { roleTask, model, effort } of ROUTES)
      expect<string | undefined>(effort).toBe(derivedEffort(roleTask, MODEL_NAME[model] ?? model))
  })

  test("the derived efforts are high for the light roles, Reviewer.audit and the sonnet roles, and xhigh for the visual roles", () => {
    const efforts = Object.fromEntries(ROUTES.map((route) => [route.roleTask, route.effort]))
    for (const key of LIGHT_ROLES) expect(efforts[key]).toBe("high")
    expect(efforts["Reviewer.audit"]).toBe("high")
    for (const key of ["Worker.visual", "Reviewer.visual"] as const)
      expect(efforts[key]).toBe("xhigh")
    for (const key of [
      "Explorer.trace",
      "Librarian.research",
      "Worker.implementation",
      "Worker.integration",
      "Worker.debugging",
      "Reviewer.code",
      "Reviewer.testing",
      "Reviewer.security",
      "Reviewer.artifact",
    ] as const)
      expect(efforts[key]).toBe("high")
  })

  test("xhigh ties high on E1 for Sonnet and costs more, and the arena measures the visual boards apart", () => {
    expect(e1At(sonnet, "xhigh")?.score).toBe(e1At(sonnet, "high")?.score)
    expect(costAt(sonnet, "xhigh")).toBeGreaterThan(costAt(sonnet, "high") ?? 0)
    expect(effortChoice("Worker.implementation", sonnet)?.effort).toBe("high")
    for (const board of ["E5", "E6"] as const) {
      const [top, next] = rowsOf(sonnet, board)
      expect(top?.effort).toBe("xhigh")
      expect(next?.effort).toBe("high")
      expect(top?.interval?.[0]).toBeGreaterThan(next?.interval?.[1] ?? Infinity)
    }
    expect(effortChoice("Worker.visual", sonnet)?.effort).toBe("xhigh")
  })

  test("Haiku's scaled medium score is under the floor, so the light roles take high, its best points per dollar at or above it", () => {
    expect(pointsPerDollar(haiku, "medium")).toBeGreaterThan(pointsPerDollar(haiku, "high") ?? 0)
    expect(e1At(haiku, "medium")?.score).toBeLessThan(QUALITY_FLOOR)
    expect(e1At(haiku, "high")?.score).toBeGreaterThanOrEqual(QUALITY_FLOOR)
    expect(pointsPerDollar(haiku, "high")).toBeGreaterThan(pointsPerDollar(haiku, "xhigh") ?? 0)
    expect(pointsPerDollar(haiku, "xhigh")).toBeGreaterThan(pointsPerDollar(haiku, "max") ?? 0)
    expect(derivedEffort("Worker.mechanical", haiku)).toBe("high")
  })

  test("Sonnet at medium scores above Haiku at high but returns fewer points per dollar, so the light roles stay on Haiku", () => {
    expect(e1At(sonnet, "medium")?.score).toBeGreaterThan(e1At(haiku, "high")?.score ?? Infinity)
    expect(pointsPerDollar(haiku, "high")).toBeGreaterThan(
      pointsPerDollar(sonnet, "medium") ?? Infinity,
    )
    expect(effortChoice("Worker.mechanical", sonnet)?.effort).toBe("medium")
  })

  test("Sonnet's measured rows rise with effort where the arena measured two", () => {
    for (const board of ["E5", "E6", "E7", "E8"] as const) {
      const high = rowsOf(sonnet, board).find((row) => row.effort === "high")
      const top = rowsOf(sonnet, board)[0]
      if (high !== undefined && top !== undefined) expect(top.score).toBeGreaterThan(high.score)
    }
  })
})

describe("effort derivation leaves every other route as the tables set it", () => {
  test("only Claude Code has a single same-vendor curve; Codex has two that disagree, and Kimi, GLM and MiniMax none", () => {
    expect(E1_CURVES.filter((curve) => curve.harness === "Codex")).toHaveLength(2)
    for (const name of Object.values(MODEL_NAME))
      expect(proxyCurve(name) !== undefined).toBe(name.startsWith("Claude"))
  })

  test("the Codex Sol curve of the evidence equals its E1 rows", () => {
    const sol = E1_CURVES.find((curve) => curve.model === "GPT-6.2 Sol")
    for (const row of rowsOf("GPT-6.2 Sol", "E1")) expect(sol?.scores[row.effort]).toBe(row.score)
  })

  test("a Sol route runs the derived effort, and no other Pi route has one to differ from", () => {
    for (const [provider, routes] of Object.entries(PROVIDER_ROUTES))
      for (const [key, { model, thinking }] of Object.entries(routes) as ReadonlyArray<
        [RouteKey, { model: string; thinking: string }]
      >) {
        const name = MODEL_NAME[model]
        const derived = name === undefined ? undefined : derivedEffort(key, name)
        if (name === "GPT-6.2 Sol")
          expect<string | undefined>(derived, `${provider} ${key}`).toBe(thinking)
        else expect(derived, `${provider} ${key}`).toBeUndefined()
      }
  })
})

describe("native Codex role files", () => {
  test("each role file carries the model and effort of its Codex route row", () => {
    const files = codexRoleFiles()
    for (const { roleTask, agent } of ROUTES) {
      const file = files.find((candidate) => candidate.path === `agents/holyagent-${agent}.toml`)
      const row = CODEX_ROUTES[roleTask]
      expect(file?.content).toContain(`model = ${JSON.stringify(row.model)}\n`)
      expect(file?.content).toContain(`model_reasoning_effort = ${JSON.stringify(row.thinking)}\n`)
    }
  })
})

describe("costs", () => {
  test("models without a published MyPriors cost have none recorded, never an estimate", () => {
    for (const name of ["MiniMax-M4", "MiniMax-M3.1-Flash", "Kimi K3.1 Pro", "GLM-5.4"])
      expect(COST[name]).toBeUndefined()
    expect(costAt("GPT-6.2 Sol", "xhigh")).toBe(0.038)
    expect(costAt("GPT-6.2 Sol", "low")).toBeUndefined()
  })

  test("every row names a model that a route table or a conflict uses", () => {
    const named = new Set(Object.values(MODEL_NAME))
    for (const row of ROWS) if (!named.has(row.model)) expect(row.model).toBe("GPT-6.1 Sol")
  })
})
