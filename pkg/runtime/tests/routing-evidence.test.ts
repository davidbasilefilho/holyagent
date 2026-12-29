import { describe, expect, test } from "bun:test"

import type { RouteKey } from "@holyagent/core/config/schema.ts"
import {
  BASE_AGENTS,
  ROOT_EFFORTS,
  ROUTES,
  TIER_EFFORTS,
  TIER_MODELS,
} from "@holyagent/core/domain/route.ts"
import { CODEX_ROUTES } from "@holyagent/core/pi/codex/routes.ts"
import * as evidence from "@holyagent/core/pi/role-evidence.ts"
import {
  type CostEffort,
  derivedEffort,
  effortChoice,
  indexAtLeast,
  LIGHT_ROLES,
  MODEL_NAME,
  pointsPerDollar,
  QUALITY_FLOOR,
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
  rowsOf,
  tierChoice,
} from "@holyagent/core/pi/role-evidence.ts"

import { codexAgentRoute, codexRoleFiles } from "../src/setup/codex/assets.ts"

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
    expect(shown("Opus 5.6", "low")).toBe("63.5 est.")
    expect(shown("Haiku 5.5", "xhigh")).toBe("37.9 est.")
    expect(shown("Haiku 5.5", "max")).toBe("43.68")
  })
})

describe("the Codex rows follow the stated rules over the collected data", () => {
  const astra = "GPT-6.3 Astra"

  test("a light role takes the best FrontierCode points per dollar among runnable levels of models above the index floor", () => {
    const candidates = Object.values(MODEL_NAME)
      .filter((name) => evidence.DATASET[name]?.harness === "Codex")
      .filter((name) => (indexAtLeast(name) ?? 0) >= QUALITY_FLOOR)
      .flatMap((name) =>
        efforts.map((effort) => ({ name, effort, value: pointsPerDollar(name, effort) })),
      )
      .filter((candidate) => candidate.value !== undefined)
      .toSorted((a, b) => (b.value ?? 0) - (a.value ?? 0))
    expect(candidates[0]).toMatchObject({ name: astra, effort: "medium" })
    // GPT-6 Luna has better value, and the floor is what keeps it out.
    expect(indexAtLeast("GPT-6 Luna")).toBeLessThan(QUALITY_FLOOR)
    for (const key of LIGHT_ROLES)
      expect(CODEX_ROUTES[key]).toEqual({ model: "gpt-6.3-astra", thinking: "medium" })
  })

  test("every row runs GPT-6.3 Astra at the effort the evidence derives for the role", () => {
    for (const [key, { model, thinking }] of Object.entries(CODEX_ROUTES)) {
      expect(model, key).toBe("gpt-6.3-astra")
      expect(derivedEffort(key as RouteKey, astra), key).toBe(thinking as CostEffort)
    }
  })
})

describe("the Claude Code tiers follow the index per effort", () => {
  test("light and default start at the effort the evidence derives for their model, and heavy at the root's", () => {
    for (const tier of ["light", "default"] as const)
      expect(
        tierChoice(tier, MODEL_NAME[TIER_MODELS[tier]] ?? "")?.effort as string | undefined,
        tier,
      ).toBe(TIER_EFFORTS[tier])
    expect(TIER_EFFORTS).toEqual({ light: "low", default: "low", heavy: "medium" })
    expect(TIER_EFFORTS.heavy).toBe(ROOT_EFFORTS["claude-opus-5-6"])
  })

  test("an arena board that measured two efforts of a model decides before FrontierCode", () => {
    for (const board of ["E5", "E6"] as const) {
      const [top, next] = rowsOf("Claude Sonnet 5.5", board)
      expect(top?.interval?.[0]).toBeGreaterThan(next?.interval?.[1] ?? Infinity)
    }
    expect(effortChoice("Worker.visual", "Claude Sonnet 5.5")).toMatchObject({
      effort: "xhigh",
      rule: expect.stringContaining("E5, E6"),
    })
  })
})

describe("native Codex role files", () => {
  test("each profile carries the model and effort of a Codex route row of its own kind", () => {
    const files = codexRoleFiles()
    for (const { name, kind } of BASE_AGENTS) {
      const file = files.find((candidate) => candidate.path === `agents/holyagent-${name}.toml`)
      const row = codexAgentRoute(name)
      const ofItsKind = ROUTES.filter((route) => route.agentKind === kind)
      expect(ofItsKind.map(({ roleTask }) => CODEX_ROUTES[roleTask])).toContainEqual(row)
      expect(file?.content).toContain(`model = ${JSON.stringify(row.model)}\n`)
      expect(file?.content).toContain(`model_reasoning_effort = ${JSON.stringify(row.thinking)}\n`)
    }
  })
})
