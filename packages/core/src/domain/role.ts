import { Schema } from "effect"

import { Text } from "./primitives.ts"
import { AgentKind, type RoleTask, routeFor } from "./route.ts"

/**
 * The role an Assignment's agent has, as the root states it in its own words (`security reviewer
 * for the setup undo paths`) with the parts a list can show and filter by: a short name, the kind
 * of work and, when the root names one, what the role is for. The kind is that of the base agent
 * that carries the Assignment's route, so it never disagrees with the tools the agent has.
 */
export const AssignmentRole = Schema.Struct({
  /** The short role name: `security reviewer`. */
  name: Text,
  /** The kind of work: a `reader`, a `writer`, a `visual` agent or a read-only visual `inspector`. */
  kind: AgentKind,
  /** What the role is for, in the root's words, when it said: `the setup undo paths`. */
  focus: Schema.optionalKey(Text),
})
/** A decoded Assignment role. */
export type AssignmentRole = typeof AssignmentRole.Type

/** The words that join a role's name to its focus, as in `security reviewer for the setup`. */
const FOCUS_JOINER = /^(\S.*?)\s+for\s+(\S.*)$/

/** A role in natural words: its name, then ` for ` and its focus when it has one. */
export const roleText = (role: AssignmentRole): string =>
  role.focus === undefined ? role.name : `${role.name} for ${role.focus}`

/**
 * The role of an Assignment from what the root said and the route that carries it. A statement
 * reads as `<name> for <focus>` when it has a `for`, and as a bare name otherwise; whitespace runs
 * collapse so a role stays on one line. With no statement the role is derived from the role task
 * (`implementation worker` for `Worker.implementation`), so every Assignment has one.
 */
export const roleOf = (roleTask: RoleTask, statement?: string): AssignmentRole => {
  const route = routeFor(roleTask)
  const said = statement?.replace(/\s+/g, " ").trim()
  if (said === undefined || said === "")
    return { name: `${route.task} ${route.role}`.toLowerCase(), kind: route.agentKind }
  const [, name, focus] = FOCUS_JOINER.exec(said) ?? []
  return name === undefined || focus === undefined
    ? { name: said, kind: route.agentKind }
    : { name, kind: route.agentKind, focus }
}

/** The word views print for what an older record does not carry. */
export const UNKNOWN = "unknown"

/**
 * Whether a role matches a filter: `kind` is the exact kind, and `words` a case-insensitive part of
 * the name or the focus. A record with no role matches no filter, since its role is unknown.
 */
export const roleMatches = (
  role: AssignmentRole | undefined,
  filter: { readonly kind?: AgentKind | undefined; readonly words?: string | undefined },
): boolean => {
  if (filter.kind === undefined && filter.words === undefined) return true
  if (role === undefined) return false
  const words = filter.words?.trim().toLowerCase()
  return (
    (filter.kind === undefined || role.kind === filter.kind) &&
    (words === undefined || words === "" || roleText(role).toLowerCase().includes(words))
  )
}
