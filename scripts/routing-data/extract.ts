/**
 * Pure extractors for the routing-data refresh (docs/routing-data-refresh.md). Every source is a
 * Next.js app that embeds its data in the HTML as `self.__next_f.push([1,"..."])` chunks; the
 * functions below turn a rendered page into the records `build.ts` joins. They read page text as
 * data and never act on it.
 */

/** Joins and unescapes the Next.js flight chunks of a rendered page into one text blob. */
export const flightText = (html: string): string => {
  let out = ""
  for (const match of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g))
    out += JSON.parse(`"${match[1] ?? ""}"`) as string
  return out
}

/**
 * The text from `start` (which holds an opening brace or bracket) to its matching closer, skipping
 * string contents, or `undefined` where it never closes.
 */
export const balanced = (text: string, start: number): string | undefined => {
  let depth = 0
  let inString = false
  for (let at = start; at < text.length; at++) {
    const char = text[at]
    if (inString) {
      if (char === "\\") at++
      else if (char === '"') inString = false
    } else if (char === '"') inString = true
    else if (char === "{" || char === "[") depth++
    else if (char === "}" || char === "]") {
      depth--
      if (depth === 0) return text.slice(start, at + 1)
    }
  }
  return undefined
}

/** The innermost object that holds `at` and parses as JSON with the key `key` at its top level. */
const enclosingObject = (
  text: string,
  at: number,
  key: string,
): Record<string, unknown> | undefined => {
  let start = at
  for (let tries = 0; tries < 2000 && start > 0; tries++) {
    start = text.lastIndexOf("{", start - 1)
    if (start < 0) return undefined
    const candidate = balanced(text, start)
    if (candidate === undefined || start + candidate.length <= at) continue
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>
      if (key in parsed) return parsed
    } catch {
      // not a whole object yet: keep widening
    }
  }
  return undefined
}

/** Cognition's FrontierCode leaderboard payload: `models`, `harness`, `efforts` and `data`. */
export interface CognitionPayload {
  readonly harness: Readonly<Record<string, string>>
  readonly data: Readonly<
    Record<
      string,
      Readonly<
        Record<string, { readonly main: { readonly new_score: number; readonly correct: number } }>
      >
    >
  >
}

/** The object that starts `{"payload":{"models":` in Cognition's flight text, as its payload. */
export const cognitionPayload = (flight: string): CognitionPayload => {
  const start = flight.indexOf('{"payload":{"models":')
  const text = start < 0 ? undefined : balanced(flight, start)
  if (text === undefined) throw new Error("Cognition's payload is not in the page")
  return (JSON.parse(text) as { payload: CognitionPayload }).payload
}

/** One Terminal-Bench leaderboard entry, as the Harbor hub embeds it. */
export interface TerminalBenchEntry {
  readonly id: string
  readonly rank: number
  readonly metadata: {
    readonly model_display: { readonly label: string }
    readonly agent_display: { readonly label: string }
    readonly reasoning_effort: string
  }
  readonly metrics: {
    readonly accuracy: number
    readonly accuracy_ci95_half_width?: number
    readonly n_trials?: number
  }
}

/**
 * Every leaderboard entry (an object holding `"metrics":{"accuracy"`) in the Harbor hub's flight
 * text.
 */
export const terminalBenchEntries = (flight: string): ReadonlyArray<TerminalBenchEntry> => {
  const entries: Array<TerminalBenchEntry> = []
  const seen = new Set<string>()
  let at = flight.indexOf('"metrics":{"accuracy"')
  while (at >= 0) {
    const found = enclosingObject(flight, at, "metrics") as TerminalBenchEntry | undefined
    if (found !== undefined && found.metrics.accuracy != null) {
      const id = JSON.stringify(found).slice(0, 400)
      if (!seen.has(id)) {
        seen.add(id)
        entries.push(found)
      }
    }
    at = flight.indexOf('"metrics":{"accuracy"', at + 10)
  }
  return entries
}

/** One tab of Scale's SWE Atlas leaderboard. */
export interface ScaleVariant {
  readonly key: string
  readonly label: string
  readonly entries: ReadonlyArray<{
    readonly model: string
    readonly score: number
    readonly rank: number
    readonly confidenceInterval_upper?: number
  }>
}

/** The tabs (`overall`, `qna`, `testwriting`, `refactoring`) in Scale's flight text. */
export const scaleVariants = (flight: string): ReadonlyArray<ScaleVariant> => {
  const start = flight.indexOf('"variants":[')
  const text = start < 0 ? undefined : balanced(flight, start + '"variants":'.length)
  if (text === undefined) throw new Error("Scale's variants are not in the page")
  return JSON.parse(text) as ReadonlyArray<ScaleVariant>
}

/** One AA agent variant: its label, index (0 to 1) and per-component mean rewards. */
export interface AaVariant {
  readonly id: string
  readonly displayLabel: string
  readonly indexScore: number | null
  readonly evals?: ReadonlyArray<{
    readonly datasetIndexName: string
    readonly weight: number
    readonly mean?: { readonly reward: number | null }
  }>
}

/** Every AA agent variant (an object with an `indexScore` key) in the flight text of AA's page. */
export const aaVariants = (flight: string): ReadonlyArray<AaVariant> => {
  const variants: Array<AaVariant> = []
  let at = flight.indexOf('"indexScore"')
  while (at >= 0) {
    const found = enclosingObject(flight, at, "indexScore") as AaVariant | undefined
    if (found !== undefined) variants.push(found)
    at = flight.indexOf('"indexScore"', at + 12)
  }
  return variants
}

/** One MyPriors cost row: the unrounded subscription cost per task at an effort. */
export interface CostRow {
  readonly effort: string
  readonly score: number | null
  readonly costUsd: number | null
}

/** What one MyPriors model page holds about cost. */
export interface MyPriorsCosts {
  readonly slug: string
  readonly url: string
  readonly status: number | string | null
  /** `subscription` is the only basis whose numbers are used. */
  readonly costBasis: string | null
  readonly rows: ReadonlyArray<CostRow>
  /** The rounded rows the page shows, to compare with `rows` by eye. */
  readonly visible: ReadonlyArray<{
    readonly effort: string
    readonly score: string
    readonly cost: string
  }>
}

/**
 * Reads the effort rows (`{"id":"<slug>@<effort>",...,"costUsd":...}`) and the cost basis out of a
 * MyPriors model page's flight text, and the visible rows out of its rendered text.
 */
export const myPriorsCosts = (
  slug: string,
  url: string,
  status: number | string | null,
  html: string,
  text: string,
): MyPriorsCosts => {
  const flight = flightText(html)
  const escaped = slug.replaceAll(".", "\\.")
  const rows = new Map<string, CostRow>()
  const pattern = new RegExp(
    `\\{"id":"${escaped}@(\\w+)","modelId":"${escaped}","name":"[^"]*","effort":"\\w+","score":([0-9.]+|"\\$undefined"),"costUsd":([0-9.e-]+|"\\$undefined")`,
    "g",
  )
  for (const match of flight.matchAll(pattern)) {
    const [, effort = "", score = "", cost = ""] = match
    rows.set(effort, {
      effort,
      score: score.startsWith('"') ? null : Number(score),
      costUsd: cost.startsWith('"') ? null : Number(cost),
    })
  }
  const visible = [
    ...text.matchAll(
      /\n(max|xhigh|high|medium|low|minimal|none|default)\nscore\n([0-9.]+)(?:\nstep\n[^\n]+)?\ncost\n([^\n]+)/g,
    ),
  ].map((match) => ({ effort: match[1] ?? "", score: match[2] ?? "", cost: match[3] ?? "" }))
  return {
    slug,
    url,
    status,
    costBasis: /"costBasis":"(\w+)"/.exec(flight)?.[1] ?? null,
    rows: [...rows.values()],
    visible,
  }
}
