import { candidatesOf } from "./candidates.ts"
import type { Baseline, Side } from "./schema.ts"

/** What the generated file shows for a value the sources cannot give. */
export const NOT_RECORDED = "not recorded"

/** The generated overview of every committed baseline. */
export const README_FILE = "README.md"

const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ")

/**
 * A markdown table with its columns padded to one width, the way the repository's formatter writes
 * it, so formatting the generated file changes nothing.
 */
const table = (header: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<string>>) => {
  const all = [header, ...rows].map((row) => row.map(cell))
  const widths = header.map((_, index) => Math.max(3, ...all.map((row) => row[index]?.length ?? 0)))
  const line = (row: ReadonlyArray<string>) =>
    `| ${row.map((text, index) => text.padEnd(widths[index] ?? 0)).join(" | ")} |`
  const [head = [], ...body] = all
  return [
    line(head),
    `| ${widths.map((width) => "-".repeat(width)).join(" | ")} |`,
    ...body.map(line),
  ].join("\n")
}

const value = (number: number | null) => (number === null ? NOT_RECORDED : String(number))

const pair = (stat: { n: number; median: number | null; mean: number | null }) =>
  stat.median === null || stat.mean === null
    ? NOT_RECORDED
    : `${stat.median} / ${stat.mean} (${stat.n})`

const percent = (rate: number | null) =>
  rate === null ? NOT_RECORDED : `${(rate * 100).toFixed(1)}%`

const rate = (side: { events: number; matured: number; immature: number; rate: number | null }) =>
  side.rate === null
    ? `${NOT_RECORDED} (${side.matured} matured, ${side.immature} too young)`
    : `${percent(side.rate)}: ${side.events} of ${side.matured} (${side.immature} too young)`

const sides = (
  label: string,
  pick: (side: Side) => string,
  baseline: Baseline,
): ReadonlyArray<string> => [
  label,
  pick(baseline.aggregates.before),
  pick(baseline.aggregates.after),
]

/** One baseline's section of the overview. */
export const renderBaseline = (name: string, baseline: Baseline) => {
  const { window, source, aggregates, definitions } = baseline
  const candidates = candidatesOf(baseline)
  const excluded = Object.entries(baseline.excluded)
    .toSorted(([a], [b]) => (a < b ? -1 : 1))
    .map(([base, count]) => `${base}: ${count}`)
    .join(", ")
  const facts = table(
    ["Fact", "Value"],
    [
      ["Repository", baseline.repo],
      ["Collected", baseline.collectedAt],
      [
        "State branch",
        source.state === null
          ? `${NOT_RECORDED} (the ref did not resolve)`
          : `${source.state.ref} at ${source.state.commit.slice(0, 9)}`,
      ],
      ["Base", `${source.base.ref} at ${source.base.commit.slice(0, 9)}`],
      ["Window", `merged into ${window.base} from ${window.since}`],
      ["Cut", window.cut],
      ["Excluded by base", excluded === "" ? "none" : excluded],
    ],
  )
  const metrics = table(
    ["Metric", "Before the cut", "After the cut"],
    [
      sides("Pull requests merged", (side) => String(side.prs), baseline),
      sides(
        "Pull requests recorded by an Intent",
        (side) => `${side.withIntent} of ${side.prs}`,
        baseline,
      ),
      sides(
        "Speed: median hours, first commit to merge",
        (side) => value(side.speed.medianHours),
        baseline,
      ),
      sides("Speed: 90th percentile hours", (side) => value(side.speed.p90Hours), baseline),
      sides(
        `Quality: revert rate within ${definitions.revertWindowDays} days`,
        (side) => rate(side.revert),
        baseline,
      ),
      sides("Quality companion: fix-follow-up rate", (side) => rate(side.fixFollowUp), baseline),
      sides(
        "Pull requests per Intent: median / mean (Intents)",
        (side) => pair(side.prsPerIntent),
        baseline,
      ),
      sides(
        "Reviewer Assignments per Intent: median / mean (Intents)",
        (side) => pair(side.reviewerAssignmentsPerIntent),
        baseline,
      ),
      sides(
        "Merge commits per pull request: median / mean (n)",
        (side) => pair(side.mergeCommitsPerPr),
        baseline,
      ),
      sides(
        "Stacked pull requests",
        (side) =>
          side.stacked.rate === null
            ? NOT_RECORDED
            : `${percent(side.stacked.rate)}: ${side.stacked.stacked} of ${side.prs}`,
        baseline,
      ),
    ],
  )
  const intents = aggregates.intents
  return [
    `## ${name}`,
    facts,
    "### Metrics",
    metrics,
    `The after side is read at ${definitions.minAfterPrs} or more pull requests: ${aggregates.afterReadable ? "it has reached that" : `it has ${aggregates.after.prs}, so it is not readable yet`}. A pull request enters a rate only once ${definitions.revertWindowDays} days have passed since its merge.`,
    "### Intents",
    intents === null
      ? `Intents: ${NOT_RECORDED} (the state branch was not read).`
      : table(
          ["Intents created since the window opened", "Count"],
          [
            ["Created", String(intents.created)],
            ["With a merged pull request in the rows", String(intents.withRows)],
            ["Without any recorded pull request", String(intents.withoutRecordedPr)],
            ["With recorded pull requests, none in the rows", String(intents.withPrsOutsideRows)],
          ],
        ),
    "### Candidates",
    `${candidates.reverts.length} revert and ${candidates.missedBugs.length} missed-bug candidates: \`bun scripts/history/main.ts candidates --file benchmark/history/${name}.json\` lists them.`,
  ].join("\n\n")
}

/**
 * The generated `README.md` of the baselines folder: one section per baseline, in file order. The
 * same baselines always give the same bytes.
 */
export const renderReadme = (
  baselines: ReadonlyArray<{ readonly name: string; readonly baseline: Baseline }>,
) =>
  `${[
    "# History metrics",
    'Generated by `mise run history:render` from the committed `baseline-*.json` files of this folder; `docs/maintain/history-metrics.md` defines every number. Do not edit it: collect or render again. A value the sources cannot give reads "not recorded", never an estimate.',
    baselines.length === 0
      ? "No baseline is committed yet."
      : baselines.map((entry) => renderBaseline(entry.name, entry.baseline)).join("\n\n"),
  ].join("\n\n")}\n`
