import type { Cell, Manifest } from "./schema.ts"
import type { StoredRun } from "./store.ts"

/** What a run about to start would be: the cell, the input hashes and the time limit it runs under. */
export interface Wanted {
  readonly cell: Cell
  readonly hashes: Manifest["hashes"]
  readonly timeoutMs: number
}

/** A stored run that a round can use as its own, with the manifest decoded. */
export interface Reusable {
  readonly round: string
  readonly runId: string
  readonly dir: string
  readonly manifest: Manifest
}

/** What {@link findReusable} decided: a run to reuse, or why none could be. */
export type ReuseDecision =
  | { readonly reuse: Reusable }
  | { readonly reuse: undefined; readonly reason: string }

/**
 * What differs between a stored run and the run a round wants, as short sentences; empty when the
 * cell is unchanged: the same model, effort, harness and its version, prompt, brief set, starter,
 * repeat and the same hash of the prompt, the brief set, the starter and the skill the baseline
 * loads.
 */
export const cellDifferences = (stored: Manifest, wanted: Wanted): Array<string> => {
  const found: Array<string> = []
  const compare = (
    label: string,
    was: string | number | undefined,
    now: string | number | undefined,
  ) => {
    if (was !== now) found.push(`${label} ${String(was)} -> ${String(now)}`)
  }
  compare("harness", stored.cell.harness.name, wanted.cell.harness.name)
  compare("harness version", stored.cell.harness.version, wanted.cell.harness.version)
  compare("model", stored.cell.model, wanted.cell.model)
  compare("effort", stored.cell.effort, wanted.cell.effort)
  compare("type", stored.cell.type, wanted.cell.type)
  compare("prompt version", stored.cell.promptVersion, wanted.cell.promptVersion)
  compare(
    "briefs version",
    stored.cell.briefsVersion ?? "none",
    wanted.cell.briefsVersion ?? "none",
  )
  compare("starter version", stored.cell.starterVersion, wanted.cell.starterVersion)
  compare("prompt hash", stored.hashes.prompt, wanted.hashes.prompt)
  compare("briefs hash", stored.hashes.briefs, wanted.hashes.briefs)
  compare("starter hash", stored.hashes.starter, wanted.hashes.starter)
  compare("skill hash", stored.hashes.frontendDesign, wanted.hashes.frontendDesign)
  return found
}

const lastAttemptMs = (manifest: Manifest) => {
  const last = manifest.attempts.at(-1)
  return last === undefined ? 0 : Date.parse(last.endedAt) - Date.parse(last.startedAt)
}

/**
 * Finds a stored baseline run to use in place of a new one: a completed run of the same type in
 * another round, whose round is not marked invalid, that has its capture, that finished inside the
 * time limit the new run would have, and whose cell is the one wanted. The newest such run wins.
 * When none qualifies, the reason names the newest stored run of the same repeat and what differs,
 * so a harness update or a new skill revision shows as the cause. `invalidRounds` maps the rounds
 * marked invalid to why.
 */
export const findReusable = (
  stored: ReadonlyArray<StoredRun>,
  round: string,
  condition: Manifest["condition"],
  wanted: Wanted,
  invalidRounds: ReadonlyMap<string, string>,
): ReuseDecision => {
  const candidates = stored.flatMap((run) =>
    "schemaVersion" in run.manifest &&
    run.manifest.condition === condition &&
    run.manifest.cell.type === wanted.cell.type &&
    run.manifest.cell.repeat === wanted.cell.repeat &&
    run.round !== round
      ? [{ run, manifest: run.manifest }]
      : [],
  )
  if (candidates.length === 0) return { reuse: undefined, reason: "no stored run of this cell" }
  const newest = (list: typeof candidates) =>
    list.toSorted((a, b) => Date.parse(b.manifest.endedAt) - Date.parse(a.manifest.endedAt))
  const problems = (candidate: (typeof candidates)[number]) => {
    const { run, manifest } = candidate
    const invalid = invalidRounds.get(run.round)
    return [
      ...(invalid === undefined ? [] : [`its round is marked invalid: ${invalid}`]),
      ...(manifest.exit.status === "completed" ? [] : [`it ${manifest.exit.status}`]),
      ...(run.capture === undefined ? ["it was not captured"] : []),
      ...(lastAttemptMs(manifest) > wanted.timeoutMs
        ? ["it ran longer than the new time limit"]
        : []),
      ...cellDifferences(manifest, wanted),
    ]
  }
  const qualified = newest(candidates.filter((candidate) => problems(candidate).length === 0))[0]
  if (qualified !== undefined)
    return {
      reuse: {
        round: qualified.run.round,
        runId: qualified.run.runId,
        dir: qualified.run.dir,
        manifest: qualified.manifest,
      },
    }
  const closest = newest(candidates)[0]
  return closest === undefined
    ? { reuse: undefined, reason: "no stored run of this cell" }
    : {
        reuse: undefined,
        reason: `${closest.run.round}/${closest.run.runId} cannot be reused: ${problems(closest).join("; ")}`,
      }
}
