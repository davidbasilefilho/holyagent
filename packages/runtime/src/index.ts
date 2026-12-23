export * from "./config/index.ts"
export * from "@holyagent/core/domain/acceptance.ts"
export * from "@holyagent/core/domain/assignment.ts"
export * from "@holyagent/core/domain/directive.ts"
export * from "@holyagent/core/domain/errors.ts"
export * from "@holyagent/core/domain/host.ts"
export * from "@holyagent/core/domain/ids.ts"
export * from "@holyagent/core/domain/input.ts"
export * from "@holyagent/core/domain/intent.ts"
export * from "@holyagent/core/domain/lifecycle.ts"
export * from "@holyagent/core/domain/paths.ts"
export * from "@holyagent/core/domain/plan.ts"
export * from "@holyagent/core/domain/primitives.ts"
export * from "@holyagent/core/domain/readiness.ts"
export * from "@holyagent/core/domain/project.ts"
export * from "@holyagent/core/domain/route.ts"
export * from "@holyagent/core/domain/slug.ts"
export * from "@holyagent/core/domain/specialists.ts"
export * from "./instructions/coverage.ts"
export * from "./instructions/families.ts"
export * from "./pi/index.ts"
export * from "@holyagent/core/state/errors.ts"
export * from "@holyagent/core/state/layout.ts"
export * from "@holyagent/core/state/local.ts"
export * from "@holyagent/core/state/store.ts"

// What `hook session-start` builds its context from, for a host that does not run the Claude hook:
// the status and reconcile result, the core of the root rules, and the context builders.
export { RESUMED, requirementsOf } from "./cli/hook.ts"
export { resumeOf, statusOf } from "./cli/overview.ts"
export {
  bareContext,
  CLOUD_IDENTITY,
  CONTEXT_BUDGET,
  type IntentRequirements,
  legacyContext,
  ROOT_TAKEOVER,
  SESSION_REMINDER,
  sessionContext,
} from "./cli/sessioncontext.ts"
export { ROOT_CORE } from "./instructions/claude-5.6/root-core.ts"

// What the Pi extension builds its session context from: the roles, the Kimi core of the root rules
// and the context builder that mirrors `hook session-start`.
export * from "./hooks/pi-context.ts"

// The state-folder check both hosts share.
export { hasStateFolder } from "./hooks/state-folder.ts"
