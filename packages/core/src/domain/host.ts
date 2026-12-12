import { PI_WORKFLOW_AGENT_PREFIX, WORKFLOW_AGENT_PREFIX } from "./directive.ts"
import { BASE_AGENT_ALIASES } from "./route.ts"

/**
 * The agent hosts the runtime serves: Claude Code, pi with the `@tintinweb/pi-subagents` launcher,
 * and Codex with its native multi-agent tools.
 */
export const AGENT_HOSTS = ["claude", "pi", "codex"] as const

/** The agent host a command runs under. */
export type AgentHost = (typeof AGENT_HOSTS)[number]

/**
 * The snake_case names HolyAgent's Pi text gives the model, each mapped to the tool name the
 * external package registers. Pi's own tools are snake_case (`read`, `bash`,
 * `get_subagent_result`), so the text names these the same way; the extension registers the alias
 * where the host allows it, and a session that lacks one is told the original (see
 * `aliasFallbackNote`).
 */
export const PI_TOOL_ALIASES: Readonly<Record<string, string>> = {
  agent: "Agent",
  subagent_workflow: "SubagentWorkflow",
  fff_multi_grep: "fff-multi-grep",
}

/** Return the original name for a known alias, preserving every other name. */
export const canonicalPiToolName = (name: string): string =>
  Object.hasOwn(PI_TOOL_ALIASES, name) ? PI_TOOL_ALIASES[name]! : name

/**
 * What the output names that depends on the host: its tools and the way it reaches a warm
 * specialist. Every sentence of the help, `plan` and `assignment dispatch` that names one is built
 * from these, so one host's words never reach the other's output.
 */
export interface HostWords {
  /**
   * The tool that runs an inline workflow script, named with `tool` after it. Absent on a host
   * without one (Codex), whose output then describes no workflow, journal or workflow agent.
   */
  readonly workflowTool?: string
  /**
   * The reason a plan gives for launching work directly when no workflow can run: the host's
   * workflow tool is disabled or unavailable, or it has none.
   */
  readonly workflowsUnavailable: string
  /** The tool that launches one subagent. */
  readonly agentTool: string
  /** The tool a specialist reads its brief with. */
  readonly readTool: string
  /** How the root reaches a warm specialist, after "by". */
  readonly message: string
  /** How the root confirms that an agent is gone, in the parentheses of the reconcile result. */
  readonly confirmGone: string
  /** The start of the hint that asks a subagent for the missing support of its report. */
  readonly askForSupport: string
  /** The same ask inside the help of `assignment close`, as a clause. */
  readonly askAgain: string
  /**
   * The prefix of the agent id of a specialist a workflow launched, before `<run-id>/<id>`; absent
   * on a host without workflows.
   */
  readonly workflowAgentPrefix?: string
  /**
   * What a workflow run's journal is called in the help, with its first letter as the help has it;
   * absent on a host without workflows.
   */
  readonly journal?: string
  /** The help note of `assignment record` on whether a hook records the agent or the root does. */
  readonly recordNote: string
  /** A help note of `assignment reports` on the journals it reads, for a host with a limit there. */
  readonly reportsNote?: string
  /** A help note on how agent ids are recorded, for a host that records them in a form of its own. */
  readonly agentIdNote?: string
  /** A help note on the form of the model and effort the dispatch prints, for a host with its own. */
  readonly launchNote?: string
}

/**
 * The words of Claude Code: its Workflow, Agent and Read tools, and SendMessage for a warm
 * specialist. Existing output is built from these, so changing one changes the plugin's text.
 */
export const CLAUDE_WORDS: HostWords = {
  workflowTool: "Workflow",
  workflowsUnavailable: "the Workflow tool is disabled or unavailable",
  agentTool: "Agent",
  readTool: "Read",
  message: "SendMessage",
  confirmGone: "SendMessage or transcript",
  askForSupport: "SendMessage the subagent",
  askAgain: "SendMessage the missing support to the same subagent",
  workflowAgentPrefix: WORKFLOW_AGENT_PREFIX,
  journal: "Workflow run's journal",
  recordNote:
    "a hook records an agent spawned from a dispatch prompt and says so in its note; record it yourself when the note says it did not, or for a continued agent",
}

/**
 * The words of pi with `@tintinweb/pi-subagents`: its `subagent_workflow` and `agent` tools (the
 * snake_case names of `SubagentWorkflow` and `Agent`), `read` for the brief, and the `agent` tool's
 * `resume` (a finished agent's id) for a warm specialist, with `get_subagent_result` to see whether
 * an agent is still there.
 */
export const PI_WORDS: HostWords = {
  workflowTool: "subagent_workflow",
  workflowsUnavailable: "the subagent_workflow tool is disabled or unavailable",
  agentTool: "agent",
  readTool: "read",
  message: "the agent tool's resume",
  confirmGone: "get_subagent_result or transcript",
  askForSupport: "Resume the subagent with the agent tool",
  askAgain: "resume the same subagent with the agent tool and ask for the missing support",
  workflowAgentPrefix: PI_WORKFLOW_AGENT_PREFIX,
  journal: "workflow run's journal",
  recordNote:
    "the pi launcher records no agent by hook: the launcher glue or the root records each agent, with the ID the agent tool returns, including a continued one",
  reportsNote:
    "under the pi host the file is a <run id>.workflow.jsonl of @tintinweb/pi-subagents, whose entries are matched to Assignments by the key of their dispatched call, or the root session file, which holds the record of each Assignment recorded as pi:<agent-id>; an entry that failed, has no text or matches no call is listed with the run and its index",
  agentIdNote:
    "under the pi host an agent is recorded as pi:<agent-id>, the ID the agent tool returns (strip pi: to message it), and a workflow's agent as pi-workflow:<run-id>/<id>, with the run ID and the label the script gave the agent (the Assignment id); any other form is refused",
  launchNote:
    "under the pi host model is the Pi route table's `<provider>/<id>` and effort its thinking level for the specialist (pi.routes in config.json), as @tintinweb/pi-subagents takes them: pass model as it is, and effort as agent()'s effort or the agent tool's thinking. With pi.enable false both are left out and the specialist inherits the session's",
}

/**
 * The words of Codex with its native multi-agent tools: `spawn_agent` launches a subagent of a
 * profile that setup wrote (`agent_type`), `send_input` or `followup_task` steers or continues a
 * warm one, `wait_agent` shows whether it is still there, and the brief is read through the shell,
 * as Codex has no read tool. Codex has no workflow tool, so `workflowTool`, the workflow agent
 * prefix and the journal are absent and no output describes them. Names from the Codex source
 * (`codex-rs/core/src/tools/handlers/multi_agents_spec.rs`).
 */
export const CODEX_WORDS: HostWords = {
  workflowsUnavailable: "Codex has no workflow tool",
  agentTool: "spawn_agent",
  readTool: "shell",
  message: "send_input or followup_task",
  confirmGone: "wait_agent or transcript",
  askForSupport: "Message the subagent with send_input or followup_task",
  askAgain: "ask the same subagent for the missing support with send_input or followup_task",
  recordNote:
    "Codex records no agent by hook: the root records each agent, with the id spawn_agent returns, including a continued one",
  agentIdNote:
    "under the codex host an agent is recorded as the id spawn_agent returns, as it is; the workflow forms (workflow:, pi-workflow:) are refused",
  launchNote:
    "under the codex host agent is the profile to pass as spawn_agent's agent_type (setup writes it as agents/<agent>.toml in the Codex home); the profile pins the model and the reasoning effort, so no model or effort is given to spawn_agent",
}

/** The words of a host. */
export const wordsFor = (host: AgentHost): HostWords =>
  host === "pi" ? PI_WORDS : host === "codex" ? CODEX_WORDS : CLAUDE_WORDS

/**
 * The name a host launches a specialist under, from the name of its role's agent (`agentFor`):
 * Claude Code launches the role's base agent, namespaced as plugin agents are
 * (`holyagent:default-writer` for `worker-implementation`, see `BASE_AGENT_ALIASES`), pi launches
 * the bare role name, and Codex runs the profile setup wrote as `holyagent-<agent>`
 * (`agents/<name>.toml`, whose `name` is the `agent_type` `spawn_agent` takes).
 */
export const launchedAgent = (host: AgentHost, agentName: string): string =>
  host === "pi"
    ? agentName
    : host === "codex"
      ? `holyagent-${agentName}`
      : `holyagent:${BASE_AGENT_ALIASES[agentName] ?? agentName}`
