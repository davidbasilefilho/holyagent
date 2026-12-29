import { Schema } from "effect"

import { looksLikeCredential } from "./credential.ts"
import { MAX_LINE_CHARS } from "./limits.ts"
import { LEGACY_MACHINE } from "./machine.ts"
import type { RunRecord } from "./record.ts"

/**
 * The fields of a run record. The report needs only the first five; the others are optional, so a
 * record from before they were written still counts, and they are listed so that a record of this
 * version has no field the schema does not know. A record that gained a field since, or came from a
 * newer version, still counts, because the report accepts excess properties (see below).
 */
export const RecordFields = Schema.Struct({
  at: Schema.String,
  command: Schema.String,
  ms: Schema.Finite,
  exit: Schema.Int,
  version: Schema.String,
  harness: Schema.optionalKey(Schema.String),
  os: Schema.optionalKey(Schema.String),
  machine: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
})

// Excess properties are accepted on purpose, unlike at the other data boundaries of this repository
// (which decode with `onExcessProperty: "error"`): a record written by a newer version carries
// fields this report does not read, and refusing them would skip every run of that version.
const decodeLine = Schema.decodeUnknownOption(Schema.fromJsonString(RecordFields))

/**
 * A run record as the report reads it: the subset of {@link RunRecord} that it uses, and the
 * machine that wrote it. The machine comes from the folder the record was found in, not from the
 * record's own field, so a record without one is the {@link LEGACY_MACHINE}'s.
 */
export type ReportRecord = Pick<RunRecord, "at" | "command" | "ms" | "exit" | "version"> & {
  readonly machine?: string
  /** The error tag of a failed run, as recorded (a name of `ERROR_NAMES` or the placeholder). */
  readonly error?: string
}

/** A machine that wrote records: its id and the name it is shown by (the id when it has none). */
export interface MachineInfo {
  readonly id: string
  readonly name: string
}

/**
 * The ids of the machines a `--machine` value names: the one whose id is exactly the value, and
 * every one whose name equals it ignoring case (two machines may share a name, and then both are
 * kept).
 */
export const matchMachines = (
  machines: ReadonlyArray<MachineInfo>,
  wanted: string,
): ReadonlyArray<string> =>
  machines
    .filter(({ id, name }) => id === wanted || name.toLowerCase() === wanted.toLowerCase())
    .map(({ id }) => id)

/** The lines of the run files turned into records, and how many lines could not be read. */
export interface DecodedRecords {
  readonly records: ReadonlyArray<ReportRecord>
  readonly skipped: number
}

/** The name a command or version gets when the file has none that is safe to print. */
const UNKNOWN = "unknown"

/** The shape of a command, hook or version name the report prints: short and plain. */
const SAFE_LABEL = /^[A-Za-z0-9 ._:@-]{1,100}$/

const labelOf = (value: string): string =>
  SAFE_LABEL.test(value) && !looksLikeCredential(value) ? value : UNKNOWN

/**
 * Decodes the lines of run files into records. A blank line is ignored; a line that is not JSON,
 * lacks a field the report needs, has a time that is not a date or is longer than
 * {@link MAX_LINE_CHARS} is counted in `skipped` and never stops the others. The files are plain
 * text a person or another tool can edit, so what reaches the report is normalized: the time as an
 * ISO timestamp, and a command or version that is not a short plain name (letters, digits, space
 * and `._:@-`), or that looks like a credential, as `unknown`. That keeps control characters,
 * escape sequences and long or secret-shaped text out of the text and JSON output.
 */
export const decodeRecords = (lines: ReadonlyArray<string>): DecodedRecords => {
  const records: Array<ReportRecord> = []
  let skipped = 0
  for (const line of lines) {
    if (line.trim() === "") continue
    // A record is a couple of hundred characters; a longer line is not one and is not parsed.
    if (line.length > MAX_LINE_CHARS) {
      skipped += 1
      continue
    }
    const decoded = decodeLine(line)
    if (decoded._tag === "None") {
      skipped += 1
      continue
    }
    const { at, command, ms, exit, version, error } = decoded.value
    const time = Date.parse(at)
    if (Number.isNaN(time)) {
      skipped += 1
      continue
    }
    records.push({
      at: new Date(time).toISOString(),
      command: labelOf(command),
      ms,
      exit,
      version: labelOf(version),
      ...(error === undefined ? {} : { error: labelOf(error) }),
    })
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

/** One machine across all of its runs. */
export interface MachineStat extends DurationStat {
  readonly machine: string
  /** The name shown for the machine: its `telemetry.machineName`, else its id. */
  readonly name: string
  readonly failures: number
  /** The time of the machine's first and last record. */
  readonly first: string
  readonly last: string
}

/** What {@link telemetryReport} returns. */
export interface TelemetryReport {
  /** The runs the report covers. */
  readonly runs: number
  /** The lines that could not be read; zero for a report built from records alone. */
  readonly skipped: number
  readonly first: string | undefined
  readonly last: string | undefined
  /**
   * The slowest commands, by p95 and then p50, at most `top`. Hooks are in `hooks`, and the
   * commands that run another command are in `wrapped`.
   */
  readonly commands: ReadonlyArray<CommandStat>
  /**
   * The commands whose duration is another command's ({@link WRAPPING_COMMANDS}), by p95 and then
   * p50, at most `top`: they would top `commands` with the time of the command they wrap.
   */
  readonly wrapped: ReadonlyArray<CommandStat>
  /** The slowest hooks (`hook <event>`), by p95 and then p50, at most `top`. */
  readonly hooks: ReadonlyArray<CommandStat>
  /** Non-zero exit codes, the most frequent first. */
  readonly failures: ReadonlyArray<FailureStat>
  /** Every version, oldest first. */
  readonly versions: ReadonlyArray<VersionStat>
  /** Every machine that wrote a record, the busiest first. */
  readonly machines: ReadonlyArray<MachineStat>
  /** The commands and hooks present in two or more versions, the largest p95 rise first. */
  readonly comparison: ReadonlyArray<VersionComparison>
}

/** Options of {@link telemetryReport}. */
export interface ReportOptions {
  /** How many commands and how many hooks to list. Defaults to {@link DEFAULT_TOP}. */
  readonly top?: number
  /** Lines of the run files that could not be read, carried into the report. */
  readonly skipped?: number
  /** The names of the machines; a machine not listed is shown by its id. */
  readonly machines?: ReadonlyArray<MachineInfo>
}

/** How many commands and hooks the report lists when `top` is not given. */
export const DEFAULT_TOP = 10

/** The most commands named for one exit code. */
const FAILED_COMMANDS = 3

/** True for the name of a hook run (`hook session-start`). */
const isHook = (command: string): boolean => command.startsWith("hook ")

/**
 * The commands that run another command and record its time: `lease run` takes a lease and runs the
 * command after `--`, so its duration is that command's (a whole `mise run verify` takes minutes),
 * not HolyAgent's, and the report lists it apart from the slowest commands.
 */
const WRAPPING_COMMANDS: ReadonlySet<string> = new Set(["lease run"])

const isWrapping = (command: string): boolean => WRAPPING_COMMANDS.has(command)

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

const push = <T>(groups: Map<string, Array<T>>, key: string, row: T): void => {
  const group = groups.get(key)
  if (group === undefined) groups.set(key, [row])
  else group.push(row)
}

const groupBy = <T>(rows: ReadonlyArray<T>, key: (row: T) => string): Map<string, Array<T>> => {
  const groups = new Map<string, Array<T>>()
  for (const row of rows) push(groups, key(row), row)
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
  // One pass over the records: each command's rows, split by version, and the failures by exit code.
  // Looking the rows of each command up again in the whole list would cost commands x records.
  const commandRows = new Map<string, Map<string, Array<ReportRecord>>>()
  const failed = new Map<string, Array<ReportRecord>>()
  const versionRows = new Map<string, Array<ReportRecord>>()
  const machineRows = new Map<string, Array<ReportRecord>>()
  for (const row of records) {
    push(machineRows, row.machine ?? LEGACY_MACHINE, row)
    const versions = commandRows.get(row.command) ?? new Map<string, Array<ReportRecord>>()
    commandRows.set(row.command, versions)
    push(versions, row.version, row)
    push(versionRows, row.version, row)
    if (row.exit !== 0) push(failed, String(row.exit), row)
  }
  const byCommand = [...commandRows].map(([command, versions]) => {
    const rows = [...versions.values()].flat()
    return {
      versions,
      stat: {
        command,
        ...durations(rows),
        failures: rows.filter(({ exit }) => exit !== 0).length,
      } satisfies CommandStat,
    }
  })
  const slowest = byCommand.map(({ stat }) => stat).toSorted(bySlowest)
  const failures = [...failed]
    .map(([code, rows]): FailureStat => {
      const named = [...groupBy(rows, ({ command }) => command)]
        .toSorted(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b))
        .slice(0, FAILED_COMMANDS)
        .map(([command]) => command)
      return { exit: Number(code), count: rows.length, commands: named }
    })
    .toSorted((a, b) => b.count - a.count || a.exit - b.exit)
  const sortedVersions = [...versionRows]
    .map(([version, rows]) => ({ version, rows, firstSeen: earliest(rows) }))
    .toSorted(
      (a, b) =>
        Date.parse(a.firstSeen) - Date.parse(b.firstSeen) || a.version.localeCompare(b.version),
    )
  const order = new Map(sortedVersions.map(({ version }, index) => [version, index]))
  const comparison = byCommand
    .flatMap(({ stat, versions: byVersion }): Array<VersionComparison> => {
      const versions = [...byVersion]
        .map(([version, rows]): VersionDuration => ({ version, ...durations(rows) }))
        .toSorted((a, b) => (order.get(a.version) ?? 0) - (order.get(b.version) ?? 0))
      const newest = versions.at(-1)
      const before = versions.at(-2)
      return newest === undefined || before === undefined
        ? []
        : [
            {
              command: stat.command,
              versions,
              p95Delta: Math.round((newest.p95 - before.p95) * 10) / 10,
            },
          ]
    })
    .toSorted((a, b) => b.p95Delta - a.p95Delta || a.command.localeCompare(b.command))
  const names = new Map((options.machines ?? []).map(({ id, name }) => [id, name]))
  const machines = [...machineRows]
    .map(([machine, rows]): MachineStat => {
      const times = rows.map(({ at }) => at).toSorted((a, b) => Date.parse(a) - Date.parse(b))
      return {
        machine,
        name: names.get(machine) ?? machine,
        ...durations(rows),
        failures: rows.filter(({ exit }) => exit !== 0).length,
        first: times[0] ?? "",
        last: times.at(-1) ?? "",
      }
    })
    .toSorted((a, b) => b.count - a.count || a.machine.localeCompare(b.machine))
  const times = records.map(({ at }) => at).toSorted((a, b) => Date.parse(a) - Date.parse(b))
  return {
    runs: records.length,
    skipped: options.skipped ?? 0,
    first: times[0],
    last: times.at(-1),
    commands: slowest
      .filter(({ command }) => !isHook(command) && !isWrapping(command))
      .slice(0, top),
    wrapped: slowest.filter(({ command }) => isWrapping(command)).slice(0, top),
    hooks: slowest.filter(({ command }) => isHook(command)).slice(0, top),
    failures,
    machines,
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
  // A fold, not Math.max(...): spreading thousands of rows into arguments can throw a RangeError.
  const widths = (rows[0] ?? []).map((_, column) =>
    rows.reduce((widest, row) => Math.max(widest, (row[column] ?? "").length), 0),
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
    ...(report.wrapped.length === 0
      ? []
      : [
          "Commands that run another command (the time is the wrapped command's):",
          ...statRows(report.wrapped).map((l) => `  ${l}`),
          "",
        ]),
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
    "Machines (busiest first):",
    ...table([
      ["machine", "runs", "p50", "p95", "failed", "last run"],
      ...report.machines.map(({ machine, name, count, p50, p95, failures, last }) => [
        name === machine ? machine : `${name} (${machine})`,
        String(count),
        ms(p50),
        ms(p95),
        String(failures),
        last,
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
