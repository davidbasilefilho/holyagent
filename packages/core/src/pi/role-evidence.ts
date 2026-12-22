import { PROVIDER_ROUTES, type PiProvider, type RouteKey } from "../config/schema.ts"
import { Effort, type Route, ROUTES, Tier, TIER_EFFORTS, TIER_MODELS } from "../domain/route.ts"
import {
  CODING_INDEX,
  COMPONENTS,
  type Basis as ScoreBasis,
  type EffortIndex,
} from "../routing/coding-index.ts"
import {
  BENCHMARKS,
  COMPONENT_ROWS,
  COST_ROWS,
  INDEX_ROWS,
  JOINED_ROWS,
  type Benchmark,
  componentScore,
  computedIndex,
  subscriptionCost,
} from "../routing/primary-data.ts"
import { DOMAIN_ORDER, ROLE_DOMAIN, type Basis, type Domain } from "./domains.ts"

/**
 * The evidence behind each role's model and effort and documented in
 * docs/reference/routing-evidence.md: the routing dataset (`../routing/primary-data.ts`, read
 * 2026-12-22: the Coding Agent Index at max and FrontierCode 2.0 per level from their publishers,
 * MyPriors' subscription cost per task), the index at every effort with its estimates marked
 * (`../routing/coding-index.ts`, which picks the effort of the Claude Code tiers), the arena.ai
 * boards (read 2026-12-07) and the board each role is judged on. The arena rows are the models
 * routed when the boards were read plus GPT-6.1 Sol, which the conflicts cite; the boards have not
 * been read again for Opus 5.6 and Sonnet 5.6, so those have no row. The full boards are in the
 * docs.
 */

/**
 * A quality board. `E1` is the Coding Agent Index at max (the three components, each from its own
 * publisher, averaged by AA's method), `E12` is FrontierCode 2.0 at every level, one of the index's
 * three components, and `E5` to `E11` are arena.ai boards.
 */
export type BoardId = "E1" | "E12" | "E5" | "E6" | "E7" | "E8" | "E9" | "E10" | "E11"

/** What one board is, where it comes from and when it was read. */
export interface Board {
  readonly name: string
  readonly url: string
  /** The date the board shows, or the retrieval date where it shows none. */
  readonly date: string
}

/** The arena.ai boards, by evidence label. */
export type ArenaBoardId = Exclude<BoardId, "E1" | "E12">

/** The quality boards, by evidence label. */
export const BOARDS: Readonly<Record<BoardId, Board>> = {
  E1: {
    name: "Coding Agent Index at max (AA's method on the components' primary sources)",
    url: "https://artificialanalysis.ai/methodology/coding-agents-benchmarking",
    date: "2026-12-22",
  },
  E12: {
    name: "FrontierCode 2.0 per reasoning level (1 of 3 components of E1)",
    url: "https://cognition.com/frontiercode",
    date: "2026-12-22",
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
  /** The board's interval, where it publishes one (the dataset's boards, E1 and E12, have none). */
  readonly interval?: readonly [number, number]
}

const row = (
  board: ArenaBoardId,
  model: string,
  effort: string,
  score: number,
  interval?: readonly [number, number],
): Row =>
  interval === undefined
    ? { board, model, effort, score }
    : { board, model, effort, score, interval }

/**
 * The arena.ai rows of the models routed on 2026-12-07 (E5 to E11, dated 2026-11-22 to 2026-12-04).
 * They hold the 5.5 Claude models, which no tier runs now, and none of the 5.6 ones.
 */
export const ROWS: ReadonlyArray<Row> = [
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

/** The efforts MyPriors prices, from the highest. */
export type CostEffort = "max" | "xhigh" | "high" | "medium" | "low"

/** Where a model sits in the routing dataset: the dataset's name for it and its measured harness. */
export interface DatasetModel {
  readonly model: string
  /**
   * The harness the model's components were measured on. A model with none has no harness on which
   * all of its components exist, so it has no index and no FrontierCode level of its own here.
   */
  readonly harness?: string
}

/**
 * The routed and cited models as the dataset (`../routing/data/`) names them. A model absent here
 * has no dataset row at all (MiniMax M3.1 Flash, GLM-5.4): its quality and cost are unknown, never
 * estimated. Kimi K3.1 Pro, GLM-5.3-Flash and MiniMax M4 are present for their cost rows, which are
 * `missing` at most efforts, and have no harness: no harness holds all three components of the
 * index for them. Fable 5.2 and the 5.5 Claude models are not routed; they are here for the root's
 * effort (`ROOT_EFFORTS`) and for the comparison with the tiers before the 5.6 models.
 */
export const DATASET: Readonly<Record<string, DatasetModel>> = {
  "GPT-6.3 Astra": { model: "GPT-6.3 Astra", harness: "Codex" },
  "GPT-6.2 Sol": { model: "GPT-6.2 Sol", harness: "Codex" },
  "GPT-6.1 Sol": { model: "GPT-6.1 Sol", harness: "Codex" },
  "GPT-6.1 Terra": { model: "GPT-6.1 Terra", harness: "Codex" },
  "GPT-6 Luna": { model: "GPT-6 Luna", harness: "Codex" },
  "Claude Opus 5.6": { model: "Opus 5.6", harness: "Claude Code" },
  "Claude Sonnet 5.6": { model: "Sonnet 5.6", harness: "Claude Code" },
  "Claude Sonnet 5.5": { model: "Sonnet 5.5", harness: "Claude Code" },
  "Claude Haiku 5.5": { model: "Haiku 5.5", harness: "Claude Code" },
  "Claude Opus 5.5": { model: "Opus 5.5", harness: "Claude Code" },
  "Claude Fable 5.2": { model: "Fable 5.2", harness: "Claude Code" },
  "GLM-5.3-Flash": { model: "GLM-5.3-Flash" },
  "Kimi K3.1 Pro": { model: "Kimi K3.1 Pro" },
  "MiniMax-M4": { model: "MiniMax M4" },
}

/**
 * E1: the model's Coding Agent Index at max, the equal-weight mean of FrontierCode 2.0,
 * Terminal-Bench 4.1 and SWE-Atlas-QnA from their publishers on one harness, or `undefined` where a
 * component or the harness is missing. Terminal-Bench 4.1 and SWE-Atlas-QnA publish only max, so no
 * other effort has a measured index; {@link indexAt} gives the estimates.
 */
export const indexAtMax = (model: string): number | undefined => {
  const found = DATASET[model]
  return found?.harness === undefined ? undefined : computedIndex(found.harness, found.model, "max")
}

/**
 * E13: the model's Coding Agent Index at an effort, marked `estimated` where a component is, or
 * `undefined` where the data allows no estimate.
 */
export const indexAt = (model: string, effort: string): EffortIndex | undefined => {
  const found = DATASET[model]
  return found?.harness === undefined
    ? undefined
    : CODING_INDEX.at(found.harness, found.model, effort)
}

/**
 * E12: the model's FrontierCode 2.0 score (Cognition's leaderboard, "All reasoning levels") at an
 * effort, or `undefined` where Cognition has no such row. It is one of the index's three
 * components, and the only one measured at every level, so it is the signal that chooses an
 * effort.
 */
export const frontierCodeAt = (model: string, effort: string): number | undefined => {
  const found = DATASET[model]
  return found?.harness === undefined
    ? undefined
    : componentScore(found.harness, found.model, effort, BENCHMARKS.frontierCode)
}

/**
 * E2: the MyPriors subscription cost per task in USD at an effort, or `undefined` where the page
 * publishes none. Unknown is never estimated.
 */
export const costAt = (model: string, effort: string): number | undefined => {
  const found = DATASET[model]
  return found === undefined ? undefined : subscriptionCost(found.model, effort)
}

/** The route model ids and aliases, as the rows name the model. `undefined` models have no row. */
export const MODEL_NAME: Readonly<Record<string, string>> = {
  "gpt-6.3-astra": "GPT-6.3 Astra",
  "gpt-6.2-sol": "GPT-6.2 Sol",
  "gpt-6.1-terra": "GPT-6.1 Terra",
  "gpt-6-luna": "GPT-6 Luna",
  opus: "Claude Opus 5.6",
  sonnet: "Claude Sonnet 5.6",
  "MiniMax-M4": "MiniMax-M4",
  "minimax-m4": "MiniMax-M4",
  "MiniMax-M3.1-Flash": "MiniMax-M3.1-Flash",
  "minimax-m3.1-flash": "MiniMax-M3.1-Flash",
  "glm-5.4": "GLM-5.4",
  "glm-5.3-flash": "GLM-5.3-Flash",
  "k3.1-pro": "Kimi K3.1 Pro",
}

/**
 * The boards each role is judged on: the root and orchestration, visual, writing and code work. A
 * role that lists E1 picks its model on it and shows E12 beside it, the FrontierCode level that
 * picks its effort ({@link effortChoice}). The Claude Code tiers are chosen on E13 instead ({@link
 * tierChoice}).
 */
export const ROLE_BOARDS: Readonly<Record<RouteKey, ReadonlyArray<BoardId>>> = {
  root: ["E7", "E8"],
  "Explorer.map": ["E1", "E12"],
  "Explorer.lookup": ["E1", "E12"],
  "Explorer.trace": ["E1", "E12", "E11"],
  "Librarian.lookup": ["E1", "E12"],
  "Librarian.research": ["E10"],
  "Worker.mechanical": ["E1", "E12"],
  "Worker.implementation": ["E1", "E12", "E11"],
  "Worker.integration": ["E1", "E12", "E11"],
  "Worker.operations": ["E1", "E12"],
  "Worker.validation": ["E1", "E12"],
  "Worker.debugging": ["E1", "E12", "E11"],
  "Worker.visual": ["E5", "E6", "E9"],
  "Reviewer.visual": ["E5", "E6", "E9"],
  "Reviewer.code": ["E1", "E12", "E11"],
  "Reviewer.testing": ["E1", "E12", "E11"],
  "Reviewer.audit": ["E1", "E12", "E11"],
  "Reviewer.security": ["E1", "E12", "E11"],
  "Reviewer.artifact": ["E10"],
}

/**
 * The light roles of Pi and Codex, chosen for quality per subscription dollar; every other role is
 * chosen for quality.
 */
export const LIGHT_ROLES: ReadonlyArray<RouteKey> = [
  "Explorer.map",
  "Explorer.lookup",
  "Librarian.lookup",
  "Worker.mechanical",
  "Worker.operations",
  "Worker.validation",
]

/**
 * The index at max (E1) a light role's model must reach to be a candidate. It is a threshold on
 * this dataset's own computed index, not on AA's published scale (the two differ by up to 14
 * points, see routing-evidence.md). 30 still works because the computed values nearest to it are
 * GPT-6 Luna's 29.57 below and GPT-6.2 Sol's 55.52 above, the lowest index a routed model has on
 * its harness, so any floor above 29.57 and up to 55.52 keeps the same candidates. A refresh that
 * moves Luna past the floor fails the "GPT-6 Luna is below the index floor" test in
 * routing-evidence.test.ts; move the floor then.
 */
export const QUALITY_FLOOR = 30

/** Scores this close on E1 or E12, or intervals that overlap on an arena board, are a tie. */
export const NEAR_TIE = 2

const EFFORT_ORDER = ["max", "xhigh", "high", "medium", "low", "default"] as const

/**
 * The rows of a model on a board, the highest effort first. E1 has one row, the index at max; E12
 * is read per level with {@link frontierCodeAt}, so it has no rows here.
 */
export const rowsOf = (model: string, board: BoardId): ReadonlyArray<Row> => {
  if (board === "E12") return []
  if (board === "E1") {
    const score = indexAtMax(model)
    return score === undefined ? [] : [{ board, model, effort: "max", score }]
  }
  return ROWS.filter(
    (candidate) => candidate.model === model && candidate.board === board,
  ).toSorted(
    (a, b) =>
      EFFORT_ORDER.indexOf(a.effort as (typeof EFFORT_ORDER)[number]) -
      EFFORT_ORDER.indexOf(b.effort as (typeof EFFORT_ORDER)[number]),
  )
}

/**
 * The row to show for a model at an effort on a board: the row at that effort, else the model's
 * highest-effort row, flagged `otherEffort` because the board never ran that effort, else none. It
 * only labels a record: no effort is chosen from a row of another effort.
 */
export const rowAt = (
  model: string,
  board: BoardId,
  effort: string,
): { readonly row: Row; readonly otherEffort: boolean } | undefined => {
  const rows = rowsOf(model, board)
  const exact = rows.find((candidate) => candidate.effort === effort)
  if (exact !== undefined) return { row: exact, otherEffort: false }
  const [first] = rows
  return first === undefined ? undefined : { row: first, otherEffort: true }
}

const dollars = (value: number): string => `$${value}`
const grouped = (value: number): string => Math.round(value).toLocaleString("en-US")
const shown = (value: number): number => Number(value.toFixed(2))

/** The three evidence strings of one route. */
export interface RouteRecord {
  /** The quality rows on the role's boards, `E1 60.12 at max; E12 36.5 (1 of 3 components)`. */
  readonly quality: string
  /** The cost row, or why there is none. */
  readonly cost: string
  /** The arithmetic that joins quality and cost, or `n/a`. */
  readonly arithmetic: string
}

/**
 * The record of one route: its quality rows on the role's boards, its MyPriors cost row and, where
 * the role's boards carry FrontierCode (E12) and the cost exists for the same effort, FrontierCode
 * points per dollar. An arena row of a different effort than the route's is shown with that effort
 * in brackets.
 */
export const recordFor = (key: RouteKey, model: string, effort: string): RouteRecord => {
  const name = MODEL_NAME[model]
  if (name === undefined)
    return {
      quality: "no board row",
      cost: "unknown: no published cost per task",
      arithmetic: "n/a",
    }
  const fc = frontierCodeAt(name, effort)
  const quality = ROLE_BOARDS[key]
    .map((board) => {
      if (board === "E1") {
        const index = indexAtMax(name)
        return index === undefined ? "E1 none" : `E1 ${index} at max`
      }
      if (board === "E12") return fc === undefined ? "E12 none" : `E12 ${fc} (1 of 3 components)`
      const found = rowAt(name, board, effort)
      if (found === undefined) return `${board} none`
      return `${board} ${found.otherEffort ? `(${found.row.effort}) ` : ""}${found.row.score}`
    })
    .join("; ")
  const cost = costAt(name, effort)
  const priced = costAt(name, "max") !== undefined || EFFORT_CHOICES.some((e) => costAt(name, e))
  return {
    quality,
    cost:
      cost !== undefined
        ? `E2 ${dollars(cost)} at ${effort}`
        : priced
          ? `E2 none at ${effort}`
          : "unknown: no published cost per task",
    arithmetic:
      !ROLE_BOARDS[key].includes("E12") || fc === undefined || cost === undefined
        ? "n/a"
        : `FrontierCode ${fc} / ${cost} = ${grouped(fc / cost)} per $`,
  }
}

/**
 * FrontierCode 2.0 points (one of the index's three components) per subscription dollar at an
 * effort: the E12 score over the E2 cost, or `undefined` without both.
 */
export const pointsPerDollar = (model: string, effort: string): number | undefined => {
  const score = frontierCodeAt(model, effort)
  const cost = costAt(model, effort)
  return score === undefined || cost === undefined ? undefined : score / cost
}

/** Whether two rows of a board are apart: E1 by more than {@link NEAR_TIE}, arena rows by interval. */
const apart = (a: Row, b: Row): boolean =>
  a.interval === undefined || b.interval === undefined
    ? Math.abs(a.score - b.score) > NEAR_TIE
    : a.interval[0] > b.interval[1] || b.interval[0] > a.interval[1]

/**
 * The model that leads the role's boards between two candidates, from their highest-effort rows: a
 * board is won by the model whose interval (E1: two points) clears the other's, the model with more
 * wins leads, and a tie falls to the cheaper model at that row (E2). A model without a row on a
 * board (GPT-6.1 Terra has no component on E1) does not take part in it. `undefined` where the data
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

/** One effort of a model with its score (E12 or E13), its E2 cost and its points per dollar. */
export interface EffortOption {
  readonly effort: CostEffort
  readonly score: number
  readonly cost: number
  readonly perDollar: number
}

/** The efforts of a model that have both an E12 score and an E2 cost, the highest first. */
export const effortOptions = (model: string): ReadonlyArray<EffortOption> =>
  EFFORT_CHOICES.flatMap((effort) => {
    const score = frontierCodeAt(model, effort)
    const cost = costAt(model, effort)
    return score === undefined || cost === undefined
      ? []
      : [{ effort, score, cost, perDollar: score / cost }]
  })

/** The effort the evidence picks for a role and a model, with the rule that picked it. */
export interface EffortChoice {
  readonly effort: CostEffort
  readonly rule: string
}

const cheapest = (options: ReadonlyArray<EffortOption>): EffortOption | undefined =>
  options.toSorted((a, b) => a.cost - b.cost)[0]

/**
 * The step rule over a model's options: from the cheapest effort up while a step's extra points per
 * extra dollar reach the best points per dollar of the model itself (`price`).
 */
const stepChoice = (
  options: ReadonlyArray<EffortOption>,
):
  | { readonly effort: CostEffort; readonly price: number; readonly steps: ReadonlyArray<string> }
  | undefined => {
  const price = Math.max(...options.map(({ perDollar }) => perDollar))
  const ascending = options.toSorted((a, b) => a.cost - b.cost)
  let [pick] = ascending
  const steps: Array<string> = []
  for (const next of ascending.slice(1)) {
    if (pick === undefined) break
    const marginal = (next.score - pick.score) / (next.cost - pick.cost)
    steps.push(`${pick.effort} to ${next.effort} ${grouped(marginal)}`)
    if (marginal < price) break
    pick = next
  }
  return pick === undefined ? undefined : { effort: pick.effort, price, steps }
}

/** How a rule shows a score of the board it reads, and what it calls the best of them. */
interface ScoreText {
  readonly best: (score: number) => string
  readonly each: (score: number) => string
}

const FRONTIER_CODE_TEXT: ScoreText = {
  best: (score) => `E12 best ${shown(score)} (1 of 3 components)`,
  each: (score) => String(shown(score)),
}

/** The heavy rule over a model's options: the cheapest effort within {@link NEAR_TIE} of the best. */
const heavyChoice = (
  options: ReadonlyArray<EffortOption>,
  text: ScoreText = FRONTIER_CODE_TEXT,
): EffortChoice | undefined => {
  const best = Math.max(...options.map(({ score }) => score))
  const tied = options.filter(({ score }) => score >= best - NEAR_TIE)
  const pick = cheapest(tied)
  return pick === undefined
    ? undefined
    : {
        effort: pick.effort,
        rule: `${text.best(best)}; within ${NEAR_TIE} of it: ${tied.map(({ effort, score }) => `${effort} ${text.each(score)}`).join(", ")}; cheapest ${pick.effort}`,
      }
}

const TIER_CANDIDATES: ReadonlyArray<CostEffort> = Effort.literals

/** An index as the docs show it: one decimal and the mark of an estimate, or as it was measured. */
const indexText = ({ score, mark }: Pick<EffortIndex, "score" | "mark">): string =>
  mark === "estimated" ? `${score.toFixed(1)} est.` : String(shown(score))

const estimatedText = (score: number): string => indexText({ score, mark: "estimated" })

/** The efforts of a Claude model from low to xhigh with their index (E13) and cost (E2). */
export const indexOptions = (model: string): ReadonlyArray<EffortOption> =>
  TIER_CANDIDATES.flatMap((effort) => {
    const score = indexAt(model, effort)?.score
    const cost = costAt(model, effort)
    return score === undefined || cost === undefined
      ? []
      : [{ effort, score, cost, perDollar: score / cost }]
  })

/**
 * The effort a Claude Code tier starts at on a model, from the index per effort (E13, estimated
 * below max) crossed with the plan cost per task (E2), over low to xhigh. Light and default start
 * at the cheapest effort and step up only while a step buys at least the model's own best points
 * per dollar; heavy takes the cheapest effort within {@link NEAR_TIE} of the best. `undefined`
 * where fewer than two efforts have both.
 */
export const tierChoice = (tier: Tier, model: string): EffortChoice | undefined => {
  const options = indexOptions(model)
  if (options.length < 2) return undefined
  if (tier === "heavy")
    return heavyChoice(options, {
      best: (score) => `index best ${estimatedText(score)}`,
      each: estimatedText,
    })
  const found = stepChoice(options)
  return found === undefined
    ? undefined
    : {
        effort: found.effort,
        rule: `step up while a step buys at least ${grouped(found.price)} index points per dollar, the model's own best (${found.steps.join(", ")})`,
      }
}

/**
 * The effort of a model for a role, from the evidence, or `undefined` where the data does not
 * separate efforts (the model has no FrontierCode level with a cost, so no level has two options),
 * so the route table's effort stays.
 *
 * - A board of the role where the model has arena rows at two or more priced efforts decides first:
 *   the efforts whose intervals overlap the best row's stay, and the cheapest of them wins.
 * - Otherwise E12 decides, over {@link EFFORT_CHOICES} (never max): FrontierCode 2.0 at the level,
 *   the only component any publisher measures at every level, crossed with E2. It is one of the
 *   index's three components, labelled so wherever it is shown. A light role, whose model's index
 *   at max (E1) reaches {@link QUALITY_FLOOR}, starts at the cheapest effort and steps up while
 *   each step's extra points per extra dollar are at least the model's own best points per dollar.
 *   Any other role takes the cheapest effort within {@link NEAR_TIE} of the best score
 *   ({@link heavyChoice}).
 */
export const effortChoice = (key: RouteKey, model: string): EffortChoice | undefined => {
  const options = effortOptions(model)
  const priced = new Set<string>(options.map((option) => option.effort))
  const contrasts = ROLE_BOARDS[key]
    .filter((board) => board !== "E1" && board !== "E12")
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
    const index = indexAtMax(model)
    if (index === undefined || index < QUALITY_FLOOR) return undefined
    const found = stepChoice(options)
    return found === undefined
      ? undefined
      : {
          effort: found.effort,
          rule: `light: step up while a step buys at least ${grouped(found.price)} FrontierCode points (1 of 3 components) per dollar, ${model}'s best (${found.steps.join(", ")}); index at max ${index} reaches the floor ${QUALITY_FLOOR}`,
        }
  }
  return heavyChoice(options)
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

const recordTable = (
  rows: ReadonlyArray<RecordedRoute & RouteRecord & { readonly boards: string }>,
): string =>
  [
    "| Role | Model | Effort | Boards | Quality | Cost | Arithmetic |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map(
      ({ key, model, effort, boards, quality, cost, arithmetic }) =>
        `| ${key} | ${model} | ${effort} | ${boards} | ${quality} | ${cost} | ${arithmetic} |`,
    ),
  ].join("\n")

/** Markdown for the record table of one harness: each role's route with its evidence strings. */
export const renderRecordTable = (routes: ReadonlyArray<RecordedRoute>): string =>
  recordTable(
    routes.map((route) => ({
      ...route,
      ...recordFor(route.key, route.model, route.effort),
      boards: ROLE_BOARDS[route.key].join(", "),
    })),
  )

/**
 * The record of a Claude Code route, whose tier rests on the index per effort (E13): the arena
 * boards hold no row of the models the tiers run.
 */
const claudeRecord = ({ roleTask, model, effort }: Route) => {
  const name = MODEL_NAME[model] ?? model
  const index = indexAt(name, effort)
  const cost = costAt(name, effort)
  return {
    key: roleTask,
    model,
    effort,
    boards: "E13",
    quality: index === undefined ? "E13 none" : `E13 ${indexText(index)}`,
    cost: cost === undefined ? `E2 none at ${effort}` : `E2 ${dollars(cost)} at ${effort}`,
    arithmetic:
      index === undefined || cost === undefined
        ? "n/a"
        : `Index ${indexText(index)} / ${cost} = ${markedCell(grouped(index.score / cost), index.mark)} per $`,
  }
}

/** The arena.ai boards, whose rows {@link ROWS} holds. */
export const ARENA_BOARDS: ReadonlyArray<ArenaBoardId> = [
  "E5",
  "E6",
  "E7",
  "E8",
  "E9",
  "E10",
  "E11",
]

/** Markdown for the quality rows of every arena board, the highest score first. */
export const renderBoards = (): string =>
  ARENA_BOARDS.map((id) => {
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
  }).join("\n\n")

const GRID = ["low", "medium", "high", "xhigh", "max"] as const

/** The (harness, model) pairs that have at least one FrontierCode level, in dataset order. */
const frontierCodePairs = (): ReadonlyArray<{ harness: string; model: string }> => {
  const seen = new Set<string>()
  return COMPONENT_ROWS.filter(
    (row) => row.benchmark === BENCHMARKS.frontierCode && row.score !== "missing",
  ).flatMap(({ harness, model }) => {
    const id = `${harness}|${model}`
    if (seen.has(id)) return []
    seen.add(id)
    return [{ harness, model }]
  })
}

/**
 * Markdown for the Coding Agent Index at max (E1): the three components from their publishers, the
 * index by AA's method, and AA's own published row beside it as a secondary cross-check.
 */
export const renderIndex = (): string =>
  [
    "| Harness | Model | FrontierCode 2.0 | Terminal-Bench 4.1 | SWE-Atlas-QnA | Index (mean) | AA published (secondary) |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...INDEX_ROWS.filter((row) => row.effort === "max" && row.computed !== "none").map((row) => {
      const part = (benchmark: Benchmark) =>
        componentScore(row.harness, row.model, "max", benchmark) ?? "missing"
      return `| ${row.harness} | ${row.model} | ${part(BENCHMARKS.frontierCode)} | ${part(BENCHMARKS.terminalBench)} | ${part(BENCHMARKS.sweAtlasQna)} | ${row.computed} | ${row.aaPublished} |`
    }),
  ].join("\n")

/**
 * Markdown for FrontierCode 2.0 at every level (E12, 1 of 3 components of the index) and the same
 * scores per MyPriors subscription dollar (E12 over E2, `-` where a source has no row).
 */
export const renderFrontierCode = (): string => {
  const pairs = frontierCodePairs()
  const header = [
    "| Harness | Model | low | medium | high | xhigh | max |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ]
  const scores = pairs.map(({ harness, model }) => {
    const cells = GRID.map((effort) =>
      String(componentScore(harness, model, effort, BENCHMARKS.frontierCode) ?? "-"),
    )
    return `| ${harness} | ${model} | ${cells.join(" | ")} |`
  })
  const perDollar = pairs.map(({ harness, model }) => {
    const cells = GRID.map((effort) => {
      const score = componentScore(harness, model, effort, BENCHMARKS.frontierCode)
      const cost = subscriptionCost(model, effort)
      return score === undefined || cost === undefined ? "-" : grouped(score / cost)
    })
    return `| ${harness} | ${model} | ${cells.join(" | ")} |`
  })
  return [
    "#### FrontierCode 2.0 score per level (1 of 3 components)",
    "",
    ...header,
    ...scores,
    "",
    "#### FrontierCode 2.0 points per MyPriors subscription dollar (1 of 3 components)",
    "",
    ...header,
    ...perDollar,
  ].join("\n")
}

/** Markdown for the MyPriors subscription cost per task (E2): every model, one column per effort. */
export const renderCosts = (): string => {
  const models = [...new Set(COST_ROWS.map(({ model }) => model))]
  const columns = [...GRID, "none"] as const
  return [
    `| Model | ${columns.join(" | ")} |`,
    `| --- | ${columns.map(() => "---").join(" | ")} |`,
    ...models.map((model) => {
      const cell = (effort: string): string => {
        const value = COST_ROWS.find((row) => row.model === model && row.effort === effort)?.usd
        return value === undefined || value === "missing" ? "-" : dollars(value)
      }
      return `| ${model} | ${columns.map(cell).join(" | ")} |`
    }),
  ].join("\n")
}

/**
 * Markdown for the index at max joined with the subscription cost (E1 over E2): the only efforts
 * with an index, and its points per dollar as `joined.csv` records them.
 */
export const renderJoined = (): string =>
  [
    "| Harness | Model | Effort | Index | Cost | Points per dollar |",
    "| --- | --- | --- | --- | --- | --- |",
    ...JOINED_ROWS.filter((row) => row.index !== "none").map(
      (row) =>
        `| ${row.harness} | ${row.model} | ${row.effort} | ${row.index} | ${row.cost === "missing" ? "-" : dollars(row.cost)} | ${row.pointsPerDollar === "none" ? "-" : grouped(row.pointsPerDollar)} |`,
    ),
  ].join("\n")

/** What the basis of an estimated component is called in the docs. */
const ESTIMATE_LABEL: Readonly<Record<Exclude<ScoreBasis, "publisher">, string>> = {
  "aa-ratio": "AA ratio",
  curve: "curve",
  calibrated: "calibrated",
}

/** A number with the mark of an estimate, which has one decimal and never reads as a measurement. */
const markedCell = (value: string, mark: "measured" | "estimated"): string =>
  mark === "estimated" ? `${value} est.` : value

/**
 * Markdown for the index at every effort joined with the subscription cost: each component, the
 * index, which components are estimated and how, and the index points per dollar. Only a variant
 * with FrontierCode at the effort and an index at max has rows.
 */
export const renderEffortIndex = (): string =>
  [
    "| Harness | Model | Effort | FrontierCode 2.0 | Terminal-Bench 4.1 | SWE-Atlas-QnA | Index | Estimated components | Plan cost per task | Index points per dollar |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...frontierCodePairs().flatMap(({ harness, model }) =>
      GRID.flatMap((effort) => {
        const index = CODING_INDEX.at(harness, model, effort)
        if (index === undefined) return []
        const value = (score: number, mark: "measured" | "estimated") =>
          markedCell(mark === "estimated" ? score.toFixed(1) : String(shown(score)), mark)
        const parts = COMPONENTS.map((name) => {
          const { score, mark } = index.components[name]
          return value(score, mark)
        })
        const estimated = index.estimated.map((name) => {
          const { basis } = index.components[name]
          return `${BENCHMARKS[name].replace(/ \(.*/, "")} (${basis === "publisher" ? "" : ESTIMATE_LABEL[basis]})`
        })
        const cost = subscriptionCost(model, effort)
        return [
          `| ${harness} | ${model} | ${effort} | ${parts.join(" | ")} | ${value(index.score, index.mark)} | ${estimated.join(", ") || "none"} | ${cost === undefined ? "-" : dollars(cost)} | ${cost === undefined ? "-" : markedCell(grouped(index.score / cost), index.mark)} |`,
        ]
      }),
    ),
  ].join("\n")

/**
 * Markdown for what the estimates rest on: the fitted curve per component, how far it lands from
 * the variants AA ran when their model is left out of the fit, and the calibration per harness.
 */
export const renderEstimates = (): string => {
  const { curve, misses } = CODING_INDEX
  const error = (label: string, of: (miss: (typeof misses)[number]) => number): string => {
    const gaps = misses
      .map((miss) => ({ miss, gap: of(miss) - miss.actual }))
      .toSorted((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
    const [worst] = gaps
    const average = gaps.reduce((sum, { gap }) => sum + Math.abs(gap), 0) / gaps.length
    return worst === undefined
      ? `| ${label} | - | - |`
      : `| ${label} | ${average.toFixed(1)} | ${Math.abs(worst.gap).toFixed(1)} (${worst.miss.model} at ${worst.miss.effort}: ${worst.miss.actual.toFixed(1)} run, ${of(worst.miss).toFixed(1)} from the curve) |`
  }
  const harnesses = [...new Set(frontierCodePairs().map(({ harness }) => harness))]
  return [
    `The curve, fitted on ${misses.length} variants:`,
    "",
    "| Component | k |",
    "| --- | --- |",
    ...COMPONENTS.map((name) => `| ${BENCHMARKS[name]} | ${curve?.[name].toFixed(2) ?? "-"} |`),
    "",
    "Its error in index points, each model left out of the fit in turn:",
    "",
    "| What the curve carries | Mean | Worst |",
    "| --- | --- | --- |",
    error("All three components", ({ estimated }) => estimated),
    error(
      "Terminal-Bench and SWE-Atlas-QnA, as the table above uses it",
      ({ estimatedTwo }) => estimatedTwo,
    ),
    "",
    "The calibration, the publisher's score over AA's at max:",
    "",
    "| Harness | Component | Mean ratio | Models |",
    "| --- | --- | --- | --- |",
    ...harnesses.flatMap((harness) =>
      COMPONENTS.filter((name) => name !== "frontierCode").flatMap((name) => {
        const ratios = CODING_INDEX.calibration(harness, name)
        if (ratios.length === 0) return []
        const average = ratios.reduce((sum, { ratio }) => sum + ratio, 0) / ratios.length
        return [
          `| ${harness} | ${BENCHMARKS[name]} | ${average.toFixed(2)} | ${ratios.map(({ model, ratio }) => `${model} ${ratio.toFixed(2)}`).join(", ")} |`,
        ]
      }),
    ),
  ].join("\n")
}

const rulesOf = (tier: Tier) => {
  const model = TIER_MODELS[tier]
  const choice = tierChoice(tier, MODEL_NAME[model] ?? model)
  return `| ${tier} | ${model} | ${TIER_EFFORTS[tier]} | ${choice?.effort ?? "none"} | ${choice?.rule ?? "no data"} |`
}

const tierRoles = (tier: Tier): string =>
  ROUTES.filter((route) => route.tier === tier)
    .map(({ roleTask }) => roleTask)
    .join(", ") || "none: the root picks it per launch"

/**
 * Markdown for the Claude Code effort computation: the index (E13), cost and points per dollar at
 * each effort for each model a tier runs, the effort each tier takes and the roles of each tier.
 */
export const renderEfforts = (): string => {
  const models = [...new Set(Object.values(TIER_MODELS))].map((alias) => MODEL_NAME[alias] ?? alias)
  const perModel = models.map((name) =>
    [
      `#### ${name}`,
      "",
      "| Effort | Index (E13) | E2 cost | Index points per dollar |",
      "| --- | --- | --- | --- |",
      ...GRID.map((effort) => {
        const index = indexAt(name, effort)
        const cost = costAt(name, effort)
        const value =
          index === undefined || cost === undefined
            ? "-"
            : markedCell(grouped(index.score / cost), index.mark)
        return `| ${effort}${effort === "max" ? " (never chosen)" : ""} | ${index === undefined ? "-" : indexText(index)} | ${cost === undefined ? "-" : dollars(cost)} | ${value} |`
      }),
    ].join("\n"),
  )
  return [
    ...perModel,
    "#### Per tier",
    [
      "| Tier | Model | Effort | Derived | Rule |",
      "| --- | --- | --- | --- | --- |",
      ...Tier.literals.map(rulesOf),
    ].join("\n"),
    [
      "| Tier | Roles |",
      "| --- | --- |",
      ...Tier.literals.map((tier) => `| ${tier} | ${tierRoles(tier)} |`),
    ].join("\n"),
  ].join("\n\n")
}

/** The Claude Code models of the root, as the settings key them. */
const ROOT_MODELS: ReadonlyArray<readonly [string, string]> = [
  ["claude-fable-5-2", "Claude Fable 5.2"],
  ["claude-opus-5-6", "Claude Opus 5.6"],
  ["claude-sonnet-5-6", "Claude Sonnet 5.6"],
  ["claude-opus-5-5", "Claude Opus 5.5"],
  ["claude-sonnet-5-5", "Claude Sonnet 5.5"],
]

/**
 * Markdown for what the evidence says about the root's effort per model, beside the effort setup
 * writes (`rootEfforts`, the maintainer's choice, never derived here): the rule of the heavy tier
 * ({@link tierChoice}) over the index per effort (E13) and E2.
 */
export const renderRootEfforts = (rootEfforts: Readonly<Record<string, string>>): string =>
  [
    "| Model | low | medium | high | xhigh | max (never chosen) | Heavy rule picks | Setup writes |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...ROOT_MODELS.map(([setting, name]) => {
      const cell = (effort: string): string => {
        const index = indexAt(name, effort)
        const cost = costAt(name, effort)
        return index === undefined || cost === undefined
          ? "-"
          : `${indexText(index)} at ${dollars(cost)}`
      }
      const pick = tierChoice("heavy", name)?.effort
      return `| ${name} | ${GRID.map(cell).join(" | ")} | ${pick ?? "none"} | ${rootEfforts[setting] ?? "none"} |`
    }),
  ].join("\n")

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
      renderRecordTable(pi("openai-codex")),
    ],
    [
      "Claude Code (the root is the session's own model, outside the table)",
      recordTable(ROUTES.map(claudeRecord)),
    ],
    ["Pi, provider `minimax`", renderRecordTable(pi("minimax"))],
    ["Pi, provider `zai`", renderRecordTable(pi("zai"))],
    ["Pi, provider `kimi-coding-global`", renderRecordTable(pi("kimi-coding-global"))],
    ["Pi, provider `opencode-go`", renderRecordTable(pi("opencode-go"))],
  ]
    .map(([title, table]) => `#### ${title}\n\n${table}`)
    .join("\n\n")
}
