import type { CouncilIntegration } from "../config/integrations.ts"
import type { Config, RouteKey } from "../config/schema.ts"
import { type CouncilRole } from "../domain/council.ts"
import {
  type IntendedLaunch,
  type RoleTask,
  ROOT_EFFORTS,
  routeFor,
  TIER_MODELS,
} from "../domain/route.ts"
import { CODEX_ROUTES, screenRoute } from "../pi/codex/routes.ts"
import { routeModel } from "../pi/provider.ts"

/** The provider name a Codex member's launch records: Codex runs OpenAI's models. */
export const CODEX_MEMBER_PROVIDER = "openai"

/**
 * One council member as the plan and dispatch print it and the doctor reports it: whether it can
 * take part now, with the roles it may take, or why it cannot. Eligibility (see
 * `councilEligibility` in the runtime) is that the member's integration is enabled and logged in
 * and is not the integration the session's root runs in.
 */
export type MemberStatus =
  | {
      readonly member: CouncilIntegration
      readonly roles: ReadonlyArray<CouncilRole>
      readonly eligible: true
    }
  | {
      readonly member: CouncilIntegration
      readonly roles: ReadonlyArray<CouncilRole>
      readonly eligible: false
      /** Why the member is skipped, with what to do when the user can fix it. */
      readonly reason: string
    }

/** What a member is asked to do: an Assignment's work or review of it, or an opinion on direction. */
export type CouncilTarget =
  | {
      readonly role: "delegate" | "review"
      readonly roleTask: RoleTask
      /** Whether the Assignment carries the screen capability; a delegate runs on the screen route. */
      readonly screen?: boolean | undefined
    }
  | { readonly role: "opine" }

/**
 * The route-table row a review of work by `roleTask` runs on: the Assignment's own row when it is a
 * Reviewer, `Reviewer.visual` for visual work and `Reviewer.code` for any other work.
 */
export const reviewRowOf = (roleTask: RoleTask): RoleTask =>
  roleTask.startsWith("Reviewer.")
    ? roleTask
    : roleTask === "Worker.visual"
      ? "Reviewer.visual"
      : "Reviewer.code"

/** The route-table row a role of the council takes its model from. */
export const rowOf = (target: CouncilTarget): RouteKey =>
  target.role === "opine"
    ? "root"
    : target.role === "delegate"
      ? target.roleTask
      : reviewRowOf(target.roleTask)

/**
 * The launch a member is asked to run: what its integration has configured for the equivalent row
 * (see {@link rowOf}), with no map of its own. Claude Code resolves through its tiers (the root row
 * is the root agent's own model, the heavy tier), Pi through `pi.routes` and the providers the
 * config selects, Codex through its route table.
 *
 * @example
 *   memberLaunch(config, "codex", { role: "review", roleTask: "Worker.implementation" })
 *   // { host: "codex", provider: "openai", model: "gpt-6.3-astra", effort: "xhigh", profile: "normal" }
 */
export const memberLaunch = (
  config: Config,
  member: CouncilIntegration,
  target: CouncilTarget,
): IntendedLaunch => {
  const key = rowOf(target)
  // Only the Assignment's own work takes the screen route: a review runs on the reviewer's row.
  const screens = target.role === "delegate" && target.screen === true
  switch (member) {
    case "claude": {
      const row =
        key === "root"
          ? { model: TIER_MODELS.heavy, effort: ROOT_EFFORTS["claude-opus-5-6"] }
          : (() => {
              const route = routeFor(key)
              return { model: route.model, effort: route.effort }
            })()
      return { host: "claude", provider: "anthropic", ...row, profile: "normal" }
    }
    case "pi": {
      const route = routeModel(config, key, { screen: screens })
      return {
        host: "pi",
        provider: route.provider,
        model: route.model,
        effort: route.thinking,
        profile: config.pi.profile ?? "normal",
      }
    }
    case "codex": {
      const row = screens ? screenRoute(CODEX_ROUTES[key]) : CODEX_ROUTES[key]
      return {
        host: "codex",
        provider: CODEX_MEMBER_PROVIDER,
        model: row.model,
        effort: row.thinking,
        profile: "normal",
      }
    }
  }
}

/** What the council needs of an Assignment to resolve a member's launch for it. */
export interface CouncilAssignment {
  readonly id: string
  readonly roleTask: RoleTask
  readonly screen?: boolean | undefined
}

/** One resolved member launch, as a row of the plan's and dispatch's `council` list. */
export interface CouncilRow {
  readonly member: CouncilIntegration
  readonly role: CouncilRole
  /** The Assignment the row is for; absent for `opine`, which helps decide direction. */
  readonly assignment?: string
  readonly provider: string
  readonly model: string
  readonly effort: string
}

/**
 * The resolved launches of the members that can take part: for each member and each role it may
 * take, `delegate` and `review` for each Assignment given and one `opine` row. The list is its own,
 * apart from the routing candidates (which are filtered by the host the session runs in).
 */
export const councilRows = (
  config: Config,
  members: ReadonlyArray<{
    readonly member: CouncilIntegration
    readonly roles: ReadonlyArray<CouncilRole>
  }>,
  assignments: ReadonlyArray<CouncilAssignment>,
): ReadonlyArray<CouncilRow> =>
  members.flatMap(({ member, roles }) =>
    roles.flatMap((role): ReadonlyArray<CouncilRow> => {
      const row = (launch: IntendedLaunch, assignment?: string): CouncilRow => ({
        member,
        role,
        ...(assignment === undefined ? {} : { assignment }),
        provider: launch.provider,
        model: launch.model,
        effort: launch.effort,
      })
      return role === "opine"
        ? [row(memberLaunch(config, member, { role }))]
        : assignments.map(({ id, roleTask, screen }) =>
            row(memberLaunch(config, member, { role, roleTask, screen }), id),
          )
    }),
  )

/** What the plan and dispatch print of the council when it is on. */
export interface CouncilReport {
  /** The resolved launches of the members that can take part. */
  readonly members: ReadonlyArray<CouncilRow>
  /** The configured members that are skipped, each with the reason. */
  readonly skipped: ReadonlyArray<{ readonly member: CouncilIntegration; readonly reason: string }>
}

/**
 * The council's part of the plan or dispatch output for the Assignments given: the resolved launch
 * of each member that can take part and the members that are skipped with their reasons.
 */
export const councilReport = (
  config: Config,
  statuses: ReadonlyArray<MemberStatus>,
  assignments: ReadonlyArray<CouncilAssignment>,
): CouncilReport => ({
  members: councilRows(
    config,
    statuses.filter(({ eligible }) => eligible),
    assignments,
  ),
  skipped: statuses.flatMap((status) =>
    status.eligible ? [] : [{ member: status.member, reason: status.reason }],
  ),
})
