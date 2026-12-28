import { DAY, Harness, MACHINE_ID, SESSION_KEY } from "./session.ts"

/**
 * The paths of the v2 telemetry repository, relative to its root and always with `/`:
 *
 *     README.md, summary.json                         every machine, derived
 *     <machine id>/README.md, summary.json            one machine, derived
 *     <machine id>/meta.json, <UTC day>.jsonl         the machine's label and run records
 *     <machine id>/sessions/<YYYY-MM>/README.md       the month's sessions, derived
 *     <machine id>/sessions/<YYYY-MM>/<harness>-<key>.json   the session file
 *     <machine id>/sessions/<YYYY-MM>/<harness>-<key>.md     the session's README, derived
 *
 * A session lives under the month it started in, so it never moves. Every part of a path is checked
 * against its shape, so no value can climb out of its folder.
 */
export const ROOT_README = "README.md"

/** The summary of every machine, at the root. */
export const ROOT_SUMMARY = "summary.json"

/** The file name of a README, the same at every level. */
export const README = "README.md"

/** The file name of a summary, the same at the root and in a machine folder. */
export const SUMMARY = "summary.json"

/** The file name of a machine's label. */
export const META = "meta.json"

/** The folder of a machine that holds its sessions. */
export const SESSIONS = "sessions"

const MONTH = /^\d{4}-\d{2}$/

/** A path part that does not have its shape; never a usable folder name. */
const INVALID = "invalid"

const part = (pattern: RegExp, value: string): string => (pattern.test(value) ? value : INVALID)

/** The month folder of a session: the `YYYY-MM` of the ISO time it started at. */
export const monthOf = (startedAt: string): string => part(MONTH, startedAt.slice(0, 7))

/** What names a session's files: its machine, harness, session key and start. */
export interface SessionRef {
  readonly machine: string
  readonly harness: Harness
  readonly key: string
  readonly startedAt: string
}

/** A machine's folder. */
export const machineFolder = (machine: string): string => part(MACHINE_ID, machine)

/** A machine's README. */
export const machineReadmePath = (machine: string): string => `${machineFolder(machine)}/${README}`

/** A machine's summary. */
export const machineSummaryPath = (machine: string): string =>
  `${machineFolder(machine)}/${SUMMARY}`

/** A machine's label file. */
export const machineMetaPath = (machine: string): string => `${machineFolder(machine)}/${META}`

/** A machine's run records of one UTC day. */
export const dayFilePath = (machine: string, day: string): string =>
  `${machineFolder(machine)}/${part(DAY, day)}.jsonl`

/** A machine's folder of one month's sessions. */
export const monthFolder = (machine: string, month: string): string =>
  `${machineFolder(machine)}/${SESSIONS}/${part(MONTH, month)}`

/** The README of a machine's sessions of one month. */
export const monthReadmePath = (machine: string, month: string): string =>
  `${monthFolder(machine, month)}/${README}`

/** The base name of a session's files: `<harness>-<key>`. */
export const sessionBaseName = (ref: Pick<SessionRef, "harness" | "key">): string =>
  `${ref.harness}-${part(SESSION_KEY, ref.key)}`

/** A session's file. */
export const sessionFilePath = (ref: SessionRef): string =>
  `${monthFolder(ref.machine, monthOf(ref.startedAt))}/${sessionBaseName(ref)}.json`

/** A session's README. */
export const sessionReadmePath = (ref: SessionRef): string =>
  `${monthFolder(ref.machine, monthOf(ref.startedAt))}/${sessionBaseName(ref)}.md`

/** The links between READMEs, relative to the README that holds them. */
export const links = {
  /** From the root README to a machine's README. */
  rootToMachine: (machine: string): string => machineReadmePath(machine),
  /** From a machine's README to a session's README. */
  machineToSession: (ref: Pick<SessionRef, "harness" | "key" | "startedAt">): string =>
    `${SESSIONS}/${monthOf(ref.startedAt)}/${sessionBaseName(ref)}.md`,
  /** From a machine's README to a month's README. */
  machineToMonth: (month: string): string => `${SESSIONS}/${part(MONTH, month)}/${README}`,
  /** From a month's README to a session's README beside it. */
  monthToSession: (ref: Pick<SessionRef, "harness" | "key">): string =>
    `${sessionBaseName(ref)}.md`,
  /** From a machine's README up to the root README. */
  machineToRoot: `../${README}`,
  /** From a month's or a session's README up to its machine's README. */
  toMachine: `../../${README}`,
} as const

/** What a path of the telemetry repository is, or undefined for a path v2 does not write. */
export type TelemetryPath =
  | { readonly kind: "rootReadme" | "rootSummary" }
  | { readonly kind: "machineReadme" | "machineSummary" | "meta"; readonly machine: string }
  | { readonly kind: "day"; readonly machine: string; readonly day: string }
  | { readonly kind: "monthReadme"; readonly machine: string; readonly month: string }
  | {
      readonly kind: "session" | "sessionReadme"
      readonly machine: string
      readonly month: string
      readonly harness: Harness
      readonly key: string
    }

const SESSION_FILE = new RegExp(`^(${Harness.literals.join("|")})-([0-9a-f]{16})\\.(json|md)$`)
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/

/**
 * Reads a repository path into what it is, so the sync admits only the files v2 writes and tells
 * derived files from the data they come from. Undefined for any other path.
 */
export const classifyPath = (path: string): TelemetryPath | undefined => {
  if (path === ROOT_README) return { kind: "rootReadme" }
  if (path === ROOT_SUMMARY) return { kind: "rootSummary" }
  const [machine = "", ...rest] = path.split("/")
  if (!MACHINE_ID.test(machine)) return undefined
  if (rest.length === 1) {
    const [name = ""] = rest
    if (name === README) return { kind: "machineReadme", machine }
    if (name === SUMMARY) return { kind: "machineSummary", machine }
    if (name === META) return { kind: "meta", machine }
    const day = DAY_FILE.exec(name)?.[1]
    return day !== undefined && DAY.test(day) ? { kind: "day", machine, day } : undefined
  }
  const [sessions, month = "", name = "", ...more] = rest
  if (sessions !== SESSIONS || !MONTH.test(month) || more.length > 0) return undefined
  if (name === README) return { kind: "monthReadme", machine, month }
  const match = SESSION_FILE.exec(name)
  if (match === null) return undefined
  return {
    kind: match[3] === "json" ? "session" : "sessionReadme",
    machine,
    month,
    harness: match[1] as Harness,
    key: match[2] ?? "",
  }
}

const HEX = "[0-9a-f]"
const DIGIT = "[0-9]"
const MACHINE_GLOB = HEX.repeat(12)
const MONTH_GLOB = `${DIGIT.repeat(4)}-${DIGIT.repeat(2)}`

/**
 * The files of the repository that may be written to disk, as the patterns of git's sparse
 * checkout: the ones {@link classifyPath} knows, and no other name a remote may hold.
 */
export const SPARSE_PATTERNS: ReadonlyArray<string> = [
  ROOT_README,
  ROOT_SUMMARY,
  ...[README, SUMMARY, META, `${MONTH_GLOB}-${DIGIT.repeat(2)}.jsonl`].map(
    (name) => `${MACHINE_GLOB}/${name}`,
  ),
  ...[
    README,
    ...Harness.literals.flatMap((harness) =>
      ["json", "md"].map((extension) => `${harness}-${HEX.repeat(16)}.${extension}`),
    ),
  ].map((name) => `${MACHINE_GLOB}/${SESSIONS}/${MONTH_GLOB}/${name}`),
].map((pattern) => `/${pattern}`)

/** True for a file the sync regenerates and never merges by hand: a README or a summary. */
export const isDerived = (path: TelemetryPath): boolean =>
  path.kind !== "session" && path.kind !== "meta" && path.kind !== "day"
