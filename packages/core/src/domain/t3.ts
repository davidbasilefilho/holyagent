import type { AgentHost } from "./host.ts"
import { type AgentKind, baseAgentNamed, type Tier, TIER_EFFORTS } from "./route.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * Whether T3 Code runs this host as one of its threads. The thread id alone does not say so, since
 * T3 Code's own terminal sets it too and a `claude` or `agy` typed there has none of T3's tools:
 * Claude Code names its entry point, and `agy` gets the address of T3's tools. Codex has only the
 * id. T3 Code's tools are off under Pi.
 */
export const inT3Thread = (host: AgentHost, env: Env): boolean =>
  Boolean(env["T3CODE_THREAD_ID"]) &&
  (host === "claude"
    ? env["CLAUDE_CODE_ENTRYPOINT"] === "t3-code"
    : host === "agy"
      ? Boolean(env["T3_ACP_MCP_ENDPOINT"])
      : host === "codex")

/** How the id of a thread starts that `delegate_task` opened for another thread. */
const CHILD_THREAD = "thread:delegated-task:"
type ChildThread = `${typeof CHILD_THREAD}${string}`

/** Whether an agent id is the thread of a T3 Code child, which a recorded launch keeps. */
export const isT3Child = (agentId: string | undefined): agentId is ChildThread =>
  agentId?.startsWith(CHILD_THREAD) === true

/**
 * The id of this thread when `delegate_task` opened it; undefined in any other session, a `claude`
 * or `agy` typed in the terminal of such a thread included.
 */
export const t3ChildThread = (env: Env): string | undefined => {
  const thread = env["T3CODE_THREAD_ID"]
  return isT3Child(thread) && (inT3Thread("claude", env) || inT3Thread("agy", env))
    ? thread
    : undefined
}

/** The Assignment a specialist's prompt came from, and the agent it was dispatched to. */
export interface DispatchedTask {
  readonly assignmentId: string
  /** The agent as its host names it: `holyagent:default-writer`, `holyagent-default-writer`. */
  readonly agent: string
  /** The project that holds the Assignment, when the prompt names it ({@link recordsLine}). */
  readonly folder?: string
}

const DISPATCH_LINE = /^Role: \S+ \((\S+)\)\. Assignment: (assignment-[a-z0-9]+(?:-[a-z0-9]+)*)\.$/

/**
 * The Assignment a specialist prompt came from, read from its first line, which `assignment
 * dispatch` writes; undefined for any other text. Only that line counts, so a prompt that merely
 * mentions an Assignment is not taken for a dispatched one.
 */
export const dispatchedTask = (prompt: string): DispatchedTask | undefined => {
  const [, agent, assignmentId] = DISPATCH_LINE.exec(prompt.split("\n", 1)[0] ?? "") ?? []
  return agent === undefined || assignmentId === undefined ? undefined : { agent, assignmentId }
}

/**
 * What T3 Code and `agy` put before a task: the tag of the request, the line that says who sent it
 * and the line of `delegate_task`'s own `role`.
 */
const BEFORE_TASK =
  /^(?:\s*(?:<user_request>|\[T3 Code: [^\n]*\]|Act as the \w+ sub-agent for this task\.)[ \t]*\n)*\s*/i

const RECORDS_LINE = /^The records of this Assignment are in (.+): run `holyagent-cli` there\.$/m

/**
 * The line of a T3 Code prompt that names the project whose records hold the Assignment. The thread
 * starts in the folder of the thread that opened it, which may be of another project.
 */
export const recordsLine = (folder: string): string =>
  `The records of this Assignment are in ${folder}: run \`holyagent-cli\` there.`

/** {@link dispatchedTask} for a message as a T3 Code child receives it. */
export const t3DispatchedTask = (message: string): DispatchedTask | undefined => {
  const task = dispatchedTask(message.replace(BEFORE_TASK, ""))
  const folder = RECORDS_LINE.exec(message)?.[1]
  return task === undefined || folder === undefined ? task : { ...task, folder }
}

/** The `target` of a `delegate_task` call; what it leaves out comes from the calling thread. */
export interface T3Target {
  readonly driverKind?: string
  /** The account, where a driver has several. */
  readonly providerInstanceId?: string
  readonly model?: string
  readonly options?: Readonly<Record<string, string>>
}

/** What T3 Code calls each agent HolyAgent has an integration for there. */
export const T3_DRIVERS = { claude: "claudeAgent", codex: "codex", agy: "antigravity" } as const

/** An agent T3 Code runs whose specialists HolyAgent gives a model by tier. */
export type T3Host = keyof typeof T3_DRIVERS

/** What T3 Code calls the agent of a HolyAgent host. */
export const driverOf = (host: AgentHost): string => (host === "pi" ? "pi" : T3_DRIVERS[host])

/** The model of each tier as T3 Code's catalog names it. */
export const T3_MODELS: Readonly<Record<"claude" | "agy", Readonly<Record<Tier, string>>>> = {
  claude: {
    light: "claude-sonnet-5-6",
    default: "claude-opus-5-6",
    heavy: "claude-opus-5-6",
  },
  // The models the agent files of the `agy` plugin run on, which cannot name them.
  agy: { light: "gemini-helium", default: "gemini-helium", heavy: "gemini-4-neon" },
}

/**
 * The models of a provider that may have a limit apart from the one of {@link T3_MODELS}, so that
 * work can go on there. None for light work, which a cheaper model does.
 */
export const T3_OTHER_MODELS: Readonly<
  Partial<
    Record<
      T3Host,
      Readonly<
        Partial<Record<Tier, ReadonlyArray<{ readonly family: string; readonly model: string }>>>
      >
    >
  >
> = {
  agy: {
    default: [{ family: "claude", model: "claude-opus-5-5" }],
    heavy: [{ family: "claude", model: "claude-opus-5-5" }],
  },
}

/**
 * Where `delegate_task` runs an agent of `tier` on `host`. The provider is named only when it is
 * not the calling thread's own, whose account the child then keeps. `profile` is what a Codex agent
 * profile pins, since Codex's models come from there.
 */
export const t3Target = (
  host: T3Host,
  caller: AgentHost,
  tier: Tier,
  profile: { readonly model?: string; readonly effort?: string } = {},
): T3Target => {
  const model = host === "codex" ? profile.model : T3_MODELS[host][tier]
  const options =
    host === "claude"
      ? { effort: TIER_EFFORTS[tier] }
      : host === "agy"
        ? { thought_level: "high" }
        : profile.effort === undefined
          ? undefined
          : { reasoningEffort: profile.effort }
  return {
    ...(host === caller ? {} : { driverKind: T3_DRIVERS[host] }),
    ...(model === undefined ? {} : { model }),
    ...(options === undefined ? {} : { options }),
  }
}

/** The tools that change files, on any host a T3 Code child runs on. */
const EDIT_TOOLS = /^(?:Edit|Write|NotebookEdit|write_file|edit_file)$/

/** The tools that start another agent or thread, T3 Code's own included. */
const LAUNCH_TOOLS =
  /^(?:Agent|Workflow|invoke_subagent|define_subagent|run_workflow)$|(?:^|_)(?:delegate_task|create_threads|t3_thread_launch)$/

/** The tools that stop a specialist until somebody answers. */
const QUESTION_TOOLS = /^(?:AskUserQuestion|ask_question)$/

/**
 * Why a specialist's thread may not use a tool, or undefined when it may. The agent files of a host
 * leave these tools out, and a T3 Code child starts with all of them. `agent` is the one it was
 * dispatched to, whose kind decides whether it edits files or runs commands.
 */
export const specialistDenial = (agent: string, tool: string): string | undefined => {
  const kind: AgentKind | undefined = baseAgentNamed(agent.replace(/^holyagent[:-]/, ""))?.kind
  if (LAUNCH_TOOLS.test(tool))
    return "This thread is a specialist, which starts no other agent: do the work here, and name in your report what needs another one."
  if (QUESTION_TOOLS.test(tool))
    return "This thread is a specialist, and nobody waits here to answer: take the reading the brief supports, and put the question in your report."
  if (EDIT_TOOLS.test(tool) && (kind === "reader" || kind === "inspector"))
    return `This thread is a ${kind}, which changes no file: put what should change in your report.`
  // On `agy` an inspector keeps its shell, which it gets its brief through.
  if (tool === "Bash" && kind === "inspector")
    return "This thread is an inspector, which runs no commands: judge the render with the browser and screen tools, and name in your report what needs a command."
  return undefined
}
