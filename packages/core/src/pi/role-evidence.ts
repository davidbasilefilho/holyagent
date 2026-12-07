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

/** The AA index a light role's model must reach at its best row to be a candidate. */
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

/** The MyPriors cost per task of a model at an effort, or `undefined` where none is published. */
export const costAt = (model: string, effort: string): number | undefined =>
  COST[model]?.[effort as CostEffort]

const dollars = (value: number): string => `$${value}`
const grouped = (value: number): string => Math.round(value).toLocaleString("en-US")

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
  const quality = ROLE_BOARDS[key]
    .map((board) => {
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
    arithmetic:
      aa === undefined || !ROLE_BOARDS[key].includes("E1")
        ? "n/a"
        : aa.proxy
          ? proxyCost === undefined
            ? "n/a"
            : `(${aa.row.effort} row) ${aa.row.score} / ${proxyCost} = ${grouped(aa.row.score / proxyCost)} per $`
          : cost === undefined
            ? "n/a"
            : `${aa.row.score} / ${cost} = ${grouped(aa.row.score / cost)} per $`,
  }
}

/** AA index points per subscription dollar at an exact effort, or `undefined` without both rows. */
export const pointsPerDollar = (model: string, effort: string): number | undefined => {
  const aa = rowsOf(model, "E1").find((candidate) => candidate.effort === effort)
  const cost = costAt(model, effort)
  return aa === undefined || cost === undefined ? undefined : aa.score / cost
}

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
    const apart =
      a.interval === undefined || b.interval === undefined
        ? Math.abs(a.score - b.score) > NEAR_TIE
        : a.interval[0] > b.interval[1] || b.interval[0] > a.interval[1]
    if (apart) lead += a.score > b.score ? 1 : -1
  }
  if (lead !== 0) return lead > 0 ? first : second
  const costFirst = costAt(first, "max")
  const costSecond = costAt(second, "max")
  if (costFirst === undefined || costSecond === undefined || costFirst === costSecond)
    return undefined
  return costFirst < costSecond ? first : second
}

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
