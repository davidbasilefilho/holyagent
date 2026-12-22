import { describe, expect, test } from "bun:test"

import { PROVIDER_ROUTES } from "@holyagent/core/config/schema.ts"
import type { RouteKey } from "@holyagent/core/config/schema.ts"
import { ROUTES } from "@holyagent/core/domain/route.ts"
import { CODEX_ROUTES } from "@holyagent/core/pi/codex/routes.ts"
import * as evidence from "@holyagent/core/pi/role-evidence.ts"
import {
  BOARDS,
  costAt,
  dataLeader,
  derivedEffort,
  effortChoice,
  EFFORT_CHOICES,
  frontierCodeAt,
  indexAtMax,
  LIGHT_ROLES,
  MODEL_NAME,
  NEAR_TIE,
  pointsPerDollar,
  QUALITY_FLOOR,
  QUALITY_MODEL,
  renderBoards,
  renderCosts,
  renderEffortIndex,
  renderEfforts,
  renderEstimates,
  renderFrontierCode,
  renderIndex,
  renderJoined,
  renderOrders,
  renderRecords,
  renderRootEfforts,
  ROLE_BOARDS,
  ROWS,
  rowsOf,
} from "@holyagent/core/pi/role-evidence.ts"

import { ROOT_EFFORTS } from "../../core/src/setup/settings.ts"
import { codexRoleFiles } from "../src/setup/codex/assets.ts"

const DOC = new URL("../../../docs/reference/routing-evidence.md", import.meta.url)

/** The generated regions of docs/reference/routing-evidence.md and what builds each. */
const REGIONS: Readonly<Record<string, () => string>> = {
  index: renderIndex,
  frontiercode: renderFrontierCode,
  costs: renderCosts,
  joined: renderJoined,
  "effort-index": renderEffortIndex,
  estimates: renderEstimates,
  boards: renderBoards,
  efforts: renderEfforts,
  root: () => renderRootEfforts(ROOT_EFFORTS),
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

describe("docs/reference/routing-evidence.md", () => {
  // Set UPDATE_ROUTING_EVIDENCE=1 to rewrite the regions from the route tables and the dataset.
  test("its generated regions equal what the route tables, the dataset and the rows produce", async () => {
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

  test("each source, method, data, conflict and unreadable-source heading is present", async () => {
    const text = await Bun.file(DOC).text()
    for (const heading of [
      "## Sources",
      "## AA's method",
      "## How a role's model and effort are chosen",
      "## Data",
      "## Differences from AA's published rows",
      "## Missing from the primary sources",
      "## The maintainer's ranking",
      "## Per-domain provider orders",
      "## Per-role records",
      "## Claude Code",
      "## Native Codex",
      "## Routing decisions of 0.4.6",
      "## Conflicts between the ranking and the data",
      "## Settled defaults",
      "## Not readable or missing",
    ])
      expect(text).toContain(`\n${heading}\n`)
    for (const board of Object.values(BOARDS)) expect(text).toContain(board.url)
  })

  test("every estimated value of the index per effort carries its mark, and a measured one has none", () => {
    const rows = renderEffortIndex()
      .split("\n")
      .slice(2)
      .map((line) => line.split("|").map((cell) => cell.trim()))
    expect(rows.length).toBeGreaterThan(0)
    for (const [, harness, model = "", effort, fc, tb, qna, index, estimated, , value] of rows) {
      const label = `${harness} ${model} ${effort}`
      expect(fc, label).not.toContain("est.")
      const marked = [
        ...(tb?.endsWith(" est.") ? ["Terminal-Bench 4.1"] : []),
        ...(qna?.endsWith(" est.") ? ["SWE-Atlas-QnA"] : []),
      ]
      expect(estimated?.replace(/ \([^)]*\)/g, ""), label).toBe(marked.join(", ") || "none")
      expect(index?.endsWith(" est."), label).toBe(marked.length > 0)
      if (value !== "-") expect(value?.endsWith(" est."), label).toBe(marked.length > 0)
    }
    const shown = (model: string, effort: string) =>
      rows.find((cells) => cells[2] === model && cells[3] === effort)?.[7]
    expect(shown("Opus 5.6", "low")).toBe("63.2 est.")
    expect(shown("Haiku 5.5", "xhigh")).toBe("37.9 est.")
    expect(shown("Haiku 5.5", "max")).toBe("43.68")
  })

  test("it carries no proxy mark, and every FrontierCode table says it is 1 of 3 components", async () => {
    const text = await Bun.file(DOC).text()
    expect(text).not.toContain("(proxy)")
    expect(renderFrontierCode().match(/1 of 3 components/g)?.length).toBe(2)
    expect(renderEfforts()).toContain("FrontierCode 2.0 (1 of 3 components)")
  })
})

describe("the Codex rows follow the stated rules over the collected data", () => {
  const light = new Set<RouteKey>(LIGHT_ROLES)
  const sol = "GPT-6.2 Sol"

  test("a light role takes the best FrontierCode points per dollar among runnable levels of models above the index floor", () => {
    const candidates = Object.values(MODEL_NAME)
      .filter((name) => evidence.DATASET[name]?.harness === "Codex")
      .filter((name) => (indexAtMax(name) ?? 0) >= QUALITY_FLOOR)
      .flatMap((name) =>
        efforts.map((effort) => ({ name, effort, value: pointsPerDollar(name, effort) })),
      )
      .filter((candidate) => candidate.value !== undefined)
      .toSorted((a, b) => (b.value ?? 0) - (a.value ?? 0))
    expect(candidates[0]).toMatchObject({ name: sol, effort: "medium" })
    for (const key of LIGHT_ROLES)
      expect(CODEX_ROUTES[key]).toEqual({ model: "gpt-6.2-sol", thinking: "medium" })
  })

  test("GPT-6 Luna is below the index floor at max, so no default row uses it", () => {
    expect(indexAtMax("GPT-6 Luna")).toBeLessThan(QUALITY_FLOOR)
    for (const routes of Object.values(PROVIDER_ROUTES))
      for (const row of Object.values(routes)) expect(row.model).not.toBe("gpt-6-luna")
  })

  test("GPT-6.1 Terra has no index and no FrontierCode level, so its efforts rest on no primary row", () => {
    expect(indexAtMax("GPT-6.1 Terra")).toBeUndefined()
    for (const effort of ["low", "medium", "high", "xhigh", "max"])
      expect(frontierCodeAt("GPT-6.1 Terra", effort)).toBeUndefined()
    expect(derivedEffort("Librarian.research", "GPT-6.1 Terra")).toBeUndefined()
  })

  // The maintainer's decision of 2026-12-10 over the heavy rule on FrontierCode: Sol's levels sit
  // inside the near-tie, so the eight code roles took the cheapest, medium. The maintainer's ranking
  // then moved the root and these eight roles to GPT-6.3 Astra (the data does not make that choice:
  // Astra has no index and no arena row), and the heavy rule over Astra's levels picks xhigh. The
  // light roles and the two visual roles stay on Sol, and the visual roles at xhigh because their
  // boards measure Sol only at max.
  const CODE_ROLES = [
    "Explorer.trace",
    "Worker.implementation",
    "Worker.integration",
    "Worker.debugging",
    "Reviewer.code",
    "Reviewer.testing",
    "Reviewer.audit",
    "Reviewer.security",
  ] as const
  const VISUAL_ROLES = ["Worker.visual", "Reviewer.visual"] as const
  const astra = "GPT-6.3 Astra"

  test("the heavy rule over Sol's FrontierCode levels still picks medium, the effort the light roles run", () => {
    const scores = efforts.map((effort) => frontierCodeAt(sol, effort) ?? Number.NaN)
    expect(scores).toEqual([38.29, 39.72, 39.78])
    expect((scores[2] ?? 0) - (scores[0] ?? 0)).toBeLessThan(NEAR_TIE)
    expect(costAt(sol, "medium")).toBe(0.0211445)
    expect(costAt(sol, "xhigh")).toBe(0.0327062)
    for (const key of CODE_ROLES) expect(derivedEffort(key, sol), key).toBe("medium")
    for (const key of LIGHT_ROLES) expect(CODEX_ROUTES[key].thinking, key).toBe("medium")
  })

  test("the heavy rule over GPT-6.3 Astra's FrontierCode levels picks xhigh, which the root and the eight code routes run on Astra", () => {
    const scores = efforts.map((effort) => frontierCodeAt(astra, effort) ?? Number.NaN)
    expect(scores).toEqual([35.3, 39.34, 43.9])
    expect((scores[2] ?? 0) - (scores[1] ?? 0)).toBeGreaterThan(NEAR_TIE)
    expect(costAt(astra, "xhigh")).toBe(0.0642494)
    for (const key of CODE_ROLES) {
      expect(derivedEffort(key, astra), key).toBe("xhigh")
      expect(CODEX_ROUTES[key], key).toEqual({ model: "gpt-6.3-astra", thinking: "xhigh" })
    }
    expect(derivedEffort("root", astra)).toBe("xhigh")
    expect(CODEX_ROUTES.root).toEqual({ model: "gpt-6.3-astra", thinking: "xhigh" })
  })

  test("GPT-6.3 Astra has no index and no row on any arena board, so the maintainer's ranking, not the data, puts it on the root and the code routes", () => {
    expect(indexAtMax(astra)).toBeUndefined()
    for (const key of ["root", ...CODE_ROLES] as const)
      for (const board of ROLE_BOARDS[key])
        expect(rowsOf(astra, board), `${key} ${board}`).toEqual([])
  })

  test("the two visual routes stay at xhigh on Sol: their own boards hold Sol's rows at max only, so no data moves them", () => {
    for (const key of VISUAL_ROLES) {
      expect(CODEX_ROUTES[key], key).toEqual({ model: "gpt-6.2-sol", thinking: "xhigh" })
      // What E12 alone would say; the decision keeps the route where the role's own boards measure.
      expect(derivedEffort(key, sol), key).toBe("medium")
      const solRows = ROLE_BOARDS[key].flatMap((board) => rowsOf(sol, board))
      expect(solRows.length, key).toBeGreaterThan(0)
      for (const row of solRows) expect(row.effort, `${key} ${row.board}`).toBe("max")
    }
    const solHeavy = keys.filter(
      (key) => !light.has(key) && CODEX_ROUTES[key].model === "gpt-6.2-sol",
    )
    expect(solHeavy.toSorted()).toEqual([...VISUAL_ROLES].toSorted())
    const differing = solHeavy.filter(
      (key) => derivedEffort(key, sol) !== CODEX_ROUTES[key].thinking,
    )
    expect(differing).toEqual([...VISUAL_ROLES])
  })

  test("the writing roles run Terra at the highest effort Pi runs it at", () => {
    expect(dataLeader(ROLE_BOARDS["Librarian.research"], sol, "GPT-6.1 Terra")).toBe(
      "GPT-6.1 Terra",
    )
    for (const key of ["Librarian.research", "Reviewer.artifact"] as const)
      expect(CODEX_ROUTES[key]).toEqual({ model: "gpt-6.1-terra", thinking: "xhigh" })
  })

  test("the visual roles run Sol, which leads Terra on WebDev and 3D", () => {
    expect(dataLeader(ROLE_BOARDS["Worker.visual"], sol, "GPT-6.1 Terra")).toBe(sol)
    for (const key of ["Worker.visual", "Reviewer.visual"] as const)
      expect(CODEX_ROUTES[key].model).toBe("gpt-6.2-sol")
  })

  test("the roles where the data leans to Terra over Sol are exactly the ones the ranking runs on Astra", () => {
    const overridden = keys.filter(
      (key) =>
        !light.has(key) &&
        dataLeader(ROLE_BOARDS[key], sol, "GPT-6.1 Terra") === "GPT-6.1 Terra" &&
        CODEX_ROUTES[key].model !== "gpt-6.1-terra",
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
    for (const key of overridden) expect(CODEX_ROUTES[key].model).toBe("gpt-6.3-astra")
  })
})

describe("the Claude Code roles follow the same rules", () => {
  const light = new Set<RouteKey>(LIGHT_ROLES)
  const sonnet = "Claude Sonnet 5.5"
  const haiku = "Claude Haiku 5.5"

  test("light roles and Reviewer.audit (by R-ROUTE) run Haiku, which clears the index floor, and the rest run Sonnet", () => {
    expect(indexAtMax(haiku)).toBeGreaterThanOrEqual(QUALITY_FLOOR)
    expect(indexAtMax(sonnet)).toBeGreaterThan(indexAtMax(haiku) ?? 0)
    for (const { roleTask, model } of ROUTES)
      expect(model).toBe(light.has(roleTask) || roleTask === "Reviewer.audit" ? "haiku" : "sonnet")
  })

  test("Sonnet and Haiku have a measured FrontierCode level at every effort, and an index at max only", () => {
    for (const name of [sonnet, haiku]) {
      for (const effort of ["low", "medium", "high", "xhigh", "max"])
        expect(frontierCodeAt(name, effort), `${name} ${effort}`).toBeGreaterThan(0)
      expect(indexAtMax(name)).toBeGreaterThan(0)
    }
    expect(indexAtMax(sonnet)).toBe(60.12)
    expect(indexAtMax(haiku)).toBe(43.68)
    expect(frontierCodeAt(sonnet, "xhigh")).toBe(36.5)
    expect(frontierCodeAt(haiku, "xhigh")).toBe(22.92)
  })

  // The costs of 2026-12-22 move the six light roles on Haiku to medium. The maintainer decides the
  // tiers apart from the data refresh, so the routes stay as shipped and this pin names them.
  test("each route's effort is the one the evidence derives, except the light roles, kept at xhigh against medium", () => {
    const differing = ROUTES.filter(
      ({ roleTask, model, effort }) =>
        derivedEffort(roleTask, MODEL_NAME[model] ?? model) !== effort,
    )
    expect(differing.map(({ roleTask }): RouteKey => roleTask).toSorted()).toEqual(
      [...LIGHT_ROLES].toSorted(),
    )
    for (const { roleTask, model, effort } of differing) {
      expect({ model, effort }, roleTask).toEqual({ model: "haiku", effort: "xhigh" })
      expect(derivedEffort(roleTask, haiku), roleTask).toBe("medium")
    }
  })

  test("every Claude role runs at xhigh, and no route of any role is derived to max", () => {
    for (const { roleTask, effort } of ROUTES) expect(effort, roleTask).toBe("xhigh")
    expect(EFFORT_CHOICES).not.toContain("max")
  })

  test("each model's FrontierCode rises to xhigh by more than the near-tie, and the arena measures the visual boards apart", () => {
    for (const name of [sonnet, haiku])
      expect(
        (frontierCodeAt(name, "xhigh") ?? 0) - (frontierCodeAt(name, "high") ?? 0),
      ).toBeGreaterThan(NEAR_TIE)
    expect(effortChoice("Worker.implementation", sonnet)?.effort).toBe("xhigh")
    for (const board of ["E5", "E6"] as const) {
      const [top, next] = rowsOf(sonnet, board)
      expect(top?.effort).toBe("xhigh")
      expect(next?.effort).toBe("high")
      expect(top?.interval?.[0]).toBeGreaterThan(next?.interval?.[1] ?? Infinity)
    }
    expect(effortChoice("Worker.visual", sonnet)?.effort).toBe("xhigh")
  })

  test("a light role steps Haiku up while each step buys points more cheaply than Sonnet's best, which stops it at medium", () => {
    const price = Math.max(
      ...["xhigh", "high", "medium"].map((effort) => pointsPerDollar(sonnet, effort) ?? 0),
    )
    const step =
      ((frontierCodeAt(haiku, "high") ?? 0) - (frontierCodeAt(haiku, "medium") ?? 0)) /
      ((costAt(haiku, "high") ?? 0) - (costAt(haiku, "medium") ?? 0))
    expect(QUALITY_MODEL[haiku]).toBe(sonnet)
    expect(step).toBeLessThan(price)
    expect(derivedEffort("Worker.mechanical", haiku)).toBe("medium")
  })

  test("a light role on Codex stays at Sol medium, where no step buys points as cheaply as Sol's own best", () => {
    const sol = "GPT-6.2 Sol"
    const step =
      ((frontierCodeAt(sol, "high") ?? 0) - (frontierCodeAt(sol, "medium") ?? 0)) /
      ((costAt(sol, "high") ?? 0) - (costAt(sol, "medium") ?? 0))
    expect(step).toBeLessThan(pointsPerDollar(sol, "medium") ?? 0)
    expect(derivedEffort("Worker.mechanical", sol)).toBe("medium")
  })

  test("Haiku xhigh scores above Sonnet medium and matches Sonnet high at a lower cost", () => {
    expect(frontierCodeAt(sonnet, "medium")).toBeLessThan(frontierCodeAt(haiku, "xhigh") ?? 0)
    expect(
      Math.abs((frontierCodeAt(sonnet, "high") ?? 0) - (frontierCodeAt(haiku, "xhigh") ?? 0)),
    ).toBeLessThan(NEAR_TIE)
    expect(costAt(sonnet, "high")).toBeGreaterThan(costAt(haiku, "xhigh") ?? Infinity)
  })

  test("Sonnet's measured rows rise with effort where the arena measured two", () => {
    for (const board of ["E5", "E6", "E7", "E8"] as const) {
      const high = rowsOf(sonnet, board).find((row) => row.effort === "high")
      const top = rowsOf(sonnet, board)[0]
      if (high !== undefined && top !== undefined) expect(top.score).toBeGreaterThan(high.score)
    }
  })

  test("the root's effort is the maintainer's setting; the heavy rule agrees for Sonnet and picks xhigh for Opus and Fable", () => {
    expect(ROOT_EFFORTS).toEqual({
      "claude-opus-5-6": "high",
      "claude-opus-5-5": "high",
      "claude-fable-5-2": "high",
      "claude-sonnet-5-6": "xhigh",
      "claude-sonnet-5-5": "xhigh",
    })
    expect(evidence.heavyEffort("Claude Sonnet 5.5")).toBe("xhigh")
    expect(evidence.heavyEffort("Claude Opus 5.5")).toBe("xhigh")
    expect(evidence.heavyEffort("Claude Fable 5.2")).toBe("xhigh")
  })
})

describe("effort derivation leaves every other route as the tables set it", () => {
  test("no route model without FrontierCode levels and a cost has a derived effort (Luna has them, and no default row runs it)", () => {
    for (const name of Object.values(MODEL_NAME))
      if (
        ![
          "GPT-6.3 Astra",
          "GPT-6.2 Sol",
          "Claude Sonnet 5.5",
          "Claude Haiku 5.5",
          "GPT-6 Luna",
        ].includes(name)
      )
        for (const key of Object.keys(CODEX_ROUTES) as ReadonlyArray<RouteKey>)
          expect(derivedEffort(key, name), `${name} ${key}`).toBeUndefined()
  })

  test("a Sol or Astra route derives an effort, and no other Pi route has one to differ from", () => {
    for (const [provider, routes] of Object.entries(PROVIDER_ROUTES))
      for (const [key, { model }] of Object.entries(routes) as ReadonlyArray<
        [RouteKey, { model: string; thinking: string }]
      >) {
        const name = MODEL_NAME[model]
        const derived = name === undefined ? undefined : derivedEffort(key, name)
        if (name === "GPT-6.2 Sol" || name === "GPT-6.3 Astra")
          expect(derived, `${provider} ${key}`).toBeDefined()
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
    for (const name of ["GPT-6.1 Sol", "MiniMax-M3.1-Flash", "Kimi K3.1 Pro", "GLM-5.4"])
      for (const effort of ["low", "medium", "high", "xhigh", "max"])
        expect(costAt(name, effort), `${name} ${effort}`).toBeUndefined()
    for (const effort of ["medium", "high", "xhigh"])
      expect(costAt("MiniMax-M4", effort), effort).toBeUndefined()
    expect(costAt("GPT-6.2 Sol", "xhigh")).toBe(0.0327062)
    expect(costAt("GLM-5.3-Flash", "max")).toBe(0.134677)
    expect(costAt("GLM-5.3-Flash", "high")).toBeUndefined()
  })

  test("every arena row names a model that a route table or a conflict uses", () => {
    const named = new Set(Object.values(MODEL_NAME))
    for (const row of ROWS) if (!named.has(row.model)) expect(row.model).toBe("GPT-6.1 Sol")
  })
})
