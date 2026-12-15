/**
 * What the Worker shows of the rounds: the rows publish writes to D1, their summaries per round and
 * condition, the comparison of rounds over HolyAgent versions, and the pages that render them. It
 * imports only the HTML shell, so the Worker bundle stays free of Node and Effect.
 */

import { esc, page } from "./pages.ts"

/**
 * The conditions of a round, in the order they are shown. It repeats `CONDITIONS` of the schema
 * (which cannot be imported here); a test keeps the two equal.
 */
export const CONDITION_ORDER = ["holyagent", "baseline"] as const

/** One change a round produced: a pull request or a commit, with its title. */
export interface Change {
  readonly title: string
  readonly pr?: number
  readonly url?: string
}

/** One round as D1 keeps it (`rounds` table), with the JSON columns decoded. */
export interface RoundRow {
  readonly round: string
  /** The HolyAgent version the round's HolyAgent runs used; null when it had none. */
  readonly version: string | null
  readonly commitSha: string | null
  readonly startedAt: string
  readonly endedAt: string
  /** Which condition the judge preferred: `holyagent`, `baseline` or `tie`. */
  readonly verdict: string | null
  /** The judge's own one-line summary. */
  readonly verdictNote: string | null
  /** The judge's total for each condition and the most it could give. */
  readonly judgeHolyagent: number | null
  readonly judgeBaseline: number | null
  readonly judgeMax: number | null
  /** Whether the judge report is stored and linked. */
  readonly hasJudge: boolean
  /** Why the round does not count, or null for a valid round. */
  readonly invalid: string | null
  readonly changes: ReadonlyArray<Change>
}

/** One run as D1 keeps it (`runs` table). */
export interface RunRow {
  readonly round: string
  readonly runId: string
  readonly condition: string
  readonly cell: string
  readonly model: string
  readonly effort: string
  readonly exitStatus: string
  readonly turns: number
  readonly costUsd: number | null
  readonly durationS: number
  /** Gates that passed; null when capture did not run. */
  readonly gatesPassed: number | null
  readonly gatesTotal: number
  readonly startedAt: string
  readonly endedAt: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

/** A value D1 takes as a statement parameter. */
export type SqlParam = string | number | null

/** The statements that create the index; each is safe to run again. */
export const INDEX_SCHEMA: ReadonlyArray<string> = [
  `CREATE TABLE IF NOT EXISTS rounds (
  round TEXT PRIMARY KEY,
  version TEXT,
  commit_sha TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  verdict TEXT,
  verdict_note TEXT,
  judge_holyagent REAL,
  judge_baseline REAL,
  judge_max REAL,
  has_judge INTEGER NOT NULL,
  invalid TEXT,
  changes TEXT NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS runs (
  round TEXT NOT NULL,
  run_id TEXT NOT NULL,
  condition TEXT NOT NULL,
  cell TEXT NOT NULL,
  model TEXT NOT NULL,
  effort TEXT NOT NULL,
  exit_status TEXT NOT NULL,
  turns INTEGER NOT NULL,
  cost_usd REAL,
  duration_s INTEGER NOT NULL,
  gates_passed INTEGER,
  gates_total INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  PRIMARY KEY (round, run_id)
)`,
]

const ROUND_COLUMNS = [
  "round",
  "version",
  "commit_sha",
  "started_at",
  "ended_at",
  "verdict",
  "verdict_note",
  "judge_holyagent",
  "judge_baseline",
  "judge_max",
  "has_judge",
  "invalid",
  "changes",
] as const

const RUN_COLUMNS = [
  "round",
  "run_id",
  "condition",
  "cell",
  "model",
  "effort",
  "exit_status",
  "turns",
  "cost_usd",
  "duration_s",
  "gates_passed",
  "gates_total",
  "started_at",
  "ended_at",
] as const

const upsert = (table: string, columns: ReadonlyArray<string>, key: ReadonlyArray<string>) =>
  `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")}) ON CONFLICT(${key.join(", ")}) DO UPDATE SET ${columns
    .filter((column) => !key.includes(column))
    .map((column) => `${column} = excluded.${column}`)
    .join(", ")}`

/** Writes a round, or overwrites the row of the same round: the key is the round name. */
export const UPSERT_ROUND = upsert("rounds", ROUND_COLUMNS, ["round"])

/** Writes a run, or overwrites the row of the same round and run: the key is the pair. */
export const UPSERT_RUN = upsert("runs", RUN_COLUMNS, ["round", "run_id"])

/** The parameters of {@link UPSERT_ROUND}, in its column order. */
export const roundParams = (round: RoundRow): ReadonlyArray<SqlParam> => [
  round.round,
  round.version,
  round.commitSha,
  round.startedAt,
  round.endedAt,
  round.verdict,
  round.verdictNote,
  round.judgeHolyagent,
  round.judgeBaseline,
  round.judgeMax,
  round.hasJudge ? 1 : 0,
  round.invalid,
  JSON.stringify(round.changes),
]

/** The parameters of {@link UPSERT_RUN}, in its column order. */
export const runParams = (run: RunRow): ReadonlyArray<SqlParam> => [
  run.round,
  run.runId,
  run.condition,
  run.cell,
  run.model,
  run.effort,
  run.exitStatus,
  run.turns,
  run.costUsd,
  run.durationS,
  run.gatesPassed,
  run.gatesTotal,
  run.startedAt,
  run.endedAt,
]

/** Reads every round. */
export const SELECT_ROUNDS = `SELECT round, version, commit_sha AS commitSha, started_at AS startedAt, ended_at AS endedAt, verdict, verdict_note AS verdictNote, judge_holyagent AS judgeHolyagent, judge_baseline AS judgeBaseline, judge_max AS judgeMax, has_judge AS hasJudge, invalid, changes FROM rounds ORDER BY started_at, round`

const RUN_SELECT = `SELECT round, run_id AS runId, condition, cell, model, effort, exit_status AS exitStatus, turns, cost_usd AS costUsd, duration_s AS durationS, gates_passed AS gatesPassed, gates_total AS gatesTotal, started_at AS startedAt, ended_at AS endedAt FROM runs`

/** Reads every run. */
export const SELECT_RUNS = `${RUN_SELECT} ORDER BY round, run_id`

/** Reads the runs of the round bound to the one parameter. */
export const SELECT_ROUND_RUNS = `${RUN_SELECT} WHERE round = ? ORDER BY run_id`

const text = (value: unknown) => (typeof value === "string" ? value : "")
const textOrNull = (value: unknown) => (typeof value === "string" ? value : null)
const numberOrNull = (value: unknown) => (typeof value === "number" ? value : null)
const count = (value: unknown) => (typeof value === "number" ? value : 0)

/** Turns a row of {@link SELECT_ROUNDS} into a {@link RoundRow}. */
export const toRoundRow = (raw: Readonly<Record<string, unknown>>): RoundRow => ({
  round: text(raw["round"]),
  version: textOrNull(raw["version"]),
  commitSha: textOrNull(raw["commitSha"]),
  startedAt: text(raw["startedAt"]),
  endedAt: text(raw["endedAt"]),
  verdict: textOrNull(raw["verdict"]),
  verdictNote: textOrNull(raw["verdictNote"]),
  judgeHolyagent: numberOrNull(raw["judgeHolyagent"]),
  judgeBaseline: numberOrNull(raw["judgeBaseline"]),
  judgeMax: numberOrNull(raw["judgeMax"]),
  hasJudge: raw["hasJudge"] === 1,
  invalid: textOrNull(raw["invalid"]),
  changes: parseChanges(textOrNull(raw["changes"])),
})

/** Turns a row of {@link SELECT_RUNS} into a {@link RunRow}. */
export const toRunRow = (raw: Readonly<Record<string, unknown>>): RunRow => ({
  round: text(raw["round"]),
  runId: text(raw["runId"]),
  condition: text(raw["condition"]),
  cell: text(raw["cell"]),
  model: text(raw["model"]),
  effort: text(raw["effort"]),
  exitStatus: text(raw["exitStatus"]),
  turns: count(raw["turns"]),
  costUsd: numberOrNull(raw["costUsd"]),
  durationS: count(raw["durationS"]),
  gatesPassed: numberOrNull(raw["gatesPassed"]),
  gatesTotal: count(raw["gatesTotal"]),
  startedAt: text(raw["startedAt"]),
  endedAt: text(raw["endedAt"]),
})

/** Decodes the `changes` column; anything that is not a list of titled changes yields none. */
export const parseChanges = (text: string | null): ReadonlyArray<Change> => {
  if (text === null) return []
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return []
  }
  if (!Array.isArray(value)) return []
  const changes: Array<Change> = []
  for (const entry of value as ReadonlyArray<unknown>) {
    if (!isRecord(entry) || typeof entry["title"] !== "string") continue
    const pr = entry["pr"]
    const url = entry["url"]
    changes.push({
      title: entry["title"],
      ...(typeof pr === "number" ? { pr } : {}),
      ...(typeof url === "string" && url.startsWith("https://") ? { url } : {}),
    })
  }
  return changes
}

/** The metrics the comparison follows, and which direction is better. */
export const METRICS = [
  { key: "gates", label: "Gates passed", better: "higher" },
  { key: "score", label: "Judge score (percent of the maximum)", better: "higher" },
  { key: "cost", label: "Cost per run (USD)", better: "lower" },
  { key: "turns", label: "Turns per run", better: "lower" },
  { key: "duration", label: "Time per run", better: "lower" },
] as const

/** One metric of the comparison. */
export type Metric = (typeof METRICS)[number]

/** One condition of one round, averaged over its runs. */
export interface ConditionSummary {
  readonly condition: string
  readonly runs: number
  /** How many of the runs were captured; the gate average covers these. */
  readonly captured: number
  readonly gates: number | null
  readonly gatesTotal: number
  /** The judge's total, its maximum and the share of it, when a judge report names this condition. */
  readonly scoreRaw: number | null
  readonly scoreMax: number | null
  readonly score: number | null
  readonly cost: number | null
  readonly turns: number | null
  readonly duration: number | null
}

/** A round with its conditions in {@link CONDITION_ORDER}. */
export interface RoundSummary {
  readonly round: RoundRow
  readonly conditions: ReadonlyArray<ConditionSummary>
}

const mean = (values: ReadonlyArray<number | null>) => {
  const present = values.filter((value): value is number => value !== null)
  return present.length === 0
    ? null
    : present.reduce((sum, value) => sum + value, 0) / present.length
}

const judgeTotal = (round: RoundRow, condition: string) =>
  condition === "holyagent"
    ? round.judgeHolyagent
    : condition === "baseline"
      ? round.judgeBaseline
      : null

/**
 * Averages each round's runs per condition and orders the rounds by the time their first run
 * started, so the list reads as the history of the benchmark.
 */
export const summarizeRounds = (
  rounds: ReadonlyArray<RoundRow>,
  runs: ReadonlyArray<RunRow>,
): ReadonlyArray<RoundSummary> =>
  rounds
    .toSorted(
      (left, right) =>
        left.startedAt.localeCompare(right.startedAt) || left.round.localeCompare(right.round),
    )
    .map((round) => ({
      round,
      conditions: CONDITION_ORDER.map((condition): ConditionSummary => {
        const own = runs.filter((run) => run.round === round.round && run.condition === condition)
        const captured = own.filter((run) => run.gatesPassed !== null)
        const total = judgeTotal(round, condition)
        const max = round.judgeMax
        return {
          condition,
          runs: own.length,
          captured: captured.length,
          gates: mean(captured.map((run) => run.gatesPassed)),
          gatesTotal: captured[0]?.gatesTotal ?? own[0]?.gatesTotal ?? 0,
          scoreRaw: total,
          scoreMax: max,
          score: total === null || max === null || max === 0 ? null : (total / max) * 100,
          cost: mean(own.map((run) => run.costUsd)),
          turns: mean(own.map((run) => run.turns)),
          duration: mean(own.map((run) => run.durationS)),
        }
      }),
    }))

/** One condition's value of one metric in one round, and its move from the round before. */
export interface CompareCell {
  readonly value: number | null
  /** The move from the previous round that counts; null for the first one or a missing value. */
  readonly delta: number | null
}

/** One round of one metric's table. */
export interface CompareRow {
  readonly round: string
  readonly version: string | null
  readonly commitSha: string | null
  /** Why the round is left out of the deltas, or null. */
  readonly invalid: string | null
  /** Whether the HolyAgent version differs from the previous round that counts. */
  readonly versionChanged: boolean
  readonly cells: Readonly<Record<string, CompareCell>>
  /** HolyAgent minus baseline in this round: the effect that does not move with the model. */
  readonly gap: number | null
}

/** One metric over all rounds. */
export interface CompareTable {
  readonly metric: Metric
  readonly rows: ReadonlyArray<CompareRow>
}

const metricValue = (summary: ConditionSummary, metric: Metric["key"]) => {
  switch (metric) {
    case "gates":
      return summary.gates
    case "score":
      return summary.score
    case "cost":
      return summary.cost
    case "turns":
      return summary.turns
    case "duration":
      return summary.duration
  }
}

/**
 * How each condition's gates, judge score, cost, turns and duration moved from one round to the
 * next. A round marked invalid is listed with its values but takes no part in the deltas, unless
 * `includeInvalid` is set: the round after it is compared with the last valid one.
 */
export const compareRounds = (
  summaries: ReadonlyArray<RoundSummary>,
  options: { readonly includeInvalid: boolean },
): ReadonlyArray<CompareTable> =>
  METRICS.map((metric) => {
    let previous: Readonly<Record<string, number | null>> | undefined
    let previousVersion: string | null | undefined
    const rows = summaries.map(({ round, conditions }): CompareRow => {
      const counts = round.invalid === null || options.includeInvalid
      const values = Object.fromEntries(
        conditions.map((summary) => [summary.condition, metricValue(summary, metric.key)]),
      )
      const cells = Object.fromEntries(
        conditions.map((summary) => {
          const value = values[summary.condition] ?? null
          const before = previous?.[summary.condition] ?? null
          return [
            summary.condition,
            { value, delta: counts && value !== null && before !== null ? value - before : null },
          ]
        }),
      )
      const holyagent = values["holyagent"] ?? null
      const baseline = values["baseline"] ?? null
      const versionChanged =
        counts && previousVersion !== undefined && previousVersion !== round.version
      if (counts) {
        previous = values
        previousVersion = round.version
      }
      return {
        round: round.round,
        version: round.version,
        commitSha: round.commitSha,
        invalid: round.invalid,
        versionChanged,
        cells,
        gap: holyagent !== null && baseline !== null ? holyagent - baseline : null,
      }
    })
    return { metric, rows }
  })

const roundHref = (round: string) => `/rounds/${encodeURIComponent(round)}`

const versionLabel = (round: RoundRow) =>
  round.version === null
    ? "none"
    : `${round.version}${round.commitSha === null ? "" : ` @ ${round.commitSha.slice(0, 9)}`}`

const date = (timestamp: string) => timestamp.slice(0, 10)

const number = (value: number, digits: number) => value.toFixed(digits)

const seconds = (value: number) => {
  const whole = Math.round(value)
  return whole >= 60 ? `${Math.floor(whole / 60)} min ${whole % 60} s` : `${whole} s`
}

/** Formats a metric's value for a table cell. */
export const formatMetric = (metric: Metric["key"], value: number | null) => {
  if (value === null) return "n/a"
  switch (metric) {
    case "gates":
      return number(value, 1)
    case "score":
      return `${number(value, 1)}%`
    case "cost":
      return `$${number(value, 2)}`
    case "turns":
      return number(value, 0)
    case "duration":
      return seconds(value)
  }
}

const formatDelta = (metric: Metric, delta: number | null) => {
  if (delta === null) return `<span class="skipped">n/a</span>`
  if (delta === 0) return `<span class="skipped">0</span>`
  const digits =
    metric.key === "turns" || metric.key === "duration" ? 0 : metric.key === "cost" ? 2 : 1
  const text = `${delta > 0 ? "+" : "-"}${number(Math.abs(delta), digits)}${metric.key === "score" ? " pts" : metric.key === "duration" ? " s" : ""}`
  const good = metric.better === "higher" ? delta > 0 : delta < 0
  return `<span class="${good ? "pass" : "fail"}">${esc(text)}</span>`
}

const gatesCell = (summary: ConditionSummary) =>
  summary.gates === null
    ? `<span class="skipped">not captured</span>`
    : `<span class="${summary.gates === summary.gatesTotal ? "pass" : "fail"}">${esc(number(summary.gates, 1))}/${summary.gatesTotal}</span>`

const scoreCell = (summary: ConditionSummary) =>
  summary.scoreRaw === null
    ? `<span class="skipped">not judged</span>`
    : summary.score === null
      ? esc(summary.scoreRaw)
      : `${esc(number(summary.score, 1))}% <span class="skipped">(${esc(summary.scoreRaw)}/${esc(summary.scoreMax ?? 0)})</span>`

const verdictCell = (round: RoundRow) =>
  round.verdict === null
    ? `<span class="skipped">not judged</span>`
    : `<strong>${esc(round.verdict)}</strong>${round.verdictNote === null ? "" : ` <span class="skipped">${esc(round.verdictNote)}</span>`}`

/**
 * The home page: every round in order of its first run, with the HolyAgent version and commit it
 * ran, its date, each condition's gate results and judge score, the judge's verdict and the number
 * of changes it produced. A round that does not count says why.
 */
export const renderHome = (summaries: ReadonlyArray<RoundSummary>) => {
  const rows = summaries
    .map(({ round, conditions }) => {
      const cells = conditions
        .map(
          (summary) => `<td class="num">${gatesCell(summary)}</td><td>${scoreCell(summary)}</td>`,
        )
        .join("")
      const invalid =
        round.invalid === null
          ? ""
          : ` <span class="badge" title="${esc(round.invalid)}">invalid</span><div class="skipped">${esc(round.invalid)}</div>`
      return `<tr${round.invalid === null ? "" : ` class="invalid"`}><td><a href="${roundHref(round.round)}">${esc(round.round)}</a>${invalid}</td><td>${esc(date(round.startedAt))}</td><td>${esc(versionLabel(round))}</td>${cells}<td>${verdictCell(round)}</td><td class="num">${round.changes.length}</td></tr>`
    })
    .join("")
  const groups = CONDITION_ORDER.map((condition) => `<th colspan="2">${esc(condition)}</th>`).join(
    "",
  )
  const sub = CONDITION_ORDER.map(() => `<th>Gates</th><th>Judge score</th>`).join("")
  return page(
    "Benchmark rounds",
    `<h1>Benchmark rounds</h1>
<p><a href="/compare">Compare the rounds over HolyAgent versions</a></p>
${summaries.length === 0 ? "<p>No round is published yet.</p>" : `<table><tr><th rowspan="2">Round</th><th rowspan="2">Date</th><th rowspan="2">HolyAgent</th>${groups}<th rowspan="2">Verdict</th><th rowspan="2">Changes</th></tr><tr>${sub}</tr>${rows}</table>`}`,
  )
}

const changeItem = (change: Change) => {
  const label = `${change.pr === undefined ? "" : `#${change.pr} `}${change.title}`
  return `<li>${change.url === undefined ? esc(label) : `<a href="${esc(change.url)}">${esc(label)}</a>`}</li>`
}

/**
 * The page of one round: its version, verdict and judge report, the changes it produced, each
 * condition's averages and every run with a link to its page.
 */
export const renderRound = (summary: RoundSummary, runs: ReadonlyArray<RunRow>) => {
  const { round, conditions } = summary
  const rounds = conditions
    .map(
      (condition) =>
        `<tr><th>${esc(condition.condition)}</th><td>${condition.runs}</td><td class="num">${gatesCell(condition)}</td><td>${scoreCell(condition)}</td><td class="num">${esc(formatMetric("cost", condition.cost))}</td><td class="num">${esc(formatMetric("turns", condition.turns))}</td><td class="num">${esc(formatMetric("duration", condition.duration))}</td></tr>`,
    )
    .join("")
  const runRows = runs
    .toSorted((left, right) => left.runId.localeCompare(right.runId))
    .map(
      (run) =>
        `<tr><td><a href="${roundHref(run.round)}/${encodeURIComponent(run.runId)}">${esc(run.runId)}</a></td><td>${esc(run.condition)}</td><td>${esc(run.model)}, ${esc(run.effort)}</td><td>${esc(run.exitStatus)}</td><td class="num">${run.turns}</td><td class="num">${run.costUsd === null ? "n/a" : `$${number(run.costUsd, 2)}`}</td><td class="num">${esc(seconds(run.durationS))}</td><td>${run.gatesPassed === null ? `<span class="skipped">not captured</span>` : `${run.gatesPassed}/${run.gatesTotal}`}</td></tr>`,
    )
    .join("")
  const changes =
    round.changes.length === 0
      ? `<p class="skipped">No changes are listed for this round.</p>`
      : `<ul>${round.changes.map(changeItem).join("")}</ul>`
  const report = round.hasJudge
    ? `<p><a href="/files/${encodeURIComponent(round.round)}/judge/report.md">Read the judge report</a></p>`
    : ""
  return page(
    `Round ${round.round}`,
    `<p><a href="/">All rounds</a> / <a href="/compare">Compare</a></p>
<h1>Round ${esc(round.round)}</h1>
${round.invalid === null ? "" : `<div class="warn"><strong>Invalid round.</strong> ${esc(round.invalid)}</div>`}
<p class="cell">HolyAgent ${esc(versionLabel(round))}, ${esc(date(round.startedAt))}</p>
<p>Verdict: ${verdictCell(round)}</p>${report}
<h2>Changes in this round</h2>${changes}
<h2>Conditions</h2><table><tr><th>Condition</th><th>Runs</th><th>Gates</th><th>Judge score</th><th>Cost</th><th>Turns</th><th>Time</th></tr>${rounds}</table>
<h2>Runs</h2><table><tr><th>Run</th><th>Condition</th><th>Model, effort</th><th>Exit</th><th>Turns</th><th>Cost</th><th>Time</th><th>Gates</th></tr>${runRows}</table>`,
  )
}

/**
 * The comparison page: one table per metric with a row for each round, each condition's value and
 * its move from the previous round, the HolyAgent version in that round and the gap between the two
 * conditions. Invalid rounds are listed but leave the deltas out unless `includeInvalid` is set.
 */
export const renderCompare = (
  summaries: ReadonlyArray<RoundSummary>,
  options: { readonly includeInvalid: boolean },
) => {
  const tables = compareRounds(summaries, options)
    .map(({ metric, rows }) => {
      const head = CONDITION_ORDER.map(
        (condition) => `<th>${esc(condition)}</th><th>Change</th>`,
      ).join("")
      const body = rows
        .map((row) => {
          const cells = CONDITION_ORDER.map((condition) => {
            const cell = row.cells[condition]
            return `<td class="num">${esc(formatMetric(metric.key, cell?.value ?? null))}</td><td class="num">${formatDelta(metric, cell?.delta ?? null)}</td>`
          }).join("")
          const label = `${row.version ?? "none"}${row.commitSha === null ? "" : ` @ ${row.commitSha.slice(0, 9)}`}`
          const marks = `${row.versionChanged ? ` <span class="badge">new version</span>` : ""}${row.invalid === null ? "" : ` <span class="badge" title="${esc(row.invalid)}">invalid</span>`}`
          return `<tr${row.invalid === null ? "" : ` class="invalid"`}><td><a href="${roundHref(row.round)}">${esc(row.round)}</a></td><td>${esc(label)}${marks}</td>${cells}<td class="num">${row.gap === null ? "n/a" : esc(formatMetric(metric.key, row.gap))}</td></tr>`
        })
        .join("")
      return `<h2>${esc(metric.label)} <span class="skipped">(${metric.better} is better)</span></h2><table><tr><th>Round</th><th>HolyAgent</th>${head}<th>HolyAgent minus baseline</th></tr>${body}</table>`
    })
    .join("")
  const toggle = options.includeInvalid
    ? `<a href="/compare">Leave invalid rounds out of the changes</a>`
    : `<a href="/compare?invalid=1">Count invalid rounds in the changes</a>`
  return page(
    "Benchmark rounds over versions",
    `<p><a href="/">All rounds</a></p>
<h1>Rounds over HolyAgent versions</h1>
<p>Each value averages the runs of a condition in a round. A change is the move from the previous round that counts. ${toggle}</p>
${summaries.length === 0 ? "<p>No round is published yet.</p>" : tables}`,
  )
}

/** A page for a request nothing answers. */
export const renderNotFound = (message: string) =>
  page("Not found", `<p>${esc(message)} <a href="/">All rounds</a></p>`)
