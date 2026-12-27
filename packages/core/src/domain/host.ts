import { INTEGRATIONS } from "../config/integrations.ts"
import { PI_WORKFLOW_AGENT_PREFIX, WORKFLOW_AGENT_PREFIX } from "./directive.ts"
import { inT3Thread } from "./t3.ts"

/**
 * The agent hosts the runtime serves: Claude Code, pi with the `@tintinweb/pi-subagents` launcher,
 * Codex with its native multi-agent tools, and the Antigravity CLI (`agy`) with its subagents.
 */
export const AGENT_HOSTS = INTEGRATIONS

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
 * What the output names that depends on the host: its tools and the way it checks that an agent is
 * gone. Every sentence of the help, `plan` and `assignment dispatch` that names one is built from
 * these, so one host's words never reach the other's output.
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
  /**
   * How a specialist gets its brief on a host that refuses its read tool the brief's folder, for
   * the Assignment `id`; absent where it reads the file.
   */
  readonly briefStep?: (id: string) => string
  /** How the root confirms that an agent is gone, in the parentheses of the reconcile result. */
  readonly confirmGone: string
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
 * The words of Claude Code: its Workflow, Agent and Read tools. Existing output is built from
 * these, so changing one changes the plugin's text.
 */
export const CLAUDE_WORDS: HostWords = {
  workflowTool: "Workflow",
  workflowsUnavailable: "the Workflow tool is disabled or unavailable",
  agentTool: "Agent",
  readTool: "Read",
  confirmGone: "SendMessage or transcript",
  workflowAgentPrefix: WORKFLOW_AGENT_PREFIX,
  journal: "Workflow run's journal",
  recordNote:
    "a hook records an agent spawned from a dispatch prompt and says so in its note; record it yourself when the note says it did not",
}

/**
 * The words of pi with `@tintinweb/pi-subagents`: its `subagent_workflow` and `agent` tools (the
 * snake_case names of `SubagentWorkflow` and `Agent`) and `read` for the brief, with
 * `get_subagent_result` to see whether an agent is still there.
 */
export const PI_WORDS: HostWords = {
  workflowTool: "subagent_workflow",
  workflowsUnavailable: "the subagent_workflow tool is disabled or unavailable",
  agentTool: "agent",
  readTool: "read",
  confirmGone: "get_subagent_result or transcript",
  workflowAgentPrefix: PI_WORKFLOW_AGENT_PREFIX,
  journal: "workflow run's journal",
  recordNote:
    "the pi launcher records no agent by hook: the launcher glue or the root records each agent, with the ID the agent tool returns",
  reportsNote:
    "under the pi host the file is a <run id>.workflow.jsonl of @tintinweb/pi-subagents, whose entries are matched to Assignments by the key of their dispatched call, or the root session file, which holds the record of each Assignment recorded as pi:<agent-id>; an entry that failed, has no text or matches no call is listed with the run and its index",
  agentIdNote:
    "under the pi host an agent is recorded as pi:<agent-id>, the ID the agent tool returns, and a workflow's agent as pi-workflow:<run-id>/<id>, with the run ID and the label the script gave the agent (the Assignment id); any other form is refused",
  launchNote:
    "under the pi host model is the Pi route table's `<provider>/<id>` and effort its thinking level for the role (pi.routes in config.json), as @tintinweb/pi-subagents takes them: pass model as it is, and effort as agent()'s effort or the agent tool's thinking. With pi.enable false both are left out and the specialist inherits the session's",
}

/**
 * The words of Codex with its native multi-agent tools: `spawn_agent` launches a subagent of a
 * profile that setup wrote (`agent_type`), `wait_agent` shows whether an agent is still there, and
 * the brief is read through the shell, as Codex has no read tool. Codex has no workflow tool, so
 * `workflowTool`, the workflow agent prefix and the journal are absent and no output describes
 * them. Names from the Codex source (`codex-rs/core/src/tools/handlers/multi_agents_spec.rs`).
 */
export const CODEX_WORDS: HostWords = {
  workflowsUnavailable: "Codex has no workflow tool",
  agentTool: "spawn_agent",
  readTool: "shell",
  confirmGone: "wait_agent or transcript",
  recordNote:
    "Codex records no agent by hook: the root records each agent, with the id spawn_agent returns",
  agentIdNote:
    "under the codex host an agent is recorded as the id spawn_agent returns, as it is; the workflow forms (workflow:, pi-workflow:) are refused",
  launchNote:
    "under the codex host agent is the profile to pass as spawn_agent's agent_type (setup writes it as agents/<agent>.toml in the Codex home); the profile pins the model and the reasoning effort of its tier and kind, so no model or effort is given to spawn_agent",
}

/**
 * The words of the Antigravity CLI: `invoke_subagent` launches an agent of the plugin setup
 * installed (`TypeName`), always in the background, and `manage_subagents` lists the ones alive.
 * Its `run_workflow` runs Python that starts agents with no Assignment, so `workflowTool`, the
 * workflow agent prefix and the journal are absent and no output describes them. It protects
 * `.git`, where the briefs are, and with nobody to ask (`agy -p`) it refuses the read and stops the
 * agent, so a specialist gets its brief from the CLI, which the one rule setup prints allows. Names
 * from the tool declarations of `agy` 1.6.4.
 */
export const AGY_WORDS: HostWords = {
  workflowsUnavailable: "agy's run_workflow takes no HolyAgent Assignment",
  agentTool: "invoke_subagent",
  readTool: "read_file",
  briefStep: (id) =>
    `Run \`holyagent-cli assignment brief ${id}\` with run_command and BypassSandbox true, and follow what it prints as your full task.`,
  confirmGone: "manage_subagents or transcript",
  recordNote:
    "agy records no agent by hook: the root records each agent, with the conversationId invoke_subagent returns",
  agentIdNote:
    "under the agy host an agent is recorded as the conversationId invoke_subagent returns, as it is; the workflow forms (workflow:, pi-workflow:) are refused",
  launchNote:
    "under the agy host agent is the plugin agent to pass as invoke_subagent's TypeName; its file sets the model of its tier (a heavy agent runs on the root's own), so no model or effort is given to invoke_subagent",
}

const WORDS: Readonly<Record<AgentHost, HostWords>> = {
  claude: CLAUDE_WORDS,
  pi: PI_WORDS,
  codex: CODEX_WORDS,
  agy: AGY_WORDS,
}

/**
 * What a T3 Code thread changes in the words of its host: a specialist is a thread of its own
 * there, which `delegate_task` opens, so no workflow, workflow agent or journal is described.
 */
const T3_WORDS: Omit<HostWords, "readTool"> = {
  workflowsUnavailable:
    "in a T3 Code thread each specialist is a thread the user can follow, which a workflow's agents are not",
  agentTool: "delegate_task",
  confirmGone: "task_status",
  recordNote:
    "in Claude Code a hook records a thread started from a dispatch prompt and says so in its note; record it yourself when no note says so",
  agentIdNote:
    "in a T3 Code thread an agent is recorded as the childThreadId delegate_task returns",
  launchNote:
    "In a T3 Code thread target is delegate_task's own target and the prompt its task; target names a provider only when it is not this thread's, and its model and options are where a launch starts",
}

/** The words of a host, as they are in the thread or terminal `env` describes. */
export const wordsFor = (
  host: AgentHost,
  env: Readonly<Record<string, string | undefined>> = {},
): HostWords =>
  inT3Thread(host, env) ? { ...T3_WORDS, readTool: WORDS[host].readTool } : WORDS[host]

/**
 * Whether a host's own agent files set what a specialist runs on (a Codex profile, a plugin agent
 * of `agy`). Such a host has no workflow that takes an Assignment, its dispatch prints no model or
 * effort, and a routing profile selects nothing there.
 */
export const pinsAgents = (host: AgentHost): boolean => host === "codex" || host === "agy"

/**
 * The name a host launches a base agent under (`agentFor`): Claude Code namespaces it as it does
 * every plugin agent (`holyagent:default-writer`), Pi launches the bare name, and Codex and `agy`
 * run what setup wrote as `holyagent-<agent>`: a profile (`agents/<name>.toml`, whose `name` is the
 * `agent_type` `spawn_agent` takes) and a plugin agent (`agents/<name>.md`, whose `name` is the
 * `TypeName` of `invoke_subagent`).
 */
export const launchedAgent = (host: AgentHost, agentName: string): string =>
  host === "pi" ? agentName : pinsAgents(host) ? `holyagent-${agentName}` : `holyagent:${agentName}`
