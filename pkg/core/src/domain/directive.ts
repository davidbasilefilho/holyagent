import type { Assignment } from "./assignment.ts"
import type { AgentHost, HostWords } from "./host.ts"
import {
  agentFor,
  type AgentModel,
  type Effort,
  type IntendedLaunch,
  routeFor,
  type ScreenForm,
  type SystemScreen,
} from "./route.ts"

/** What the commands need to know of the session they run in. */
export interface ExecutionConfig {
  /** Whether the host offers the named workflows. */
  readonly workflowsAvailable: boolean
  /** The host the commands run under, which decides the tool names the output uses. */
  readonly host: AgentHost
  /** The words of the host where the command runs; absent, the host's own (see `wordsFor`). */
  readonly words?: HostWords
  /**
   * The form of the machine, which picks the agent file a screen Assignment is launched as; absent
   * means `normal`.
   */
  readonly screenForm?: ScreenForm
  /** The screen the system gives agents, which the brief of a screen Assignment names. */
  readonly systemScreen?: SystemScreen
  /** A profile launch requested now; it is not proof of an agent's observed model. */
  readonly intendedLaunch?: IntendedLaunch
  /** Whether a routing profile selects the model and effort of each launch. */
  readonly profileRouting?: true
}

/** The default configuration. */
export const DEFAULT_CONFIG: ExecutionConfig = {
  workflowsAvailable: false,
  host: "claude",
}

/**
 * The start of the agent id of a specialist a Claude workflow launched:
 * `workflow:<run-id>/<assignment-id>`.
 */
export const WORKFLOW_AGENT_PREFIX = "workflow:"

/**
 * The start of the agent id of a specialist a pi workflow run (`SubagentWorkflow`) launched:
 * `pi-workflow:<run-id>/<assignment-id>`, with the run ID the tool returns and the `label` the
 * script gave the agent, which is the Assignment id.
 */
export const PI_WORKFLOW_AGENT_PREFIX = "pi-workflow:"

/** How the root launches an Assignment: the agent, model and effort of a new specialist. */
export interface Directive {
  readonly agent: string
  readonly model: AgentModel
  readonly effort: Effort
}

/**
 * Decides how to launch an Assignment: a new specialist of the agent its role task routes to, with
 * the route's model and effort. Whether an earlier agent is reused is left to the model and its
 * harness.
 */
export const directiveFor = (assignment: Assignment, config: ExecutionConfig): Directive => {
  const route = routeFor(assignment.roleTask)
  return {
    agent: agentFor(route, assignment.screen, config.screenForm),
    model: route.model,
    effort: route.effort,
  }
}
