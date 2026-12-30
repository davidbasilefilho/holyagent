import { AA_BENCHMARKS, ARENA_DATASET } from "../../pkg/core/src/routing/primary-data.ts"
import type { ArenaRow } from "./arena.ts"
import type {
  AaVariant,
  CognitionPayload,
  MyPriorsCosts,
  ScaleVariant,
  TerminalBenchEntry,
} from "./extract.ts"

/**
 * Joins the extracted sources into the five routing CSVs (docs/maintain/routing-data-refresh.md,
 * step 7). Pure: the same inputs give the same text. The CSVs hold measured values only: a value a
 * source does not publish is `missing`, and an index whose three components are not all present is
 * `none`. The estimates are computed from them, with their mark, in
 * pkg/core/src/routing/coding-index.ts.
 */

/** Everything the extractors read, and the retrieval date to stamp on every row. */
export interface BuildInputs {
  readonly cognition: CognitionPayload
  readonly terminalBench: ReadonlyArray<TerminalBenchEntry>
  /** Scale's QnA tab. */
  readonly scale: ScaleVariant
  readonly aa: ReadonlyArray<AaVariant>
  readonly costs: ReadonlyArray<MyPriorsCosts>
  /** The retrieval date, `YYYY-MM-DD`. */
  readonly retrieved: string
}

/** The five CSV files as text, and AA's published rows for the target models (a cross-check file). */
export interface BuildOutputs {
  readonly components: string
  /** AA's own runs of the three components, apart from the publishers' rows. */
  readonly aaComponents: string
  readonly index: string
  readonly cost: string
  readonly joined: string
  readonly aaTargetRows: ReadonlyArray<readonly [string, { index: number; label: string }]>
  /**
   * Rows of a source from a harness the dataset covers that matched no target model (or, for Scale,
   * no `<model> (<harness>) <effort>` pattern): a renamed or a new model that {@link MODELS} has no
   * spelling for. They are reported, not written.
   */
  readonly unmatched: ReadonlyArray<string>
}

const URL_FC = "https://cognition.com/frontiercode"
const URL_TB =
  "https://hub.harborframework.com/datasets/terminal-bench/terminal-bench/5?tab=leaderboard&leaderboard=4-1-0"
const URL_QNA = "https://labs.scale.com/leaderboard/swe-atlas"
const URL_AA = "https://artificialanalysis.ai/agents/coding-agents"
const mypriorsUrl = (slug: string): string =>
  `https://www.mypriors.com/models/${slug}?r=general&tab=effort`

const EFFORTS = ["low", "medium", "high", "xhigh", "max"]

/** The three components of AA's index, by short key, as `components.csv` names them. */
const BENCH = {
  fc: "FrontierCode 2.0",
  tb: "Terminal-Bench 4.1",
  qna: "SWE-Atlas-QnA (SWE Atlas v1.1 QnA lane)",
} as const
type Bench = keyof typeof BENCH

/**
 * AA's own runs of the three components: the slug its page gives each, and the name
 * `aa-components.csv` gives it, which differs from the publisher's so the two never read as one.
 */
const AA_BENCH = [
  { slug: "FrontierCode 2.0", name: AA_BENCHMARKS.frontierCode },
  { slug: "Terminal-Bench v4", name: AA_BENCHMARKS.terminalBench },
  { slug: "SWE-Atlas-QnA", name: AA_BENCHMARKS.sweAtlasQna },
] as const

/**
 * One target model, with its name in each source. `grid` is the harness whose full low-to-max grid
 * is always listed. Add a spelling here when a source renames a model.
 */
export interface Target {
  readonly model: string
  readonly grid: string | null
  readonly fc: string
  readonly tb: string
  readonly qna: string
  readonly aa: string
  readonly mp: string
}

/** The models the dataset covers. */
export const MODELS: ReadonlyArray<Target> = [
  {
    model: "Fable 5.2",
    grid: "Claude Code",
    fc: "Claude Fable 5.2",
    tb: "Fable 5.2",
    qna: "Claude Fable 5.2",
    aa: "Claude Fable 5.2",
    mp: "claude-fable-5.2",
  },
  {
    model: "Opus 5.6",
    grid: "Claude Code",
    fc: "Claude Opus 5.6",
    tb: "Opus 5.6",
    qna: "Claude Opus 5.6",
    aa: "Claude Opus 5.6",
    mp: "claude-opus-5.6",
  },
  {
    model: "Sonnet 5.6",
    grid: "Claude Code",
    fc: "Claude Sonnet 5.6",
    tb: "Sonnet 5.6",
    qna: "Claude Sonnet 5.6",
    aa: "Claude Sonnet 5.6",
    mp: "claude-sonnet-5.6",
  },
  {
    model: "Opus 5.5",
    grid: "Claude Code",
    fc: "Claude Opus 5.5",
    tb: "Opus 5.5",
    qna: "Claude Opus 5.5",
    aa: "Claude Opus 5.5",
    mp: "claude-opus-5.5",
  },
  {
    model: "Sonnet 5.5",
    grid: "Claude Code",
    fc: "Claude Sonnet 5.5",
    tb: "Sonnet 5.5",
    qna: "Claude Sonnet 5.5",
    aa: "Claude Sonnet 5.5",
    mp: "claude-sonnet-5.5",
  },
  {
    model: "Haiku 5.5",
    grid: "Claude Code",
    fc: "Claude Haiku 5.5",
    tb: "Haiku 5.5",
    qna: "Claude Haiku 5.5",
    aa: "Claude Haiku 5.5",
    mp: "claude-haiku-5.5",
  },
  {
    model: "GPT-6.3 Astra",
    grid: "Codex",
    fc: "GPT-6.3 Astra",
    tb: "GPT-6.3 Astra",
    qna: "GPT 6.3 Astra",
    aa: "GPT-6.3 Astra",
    mp: "gpt-6.3-astra",
  },
  // GPT-6.2 Astra runs no route: its rows are kept because the estimates for Codex are fitted on them.
  {
    model: "GPT-6.2 Astra",
    grid: "Codex",
    fc: "GPT-6.2 Astra",
    tb: "GPT-6.2 Astra",
    qna: "GPT 6.2 Astra",
    aa: "GPT-6.2 Astra",
    mp: "gpt-6.2-astra",
  },
  {
    model: "GPT-6.2 Sol",
    grid: "Codex",
    fc: "GPT-6.2 Sol",
    tb: "GPT-6.2 Sol",
    qna: "GPT 6.2 Sol",
    aa: "GPT-6.2 Sol",
    mp: "gpt-6.2-sol",
  },
  {
    model: "GPT-6.1 Sol",
    grid: "Codex",
    fc: "GPT-6.1 Sol",
    tb: "GPT-6.1 Sol",
    qna: "GPT 6.1 Sol",
    aa: "GPT-6.1 Sol",
    mp: "gpt-6.1-sol",
  },
  {
    model: "GPT-6.1 Terra",
    grid: "Codex",
    fc: "GPT-6.1 Terra",
    tb: "GPT-6.1 Terra",
    qna: "GPT 6.1 Terra",
    aa: "GPT-6.1 Terra",
    mp: "gpt-6.1-terra",
  },
  {
    model: "GPT-6 Luna",
    grid: "Codex",
    fc: "GPT-6 Luna",
    tb: "GPT-6 Luna",
    qna: "GPT 6 Luna",
    aa: "GPT-6 Luna",
    mp: "gpt-6-luna",
  },
  {
    model: "GLM-5.3",
    grid: null,
    fc: "GLM 5.3",
    tb: "GLM-5.3",
    qna: "GLM 5.3",
    aa: "GLM-5.3",
    mp: "glm-5.3",
  },
  {
    model: "GLM-5.3-Flash",
    grid: null,
    fc: "GLM 5.3 Flash",
    tb: "GLM-5.3-Flash",
    qna: "GLM 5.3 Flash",
    aa: "GLM-5.3-Flash",
    mp: "glm-5.3-flash",
  },
  {
    model: "Kimi K3.1 Pro",
    grid: null,
    fc: "Kimi K3.1 Pro",
    tb: "Kimi K3.1 Pro",
    qna: "Kimi K3.1 Pro",
    aa: "Kimi K3.1 Pro",
    mp: "kimi-k3.1",
  },
  {
    model: "Kimi K3.2 Flash",
    grid: null,
    fc: "Kimi K3.2 Flash",
    tb: "Kimi K3.2 Flash",
    qna: "Kimi K3.2 Flash",
    aa: "Kimi K3.2 Flash",
    mp: "kimi-k3.2-flash",
  },
  {
    model: "MiniMax M4",
    grid: null,
    fc: "MiniMax M4",
    tb: "MiniMax M4",
    qna: "MiniMax M4",
    aa: "MiniMax M4",
    mp: "minimax-m4",
  },
]

/** The harnesses with a grid; a source row from one of them that no target matches is reported. */
const KNOWN_HARNESSES: ReadonlyArray<string> = [
  ...new Set(MODELS.flatMap(({ grid }) => (grid === null ? [] : [grid]))),
]

/** The MyPriors slugs `refresh.ts` reads, one page per model. */
export const MYPRIORS_SLUGS: ReadonlyArray<string> = MODELS.map(({ mp }) => mp)

interface Component {
  readonly harness: string
  readonly model: string
  readonly effort: string
  readonly bench: Bench
  readonly score: number
  readonly url: string
  readonly note: string
}

const csvCell = (value: string | number): string => {
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

const csvFile = (
  header: ReadonlyArray<string>,
  lines: ReadonlyArray<ReadonlyArray<string | number>>,
): string =>
  `${[header.join(","), ...lines.map((line) => line.map(csvCell).join(","))].join("\n")}\n`

/** The arena.ai rows as `arena.csv`. */
export const arenaCsv = (rows: ReadonlyArray<ArenaRow>, retrieved: string): string =>
  csvFile(
    ["board", "model", "effort", "score", "lower", "upper", "published", "source_url", "retrieved"],
    rows.map(({ board, model, effort, score, lower, upper, published }) => [
      board,
      model,
      effort,
      score,
      lower,
      upper,
      published,
      `https://huggingface.co/datasets/${ARENA_DATASET}`,
      retrieved,
    ]),
  )

const effortOrder = (effort: string): number => {
  const at = EFFORTS.indexOf(effort)
  return at < 0 ? 9 : at
}

const percent = (fraction: number): number => Number((fraction * 100).toFixed(2))

/**
 * Builds the five CSVs from the extracted sources. Throws when a MyPriors page is not in
 * subscription mode, when a source has two rows for one harness, model, effort and benchmark, or
 * when the components of an AA variant are not the three of the index.
 */
export const buildCsv = (inputs: BuildInputs): BuildOutputs => {
  const { retrieved } = inputs
  const components = new Map<string, Component>()
  const put = (c: Component): void => {
    const key = `${c.harness}|${c.model}|${c.effort}|${c.bench}`
    const earlier = components.get(key)
    if (earlier !== undefined)
      throw new Error(
        `${BENCH[c.bench]} has two rows for ${c.harness} / ${c.model} / ${c.effort}: "${earlier.note}" and "${c.note}"; the source is not one row per model, harness and effort, so the join cannot pick one`,
      )
    components.set(key, c)
  }
  const unmatched: Array<string> = []

  // FrontierCode 2.0 (Cognition): data[model][effort].main.new_score is the Score column, 0 to 1.
  for (const target of MODELS) {
    const byEffort = inputs.cognition.data[target.fc]
    const harness = inputs.cognition.harness[target.fc]
    if (byEffort === undefined || harness === undefined) continue
    for (const [effort, value] of Object.entries(byEffort))
      put({
        harness,
        model: target.model,
        effort,
        bench: "fc",
        score: percent(value.main.new_score),
        url: URL_FC,
        note: `payload.data["${target.fc}"]["${effort}"].main.new_score=${value.main.new_score} (table "All reasoning levels", row "${target.fc.replace(/^Claude /, "")} ${effort}", Score column); pass rate ${value.main.correct}; harness from payload.harness`,
      })
  }

  // Terminal-Bench 4.1 (Harbor hub, official leaderboard): metrics.accuracy in percent.
  for (const entry of inputs.terminalBench) {
    const { model_display, agent_display, reasoning_effort } = entry.metadata
    const target = MODELS.find(({ tb }) => tb === model_display.label)
    if (entry.metrics.accuracy === null) continue
    if (target === undefined) {
      if (KNOWN_HARNESSES.includes(agent_display.label))
        unmatched.push(
          `Terminal-Bench 4.1: "${model_display.label}" / ${agent_display.label} / ${reasoning_effort} (entry id ${entry.id}) matches no target model`,
        )
      continue
    }
    put({
      harness: agent_display.label,
      model: target.model,
      effort: reasoning_effort,
      bench: "tb",
      score: entry.metrics.accuracy,
      url: URL_TB,
      note: `entry id ${entry.id}, rank ${entry.rank}, "${model_display.label}" / ${agent_display.label} / ${reasoning_effort}: metrics.accuracy=${entry.metrics.accuracy} ±${entry.metrics.accuracy_ci95_half_width} (n_trials ${entry.metrics.n_trials})`,
    })
  }

  // SWE-Atlas-QnA (Scale, SWE Atlas v1.1 leaderboard, QnA tab): entries "<model> (<harness>) <effort>".
  for (const entry of inputs.scale.entries) {
    const parsed = /^(.*) \(([^)]+)\) (\w+)$/.exec(entry.model)
    const target = MODELS.find(({ qna: name }) => name === parsed?.[1])
    if (parsed === null || target === undefined) {
      const harness = parsed?.[2]
      if (
        harness === undefined
          ? KNOWN_HARNESSES.some((known) => entry.model.includes(`(${known})`))
          : KNOWN_HARNESSES.includes(harness)
      )
        unmatched.push(`SWE-Atlas-QnA: "${entry.model}" matches no target model`)
      continue
    }
    put({
      harness: parsed[2] ?? "",
      model: target.model,
      effort: parsed[3] ?? "",
      bench: "qna",
      score: entry.score,
      url: URL_QNA,
      note: `variants[key=qna] (tab "QnA"), rank ${entry.rank}, "${entry.model}": score=${entry.score} ±${entry.confidenceInterval_upper}`,
    })
  }

  // AA's published rows: its index is a cross-check, and its own component scores go to
  // aa-components.csv, never among the publishers' rows.
  const aaRows = new Map<string, { index: number; label: string }>()
  const aaScores = new Map<string, ReadonlyArray<ReadonlyArray<string | number>>>()
  const seen = new Set<string>()
  for (const variant of inputs.aa) {
    if (seen.has(variant.id)) continue
    seen.add(variant.id)
    const label = /^(.*?) - (.*?)(?: \(([A-Za-z]+)(?:, [^)]*)?\))?$/.exec(variant.displayLabel)
    const target = MODELS.find(({ aa }) => aa === label?.[2])
    if (label === null || target === undefined || variant.indexScore === null) continue
    const effort = label[3] === undefined ? "unstated" : label[3].toLowerCase()
    const key = `${label[1]}|${target.model}|${effort}`
    if (aaRows.has(key))
      throw new Error(
        `AA has two variants for ${key.replaceAll("|", " / ")}: "${aaRows.get(key)?.label}" and "${variant.displayLabel}"; the join cannot pick one`,
      )
    aaRows.set(key, { index: percent(variant.indexScore), label: variant.displayLabel })
    const slugs = variant.evals.map(({ evaluationDatasetSlug }) => evaluationDatasetSlug)
    if (slugs.length !== AA_BENCH.length || AA_BENCH.some(({ slug }) => !slugs.includes(slug)))
      throw new Error(
        `AA's "${variant.displayLabel}" has the components ${slugs.join(", ") || "none"}, not ${AA_BENCH.map(({ slug }) => slug).join(", ")}: the index changed, so read its method again`,
      )
    aaScores.set(
      key,
      AA_BENCH.flatMap(({ slug, name }) => {
        const reward = variant.evals.find((row) => row.evaluationDatasetSlug === slug)?.mean.reward
        return reward == null
          ? []
          : [
              [
                label[1] ?? "",
                target.model,
                effort,
                name,
                percent(reward),
                URL_AA,
                retrieved,
                `"${variant.displayLabel}": evals[evaluationDatasetSlug="${slug}"].mean.reward=${reward}`,
              ],
            ]
      }),
    )
  }

  // The rows of index.csv: the grid of each grid harness, every harness and effort any source has.
  const rows = new Map<string, { harness: string; model: string; effort: string }>()
  const addRow = (harness: string, model: string, effort: string): void => {
    rows.set(`${harness}|${model}|${effort}`, { harness, model, effort })
  }
  for (const target of MODELS) {
    if (target.grid !== null)
      for (const effort of EFFORTS) addRow(target.grid, target.model, effort)
    for (const c of components.values())
      if (c.model === target.model) addRow(c.harness, c.model, c.effort)
    for (const key of aaRows.keys()) {
      const [harness = "", model = "", effort = ""] = key.split("|")
      if (model === target.model) addRow(harness, model, effort)
    }
    if (![...rows.values()].some(({ model }) => model === target.model))
      for (const effort of EFFORTS) addRow("none found", target.model, effort)
  }
  const where = (model: string, bench: Bench): string =>
    [...components.values()]
      .filter((c) => c.model === model && c.bench === bench)
      .map((c) => `${c.harness} ${c.effort}`)
      .join(", ") || "none"
  const modelOrder = (model: string): number => MODELS.findIndex((target) => target.model === model)
  const sorted = [...rows.values()].toSorted(
    (a, b) =>
      modelOrder(a.model) - modelOrder(b.model) ||
      a.harness.localeCompare(b.harness) ||
      effortOrder(a.effort) - effortOrder(b.effort),
  )

  // MyPriors subscription cost per task, by model and effort.
  const costs = new Map<string, number | null>()
  const costLines: Array<Array<string | number>> = []
  for (const page of inputs.costs) {
    if (page.costBasis !== "subscription")
      throw new Error(`${page.url}: cost basis is ${page.costBasis}, not subscription`)
    const target = MODELS.find(({ mp }) => mp === page.slug)
    if (target === undefined) continue
    const efforts = [...new Set([...EFFORTS, ...page.rows.map(({ effort }) => effort)])].toSorted(
      (a, b) => effortOrder(a) - effortOrder(b),
    )
    for (const effort of efforts) {
      const found = page.rows.find((row) => row.effort === effort)
      const usd = found?.costUsd == null ? null : Number(found.costUsd.toPrecision(6))
      costs.set(`${target.model}|${effort}`, usd)
      costLines.push([target.model, effort, usd ?? "missing", mypriorsUrl(page.slug), retrieved])
    }
  }

  const componentLines: Array<Array<string | number>> = []
  const indexLines: Array<Array<string | number>> = []
  const joinedLines: Array<Array<string | number>> = []
  const urls: Record<Bench, string> = { fc: URL_FC, tb: URL_TB, qna: URL_QNA }
  for (const row of sorted) {
    const values: Partial<Record<Bench, number>> = {}
    const missing: Array<string> = []
    for (const bench of ["fc", "tb", "qna"] as const) {
      const found = components.get(`${row.harness}|${row.model}|${row.effort}|${bench}`)
      if (found !== undefined) {
        values[bench] = found.score
        componentLines.push([
          row.harness,
          row.model,
          row.effort,
          BENCH[bench],
          found.score,
          found.url,
          retrieved,
          found.note,
        ])
      } else {
        missing.push(BENCH[bench])
        componentLines.push([
          row.harness,
          row.model,
          row.effort,
          BENCH[bench],
          "missing",
          urls[bench],
          retrieved,
          `no entry for this model at this effort on this harness; the source has this model at: ${where(row.model, bench)}`,
        ])
      }
    }
    const computed =
      missing.length > 0
        ? undefined
        : Number((((values.fc ?? 0) + (values.tb ?? 0) + (values.qna ?? 0)) / 3).toFixed(2))
    const published = aaRows.get(`${row.harness}|${row.model}|${row.effort}`)
    indexLines.push([
      row.harness,
      row.model,
      row.effort,
      computed ?? "none",
      published?.index ?? "not published",
      missing.join("; "),
    ])
    const cost = costs.get(`${row.model}|${row.effort}`) ?? null
    joinedLines.push([
      row.harness,
      row.model,
      row.effort,
      computed ?? "none",
      cost ?? "missing",
      computed !== undefined && cost !== null ? Math.round(computed / cost) : "none",
    ])
  }

  const scoreHeader = [
    "harness",
    "model",
    "effort",
    "benchmark",
    "score",
    "source_url",
    "retrieved",
    "note",
  ]
  return {
    components: csvFile(scoreHeader, componentLines),
    aaComponents: csvFile(
      scoreHeader,
      sorted.flatMap((row) => aaScores.get(`${row.harness}|${row.model}|${row.effort}`) ?? []),
    ),
    index: csvFile(
      ["harness", "model", "effort", "computed_index", "aa_published", "components_missing"],
      indexLines,
    ),
    cost: csvFile(
      ["model", "effort", "subscription_cost_usd", "source_url", "retrieved"],
      costLines,
    ),
    joined: csvFile(
      ["harness", "model", "effort", "index", "cost", "points_per_dollar"],
      joinedLines,
    ),
    aaTargetRows: [...aaRows],
    unmatched,
  }
}
