import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

import { piPackageSourceMatches } from "../../../runtime/src/config/pi-packages.ts"

/** The package whose `subagents:*` lifecycle events the reminder and the wait tool read. */
const SUBAGENT_PACKAGE = "@tintinweb/pi-subagents"

/**
 * Whether Pi reports a loadout exposure (`direct`, `codemode`, `hidden` and the like) for its
 * tools. Native tools, aliases and codemode depend on that concept, so a host that lacks it, or
 * whose tool list cannot be read, is treated as unsupported: the features stay off rather than
 * guess. The check asks the host what it does and not which version it is, so a newer Pi that keeps
 * the feature needs no change here.
 */
export const reportsToolExposure = (pi: ExtensionAPI): boolean => {
  try {
    return pi.getAllTools().some((tool) => tool.exposure !== undefined)
  } catch {
    return false
  }
}

/**
 * Whether the `subagents:*` lifecycle events can be trusted to cover every agent. They come from
 * the subagent package, not from Pi, so the events are known when no `Agent` tool exists (no agent
 * can run) or when it comes from that package at a release inside its range. An `Agent` tool from
 * another source, or a tool list that cannot be read, may run agents that publish nothing here, so
 * it counts as unknown.
 */
export const subagentEventsKnown = (pi: ExtensionAPI): boolean => {
  try {
    const agent = pi.getAllTools().find((tool) => tool.name === "Agent")
    return (
      agent === undefined ||
      (agent.sourceInfo?.origin === "package" &&
        piPackageSourceMatches(SUBAGENT_PACKAGE, agent.sourceInfo.source))
    )
  } catch {
    return false
  }
}
