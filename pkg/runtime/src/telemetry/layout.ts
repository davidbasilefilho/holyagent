/**
 * The paths of the telemetry repository, relative to its root and always with `/`, as the program
 * in Blood writes them (pkg/telemetry/place.blood):
 *
 *     README.md, summary.json                         every machine, derived
 *     <machine id>/README.md, summary.json            one machine, derived
 *     <machine id>/meta.json, <UTC day>.jsonl         the machine's label and run records
 *     <machine id>/sessions/<YYYY-MM>/README.md       the month's sessions, derived
 *     <machine id>/sessions/<YYYY-MM>/<harness>-<key>.json   the record of a session
 *     <machine id>/sessions/<YYYY-MM>/<harness>-<key>.md     the page of a session, derived
 *
 * Every part of a path is checked against its shape, so no name can climb out of its folder.
 */
export const ROOT_README = "README.md"

const SUMMARY = "summary.json"
const META = "meta.json"
const SESSIONS = "sessions"

/** The harnesses a session can come from; `agy` is Antigravity. */
const SESSION_HARNESSES = ["claude", "pi", "codex", "agy"]

const MACHINE = /^[0-9a-f]{12}$/
const MONTH = /^\d{4}-\d{2}$/
const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.jsonl$/
const SESSION_FILE = new RegExp(`^(?:${SESSION_HARNESSES.join("|")})-[0-9a-f]{16}\\.(json|md)$`)

/** A machine's label file. */
export const machineMetaPath = (machine: string): string => `${machine}/${META}`

/** What a path of the telemetry repository is, and whose; a file at the root is of no machine. */
export type TelemetryPath =
  | { readonly kind: "page" }
  | { readonly kind: "page" | "meta" | "day" | "session"; readonly machine: string }

/**
 * Reads a repository path into what it is, so the sync admits only the files HolyAgent writes and
 * tells the pages and summaries (`page`), which are made again, from the data they come from.
 * Undefined for any other path.
 */
export const classifyPath = (path: string): TelemetryPath | undefined => {
  if (path === ROOT_README || path === SUMMARY) return { kind: "page" }
  const [machine = "", first = "", month = "", name = "", ...more] = path.split("/")
  if (!MACHINE.test(machine)) return undefined
  if (month === "" && path === `${machine}/${first}`) {
    if (first === ROOT_README || first === SUMMARY) return { kind: "page", machine }
    if (first === META) return { kind: "meta", machine }
    return DAY_FILE.test(first) ? { kind: "day", machine } : undefined
  }
  if (first !== SESSIONS || !MONTH.test(month) || more.length > 0) return undefined
  if (name === ROOT_README) return { kind: "page", machine }
  const extension = SESSION_FILE.exec(name)?.[1]
  if (extension === undefined) return undefined
  return { kind: extension === "json" ? "session" : "page", machine }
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
  SUMMARY,
  ...[ROOT_README, SUMMARY, META, `${MONTH_GLOB}-${DIGIT.repeat(2)}.jsonl`].map(
    (name) => `${MACHINE_GLOB}/${name}`,
  ),
  ...[
    ROOT_README,
    ...SESSION_HARNESSES.flatMap((harness) =>
      ["json", "md"].map((extension) => `${harness}-${HEX.repeat(16)}.${extension}`),
    ),
  ].map((name) => `${MACHINE_GLOB}/${SESSIONS}/${MONTH_GLOB}/${name}`),
].map((pattern) => `/${pattern}`)
