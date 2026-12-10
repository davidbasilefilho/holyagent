import { PROVIDER_ROUTES, type PiProvider, type RouteKey } from "../config/schema.ts"
import { ROUTES } from "../domain/route.ts"
import { DOMAIN_ORDER, ROLE_DOMAIN, type Basis, type Domain } from "./domains.ts"

/**
 * The evidence behind each role's model and effort, retrieved 2026-12-07 and documented in
 * docs/routing-evidence.md: quality rows (the AA Coding Agent Index and the arena.ai boards), the
 * MyPriors subscription cost per task, and the board each role is judged on. The rows are the
 * routed models plus GPT-6.1 Sol, which the conflicts cite; the full boards are in the docs.
 */

/** A quality board: `E1` is the AA Coding Agent Index v2.1 and `E5` to `E11` are arena.ai boards. */
export type BoardId = "E1" | "E5" | "E6" | "E7" | "E8" | "E9" | "E10" | "E11"

/** What one board is, where it comes from and when it was read. */
export interface Board {
  readonly name: string
  readonly url: string
  /** The date the board shows, or the retrieval date where it shows none. */
  readonly date: string
}

/** The quality boards, by evidence label. */
export const BOARDS: Readonly<Record<BoardId, Board>> = {
  E1: {
    name: "AA Coding Agent Index v2.1",
    url: "https://artificialanalysis.ai/agents/coding-agents",
    date: "2026-12-07",
  },
  E5: {
    name: "arena.ai WebDev",
    url: "https://arena.ai/leaderboard/code/webdev",
    date: "2026-12-04",
  },
  E6: {
    name: "arena.ai WebDev 3D",
    url: "https://arena.ai/leaderboard/code/webdev/3d",
    date: "2026-12-04",
  },
  E7: {
    name: "arena.ai Agent Task Outcome Index",
    url: "https://arena.ai/leaderboard/agent/task-feedback",
    date: "2026-12-03",
  },
  E8: {
    name: "arena.ai Agent Steering Index",
    url: "https://arena.ai/leaderboard/agent/steerability",
    date: "2026-12-03",
  },
  E9: {
    name: "arena.ai Vision (style control)",
    url: "https://arena.ai/leaderboard/chat/vision",
    date: "2026-11-25",
  },
  E10: {
    name: "arena.ai Text, Creative Writing (style control)",
    url: "https://arena.ai/leaderboard/chat/text/creative-writing",
    date: "2026-11-22",
  },
  E11: {
    name: "arena.ai Text, Coding (style control)",
    url: "https://arena.ai/leaderboard/chat/text/coding",
    date: "2026-11-22",
  },
}

/** One quality observation of one model at one effort on one board. */
export interface Row {
  readonly board: BoardId
  readonly model: string
  /** The effort the board measured; `default` where the board states none (MiniMax, GLM-Flash). */
  readonly effort: string
  readonly score: number
  /** The board's interval, where it publishes one (E1 has none). */
  readonly interval?: readonly [number, number]
}

const row = (
  board: BoardId,
  model: string,
  effort: string,
  score: number,
  interval?: readonly [number, number],
): Row =>
  interval === undefined
    ? { board, model, effort, score }
    : { board, model, effort, score, interval }

/** The quality rows of the routed models. */
export const ROWS: ReadonlyArray<Row> = [
  row("E1", "GPT-6.2 Sol", "xhigh", 50),
  row("E1", "GPT-6.2 Sol", "max", 49),
  row("E1", "GPT-6.2 Sol", "high", 47),
  row("E1", "GPT-6.2 Sol", "medium", 45),
  row("E1", "GPT-6.1 Sol", "max", 52),
  row("E1", "GPT-6.1 Terra", "max", 49),
  row("E1", "GPT-6 Luna", "max", 26),
  row("E1", "Claude Sonnet 5.5", "max", 56),
  row("E1", "Claude Haiku 5.5", "max", 30),
  row("E1", "GLM-5.3-Flash", "max", 30),
  row("E5", "GPT-6.2 Sol", "max", 1752, [1740, 1764]),
  row("E5", "GPT-6.1 Sol", "max", 1747, [1738, 1756]),
  row("E5", "GPT-6.1 Terra", "max", 1691, [1682, 1699]),
  row("E5", "GPT-6 Luna", "max", 1578, [1572, 1583]),
  row("E5", "Claude Sonnet 5.5", "xhigh", 1772, [1764, 1781]),
  row("E5", "Claude Sonnet 5.5", "high", 1713, [1706, 1721]),
  row("E5", "Claude Haiku 5.5", "high", 1593, [1586, 1601]),
  row("E5", "MiniMax-M4", "default", 1731, [1713, 1748]),
  row("E5", "MiniMax-M3.1-Flash", "default", 1584, [1576, 1593]),
  row("E5", "GLM-5.4", "max", 1691, [1676, 1707]),
  row("E5", "GLM-5.3-Flash", "default", 1613, [1607, 1619]),
  row("E5", "Kimi K3.1 Pro", "max", 1681, [1672, 1689]),
  row("E6", "GPT-6.2 Sol", "max", 1865, [1840, 1890]),
  row("E6", "GPT-6.1 Sol", "max", 1805, [1787, 1822]),
  row("E6", "GPT-6.1 Terra", "max", 1742, [1725, 1759]),
  row("E6", "GPT-6 Luna", "max", 1585, [1577, 1593]),
  row("E6", "Claude Sonnet 5.5", "xhigh", 1863, [1843, 1882]),
  row("E6", "Claude Sonnet 5.5", "high", 1818, [1803, 1834]),
  row("E6", "Claude Haiku 5.5", "high", 1631, [1617, 1644]),
  row("E6", "MiniMax-M3.1-Flash", "default", 1595, [1579, 1611]),
  row("E6", "GLM-5.4", "max", 1731, [1698, 1763]),
  row("E6", "GLM-5.3-Flash", "default", 1607, [1598, 1616]),
  row("E6", "Kimi K3.1 Pro", "max", 1706, [1690, 1721]),
  row("E7", "GPT-6.2 Sol", "max", 1244, [1185, 1303]),
  row("E7", "GPT-6.1 Sol", "max", 1282, [1257, 1307]),
  row("E7", "GPT-6.1 Sol", "medium", 1222, [1201, 1243]),
  row("E7", "GPT-6.1 Terra", "max", 1240, [1216, 1263]),
  row("E7", "GPT-6.1 Terra", "medium", 1119, [1107, 1130]),
  row("E7", "GPT-6 Luna", "max", 1072, [1062, 1081]),
  row("E7", "GPT-6 Luna", "medium", 1024, [1016, 1032]),
  row("E7", "Claude Sonnet 5.5", "max", 1321, [1257, 1386]),
  row("E7", "Claude Sonnet 5.5", "high", 1203, [1160, 1245]),
  row("E7", "Claude Haiku 5.5", "high", 1088, [1066, 1110]),
  row("E7", "MiniMax-M4", "default", 1226, [1187, 1264]),
  row("E7", "MiniMax-M3.1-Flash", "default", 1038, [1011, 1066]),
  row("E7", "GLM-5.4", "max", 1170, [1127, 1213]),
  row("E7", "GLM-5.3-Flash", "default", 1078, [1062, 1094]),
  row("E7", "Kimi K3.1 Pro", "max", 1153, [1130, 1176]),
  row("E8", "GPT-6.2 Sol", "max", 1208, [1180, 1236]),
  row("E8", "GPT-6.1 Sol", "max", 1194, [1181, 1207]),
  row("E8", "GPT-6.1 Sol", "medium", 1205, [1195, 1215]),
  row("E8", "GPT-6.1 Terra", "max", 1219, [1207, 1231]),
  row("E8", "GPT-6.1 Terra", "medium", 1193, [1187, 1199]),
  row("E8", "GPT-6 Luna", "max", 1116, [1110, 1122]),
  row("E8", "GPT-6 Luna", "medium", 1091, [1086, 1096]),
  row("E8", "Claude Sonnet 5.5", "max", 1229, [1203, 1255]),
  row("E8", "Claude Sonnet 5.5", "high", 1185, [1166, 1204]),
  row("E8", "Claude Haiku 5.5", "high", 1103, [1090, 1116]),
  row("E8", "MiniMax-M4", "default", 1207, [1188, 1226]),
  row("E8", "MiniMax-M3.1-Flash", "default", 1056, [1037, 1075]),
  row("E8", "GLM-5.4", "max", 1153, [1128, 1178]),
  row("E8", "GLM-5.3-Flash", "default", 1030, [1017, 1042]),
  row("E8", "Kimi K3.1 Pro", "max", 1132, [1118, 1146]),
  row("E9", "GPT-6.1 Sol", "max", 1289, [1280, 1299]),
  row("E9", "GPT-6.1 Terra", "max", 1266, [1254, 1278]),
  row("E9", "GPT-6 Luna", "max", 1235, [1227, 1244]),
  row("E9", "Claude Sonnet 5.5", "xhigh", 1264, [1254, 1273]),
  row("E9", "GLM-5.3-Flash", "default", 1274, [1269, 1279]),
  row("E10", "GPT-6.2 Sol", "max", 1436, [1417, 1455]),
  row("E10", "GPT-6.1 Sol", "max", 1452, [1441, 1464]),
  row("E10", "GPT-6.1 Terra", "max", 1450, [1435, 1465]),
  row("E10", "GPT-6 Luna", "max", 1409, [1403, 1415]),
  row("E10", "Claude Sonnet 5.5", "xhigh", 1461, [1451, 1472]),
  row("E10", "Claude Haiku 5.5", "high", 1360, [1349, 1370]),
  row("E10", "GLM-5.3-Flash", "default", 1437, [1430, 1444]),
  row("E10", "Kimi K3.1 Pro", "max", 1451, [1435, 1466]),
  row("E11", "GPT-6.2 Sol", "max", 1514, [1497, 1531]),
  row("E11", "GPT-6.1 Sol", "max", 1544, [1533, 1556]),
  row("E11", "GPT-6.1 Terra", "max", 1541, [1526, 1555]),
  row("E11", "GPT-6 Luna", "max", 1504, [1498, 1510]),
  row("E11", "Claude Sonnet 5.5", "xhigh", 1516, [1506, 1526]),
  row("E11", "Claude Haiku 5.5", "high", 1488, [1478, 1498]),
  row("E11", "GLM-5.3-Flash", "default", 1527, [1521, 1533]),
  row("E11", "Kimi K3.1 Pro", "max", 1535, [1520, 1550]),
]

/** The efforts MyPriors prices, from the highest to the lowest. */
export type CostEffort = "max" | "xhigh" | "high" | "medium"

/**
 * E2: the MyPriors subscription cost per task in USD (https://www.mypriors.com/models/<slug>,
 * "Effort and cost"), at the efforts it publishes. A model absent here has no published cost: it is
 * unknown, never estimated. GLM-5.4's single published figure (2.1) is API pricing, so it is left
 * out.
 */
export const COST: Readonly<Record<string, Readonly<Partial<Record<CostEffort, number>>>>> = {
  "GPT-6.2 Sol": { max: 0.053, xhigh: 0.038, high: 0.032, medium: 0.02 },
  "GPT-6.1 Sol": { max: 0.034, xhigh: 0.025, high: 0.018, medium: 0.011 },
  "GPT-6.1 Terra": { max: 0.019, xhigh: 0.011, high: 0.0065, medium: 0.0057 },
  "GPT-6 Luna": { max: 0.005, xhigh: 0.0046, high: 0.0025, medium: 0.0019 },
  "Claude Sonnet 5.5": { max: 0.016, xhigh: 0.0091, high: 0.0057, medium: 0.0034 },
  "Claude Haiku 5.5": { max: 0.0014, xhigh: 0.0006, high: 0.00042, medium: 0.00027 },
  "GLM-5.3-Flash": { max: 0.02 },
}

/** The route model ids and aliases, as the rows name the model. `undefined` models have no row. */
export const MODEL_NAME: Readonly<Record<string, string>> = {
  "gpt-6.2-sol": "GPT-6.2 Sol",
  "gpt-6.1-terra": "GPT-6.1 Terra",
  "gpt-6-luna": "GPT-6 Luna",
  sonnet: "Claude Sonnet 5.5",
  haiku: "Claude Haiku 5.5",
  "MiniMax-M4": "MiniMax-M4",
  "minimax-m4": "MiniMax-M4",
  "MiniMax-M3.1-Flash": "MiniMax-M3.1-Flash",
  "minimax-m3.1-flash": "MiniMax-M3.1-Flash",
  "glm-5.4": "GLM-5.4",
  "glm-5.3-flash": "GLM-5.3-Flash",
  "k3.1-pro": "Kimi K3.1 Pro",
}

/** The boards each role is judged on: the root and orchestration, visual, writing and code work. */
export const ROLE_BOARDS: Readonly<Record<RouteKey, ReadonlyArray<BoardId>>> = {
  root: ["E7", "E8"],
  "Explorer.map": ["E1"],
  "Explorer.lookup": ["E1"],
  "Explorer.trace": ["E1", "E11"],
  "Librarian.lookup": ["E1"],
  "Librarian.research": ["E10"],
  "Worker.mechanical": ["E1"],
  "Worker.implementation": ["E1", "E11"],
  "Worker.integration": ["E1", "E11"],
  "Worker.operations": ["E1"],
  "Worker.validation": ["E1"],
  "Worker.debugging": ["E1", "E11"],
  "Worker.visual": ["E5", "E6", "E9"],
  "Reviewer.visual": ["E5", "E6", "E9"],
  "Reviewer.code": ["E1", "E11"],
  "Reviewer.testing": ["E1", "E11"],
  "Reviewer.audit": ["E1", "E11"],
  "Reviewer.security": ["E1", "E11"],
  "Reviewer.artifact": ["E10"],
}

/** The light roles, chosen for quality per subscription dollar; every other role for quality. */
export const LIGHT_ROLES: ReadonlyArray<RouteKey> = [
  "Explorer.map",
  "Explorer.lookup",
  "Librarian.lookup",
  "Worker.mechanical",
  "Worker.operations",
  "Worker.validation",
]

/** The AA index a light role's model must reach at its best measured row to be a candidate. */
export const QUALITY_FLOOR = 30

/** Scores this close on E1, or intervals that overlap on an arena board, are a tie; cost decides. */
export const NEAR_TIE = 2

const EFFORT_ORDER = ["max", "xhigh", "high", "medium", "low", "default"] as const

/** The rows of a model on a board, the highest effort first. */
export const rowsOf = (model: string, board: BoardId): ReadonlyArray<Row> =>
  ROWS.filter((candidate) => candidate.model === model && candidate.board === board).toSorted(
    (a, b) =>
      EFFORT_ORDER.indexOf(a.effort as (typeof EFFORT_ORDER)[number]) -
      EFFORT_ORDER.indexOf(b.effort as (typeof EFFORT_ORDER)[number]),
  )

/**
 * The row that stands for a model at an effort on a board: the row at that effort, else the model's
 * highest-effort row (a `proxy`, since the board never ran that effort), else none.
 */
export const rowAt = (
  model: string,
  board: BoardId,
  effort: string,
): { readonly row: Row; readonly proxy: boolean } | undefined => {
  const rows = rowsOf(model, board)
  const exact = rows.find((candidate) => candidate.effort === effort)
  if (exact !== undefined) return { row: exact, proxy: false }
  const [first] = rows
  return first === undefined ? undefined : { row: first, proxy: true }
}

/** A measured E1 curve: one model's AA index at each effort on one harness. */
export interface EffortCurve {
  readonly vendor: string
  readonly harness: string
  readonly model: string
  readonly scores: Readonly<Record<string, number>>
}

/**
 * The measured E1 curves of the models AA ran at more than one effort (docs/routing-evidence.md,
 * E1). A model that AA ran only at max, with no {@link ComponentCurve} of its own, borrows the curve
 * of its vendor on its harness when exactly one exists ({@link proxyCurve}): Claude Code has Fable
 * 5.2 alone, while Codex has two that disagree (GPT-6.2 Sol and GPT-6.2 Astra), so Codex models
 * keep the rule without a curve.
 */
export const E1_CURVES: ReadonlyArray<EffortCurve> = [
  {
    vendor: "Anthropic",
    harness: "Claude Code",
    model: "Fable 5.2",
    scores: { xhigh: 58, high: 58, max: 56, medium: 53, low: 48 },
  },
  {
    vendor: "OpenAI",
    harness: "Codex",
    model: "GPT-6.2 Astra",
    scores: { max: 53, xhigh: 53, high: 52, medium: 49, low: 36 },
  },
  {
    vendor: "OpenAI",
    harness: "Codex",
    model: "GPT-6.2 Sol",
    scores: { xhigh: 50, max: 49, high: 47, medium: 45, low: 37 },
  },
]

/** The vendor and the AA harness each model's E1 rows were measured on. */
export const E1_HARNESS: Readonly<
  Record<string, { readonly vendor: string; readonly harness: string }>
> = {
  "GPT-6.2 Sol": { vendor: "OpenAI", harness: "Codex" },
  "GPT-6.1 Sol": { vendor: "OpenAI", harness: "Codex" },
  "GPT-6.1 Terra": { vendor: "OpenAI", harness: "Codex" },
  "GPT-6 Luna": { vendor: "OpenAI", harness: "Codex" },
  "Claude Sonnet 5.5": { vendor: "Anthropic", harness: "Claude Code" },
  "Claude Haiku 5.5": { vendor: "Anthropic", harness: "Claude Code" },
  "GLM-5.3-Flash": { vendor: "Z.ai", harness: "Pi" },
}

/** One effort of a {@link ComponentCurve}: the two index components AA ran at that effort. */
export interface ComponentScores {
  /** FrontierCode 2.0, in percent. */
  readonly frontierCode: number
  /** Terminal-Bench 4.1, in percent. */
  readonly terminalBench: number
}

/**
 * A model's own effort curve from AA's runs of two of the three Coding Agent Index components,
 * FrontierCode 2.0 and Terminal-Bench 4.1, at every effort (the model's AA page). The third
 * component, SWE-Atlas-QnA, is published only at max, so the curve is the mean of the two.
 */
export interface ComponentCurve {
  readonly model: string
  readonly url: string
  readonly scores: Readonly<Partial<Record<CostEffort | "low", ComponentScores>>>
}

/**
 * The component curves AA publishes for the models it ran on the Claude Code harness only at max
 * (docs/routing-evidence.md, E1), read 2026-12-10.
 */
export const COMPONENT_CURVES: ReadonlyArray<ComponentCurve> = [
  {
    model: "Claude Sonnet 5.5",
    url: "https://artificialanalysis.ai/models/claude-sonnet-5-5",
    scores: {
      max: { frontierCode: 41.9, terminalBench: 65.2 },
      xhigh: { frontierCode: 35.6, terminalBench: 56.6 },
      high: { frontierCode: 25.5, terminalBench: 43.9 },
      medium: { frontierCode: 11.0, terminalBench: 30.3 },
      low: { frontierCode: 7.1, terminalBench: 20.2 },
    },
  },
  {
    model: "Claude Haiku 5.5",
    url: "https://artificialanalysis.ai/models/claude-haiku-5-5",
    scores: {
      max: { frontierCode: 34.9, terminalBench: 33.3 },
      xhigh: { frontierCode: 29.9, terminalBench: 28.8 },
      high: { frontierCode: 23.2, terminalBench: 22.7 },
      medium: { frontierCode: 16.1, terminalBench: 15.2 },
      low: { frontierCode: 8.0, terminalBench: 12.6 },
    },
  },
]

/** The mean of the two components at one effort. */
export const componentMean = (scores: ComponentScores): number =>
  (scores.frontierCode + scores.terminalBench) / 2

/** A model's own {@link ComponentCurve}, or `undefined` where AA publishes none. */
export const componentCurve = (model: string): ComponentCurve | undefined =>
  COMPONENT_CURVES.find((curve) => curve.model === model)

/**
 * The curve a model measured only at max borrows for its other efforts: the one measured curve of
 * the same vendor on the same harness. `undefined` where the model has a measured curve of its own
 * or a {@link ComponentCurve}, or where the harness has none or several (the two Codex curves
 * disagree).
 */
export const proxyCurve = (model: string): EffortCurve | undefined => {
  if (componentCurve(model) !== undefined) return undefined
  const on = E1_HARNESS[model]
  const rows = rowsOf(model, "E1")
  if (on === undefined || rows.length === 0 || rows.some((candidate) => candidate.effort !== "max"))
    return undefined
  const same = E1_CURVES.filter(
    (curve) => curve.vendor === on.vendor && curve.harness === on.harness && curve.model !== model,
  )
  return same.length === 1 ? same[0] : undefined
}

/**
 * The E1 score of a model at an effort: its measured row, else (a model measured only at max) its
 * max row times its own {@link ComponentCurve}'s ratio of that effort to max, else times its
 * {@link proxyCurve}'s ratio, marked `proxy`.
 */
export const e1At = (
  model: string,
  effort: string,
): { readonly score: number; readonly proxy: boolean } | undefined => {
  const rows = rowsOf(model, "E1")
  const measured = rows.find((candidate) => candidate.effort === effort)
  if (measured !== undefined) return { score: measured.score, proxy: false }
  const own = componentCurve(model)
  if (own !== undefined) {
    const [top] = rows
    const at = own.scores[effort as CostEffort]
    const max = own.scores.max
    if (top === undefined || at === undefined || max === undefined || top.effort !== "max")
      return undefined
    return { score: (top.score * componentMean(at)) / componentMean(max), proxy: true }
  }
  const curve = proxyCurve(model)
  const [top] = rows
  const at = curve?.scores[effort]
  const max = curve?.scores.max
  if (top === undefined || at === undefined || max === undefined) return undefined
  return { score: (top.score * at) / max, proxy: true }
}

/** The MyPriors cost per task of a model at an effort, or `undefined` where none is published. */
export const costAt = (model: string, effort: string): number | undefined =>
  COST[model]?.[effort as CostEffort]

const dollars = (value: number): string => `$${value}`
const grouped = (value: number): string => Math.round(value).toLocaleString("en-US")
/** A score for display: a scaled proxy score keeps two decimals, a measured one is whole. */
const shown = (value: number): number => Number(value.toFixed(2))

/** The three evidence strings of one route. */
export interface RouteRecord {
  /** The quality rows on the role's boards, `E1 xhigh 50`, with `(max)` marking a proxy row. */
  readonly quality: string
  /** The cost row, or why there is none. */
  readonly cost: string
  /** The arithmetic that joins quality and cost, or `n/a`. */
  readonly arithmetic: string
}

/**
 * The record of one route: its quality rows on the role's boards, its MyPriors cost row and, where
 * the AA row and the cost exist for the same effort, the AA points per dollar. A row at a different
 * effort than the route's is shown with that effort in brackets, as a proxy.
 */
export const recordFor = (key: RouteKey, model: string, effort: string): RouteRecord => {
  const name = MODEL_NAME[model]
  if (name === undefined)
    return {
      quality: "no board row",
      cost: "unknown: no published cost per task",
      arithmetic: "n/a",
    }
  const e1 = e1At(name, effort)
  const quality = ROLE_BOARDS[key]
    .map((board) => {
      if (board === "E1" && e1 !== undefined)
        return `E1 ${e1.proxy ? "(proxy) " : ""}${shown(e1.score)}`
      const found = rowAt(name, board, effort)
      if (found === undefined) return `${board} none`
      return `${board} ${found.proxy ? `(${found.row.effort}) ` : ""}${found.row.score}`
    })
    .join("; ")
  const cost = costAt(name, effort)
  const aa = rowAt(name, "E1", effort)
  const proxyCost = aa === undefined ? undefined : costAt(name, aa.row.effort)
  return {
    quality,
    cost:
      cost !== undefined
        ? `E2 ${dollars(cost)} at ${effort}`
        : COST[name] === undefined
          ? "unknown: no published cost per task"
          : `E2 none at ${effort}`,
    arithmetic: !ROLE_BOARDS[key].includes("E1")
      ? "n/a"
      : e1 !== undefined
        ? cost === undefined
          ? "n/a"
          : `${e1.proxy ? "(proxy) " : ""}${shown(e1.score)} / ${cost} = ${grouped(e1.score / cost)} per $`
        : aa === undefined || proxyCost === undefined
          ? "n/a"
          : `(${aa.row.effort} row) ${aa.row.score} / ${proxyCost} = ${grouped(aa.row.score / proxyCost)} per $`,
  }
}

/**
 * AA index points per subscription dollar at an effort: the E1 score ({@link e1At}, a proxy where
 * the model was measured only at max) over the E2 cost, or `undefined` without both.
 */
export const pointsPerDollar = (model: string, effort: string): number | undefined => {
  const aa = e1At(model, effort)
  const cost = costAt(model, effort)
  return aa === undefined || cost === undefined ? undefined : aa.score / cost
}

/** Whether two rows of a board are apart: E1 by more than {@link NEAR_TIE}, arena rows by interval. */
const apart = (a: Row, b: Row): boolean =>
  a.interval === undefined || b.interval === undefined
    ? Math.abs(a.score - b.score) > NEAR_TIE
    : a.interval[0] > b.interval[1] || b.interval[0] > a.interval[1]

/**
 * The model that leads the role's boards between two candidates, from their highest-effort rows: a
 * board is won by the model whose interval (E1: two points) clears the other's, the model with more
 * wins leads, and a tie falls to the cheaper model at that row (E2). `undefined` where the data
 * does not separate them or one has no cost.
 */
export const dataLeader = (
  boards: ReadonlyArray<BoardId>,
  first: string,
  second: string,
): string | undefined => {
  let lead = 0
  for (const board of boards) {
    const a = rowsOf(first, board)[0]
    const b = rowsOf(second, board)[0]
    if (a === undefined || b === undefined) continue
    if (apart(a, b)) lead += a.score > b.score ? 1 : -1
  }
  if (lead !== 0) return lead > 0 ? first : second
  const costFirst = costAt(first, "max")
  const costSecond = costAt(second, "max")
  if (costFirst === undefined || costSecond === undefined || costFirst === costSecond)
    return undefined
  return costFirst < costSecond ? first : second
}

/**
 * The efforts a role's effort is chosen from, the highest first. `max` is priced (E2) but never a
 * candidate: past xhigh the returns diminish, and max takes away a model's room to think less on an
 * easy step, at several times the cost.
 */
export const EFFORT_CHOICES: ReadonlyArray<CostEffort> = ["xhigh", "high", "medium"]

/**
 * The model whose quality the light roles' cheap model stands in for on its harness: the heavy
 * roles' model. A model missing here is its own (Codex runs Sol for both).
 */
export const QUALITY_MODEL: Readonly<Record<string, string>> = {
  "Claude Haiku 5.5": "Claude Sonnet 5.5",
}

/** One effort of a model with its E1 score ({@link e1At}), E2 cost and points per dollar. */
export interface EffortOption {
  readonly effort: CostEffort
  readonly score: number
  /** True where the score is scaled from a curve, not measured. */
  readonly proxy: boolean
  readonly cost: number
  readonly perDollar: number
}

/** The efforts of a model that have both an E1 score and an E2 cost, the highest first. */
export const effortOptions = (model: string): ReadonlyArray<EffortOption> =>
  EFFORT_CHOICES.flatMap((effort) => {
    const aa = e1At(model, effort)
    const cost = costAt(model, effort)
    return aa === undefined || cost === undefined
      ? []
      : [{ effort, score: aa.score, proxy: aa.proxy, cost, perDollar: aa.score / cost }]
  })

/** The effort the evidence picks for a role and a model, with the rule that picked it. */
export interface EffortChoice {
  readonly effort: CostEffort
  readonly rule: string
}

const cheapest = (options: ReadonlyArray<EffortOption>): EffortOption | undefined =>
  options.toSorted((a, b) => a.cost - b.cost)[0]

/**
 * The effort of a model for a role, from the evidence, or `undefined` where the data does not
 * separate efforts (the model has no E1 curve, measured or proxy, or no cost), so the highest
 * effort the harness runs it at stays.
 *
 * - A board of the role where the model has arena rows at two or more efforts decides first: the
 *   efforts whose intervals overlap the best row's stay, and the cheapest of them wins.
 * - Otherwise the E1 curve decides, over {@link EFFORT_CHOICES} (never max). A light role, whose
 *   model's best measured row reaches {@link QUALITY_FLOOR}, starts at the cheapest effort and
 *   steps up while each step's extra points per extra dollar are at least the best points per
 *   dollar of its {@link QUALITY_MODEL}: raising the cheap model's effort is then a cheaper way to
 *   buy quality than handing the work to the stronger model. Any other role takes the best score,
 *   with the cheapest effort within {@link NEAR_TIE} of it.
 */
export const effortChoice = (key: RouteKey, model: string): EffortChoice | undefined => {
  const options = effortOptions(model)
  const priced = new Set<string>(options.map((option) => option.effort))
  const contrasts = ROLE_BOARDS[key]
    .filter((board) => board !== "E1")
    .map((board) => ({
      board,
      rows: rowsOf(model, board).filter((candidate) => priced.has(candidate.effort)),
    }))
    .filter(({ rows }) => rows.length >= 2)
  if (contrasts.length > 0) {
    const stay = options.filter(
      (option) =>
        contrasts.some(({ rows }) =>
          rows.some((candidate) => candidate.effort === option.effort),
        ) &&
        contrasts.every(({ rows }) => {
          const own = rows.find((candidate) => candidate.effort === option.effort)
          const [best] = rows
          return own === undefined || best === undefined || !apart(own, best)
        }),
    )
    const pick = cheapest(stay)
    if (pick === undefined) return undefined
    const boards = contrasts.map(({ board }) => board).join(", ")
    return {
      effort: pick.effort,
      rule:
        stay.length === 1
          ? `${boards} measure ${model}'s efforts apart: ${pick.effort} alone leads`
          : `${boards} overlap at ${stay.map(({ effort }) => effort).join(", ")}: cheapest ${pick.effort}`,
    }
  }
  if (options.length < 2) return undefined
  if (LIGHT_ROLES.includes(key)) {
    const floor = Math.max(...rowsOf(model, "E1").map(({ score }) => score))
    if (floor < QUALITY_FLOOR) return undefined
    const reference = effortOptions(QUALITY_MODEL[model] ?? model)
    if (reference.length === 0) return undefined
    const price = Math.max(...reference.map(({ perDollar }) => perDollar))
    const ascending = options.toSorted((a, b) => a.cost - b.cost)
    let pick = ascending[0]
    const steps: Array<string> = []
    for (const next of ascending.slice(1)) {
      if (pick === undefined) break
      const marginal = (next.score - pick.score) / (next.cost - pick.cost)
      steps.push(`${pick.effort} to ${next.effort} ${grouped(marginal)}`)
      if (marginal < price) break
      pick = next
    }
    return pick === undefined
      ? undefined
      : {
          effort: pick.effort,
          rule: `light: step up while a step buys at least ${grouped(price)} points per dollar, ${QUALITY_MODEL[model] ?? model}'s best (${steps.join(", ")}); best measured row ${floor} reaches the floor ${QUALITY_FLOOR}`,
        }
  }
  const best = Math.max(...options.map(({ score }) => score))
  const tied = options.filter(({ score }) => score >= best - NEAR_TIE)
  const pick = cheapest(tied)
  return pick === undefined
    ? undefined
    : {
        effort: pick.effort,
        rule: `E1 best ${shown(best)}; within ${NEAR_TIE} of it: ${tied.map(({ effort, score }) => `${effort} ${shown(score)}`).join(", ")}; cheapest ${pick.effort}`,
      }
}

/** The effort the evidence picks for a role and a model, or `undefined` ({@link effortChoice}). */
export const derivedEffort = (key: RouteKey, model: string): CostEffort | undefined =>
  effortChoice(key, model)?.effort

/** One route to record: a role key with the model and effort it runs. */
export interface RecordedRoute {
  readonly key: RouteKey
  readonly model: string
  readonly effort: string
}

/** Markdown for the record table of one harness: each role's route with its evidence strings. */
export const renderRecordTable = (routes: ReadonlyArray<RecordedRoute>): string =>
  [
    "| Role | Model | Effort | Boards | Quality | Cost | Arithmetic |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...routes.map(({ key, model, effort }) => {
      const { quality, cost, arithmetic } = recordFor(key, model, effort)
      return `| ${key} | ${model} | ${effort} | ${ROLE_BOARDS[key].join(", ")} | ${quality} | ${cost} | ${arithmetic} |`
    }),
  ].join("\n")

/** Markdown for the quality rows of every board, the highest score first. */
export const renderBoards = (): string =>
  (Object.keys(BOARDS) as ReadonlyArray<BoardId>)
    .map((id) => {
      const { name, url, date } = BOARDS[id]
      const rows = ROWS.filter((candidate) => candidate.board === id).toSorted(
        (a, b) => b.score - a.score,
      )
      return [
        `#### ${id}: ${name}`,
        "",
        `${url}, dated ${date}, read 2026-12-07.`,
        "",
        "| Model | Effort | Score | Interval |",
        "| --- | --- | --- | --- |",
        ...rows.map(
          ({ model, effort, score, interval }) =>
            `| ${model} | ${effort} | ${score} | ${interval === undefined ? "none" : `${interval[0]} to ${interval[1]}`} |`,
        ),
      ].join("\n")
    })
    .join("\n\n")

/** Markdown for the cost table (E2): the models with a published cost, one column per effort. */
export const renderCosts = (): string =>
  [
    "| Model | max | xhigh | high | medium |",
    "| --- | --- | --- | --- | --- |",
    ...Object.entries(COST).map(([model, byEffort]) => {
      const cell = (effort: CostEffort): string => {
        const value = byEffort[effort]
        return value === undefined ? "none" : dollars(value)
      }
      return `| ${model} | ${cell("max")} | ${cell("xhigh")} | ${cell("high")} | ${cell("medium")} |`
    }),
  ].join("\n")

/**
 * Markdown for the Claude Code effort computation (E4 per effort for each model, and the effort
 * each role takes), generated from the rows, each model's component curve and the costs.
 */
export const renderEfforts = (): string => {
  const models = ["haiku", "sonnet"] as const
  const perModel = models.map((alias) => {
    const name = MODEL_NAME[alias] ?? alias
    const curve = proxyCurve(name)
    const own = componentCurve(name)
    return [
      `#### ${name}`,
      "",
      own !== undefined
        ? `E1 measured at max only; the other efforts scale its max row by the model's own curve, the mean of FrontierCode 2.0 and Terminal-Bench 4.1 that AA ran at each effort (${own.url}: ${Object.entries(
            own.scores,
          )
            .map(
              ([effort, scores]) =>
                `${effort} ${scores.frontierCode} and ${scores.terminalBench}, mean ${shown(componentMean(scores))}`,
            )
            .join(
              "; ",
            )}): score = max row × mean[effort] / mean[max]. SWE-Atlas-QnA, the third component, is published at max only. Proxy values are marked.`
        : curve === undefined
          ? "No proxy curve."
          : `E1 measured at max only; the other efforts scale its max row by the ${curve.model} curve (${Object.entries(
              curve.scores,
            )
              .map(([effort, score]) => `${effort} ${score}`)
              .join(
                ", ",
              )}) on ${curve.harness}: score = max row × curve[effort] / curve[max]. Proxy values are marked.`,
      "",
      "| Effort | E1 score | E2 cost | Points per dollar |",
      "| --- | --- | --- | --- |",
      ...effortOptions(name).map(
        ({ effort, score, proxy, cost, perDollar }) =>
          `| ${effort} | ${proxy ? "(proxy) " : ""}${shown(score)} | ${dollars(cost)} | ${grouped(perDollar)} |`,
      ),
    ].join("\n")
  })
  const groups = new Map<string, { roles: string[]; line: string }>()
  for (const { roleTask, model } of ROUTES) {
    const choice = effortChoice(roleTask, MODEL_NAME[model] ?? model)
    const line = `${model} | ${choice?.effort ?? "none"} | ${choice?.rule ?? "no curve"}`
    const group = groups.get(line) ?? { roles: [], line }
    group.roles.push(roleTask)
    groups.set(line, group)
  }
  const perRole = [
    "| Roles | Model | Effort | Rule |",
    "| --- | --- | --- | --- |",
    ...[...groups.values()].map(({ roles, line }) => `| ${roles.join(", ")} | ${line} |`),
  ].join("\n")
  return [...perModel, "#### Per role", perRole].join("\n\n")
}

/** What each provider is called in the docs. */
const PROVIDER_LABEL: Readonly<Record<PiProvider, string>> = {
  "openai-codex": "Codex",
  minimax: "MiniMax",
  zai: "Z.ai",
  "kimi-coding-global": "Kimi",
  "opencode-go": "OpenCode Go",
}

const basisText = (basis: Basis): string =>
  basis.kind === "evidence"
    ? basis.row
    : `Maintainer ${basis.point}${basis.evidence === undefined ? "" : `. ${basis.evidence}`}`

/** Markdown for the per-domain provider orders: each domain's roles, order and the basis per entry. */
export const renderOrders = (): string =>
  (Object.keys(DOMAIN_ORDER) as ReadonlyArray<Domain>)
    .map((domain) => {
      const roles = (Object.keys(ROLE_DOMAIN) as ReadonlyArray<keyof typeof ROLE_DOMAIN>).filter(
        (role) => ROLE_DOMAIN[role] === domain,
      )
      return [
        `#### ${domain}`,
        "",
        domain === "orchestration" ? "The root." : `Roles: ${roles.join(", ")}.`,
        "",
        ...DOMAIN_ORDER[domain].map(
          (entry, index) =>
            `${index + 1}. ${PROVIDER_LABEL[entry.provider]}: ${basisText(entry.basis)}`,
        ),
      ].join("\n")
    })
    .join("\n\n")

/** The record tables of every harness, each under a heading, from the route tables in use. */
export const renderRecords = (): string => {
  const pi = (provider: PiProvider): ReadonlyArray<RecordedRoute> =>
    (
      Object.entries(PROVIDER_ROUTES[provider]) as ReadonlyArray<
        [RouteKey, { model: string; thinking: string }]
      >
    ).map(([key, { model, thinking }]) => ({ key, model, effort: thinking }))
  return [
    [
      "Pi, provider `openai-codex`, and native Codex (`agents/*.toml` runs the same rows)",
      pi("openai-codex"),
    ],
    [
      "Claude Code (the root is the session's own model, outside the table)",
      ROUTES.map(({ roleTask, model, effort }) => ({ key: roleTask, model, effort })),
    ],
    ["Pi, provider `minimax`", pi("minimax")],
    ["Pi, provider `zai`", pi("zai")],
    ["Pi, provider `kimi-coding-global`", pi("kimi-coding-global")],
    ["Pi, provider `opencode-go`", pi("opencode-go")],
  ]
    .map(
      ([title, routes]) =>
        `#### ${title as string}\n\n${renderRecordTable(routes as ReadonlyArray<RecordedRoute>)}`,
    )
    .join("\n\n")
}
