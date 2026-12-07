import type { Assignment } from "./assignment.ts"
import {
  DependencyNotAccepted,
  IntentClosed,
  InvalidTransition,
  MissingOwnership,
  OwnershipConflict,
  StaleRevision,
  UnknownRecord,
} from "./errors.ts"
import { firstOverlap, pathsOverlap, WHOLE_TREE } from "./paths.ts"
import type { Project } from "./project.ts"
import { isWriter } from "./route.ts"

/** Why an Assignment cannot start now. */
export type DispatchBlock =
  | InvalidTransition
  | UnknownRecord
  | IntentClosed
  | StaleRevision
  | MissingOwnership
  | DependencyNotAccepted
  | OwnershipConflict

const targetsOf = (assignment: Assignment): ReadonlyArray<string> =>
  (assignment.operationalResources ?? []).map(({ target }) => target)

/** A path spelled for comparison: `/`-separated, with no trailing separator. */
const comparable = (path: string): string => path.replaceAll("\\", "/").replace(/\/+$/, "")

/** The first of `targets` that overlaps one of the absolute paths `others`, as written. */
const overlappingTarget = (
  targets: ReadonlyArray<string>,
  others: ReadonlyArray<string>,
): string | undefined =>
  targets.find((target) =>
    others.some((other) => pathsOverlap(comparable(target), comparable(other))),
  )

/** An ownership path of the work tree at `root`, as the absolute path it names. */
const underRoot = (root: string, path: string): string =>
  path === WHOLE_TREE ? root : `${comparable(root)}/${path}`

/** The separator between a work tree's key and its root in the value kept with a Running writer. */
const ROOT_SEPARATOR = "@"

/**
 * The value kept as the work tree of a Running writer: the `key` that tells work trees apart, with
 * the top folder `root` of the work tree next to it when it is known, so a later dispatch can read
 * the writer's ownership paths as the absolute paths they name. The key never holds the separator.
 */
export const workTreeValue = (key: string, root?: string): string =>
  root === undefined ? key : `${key}${ROOT_SEPARATOR}${root}`

/** The key and, when it was recorded, the root of a value made by {@link workTreeValue}. */
export const workTreeParts = (value: string): { readonly key: string; readonly root?: string } => {
  const at = value.indexOf(ROOT_SEPARATOR)
  return at < 0 ? { key: value } : { key: value.slice(0, at), root: value.slice(at + 1) }
}

/**
 * The path two writers collide on, or undefined when they can run together. Ownership paths collide
 * when they overlap and the writers share a work tree (`sameTree`, or a work tree not known).
 * Operational targets are absolute: they collide when they overlap each other, or an ownership path
 * of a writer, read under the top folder of that writer's work tree. That folder is `root` for the
 * new Assignment, and `runningRoot` for the Running one (`root` when it works in the same work
 * tree). When the Running writer works in another work tree whose folder was not recorded, its
 * ownership paths cannot be placed, so a target and an ownership path collide. Without `root` the
 * same holds for a new writer's own ownership paths.
 */
export const writersConflict = (
  assignment: Assignment,
  running: Assignment,
  place: {
    readonly sameTree: boolean
    readonly root?: string
    readonly runningRoot?: string
  },
): string | undefined => {
  const ours = targetsOf(assignment)
  const theirs = targetsOf(running)
  const { sameTree, root } = place
  const against = (
    targets: ReadonlyArray<string>,
    paths: ReadonlyArray<string>,
    base: string | undefined,
  ): string | undefined => {
    if (targets.length === 0 || paths.length === 0) return undefined
    return base === undefined
      ? targets[0]
      : overlappingTarget(
          targets,
          paths.map((path) => underRoot(base, path)),
        )
  }
  return (
    overlappingTarget(ours, theirs) ??
    (sameTree ? firstOverlap(assignment.ownershipPaths, running.ownershipPaths) : undefined) ??
    against(ours, running.ownershipPaths, place.runningRoot ?? (sameTree ? root : undefined)) ??
    (sameTree || root !== undefined ? against(theirs, assignment.ownershipPaths, root) : undefined)
  )
}

/**
 * The first rule that keeps an Assignment from starting, or undefined when it can start: it is
 * Ready, its Intent is open and still at its revision, a writer owns a path and no Running writer
 * owns an overlapping one (equal paths or a directory prefix, ignoring case), and every dependency
 * is Succeeded and accepted at its revision. Dependencies named in `assumeAccepted` count as
 * accepted, for planning a run that will finish them first. Writers in different work trees may own
 * the same paths, since each tree has its own files: with the key of the work tree in `workTree`, a
 * Running writer counts only when it runs in that work tree or its work tree is not known. An
 * operational writer (one with operational targets, absolute paths) conflicts only with a Running
 * writer whose operational targets overlap its own, or whose ownership paths in the same work tree
 * overlap them; see {@link writersConflict} for `workTreeRoot`.
 */
export const dispatchBlock = (
  project: Project,
  assignment: Assignment,
  assumeAccepted: ReadonlySet<string> = new Set(),
  workTree?: string,
  workTreeRoot?: string,
): DispatchBlock | undefined => {
  if (assignment.state !== "Ready")
    return new InvalidTransition({ id: assignment.id, state: assignment.state, action: "dispatch" })
  const intent = project.intents.find((candidate) => candidate.id === assignment.intentId)
  if (intent === undefined) return new UnknownRecord({ kind: "intent", id: assignment.intentId })
  if (intent.state !== "Open") return new IntentClosed({ intentId: intent.id })
  if (intent.revision !== assignment.intentRevision)
    return new StaleRevision({ given: assignment.intentRevision, live: intent.revision })
  const writes = isWriter(assignment.roleTask)
  if (writes && assignment.ownershipPaths.length === 0 && !assignment.operationalResources?.length)
    return new MissingOwnership({ roleTask: assignment.roleTask })
  for (const id of assignment.dependencies) {
    if (assumeAccepted.has(id)) continue
    const dependency = project.assignments.find((candidate) => candidate.id === id)
    if (dependency === undefined) return new UnknownRecord({ kind: "assignment", id })
    const reason =
      dependency.state !== "Succeeded"
        ? `is ${dependency.state}, not Succeeded`
        : dependency.acceptance === undefined
          ? "is not accepted"
          : dependency.acceptance.revision !== assignment.intentRevision
            ? `was accepted at revision ${dependency.acceptance.revision}, not ${assignment.intentRevision}`
            : undefined
    if (reason !== undefined)
      return new DependencyNotAccepted({ id: assignment.id, dependency: id, reason })
  }
  if (writes)
    for (const running of project.assignments) {
      if (running.state !== "Running" || !isWriter(running.roleTask)) continue
      const there =
        running.specialist?.workTree === undefined
          ? undefined
          : workTreeParts(running.specialist.workTree)
      const here = workTree === undefined ? undefined : workTreeParts(workTree).key
      const path = writersConflict(assignment, running, {
        sameTree: here === undefined || there === undefined || there.key === here,
        ...(workTreeRoot === undefined ? {} : { root: workTreeRoot }),
        ...(there?.root === undefined ? {} : { runningRoot: there.root }),
      })
      if (path !== undefined)
        return new OwnershipConflict({ id: assignment.id, runningId: running.id, path })
    }
  return undefined
}
