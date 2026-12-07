import { Schema } from "effect"

import type { RunRecord } from "./record.ts"

/**
 * The fields of a run record the report reads. The report decodes only these, so a record that
 * gained a field since, or came from a newer version, still counts.
 */
const RecordFields = Schema.Struct({
  at: Schema.String,
  command: Schema.String,
  ms: Schema.Finite,
  exit: Schema.Int,
  version: Schema.String,
})

const decodeLine = Schema.decodeUnknownOption(Schema.fromJsonString(RecordFields))

/** A run record as the report reads it: the subset of {@link RunRecord} that it uses. */
export type ReportRecord = Pick<RunRecord, "at" | "command" | "ms" | "exit" | "version">

/** The lines of the run files turned into records, and how many lines could not be read. */
export interface DecodedRecords {
  readonly records: ReadonlyArray<ReportRecord>
  readonly skipped: number
}

/**
 * Decodes the lines of run files into records. A blank line is ignored; a line that is not JSON or
 * lacks a field the report needs is counted in `skipped` and never stops the others.
 */
export const decodeRecords = (lines: ReadonlyArray<string>): DecodedRecords => {
  const records: Array<ReportRecord> = []
  let skipped = 0
  for (const line of lines) {
    if (line.trim() === "") continue
    const decoded = decodeLine(line)
    if (decoded._tag === "None") {
      skipped += 1
      continue
    }
    const { at, command, ms, exit, version } = decoded.value
    records.push({ at, command, ms, exit, version })
  }
  return { records, skipped }
}

/** How many runs of one command or hook, how long they took, and how many failed. */
export interface DurationStat {
  readonly count: number
  /** The median duration in milliseconds. */
  readonly p50: number
  /** The 95th percentile duration in milliseconds. */
  readonly p95: number
}

/** The durations of one command or hook over every version. */
export interface CommandStat extends DurationStat {
  readonly command: string
  /** Runs that exited with a code other than 0. */
  readonly failures: number
}

/** The runs that ended with one non-zero exit code. */
export interface FailureStat {
  readonly exit: number
  readonly count: number
  /** The commands that failed with this code, the most frequent first (at most three). */
  readonly commands: ReadonlyArray<string>
}

/** One HolyAgent version across all of its runs. */
export interface VersionStat extends DurationStat {
  readonly version: string
  /** The time of the first record of this version. */
  readonly firstSeen: string
  readonly failures: number
}

/** One command or hook in one version. */
export interface VersionDuration extends DurationStat {
  readonly version: string
}

/** A command or hook seen in two or more versions, with how its durations moved. */
export interface VersionComparison {
  readonly command: string
  /** The versions that ran it, oldest first by first record. */
  readonly versions: ReadonlyArray<VersionDuration>
  /** The p95 of the newest version minus the p95 of the one before it, in milliseconds. */
  readonly p95Delta: number
}

/** What {@link telemetryReport} returns. */
export interface TelemetryReport {
  /** The runs the report covers. */
  readonly runs: number
  /** The lines that could not be read; zero for a report built from records alone. */
  readonly skipped: number
  readonly first: string | undefined
  readonly last: string | undefined
  /** The slowest commands, by p95 and then p50, at most `top`. Hooks are in `hooks`. */
  readonly commands: ReadonlyArray<CommandStat>
  /** The slowest hooks (`hook <event>`), by p95 and then p50, at most `top`. */
  readonly hooks: ReadonlyArray<CommandStat>
  /** Non-zero exit codes, the most frequent first. */
  readonly failures: ReadonlyArray<FailureStat>
  /** Every version, oldest first. */
  readonly versions: ReadonlyArray<VersionStat>
  /** The commands and hooks present in two or more versions, the largest p95 rise first. */
  readonly comparison: ReadonlyArray<VersionComparison>
}

/** Options of {@link telemetryReport}. */
export interface ReportOptions {
  /** How many commands and how many hooks to list. Defaults to {@link DEFAULT_TOP}. */
  readonly top?: number
  /** Lines of the run files that could not be read, carried into the report. */
  readonly skipped?: number
}

/** How many commands and hooks the report lists when `top` is not given. */
export const DEFAULT_TOP = 10

/** The most commands named for one exit code. */
const FAILED_COMMANDS = 3

/** True for the name of a hook run (`hook session-start`). */
const isHook = (command: string): boolean => command.startsWith("hook ")

/**
 * The value at the given percentile by the nearest-rank method over durations sorted ascending: the
 * value at rank `ceil(p/100 * n)`. Rounded to 0.1 ms like a record.
 */
export const percentile = (sorted: ReadonlyArray<number>, p: number): number => {
  const value = sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0
  return Math.round(value * 10) / 10
}

const durations = (rows: ReadonlyArray<ReportRecord>): DurationStat => {
  const sorted = rows.map(({ ms }) => ms).toSorted((a, b) => a - b)
  return { count: sorted.length, p50: percentile(sorted, 50), p95: percentile(sorted, 95) }
}

const groupBy = <T>(rows: ReadonlyArray<T>, key: (row: T) => string): Map<string, Array<T>> => {
  const groups = new Map<string, Array<T>>()
  for (const row of rows) {
    const group = groups.get(key(row))
    if (group === undefined) groups.set(key(row), [row])
    else group.push(row)
  }
  return groups
}

const bySlowest = (a: CommandStat, b: CommandStat): number =>
  b.p95 - a.p95 || b.p50 - a.p50 || b.count - a.count || a.command.localeCompare(b.command)

const earliest = (rows: ReadonlyArray<ReportRecord>): string =>
  rows.reduce(
    (first, { at }) => (Date.parse(at) < Date.parse(first) ? at : first),
    rows[0]?.at ?? "",
  )

/**
 * The telemetry report over run records: the slowest commands and hooks by p50 and p95, the
 * failures by exit code, and a per-version comparison. Pure: the same records give the same report,
 * whatever their order.
 */
export const telemetryReport = (
  records: ReadonlyArray<ReportRecord>,
  options: ReportOptions = {},
): TelemetryReport => {
  const top = options.top ?? DEFAULT_TOP
  const byCommand = [...groupBy(records, ({ command }) => command)].map(
    ([command, rows]): CommandStat => ({
      command,
      ...durations(rows),
      failures: rows.filter(({ exit }) => exit !== 0).length,
    }),
  )
  const slowest = byCommand.toSorted(bySlowest)
  const failed = records.filter(({ exit }) => exit !== 0)
  const failures = [...groupBy(failed, ({ exit }) => String(exit))]
    .map(([code, rows]): FailureStat => {
      const named = [...groupBy(rows, ({ command }) => command)]
        .toSorted(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b))
        .slice(0, FAILED_COMMANDS)
        .map(([command]) => command)
      return { exit: Number(code), count: rows.length, commands: named }
    })
    .toSorted((a, b) => b.count - a.count || a.exit - b.exit)
  const sortedVersions = [...groupBy(records, ({ version }) => version)]
    .map(([version, rows]) => ({ version, rows, firstSeen: earliest(rows) }))
    .toSorted(
      (a, b) =>
        Date.parse(a.firstSeen) - Date.parse(b.firstSeen) || a.version.localeCompare(b.version),
    )
  const order = new Map(sortedVersions.map(({ version }, index) => [version, index]))
  const comparison = byCommand
    .flatMap(({ command }): Array<VersionComparison> => {
      const versions = [
        ...groupBy(
          records.filter((row) => row.command === command),
          ({ version }) => version,
        ),
      ]
        .map(([version, rows]): VersionDuration => ({ version, ...durations(rows) }))
        .toSorted((a, b) => (order.get(a.version) ?? 0) - (order.get(b.version) ?? 0))
      const newest = versions.at(-1)
      const before = versions.at(-2)
      return newest === undefined || before === undefined
        ? []
        : [
            {
              command,
              versions,
              p95Delta: Math.round((newest.p95 - before.p95) * 10) / 10,
            },
          ]
    })
    .toSorted((a, b) => b.p95Delta - a.p95Delta || a.command.localeCompare(b.command))
  const times = records.map(({ at }) => at).toSorted((a, b) => Date.parse(a) - Date.parse(b))
  return {
    runs: records.length,
    skipped: options.skipped ?? 0,
    first: times[0],
    last: times.at(-1),
    commands: slowest.filter(({ command }) => !isHook(command)).slice(0, top),
    hooks: slowest.filter(({ command }) => isHook(command)).slice(0, top),
    failures,
    versions: sortedVersions.map(({ version, rows, firstSeen }) => ({
      version,
      firstSeen,
      ...durations(rows),
      failures: rows.filter(({ exit }) => exit !== 0).length,
    })),
    comparison,
  }
}

/** The report as indented JSON, for a machine reader. */
export const renderReportJson = (report: TelemetryReport): string => JSON.stringify(report, null, 2)

const ms = (value: number): string => `${value}ms`

const signed = (value: number): string => `${value > 0 ? "+" : ""}${value}ms`

const table = (rows: ReadonlyArray<ReadonlyArray<string>>): ReadonlyArray<string> => {
  const widths = (rows[0] ?? []).map((_, column) =>
    Math.max(...rows.map((row) => (row[column] ?? "").length)),
  )
  return rows.map((row) =>
    row
      .map((cell, column) =>
        column === 0 ? cell.padEnd(widths[column] ?? 0) : cell.padStart(widths[column] ?? 0),
      )
      .join("  ")
      .trimEnd(),
  )
}

const statRows = (stats: ReadonlyArray<CommandStat>) =>
  table([
    ["command", "runs", "p50", "p95", "failed"],
    ...stats.map(({ command, count, p50, p95, failures }) => [
      command,
      String(count),
      ms(p50),
      ms(p95),
      String(failures),
    ]),
  ])

/** The report as plain text for a terminal: one section per question, tables aligned by column. */
export const renderReportText = (report: TelemetryReport): string => {
  if (report.runs === 0)
    return [
      "No telemetry runs recorded.",
      ...(report.skipped > 0 ? [`${report.skipped} lines could not be read.`] : []),
    ].join("\n")
  const head = `${report.runs} runs from ${report.first} to ${report.last}${report.skipped > 0 ? `; ${report.skipped} lines could not be read` : ""}`
  return [
    head,
    "",
    "Slowest commands (by p95):",
    ...(report.commands.length === 0 ? ["  none"] : statRows(report.commands).map((l) => `  ${l}`)),
    "",
    "Slowest hooks (by p95):",
    ...(report.hooks.length === 0 ? ["  none"] : statRows(report.hooks).map((l) => `  ${l}`)),
    "",
    "Failures by exit code:",
    ...(report.failures.length === 0
      ? ["  none"]
      : report.failures.map(
          ({ exit, count, commands }) => `  exit ${exit}: ${count} (${commands.join(", ")})`,
        )),
    "",
    "Versions (oldest first):",
    ...table([
      ["version", "runs", "p50", "p95", "failed"],
      ...report.versions.map(({ version, count, p50, p95, failures }) => [
        version,
        String(count),
        ms(p50),
        ms(p95),
        String(failures),
      ]),
    ]).map((l) => `  ${l}`),
    "",
    "Commands in two or more versions (p95 change, newest against the one before):",
    ...(report.comparison.length === 0
      ? ["  none"]
      : report.comparison.map(
          ({ command, versions, p95Delta }) =>
            `  ${command}: ${versions.map(({ version, p95 }) => `${version} ${ms(p95)}`).join(" -> ")} (${signed(p95Delta)})`,
        )),
  ].join("\n")
}
