import { lstatSync, statSync } from "node:fs"
import nodePath, { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import {
  type BeforeAgentStartEventResult,
  type ExecResult,
  type ExtensionAPI,
  type ExtensionContext,
  type MessageEndEvent,
  type MessageEndEventResult,
  type Theme,
  type ToolCallEventResult,
  type ToolRenderers,
} from "@earendil-works/pi-coding-agent"
import { Text } from "@earendil-works/pi-tui"
import {
  loadHolyagentConfig,
  makeContext,
  reconcile as coreReconcile,
  resolveState,
  status as coreStatus,
} from "@holyagent/core"
import { resolveIntent } from "@holyagent/core/api/context.ts"
import { reconcileRows, statusFrom } from "@holyagent/core/api/status-views.ts"
import {
  BROWSER_SERVER_COMMAND,
  type CapabilityForm,
  CUA_DRIVER_NAME,
  type McpServer,
  type ProviderMcpServer,
} from "@holyagent/core/config/capabilities.ts"
import { type Config, defaultConfig } from "@holyagent/core/config/schema.ts"
import { canonicalPiToolName, wordsFor } from "@holyagent/core/domain/host.ts"
import { toPosix } from "@holyagent/core/domain/paths.ts"
import { cmdExeArguments, type CmdLaunch } from "@holyagent/core/pi/bash/cmd.ts"
import { justBashOn } from "@holyagent/core/pi/bash/settings.ts"
import {
  enabledPiProviders,
  nativeSearchInventory,
  providerEnv,
  WEB_KIT_TOOLS,
} from "@holyagent/core/pi/provider.ts"
import {
  deactivatedT3Tools,
  POWERSHELL_ENTRY,
  rootActiveTools,
  type ToolArgs,
  toolArgs,
  toolMatches,
} from "@holyagent/core/pi/tools.ts"
import { piRoutingProfile } from "@holyagent/core/routing/selection.ts"
import { homeDirectory } from "@holyagent/core/setup/environment.ts"
import { detectForm } from "@holyagent/core/setup/form.ts"
import { isSessionId } from "@holyagent/core/state/delivery.ts"
import { STATE_DIRECTORY } from "@holyagent/core/state/layout.ts"
import { legacyFoldersWithState } from "@holyagent/core/state/legacy.ts"
import type { Snapshot } from "@holyagent/core/state/store.ts"
import { stopReminder } from "@holyagent/core/state/sync.ts"
import { Cause, Data, Effect, Exit, Fiber, Schema } from "effect"

import type { IntentRequirements } from "../../../runtime/src/cli/sessioncontext.ts"
import { BUNDLED_VERSION } from "../../../runtime/src/cli/version.ts"
import { literalWorkflowName, workflowRefusal } from "../../../runtime/src/cli/workflow-check.ts"
import {
  DEFAULT_PI_ROLE,
  PI_ROLES,
  piContext,
  type PiRole,
  PiRoleSchema,
  type ProjectState,
} from "../../../runtime/src/hooks/pi-context.ts"
import { hasStateFolder } from "../../../runtime/src/hooks/state-folder.ts"
import {
  compareVersions,
  installedPackageVersion,
  versionChangeNotice,
} from "../../../runtime/src/hooks/version-notice.ts"
import { PI_T3_RULES } from "../../../runtime/src/instructions/t3-code.ts"
import { SHELL_BUNDLE } from "../../../runtime/src/pi/bash/protocol.ts"
import { bunFlags, fillPackageRoot, NODE_FLAGS } from "../../../runtime/src/pi/bun-flags.ts"
import { validateModelCatalog } from "../../../runtime/src/pi/catalog.ts"
import { APPLY_PATCH_TOOL } from "../../../runtime/src/pi/codex/apply-patch.ts"
import { mixedProviderCheck } from "../../../runtime/src/pi/mixed-check.ts"
import { type CommandRunner, requireProviderReady } from "../../../runtime/src/pi/readiness.ts"
import { PI_ROOT_PROMPT, PI_ROOT_PROMPTS } from "../../../runtime/src/pi/root-prompt.ts"
import {
  type AutoReviewChoice,
  autoReviewChoice,
  type AutoReviewSettings,
  createAutoReviewSettings,
  registerAutoReview,
} from "./auto-review.ts"
import { createBash, type ShellLaunch } from "./bash.ts"
import { type CodexSettings, codexSettings, registerCodex } from "./codex.ts"
import { activePiFamily, DEFAULT_PI_FAMILY, familyAgentPrompt, familySkills } from "./families.ts"
import { registerSkillReload } from "./hillclimb-reload.ts"
import { subagentEventsKnown } from "./host-features.ts"
import { registerLaunchRecord } from "./launch-record.ts"
import { drivenByPerson, nativeRootGranted, registerNativeTools } from "./native-tools.ts"
import {
  authenticatedPiModels,
  checkProfileLaunch,
  currentProfileRouting,
  currentUserDisabled,
  isManagedProfileAgent,
  recordProviderFailure,
  recordProviderQuota,
  refuseProfileLaunch,
} from "./profile-gate.ts"
import { providerServers, registerProviderServers } from "./provider-mcp.ts"
export { refuseProfileLaunch } from "./profile-gate.ts"
import {
  isScreenAgent,
  refuseT3PreviewOutsideT3,
  refuseUnassignedDesktop,
  registerScreenServers,
  screenFormOf,
  screenServers,
  screenServersFor,
  withoutBrowserUseInT3,
} from "./screen.ts"
import { registerSessionClock } from "./session-clock.ts"
import {
  AGENT_TYPES,
  isResume,
  kindOfAgent,
  renamedAgents,
  SPECIALIST_NAMES,
} from "./specialists.ts"
import {
  belowFullAccess,
  hideDeactivatedT3Declarations,
  hideDeactivatedT3SearchResults,
  hostedByT3,
  refuseDeactivatedT3Tool,
  T3_ACCESS_NOTICE,
  T3_ACCESS_STATUS,
  T3_STATUS_KEY,
} from "./t3.ts"
import { aliasFallbackNote, registerToolAliases } from "./tool-aliases.ts"
import { registerAgentWait } from "./wait-for-agents.ts"

/** The launch flag that tells the extension what the session is for: root, specialist or session. */
export const ROLE_FLAG = "holyagent-role"

/**
 * The custom message that carries the status context, which the model reads and the user does not
 * see.
 */
export const CONTEXT_MESSAGE = "holyagent-context"

/** The custom message that carries a one-line notice of what failed, shown to the user. */
export const NOTICE_MESSAGE = "holyagent-notice"

/** The longest a command may run, in milliseconds, as the Claude hook's ten seconds allow. */
export const COMMAND_TIMEOUT_MS = 8_000

/**
 * The longest the whole collection may take, in milliseconds: the Claude hook's ten seconds, which
 * every command, however many run, shares.
 */
export const SESSION_DEADLINE_MS = 10_000

/**
 * The longest to wait for a stopped command to exit, in milliseconds. A grandchild that holds the
 * command's pipes would otherwise keep a gather, and the shutdown that waits for it, from ending.
 */
export const STOP_GRACE_MS = 2_000

/** The environment variable that names the agent host to the `holyagent` CLI. */
export const HOST_ENV = "HOLYAGENT_HOST"

/** The environment variable that tells the `holyagent` CLI whether the host offers workflows. */
export const WORKFLOWS_ENV = "HOLYAGENT_WORKFLOWS"

/**
 * The environment variable that makes Pi's providers keep their prompt cache for the long retention
 * (one hour on providers that have it).
 */
export const CACHE_RETENTION_ENV = "PI_CACHE_RETENTION"

/**
 * The environment variable a user sets to `short` to give the specialists the five-minute cache on
 * Anthropic, whose writes cost less. Without it they keep the root's long retention, because a
 * specialist waits for long commands and a cache that ends meanwhile is written again whole. Pi's
 * retention variable is shared by the whole process, so the extension applies this one to each
 * specialist's own requests.
 */
export const SUBAGENT_CACHE_RETENTION_ENV = "HOLYAGENT_SUBAGENT_CACHE_RETENTION"

/**
 * Drops the one-hour lifetime from every `cache_control` block of an Anthropic Messages payload,
 * which leaves the five-minute default, and returns the new payload; `undefined` when the payload
 * has no such block, so the request goes out as it is.
 *
 * @example
 *   shortenCacheTtl({ system: [{ cache_control: { type: "ephemeral", ttl: "1h" } }] })
 *   // { system: [{ cache_control: { type: "ephemeral" } }] }
 */
export const shortenCacheTtl = (payload: unknown): unknown => {
  let changed = false
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk)
    if (typeof value !== "object" || value === null) return value
    const entries = Object.entries(value).flatMap(([key, inner]): Array<[string, unknown]> => {
      if (
        key === "cache_control" &&
        typeof inner === "object" &&
        inner !== null &&
        "ttl" in inner
      ) {
        changed = true
        const { ttl: _ttl, ...rest } = inner
        return [[key, rest]]
      }
      return [[key, walk(inner)]]
    })
    return Object.fromEntries(entries)
  }
  const shortened = walk(payload)
  return changed ? shortened : undefined
}

/** The name of the package's tool that launches a specialist. */
export const AGENT_TOOL = "Agent"

/** The name of the package's tool that runs a workflow script. */
export const WORKFLOW_TOOL = "SubagentWorkflow"

/** The name of Pi's built-in codemode tool. */
export const CODEMODE_TOOL_NAME = "codemode"

/**
 * The name of the specialist a session is, or undefined for any other session: a base agent's, or
 * its `-screen` variant, or the name of an agent an earlier version shipped. The package names a
 * child's session `<agent>#<first 8 characters of its id>` before it binds the child's extensions,
 * so the name is readable when the child's `session_start` fires. A session name a user chose does
 * not count unless it names a specialist and has the `#`.
 */
export const childAgent = (sessionName: string | undefined): string | undefined => {
  const at = sessionName?.indexOf("#") ?? -1
  const agent = at < 0 ? undefined : sessionName?.slice(0, at)
  return kindOfAgent(agent) === undefined ? undefined : agent
}

/**
 * A session name the subagent package gives every child it launches: `<agent type>#<first 8 hex
 * digits of the agent id>`, set before the child's extensions bind (`agent-runner.ts` of
 * `@tintinweb/pi-subagents`). It covers every agent type, built-in and custom ones included, where
 * {@link childAgent} knows only the specialists.
 */
const PACKAGE_CHILD_NAME = /#[0-9a-f]{8}$/

/** Whether a session name is one the subagent package gives its children. */
export const packageChildName = (sessionName: string | undefined): boolean =>
  sessionName !== undefined && PACKAGE_CHILD_NAME.test(sessionName)

// What the refusals list as the agents a launch may name: the base agents, each also under the name
// a screen Assignment is dispatched to.
const SPECIALIST_CHOICES = `${SPECIALIST_NAMES.join(", ")} (each also as <name>-screen, or <name>-headless-screen on a headless machine)`

/**
 * The variables the `holyagent` calls of the root need: the host (`pi`) and whether workflows are
 * on. Workflows are on when both `SubagentWorkflow` and `codemode` are active tools: the workflow
 * tool is what runs one, and under codemode `only` the root reaches it through a script. The
 * package can withdraw `SubagentWorkflow` after load, so this is read again before each run.
 */
export const hostEnvironment = (
  activeTools: ReadonlyArray<string>,
): Readonly<Record<string, string>> => ({
  [HOST_ENV]: "pi",
  [WORKFLOWS_ENV]:
    activeTools.some((name) => canonicalPiToolName(name) === WORKFLOW_TOOL) &&
    activeTools.includes(CODEMODE_TOOL_NAME)
      ? "1"
      : "0",
})

/**
 * Writes `values` into `target`. Without `keep` it replaces what is there; with it, a variable the
 * user or an earlier run already set stays, so the value is set once for the process and an
 * explicit setting wins. Pi's children run in this process and share `target`, so a variable set
 * here reaches every child and the `holyagent` calls of every session.
 */
export const applyEnvironment = (
  target: Record<string, string | undefined>,
  values: Readonly<Record<string, string>>,
  keep: boolean,
): void => {
  for (const [name, value] of Object.entries(values))
    if (!keep || target[name] === undefined) target[name] = value
}

export { fillPackageRoot } from "../../../runtime/src/pi/bun-flags.ts"

/**
 * Refuses an `Agent` call whose `subagent_type` is not one of the specialists or its `-screen`
 * variant, and says what replaced a name an earlier version shipped. The package's settings already
 * stop its own agents and the fallback, but an agent file in the project's `.pi/agents` outranks a
 * package's, so the model could still launch a type that has the wrong prompt and tools. A resume
 * names an existing agent, so its type is not checked. The call's `model` and `thinking` are left
 * as given: they come per call by design. Returns the `tool_call` result that blocks the call, or
 * undefined to let it run.
 */
export const refuseNonSpecialist = (event: {
  readonly toolName: string
  readonly input: Readonly<Record<string, unknown>>
}): ToolCallEventResult | undefined => {
  if (canonicalPiToolName(event.toolName) !== AGENT_TOOL) return undefined
  if (isResume(event.input)) return undefined
  const type = event.input["subagent_type"]
  const requested = typeof type === "string" ? type.trim() : ""
  if (AGENT_TYPES.includes(requested)) return undefined
  return {
    block: true,
    reason: `${requested === "" ? "No agent type given" : `"${requested}" is not a HolyAgent specialist`}.${renamedAgents(requested)} Use one of: ${SPECIALIST_CHOICES}.`,
  }
}

const WORKFLOW_SPECIALISTS: ReadonlySet<string> = new Set(AGENT_TYPES)

// The inputs of an inline workflow call; any other key (a scriptPath, a saved name, ...) makes the
// package run something the script check did not read.
const INLINE_WORKFLOW_INPUTS: ReadonlySet<string> = new Set(["script", "args"])

const present = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== ""

/**
 * Refuses a `SubagentWorkflow` call unless every `agent()` call of its script names one of the
 * specialists, or its `-screen` variant, by a string-literal `agentType`. Without an `agentType`
 * the package starts its own `general-purpose` agent with every tool, and settings cannot switch
 * that off on this path, so the script is read before it runs, with the runtime's check of the
 * Claude `Workflow` tool (the script must be plain, see `workflow-check.ts`) in its Pi mode, which
 * parses the meta fragment and the program the package runs. Only an inline `script` can be read
 * here: a `scriptPath` or a saved `name` is refused, since the file may change before the package
 * reads it. A refusal never asks for confirmation. Returns the `tool_call` result that blocks the
 * call, or undefined to let it run.
 */
export const refuseNonSpecialistWorkflow = (event: {
  readonly toolName: string
  readonly input: Readonly<Record<string, unknown>>
}): Effect.Effect<ToolCallEventResult | undefined> => {
  if (canonicalPiToolName(event.toolName) !== WORKFLOW_TOOL) return Effect.succeed(undefined)
  const { script, scriptPath, name } = event.input
  const refuse = (reason: string): ToolCallEventResult => ({
    block: true,
    reason: `${reason} Start only HolyAgent specialists, by a string-literal agentType: ${SPECIALIST_CHOICES}.`,
  })
  if (Object.keys(event.input).some((key) => !INLINE_WORKFLOW_INPUTS.has(key)))
    return Effect.succeed(
      refuse("A workflow is run only from an inline `script` and its `args`, with no other input."),
    )
  if (present(scriptPath) || (!present(script) && present(name)))
    return Effect.succeed(
      refuse(
        "A workflow is run only from an inline `script`; a `scriptPath` or a saved `name` cannot be checked.",
      ),
    )
  if (!present(script)) return Effect.succeed(refuse("No inline `script` given."))
  return workflowRefusal(script, WORKFLOW_SPECIALISTS, "pi").pipe(
    Effect.map((why) =>
      why === undefined
        ? undefined
        : refuse(`The workflow script is refused: it ${why}.${renamedAgents(script)}`),
    ),
  )
}

/** The longest workflow name the call line shows. */
const WORKFLOW_NAME_LIMIT = 80

const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, { granularity: "grapheme" })

// The C0 and C1 controls (ESC and CSI among them, which start escape sequences) and the Unicode
// line and paragraph separators.
// eslint-disable-next-line no-control-regex
const CONTROLS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g

// Unicode format characters (category Cf: bidi overrides and marks, zero-width characters, word
// joiners, the Arabic letter mark, the Mongolian vowel separator, the tag block and the like) and the
// variation selectors. They draw nothing, so they can make a line read as something else or
// carry text only the model reads.
const INVISIBLES = /[\p{Cf}\p{Variation_Selector}\u{e0000}-\u{e007f}]/gu

// Text that is safe to draw in the terminal and to hand to the model: control characters become
// spaces, invisible format characters are dropped, and the result is trimmed.
const printable = (raw: string): string => raw.replace(CONTROLS, " ").replace(INVISIBLES, "").trim()

/**
 * The text of a workflow name that is safe to draw, or undefined when nothing is left: it is
 * {@link printable}, cut to {@link WORKFLOW_NAME_LIMIT} grapheme clusters.
 */
export const sanitizeWorkflowName = (raw: string): string | undefined => {
  const cleaned = printable(raw)
  if (cleaned === "") return undefined
  let shown = ""
  let count = 0
  for (const { segment } of GRAPHEME_SEGMENTER.segment(cleaned)) {
    if (count++ === WORKFLOW_NAME_LIMIT) break
    shown += segment
  }
  return shown
}

/**
 * Wraps a function of one string so that the last argument's result is reused. The call line is
 * redrawn on every streamed update with the same, growing script, so one slot is enough and the
 * cache stays bounded.
 */
export const memoizeLast = <A>(fn: (key: string) => A): ((key: string) => A) => {
  let last: { readonly key: string; readonly value: A } | undefined
  return (key) => {
    if (last?.key === key) return last.value
    const value = fn(key)
    last = { key, value }
    return value
  }
}

/** The name the call line shows for a script, read without evaluating it; cached per script text. */
const shownWorkflowName = memoizeLast((script: string): string | undefined => {
  const raw = Effect.runSync(literalWorkflowName(script))
  return raw === undefined ? undefined : sanitizeWorkflowName(raw)
})

/**
 * The line that draws a `SubagentWorkflow` call: the tool's name and, when the script's meta
 * fragment is a vetted object of literals, the workflow's `name`, read without evaluating anything.
 * The package draws the call by evaluating that fragment on the host thread (`workflowCallName`),
 * and Pi draws a call on every streamed update and when a session is reloaded, before the
 * `tool_call` gate sees the script, so the script is untrusted here. The name loses its control
 * characters, which could move the cursor or restyle the terminal, and its bidi overrides and
 * zero-width characters, which could make the line read as something else; it is cut to
 * {@link WORKFLOW_NAME_LIMIT} grapheme clusters, so a surrogate pair is never split. The name is
 * cached per script text (see {@link memoizeLast}), since streaming redraws the same growing call.
 */
export const workflowCallLine = (args: unknown, theme: Pick<Theme, "fg" | "bold">): string => {
  const script = (args as { readonly script?: unknown } | null | undefined)?.script
  const shown = (typeof script === "string" ? shownWorkflowName(script) : undefined) ?? "workflow"
  return `${theme.fg("toolTitle", "\u25b8 ")}${theme.bold(theme.fg("toolTitle", WORKFLOW_TOOL))}  ${theme.fg("muted", shown)}`
}

/**
 * Chooses how Pi draws calls to the `SubagentWorkflow` tool: the package's result card and shell
 * stay, and the call line is {@link workflowCallLine}'s, which evaluates no script code. Any other
 * tool, and a workflow tool that is not registered, keep what the remaining resolvers and the
 * registered tool would use.
 */
export const workflowRenderers = (
  toolName: string,
  next: () => ToolRenderers | undefined,
): ToolRenderers | undefined => {
  const base = next()
  if (toolName !== WORKFLOW_TOOL || base === undefined) return base
  return {
    ...base,
    renderCall: (args, theme) => new Text(workflowCallLine(args, theme), 0, 0),
  }
}

/** Why a specialist whose last message has no text failed. */
export const EMPTY_REPORT = "the specialist's final message was empty"

/** Why a specialist whose last message stopped at the token limit failed. */
export const CUT_OFF_REPORT = "the specialist's final message was cut off at the output token limit"

/**
 * The failed form of a specialist's final message, or undefined when it is fine. The package counts
 * a child as completed when its last message stopped for any reason but a provider error or a
 * length stop without text, which leaves an empty report as "No output." and a truncated report as
 * a success. The final message is one with no tool calls: it is empty when it has no text, and cut
 * off when it stopped at the token limit. The failed form keeps the content and has the stop reason
 * `error`, which the package turns into a failed result with the reason as its error; the wording
 * avoids the words Pi retries a provider error on.
 */
export const failedFinalMessage = (
  message: MessageEndEvent["message"],
): MessageEndEventResult["message"] | undefined => {
  if (message.role !== "assistant") return undefined
  if (message.content.some((block) => block.type === "toolCall")) return undefined
  const text = message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("")
    .trim()
  const errorMessage =
    message.stopReason === "length"
      ? CUT_OFF_REPORT
      : message.stopReason === "stop" && text === ""
        ? EMPTY_REPORT
        : undefined
  return errorMessage === undefined ? undefined : { ...message, stopReason: "error", errorMessage }
}

// A notice is one line and never a dump.
const NOTICE_CHARS = 400

/** The reasons for which the context is collected: Pi's session start reasons and a compaction. */
type Reason = "startup" | "reload" | "new" | "resume" | "fork" | "compact"

// The reasons after which the Running rows need a check, as the Claude hook's `RESUMED`.
const RECONCILED: ReadonlySet<Reason> = new Set(["resume", "compact"])

/**
 * A `holyagent` command of the package's bundled CLI that did not start, ran out of time or exited
 * non-zero.
 */
class CommandFailed extends Data.TaggedError("CommandFailed")<{
  readonly command: string
  readonly reason: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `\`holyagent ${this.command}\` failed: ${this.reason}`
  }
}

/** The launch flag holds a value that is not a role. */
class UnknownRole extends Data.TaggedError("UnknownRole")<{ readonly value: string }> {
  /** The description shown to the user. */
  override get message() {
    return `unknown --${ROLE_FLAG} value "${this.value.slice(0, 40)}": use ${PI_ROLES.join(", ")}; no HolyAgent context was added, and the session is held to the root's tools and prompt`
  }
}

/** The collection did not finish within its overall deadline. */
class DeadlineExceeded extends Data.TaggedError("DeadlineExceeded")<{ readonly ms: number }> {
  /** The description shown to the user. */
  override get message() {
    return `the status took longer than ${this.ms / 1000}s and was stopped`
  }
}

/** What the next run is told: a message and whether the user sees it. */
interface Delivery {
  readonly customType: typeof CONTEXT_MESSAGE | typeof NOTICE_MESSAGE
  readonly content: string
  readonly display: boolean
}

/** What one collection yields: what the next run is told, and the settings the config decides. */
interface Collected {
  /** Alias eligibility requires successful user and project configuration reads. */
  readonly aliases?: true
  /**
   * False once the config is read and `pi.enable` is false, which adds no context and no settings;
   * only the root's prompt and exclusions remain, unless the user's own config is off.
   */
  readonly enabled?: false
  /** Both user and merged Pi configuration were read successfully and enabled. */
  readonly nativeEnabled?: true
  /**
   * True once the user-level config, read alone, has `pi.enable` false: the only thing that
   * switches the tool gates off. A project's config cannot, since a cloned repository would then
   * lift the guard.
   */
  readonly gatesOff?: true
  readonly delivery?: Delivery
  /**
   * Present when the user-level config, read alone, could not be read: the root then keeps only the
   * defaults' exclusions, and the next run says so beside the other notices.
   */
  readonly homeNotice?: Delivery
  /**
   * The process-wide variables the config decides (`PI_CODEMODE_MAX_WORKERS`), present once the
   * config is read and `pi.enable` is true.
   */
  readonly environment?: Readonly<Record<string, string>>
  /**
   * The variables the selected provider needs (its region), present with `environment`; they apply
   * to the root and to every child, since the provider is used by both.
   */
  readonly providerEnvironment?: Readonly<Record<string, string>>
  /**
   * The Codex provider's settings, present with `environment` when the config selects Codex; every
   * session reads them, since the root and the specialists both run on its models.
   */
  readonly codex?: CodexSettings
  readonly uniformCodex?: true
  /**
   * What the user-level config, read alone, decides for auto-review. Present on every result,
   * whether the config was readable or not, and never from the project's config.
   */
  readonly autoReview?: AutoReviewChoice
  /**
   * True when the config runs the bash tool on just-bash (`pi.features.justBash`), present with
   * `environment`; every session reads it, since the root and the specialists both have `bash`.
   */
  readonly justBash?: true
  /**
   * The MCP servers a screen specialist registers (see `registerScreenServers`), present for a
   * specialist once the config is read and `pi.enable` is true: those of the capabilities the form
   * of the machine offers.
   */
  readonly screenServers?: ReadonlyArray<McpServer>
  /**
   * The official provider MCP servers (MiniMax, Z.ai) a specialist registers for its role, present
   * for a specialist once the config is read and `pi.enable` is true (see
   * `registerProviderServers`).
   */
  readonly providerServers?: ReadonlyArray<ProviderMcpServer>
  /** True for the root once the config is read and `pi.enable` is true: it gets the root prompt. */
  readonly rootPrompt?: true
  /**
   * The root's tool selection, present for the root once the config is read and `pi.enable` is
   * true.
   */
  readonly tools?: Pick<ToolArgs, "tools" | "excludeTools">
  /** The config the provider checks read, present for the root after a collection that ended well. */
  readonly config?: Config
  readonly webMode?: Config["pi"]["features"]["web"]
  /** Whether a successfully read config explicitly enables profile routing. */
  readonly profileRouting?: boolean
}

/**
 * What a session holds from its start until its shutdown: the way to stop the commands of its
 * current collection, and its result. The collections that still run are tracked apart, since a
 * stopped one is no longer current.
 */
interface Held {
  current: AbortController | undefined
  pending: Promise<Collected | undefined> | undefined
  /**
   * True once a collection has read the user-level config and found `pi.enable` false. A config
   * that could not be read, and a project config that says off alone, leave the gates on.
   */
  gatesOff: boolean
  /**
   * True once a collection has found the root with `pi.enable` true or false in a project's config
   * alone: every run gets the root prompt. Only the user's `pi.enable: false` takes it away.
   */
  rootPrompt: boolean
  /**
   * The patterns of the tools the root may not call: the defaults' from the session's start, then
   * the union of the defaults', the user's and the merged config's, or the defaults' when the
   * config cannot be read. Empty for every other session and with the user's `pi.enable` false.
   */
  excluded: ReadonlyArray<string>
  /**
   * True once the work of a session's start (the root's tools and the provider checks) has run. The
   * first collection that ends does it, whether it is the start's or a compaction's that stopped
   * the start's, so it runs once.
   */
  started: boolean
  /** The Codex provider's settings once the config is read, or undefined for another provider. */
  codex: CodexSettings | undefined
  uniformCodex: boolean
  webMode: Config["pi"]["features"]["web"] | undefined
  profileRouting: boolean
  /** The session's auto-review settings: off until the first collection fixes the user's choice. */
  autoReview: AutoReviewSettings
  /** True once the config is read and runs the bash tool on just-bash. */
  justBash: boolean
  /** Stops the provider checks of the session. */
  probe: AbortController | undefined
  /** True when the session runs under T3 Code (see {@link hostedByT3}), a specialist's included. */
  t3: boolean
  /** Whether this visual specialist has a configured desktop MCP route. */
  desktopAllowed: boolean
  /**
   * True once the start ran for a root under T3 Code, applied or not: T3's tools the root keeps off
   * are refused when called. Refusing is the safe side when the tools were not applied.
   */
  t3Gate: boolean
  /**
   * True once the start applied the root's tools under T3 Code: T3's tools the root keeps off are
   * then also held off after drift. A start that failed to apply them leaves it false, so no
   * correction acts on a selection that never took effect.
   */
  t3Root: boolean
  /** The notice the provider checks produced, until the next run delivers it. */
  readiness: Delivery | undefined
  /**
   * The notice about the session's setup, until the next run delivers it: the root's tools were not
   * applied, the user-level config could not be read, or both in one line.
   */
  setupNotice: Delivery | undefined
  /**
   * What a specialist is told on its first run when a tool it was granted could not be set up
   * (`apply_patch` not activated, an MCP server of the screen capability not registered), until
   * that run delivers it. A specialist has no other notice channel.
   */
  specialistNotice: Delivery | undefined
}

/**
 * The tools the root may not use under every config given, each once: a config can add an exclusion
 * but never take away another's, so turning a feature off in a project (computer use, a web mode)
 * cannot lift the tools its packages still register.
 */
const rootExclusions = (configs: ReadonlyArray<Config>): ReadonlyArray<string> => [
  ...new Set(configs.flatMap((config) => toolArgs(config, "root").excludeTools)),
]

/**
 * What a config decides for a session of `role`: the worker cap and the provider's variables for
 * every role, for a specialist the MCP servers of the screen capability in the machine's `form`,
 * and for the root also its prompt and its tool selection. The root's exclusions are those of
 * `config` and of `bound`, the configs whose exclusions it keeps whatever `config` says (the
 * defaults and the user's).
 */
const settingsFor = (
  config: Config,
  role: PiRole,
  bound: ReadonlyArray<Config> = [],
  form: CapabilityForm = "normal",
): Collected => {
  const rootArgs = toolArgs(config, "root")
  const codex = codexSettings(config)
  const enabled = enabledPiProviders(config)
  return {
    environment: rootArgs.env,
    providerEnvironment: providerEnv(config),
    webMode: config.pi.features.web,
    ...(codex === undefined ? {} : { codex }),
    ...(enabled.length === 1 && enabled[0] === "openai-codex"
      ? { uniformCodex: true as const }
      : {}),
    ...(justBashOn(config) ? { justBash: true as const } : {}),
    ...(role === "specialist"
      ? {
          screenServers: screenServers(config, form),
          providerServers: providerServers(config, form),
        }
      : {}),
    ...(role === "root"
      ? {
          rootPrompt: true,
          tools: {
            tools: rootArgs.tools,
            excludeTools: rootExclusions([config, ...bound]),
          },
        }
      : {}),
  }
}

/**
 * Refuses a call to a tool the root may not use. Taking a tool out of the active set does not stop
 * a `codemode` script from calling it: Pi lets a script call every registered tool whose exposure
 * is `codemode` or `deferred`, active or not, which is how the computer-use tools beyond the core
 * set and `pi-web-kit`'s web tools are registered. Pi runs a script's call through `tool_call`
 * (with a `parentToolCallId`), so the same gate stops the call from a script, from `tool_search`
 * once it activates the tool, and from the model. `excluded` is the root's `--exclude-tools`
 * patterns; it is empty for every other session. Returns the `tool_call` result that blocks the
 * call, or undefined to let it run.
 */
export const refuseExcludedTool = (
  event: { readonly toolName: string },
  excluded: ReadonlyArray<string>,
): ToolCallEventResult | undefined =>
  excluded.some((pattern) => toolMatches(pattern, event.toolName))
    ? {
        block: true,
        reason: `The root may not use ${event.toolName}. Delegate the work to a specialist that has it.`,
      }
    : undefined

/** Require an explicit fallback and respect disabled native tools. */
export const refusePrematureWebFallback = (
  event: { readonly toolName: string },
  mode: Config["pi"]["features"]["web"] | undefined,
  _registered: ReadonlyArray<string>,
  active: ReadonlyArray<string>,
): ToolCallEventResult | undefined => {
  const native = event.toolName === "moonshot_search" || event.toolName === "moonshot_fetch"
  if (native && (mode === false || !active.includes(event.toolName)))
    return { block: true, reason: "Native web tool is off or inactive in this session." }
  if (!WEB_KIT_TOOLS.includes(event.toolName)) return undefined
  if (mode !== "pi-web-kit")
    return { block: true, reason: "Web fallback requires explicit pi-web-kit configuration." }
  return undefined
}

/** Only the readers search the web, whatever the provider offers. */
const searchSpecialist = (agent: string | undefined): boolean => kindOfAgent(agent) === "reader"

/** Refuses a web tool to every specialist but a reader, since a provider cannot grant it. */
export const refuseUnassignedWebTool = (
  event: { readonly toolName: string },
  agent: string | undefined,
): ToolCallEventResult | undefined => {
  if (!["moonshot_search", "moonshot_fetch", ...WEB_KIT_TOOLS].includes(event.toolName))
    return undefined
  return searchSpecialist(agent)
    ? undefined
    : { block: true, reason: "Only a reader has the web tools." }
}

/** Where the extension finds what it runs. */
export interface ExtensionOptions {
  /** Optional host-supplied data source for controlled embedding or tests. */
  readonly coreServices?: CoreServices
  /**
   * The folder of the installed package, which holds `scripts/holyagent.js`; the extension's own by
   * default.
   */
  readonly packageRoot?: string
  /** The overall deadline of one collection in milliseconds; {@link SESSION_DEADLINE_MS} by default. */
  readonly deadlineMs?: number
  /**
   * The longest to wait for a stopped command to exit in milliseconds; {@link STOP_GRACE_MS} by
   * default.
   */
  readonly graceMs?: number
  /**
   * The environment the extension sets the `holyagent` and Pi variables in; the process's own by
   * default. A test passes its own, so the process keeps its variables.
   */
  readonly env?: Record<string, string | undefined>
  /**
   * The path module of the platform the package is installed on; the process's own by default. A
   * test passes `win32` to stand in for Windows.
   */
  readonly platformPath?: Pick<typeof nodePath, "join" | "sep">
  /**
   * The platform the package is installed on; the process's own by default. A test passes `win32`
   * to stand in for Windows.
   */
  readonly platform?: NodeJS.Platform
  /**
   * Where Bun is looked up, the process's own environment and file system by default. A test passes
   * its own to stand in for a machine with Bun in a given place.
   */
  readonly bunSearch?: BunSearch
  /**
   * The Node that starts the package's bundles when no Bun is found: the one that runs Pi and this
   * extension by default. When the extension runs on Bun (a Pi built with Bun, or Pi run by it) its
   * executable is Bun, which would read a project's `.env` and `bunfig.toml`, so by default there
   * is no Node then and a missing Bun is a failure. A test passes its own.
   */
  readonly node?: string | undefined
}

/** The data used to collect one session context, supplied by core in normal operation. */
export interface CoreServices {
  readonly config: (
    project: string,
    folders: ReadonlyArray<string>,
    signal: AbortSignal,
  ) => Effect.Effect<Config, { readonly message: string }>
  readonly directory: (
    project: string,
    top: string,
    git: boolean,
    signal: AbortSignal,
  ) => Effect.Effect<unknown, { readonly message: string }>
  readonly status: (
    project: string,
    signal: AbortSignal,
  ) => Effect.Effect<Readonly<Record<string, unknown>>, { readonly message: string }>
  readonly reconcile: (
    project: string,
    signal: AbortSignal,
  ) => Effect.Effect<Readonly<Record<string, unknown>>, { readonly message: string }>
}

/**
 * The Intent in use of a state snapshot, as `intent show` resolves it, with its requirements for a
 * session that lost them; nothing when none is in use.
 */
export const requirementsOf = (snapshot: Snapshot): Effect.Effect<IntentRequirements | undefined> =>
  resolveIntent(snapshot).pipe(
    Effect.map(({ id, revision, requirements }) => ({ id, revision, requirements })),
    Effect.catchTag("NoActiveIntent", () => Effect.succeed(undefined)),
  )

/** What the lookup of Bun reads: an environment and tests for a file's existence and mode. */
export interface BunSearch {
  /** The environment with `PATH`, `BUN_INSTALL` and the home folder; the process's by default. */
  readonly env?: Readonly<Record<string, string | undefined>>
  /** Whether a regular file exists at the path; the file system's answer by default. */
  readonly exists?: (path: string) => boolean
  /**
   * Whether the file at the path has an executable bit; the file system's answer by default. Asked
   * of POSIX candidates only, since Windows has no such bit.
   */
  readonly executable?: (path: string) => boolean
}

/** The result of looking for Bun: the program to start, or where it was looked for. */
export type BunLookup =
  | {
      readonly found: true
      readonly program: string
      /** Whether the program is on `PATH`, so that the bare name `bun` finds it, as a shell would. */
      readonly onPath: boolean
    }
  | {
      readonly found: false
      readonly looked: string
      /** True when a Bun exists but could not be started, which a person can fix. */
      readonly refused: boolean
    }

/**
 * The Node that runs this process, as the program that starts a bundle when no Bun is found; none
 * when the process runs on Bun, whose own executable is no Node (it would load the project's `.env`
 * and `bunfig.toml`, and a Pi compiled with Bun would start Pi itself).
 */
export const nodeExecutable = (
  versions: Readonly<Record<string, string | undefined>> = process.versions,
  execPath: string = process.execPath,
): string | undefined => (versions["bun"] === undefined ? execPath : undefined)

const isFile = (path: string): boolean =>
  Effect.runSync(
    Effect.try(() => statSync(path, { throwIfNoEntry: false })?.isFile() === true).pipe(
      Effect.orElseSucceed(() => false),
    ),
  )

const hasExecutableBit = (path: string): boolean =>
  Effect.runSync(
    Effect.try(() => ((statSync(path, { throwIfNoEntry: false })?.mode ?? 0) & 0o111) !== 0).pipe(
      Effect.orElseSucceed(() => false),
    ),
  )

// A folder a shell would search from anywhere: a rooted POSIX path, or a Windows drive or UNC path.
// A relative one (`bin`, `./node_modules/.bin`) names a place under the working directory, which is
// not where the program starts.
const ABSOLUTE_FOLDER = { posix: /^\//, win32: /^(?:[a-zA-Z]:[\\/]|[\\/]{2})/ }

/**
 * Finds Bun in the order the `scripts/holyagent` wrapper does: on `PATH`, then `$BUN_INSTALL/bin`,
 * then `~/.bun/bin` (the home folder is `USERPROFILE` on Windows, else `HOME`). On Windows Bun is
 * `bun.exe`, and on `PATH` a `bun.cmd` shim (an npm global install) counts too, after the `bun.exe`
 * of the same folder. An empty variable counts as unset, and a relative `PATH` entry (an empty one
 * included) is skipped, since it would name a place under the working directory, which is not where
 * Bun starts. On POSIX a file without an executable bit is skipped, as `command -v` does. `refusal`
 * names why a program that exists cannot be started; such a program is passed over for the next
 * one, and a miss then says why. The program is a full path, so no lookup in the working directory
 * can pick a planted `bun`. A miss says where Bun was looked for.
 */
export const findBun = (
  platform: NodeJS.Platform,
  platformPath: Pick<typeof nodePath, "join">,
  { env = process.env, exists = isFile, executable = hasExecutableBit }: BunSearch = {},
  refusal: (program: string) => string | undefined = () => undefined,
): BunLookup => {
  const windows = platform === "win32"
  const value = (name: string): string | undefined => {
    const key = Object.keys(env).find((entry) =>
      windows ? entry.toUpperCase() === name : entry === name,
    )
    const given = key === undefined ? undefined : env[key]
    return given === "" ? undefined : given
  }
  const names = windows ? ["bun.exe", "bun.cmd"] : ["bun"]
  const home = windows ? (value("USERPROFILE") ?? value("HOME")) : value("HOME")
  const installs = [
    ...new Set(
      [
        value("BUN_INSTALL"),
        ...(home === undefined ? [] : [platformPath.join(home, ".bun")]),
      ].flatMap((install) => (install === undefined ? [] : [platformPath.join(install, "bin")])),
    ),
  ]
  const onPath = (value("PATH") ?? "")
    .split(windows ? ";" : ":")
    .map((folder) => (windows ? folder.replace(/^"(.*)"$/, "$1") : folder))
    .filter((folder) => ABSOLUTE_FOLDER[windows ? "win32" : "posix"].test(folder))
  const searched = onPath.flatMap((folder) => names.map((name) => platformPath.join(folder, name)))
  const candidates = [
    ...searched,
    ...installs.map((folder) => platformPath.join(folder, names[0] ?? "bun")),
  ]
  const refused: Array<string> = []
  const program = candidates.find((candidate) => {
    if (!exists(candidate) || (!windows && !executable(candidate))) return false
    const reason = refusal(candidate)
    if (reason !== undefined) refused.push(`${candidate}: ${reason}`)
    return reason === undefined
  })
  return program !== undefined
    ? { found: true, program, onPath: searched.includes(program) }
    : {
        found: false,
        refused: refused.length > 0,
        looked:
          refused.length > 0
            ? `Bun was found but cannot be started: ${refused.join("; ")}`
            : `Bun was not found on PATH or in ${installs.length === 0 ? "BUN_INSTALL/bin or ~/.bun/bin (neither BUN_INSTALL nor the home folder is set)" : installs.join(" or ")}; install it from https://bun.sh`,
      }
}

/**
 * The Bun arguments that run an installed package's bundled CLI: the flags the `scripts/holyagent`
 * wrapper passes (see {@link bunFlags}), then `scripts/holyagent.js`. Without them Bun would read
 * the project's `.env` and `bunfig.toml`, which the project could use to redirect the state folder
 * or preload code. Bun is started directly, since the extension has to work where there is no `sh`
 * (native Windows); the path module is a parameter so a test can stand in for Windows.
 */
export const runtimeArgs = (
  packageRoot: string,
  platformPath: Pick<typeof nodePath, "join"> = nodePath,
): ReadonlyArray<string> => scriptArgs(packageRoot, "holyagent.js", platformPath)

/**
 * The Bun arguments that run one of the package's bundles from its `scripts` folder, with the same
 * flags as {@link runtimeArgs}: no env file and the empty Bun config. The shell process of the bash
 * tool is `just-bash.js`.
 */
export const scriptArgs = (
  packageRoot: string,
  script: string,
  platformPath: Pick<typeof nodePath, "join"> = nodePath,
): ReadonlyArray<string> => [
  ...bunFlags(platformPath.join(packageRoot, "scripts", "empty-bunfig.toml")),
  platformPath.join(packageRoot, "scripts", script),
]

/**
 * The Node arguments that run one of the package's bundles from its `scripts` folder: the Node
 * fallback of {@link scriptArgs}.
 */
export const nodeScriptArgs = (
  packageRoot: string,
  script: string,
  platformPath: Pick<typeof nodePath, "join"> = nodePath,
): ReadonlyArray<string> => [...NODE_FLAGS, platformPath.join(packageRoot, "scripts", script)]

/**
 * What `cmd.exe` reports as the exit code of a program it cannot find. Pi's `exec` starts a program
 * without a shell, and on Windows Node refuses to start the `pi.cmd` that npm installs that way, so
 * `pi` runs through `cmd.exe /c`.
 */
export const CMD_NOT_FOUND = 9009

// A notice is built from text a project or Pi printed, so it loses its control characters.
const oneLine = (text: string): string => printable(text).replace(/\s+/g, " ").trim()

const notice = (text: string): Delivery => ({
  customType: NOTICE_MESSAGE,
  content: `holyagent: ${oneLine(text).slice(0, NOTICE_CHARS)}`,
  display: true,
})

// Two notices in one, so that a handler that returns one message can deliver both.
const joinNotices = (first: Delivery | undefined, second: Delivery): Delivery => {
  const added = second.content.replace(/^holyagent: /, "")
  return first === undefined
    ? second
    : first.content.includes(added)
      ? first
      : { ...first, content: `${first.content}; ${added}` }
}

// Joins two notices of which either may be absent.
const joinOptional = (
  first: Delivery | undefined,
  second: Delivery | undefined,
): Delivery | undefined => (second === undefined ? first : joinNotices(first, second))

// What `git rev-parse` says, with exit 128, outside a repository.
const NOT_A_REPOSITORY = /not a git repository/i

// Whether an existing folder has no repository in it or above it, not even a bare one (`HEAD`). What
// cannot be read counts as a repository.
const outsideRepositories = (project: string): boolean =>
  Effect.runSync(
    Effect.try(() => {
      if (!statSync(project).isDirectory()) return false
      for (let folder = resolve(project); ; folder = dirname(folder)) {
        for (const name of [".git", "HEAD"])
          if (lstatSync(join(folder, name), { throwIfNoEntry: false }) !== undefined) return false
        if (dirname(folder) === folder) return true
      }
    }).pipe(Effect.orElseSucceed(() => false)),
  )

// What Node says when a program cannot be started, which Pi's exec passes on as exit 1.
const SPAWN_FAILURE = /^spawn \S+ E[A-Z0-9]+$/

const reasonOf = (result: ExecResult): string => {
  if (result.killed) return "it timed out or was stopped"
  const line = result.stderr
    .split("\n")
    .map((entry) => entry.trim())
    .find((entry) => entry !== "")
  return line === undefined ? `exit ${result.code}` : line.replace(/^error: /, "")
}

// Ends once the promise settles, or after the grace, whichever comes first.
const exited = (settled: Promise<unknown>, graceMs: number): Effect.Effect<void> =>
  Effect.callback<void>((resume) => {
    const timer = setTimeout(() => resume(Effect.void), graceMs)
    void settled.then(() => {
      clearTimeout(timer)
      resume(Effect.void)
    })
    return Effect.sync(() => clearTimeout(timer))
  })

/** The custom message that carries the end-of-work reminder, which the model and the user read. */
export const REMINDER_MESSAGE = "holyagent-reminder"

/** What {@link createWorkTracker} needs from Pi's event bus. */
export interface WorkBus {
  on(channel: string, handler: (payload: unknown) => void): () => void
}

/**
 * Follows the agents the subagent package reports on the event bus (`subagents:created` and
 * `started` add one, `completed` and `failed` remove it) and the workflows the root started. `idle`
 * is true only when the tracker can tell that no agent work runs: the host has an event bus that
 * accepts subscriptions, none of the lifecycle events left an agent running, and no workflow was
 * called, since workflows publish no completion event. Anything else, a bus that fails or a
 * disposed package included, reads as not idle, so the reminder stays silent.
 */
export const createWorkTracker = (bus: WorkBus | undefined) => {
  const active = new Set<string>()
  let workflows = false
  let healthy = bus !== undefined
  const unsubscribe: Array<() => void> = []
  const idOf = (payload: unknown): string | undefined =>
    typeof payload === "object" &&
    payload !== null &&
    "id" in payload &&
    typeof payload.id === "string"
      ? payload.id
      : undefined
  const on = (channel: string, handler: (id: string | undefined) => void) => {
    if (bus === undefined || !healthy) return
    try {
      const off: unknown = bus.on(channel, (payload) => handler(idOf(payload)))
      if (typeof off !== "function") throw new Error("event subscription has no unsubscribe")
      unsubscribe.push(off as () => void)
    } catch {
      healthy = false
    }
  }
  const add = (id: string | undefined) => {
    if (id !== undefined) active.add(id)
  }
  const remove = (id: string | undefined) => {
    if (id !== undefined) active.delete(id)
  }
  on("subagents:created", add)
  on("subagents:started", add)
  on("subagents:completed", remove)
  on("subagents:failed", remove)
  on("subagents:disposed", () => {
    healthy = false
  })
  return {
    /** True when no agent or workflow is known to run, and the tracker could tell. */
    idle: (): boolean => healthy && !workflows && active.size === 0,
    /** Notes a tool call: a workflow cannot be followed once started. */
    toolCalled: (name: string): void => {
      if (canonicalPiToolName(name) === "SubagentWorkflow") workflows = true
    },
    /** Stops listening. */
    dispose: (): void => {
      healthy = false
      for (const off of unsubscribe.splice(0)) {
        try {
          off()
        } catch {
          /* A broken host must not stop the remaining cleanup. */
        }
      }
    },
  }
}

/** What {@link registerReminder} needs from the extension. */
export interface ReminderOptions {
  /** The environment the state is found with. */
  readonly env: Readonly<Record<string, string | undefined>>
  /** True for a session that is a specialist the package launched. */
  readonly isChild: () => boolean
  /** True while HolyAgent is switched off for the session, which gets no reminder. */
  readonly off: () => boolean
}

/**
 * Registers the Stop reminder. When a run settles with nothing left (the agent idle, no queued
 * message, no running subagent or workflow the extension can see, not aborted) and the session
 * dispatched or used Assignments that are still Running, not snoozed and not parked, it sends the
 * reminder as a message that starts one more turn. That turn's own settle sends none; the next
 * input from the user allows one again. The handler never throws into Pi: any failure is no
 * reminder.
 */
export const registerReminder = (pi: ExtensionAPI, options: ReminderOptions): void => {
  const bus = ((): WorkBus | undefined => {
    try {
      const events = pi.events
      return typeof events?.on === "function" ? events : undefined
    } catch {
      return undefined
    }
  })()
  let work = createWorkTracker(bus)
  let reminded = false
  // No agent work runs, and the lifecycle events the tracker reads cover every agent Pi has.
  const quiet = () => work.idle() && subagentEventsKnown(pi)
  // A session that follows a shutdown (new, resume, fork) starts with a tracker of its own.
  pi.on("session_start", () => {
    work.dispose()
    work = createWorkTracker(bus)
    reminded = false
  })
  pi.on("input", (event) => {
    if (event.source !== "extension") reminded = false
    return { action: "continue" }
  })
  pi.on("tool_call", (event) => {
    work.toolCalled(event.toolName)
    return undefined
  })
  pi.on("agent_settled", (event, ctx) => {
    if (options.isChild() || options.off() || reminded || event.aborted) return undefined
    if (!ctx.isIdle() || ctx.hasPendingMessages() || !quiet()) return undefined
    const sessionId = ctx.sessionManager.getSessionId()
    if (!isSessionId(sessionId)) return undefined
    return Effect.runPromise(
      resolveState(resolve(ctx.cwd), options.env, "peek", false).pipe(
        Effect.flatMap((tree) => stopReminder(tree, options.env, sessionId, 0)),
        Effect.orElseSucceed((): string | undefined => undefined),
      ),
    ).then((text) => {
      // A run that started while the state was read is working, not idle.
      if (text === undefined || !ctx.isIdle() || ctx.hasPendingMessages() || !quiet()) return
      reminded = true
      pi.sendMessage(
        { customType: REMINDER_MESSAGE, content: text, display: true },
        { triggerTurn: true },
      )
    })
  })
  pi.on("session_shutdown", () => work.dispose())
}

/**
 * Builds the extension factory. Pi calls the factory with the extension API once per load; the
 * factory registers the launch flag and its handlers and starts nothing. `session_start` takes what
 * the session needs (a way to stop its commands, and the context it collects), `session_shutdown`
 * gives it back, and the result reaches the model as a message on its next run.
 */
export const createExtension =
  ({
    packageRoot = resolve(fileURLToPath(new URL("..", import.meta.url))),
    deadlineMs = SESSION_DEADLINE_MS,
    graceMs = STOP_GRACE_MS,
    env = process.env,
    platformPath = nodePath,
    platform = process.platform,
    bunSearch = {},
    node = nodeExecutable(),
    coreServices,
  }: ExtensionOptions = {}) =>
  (pi: ExtensionAPI): void => {
    const windows = platform === "win32"
    // Bun is looked up when first needed, since the extension may load before an install finishes;
    // a miss is looked up again, a hit is kept until it is gone or cmd.exe cannot start it with a
    // command's arguments.
    let bun: string | undefined
    // Whether the shell the model's commands run in finds that Bun by its bare name.
    let bunOnPath = true
    // The text the model reads names the package folder with `/` only, for the same reason.
    const root = toPosix(packageRoot, platformPath.sep)
    const isChild = () => childAgent(pi.getSessionName()) !== undefined
    let held: Held | undefined
    // Every collection started and not yet ended, the stopped ones included: their commands are
    // children of this process until they exit, and the shutdown waits for all of them.
    const running = new Set<Promise<void>>()

    // Every program starts in the package's own folder, never the project's: on Windows a bare
    // `bun` or `git` is looked up in the working directory first, where a project could plant one.
    // The project is named in the arguments instead.
    //
    // A command that is stopped (the deadline, a sibling that failed, a newer collection or the
    // shutdown) is awaited: the effect ends only once Pi's exec has settled, or the grace has passed
    // for a process that does not exit, so no process outlives the gather. On Windows a process still
    // running holds its working directory, here the project's. A start that throws is a failed
    // command too.
    // On Windows `pi` and an npm-installed `bun.cmd` are `.cmd` shims, which only a shell starts.
    const isShim = (command: string) => windows && (command === "pi" || /\.cmd$/i.test(command))
    const launchOf = (command: string, args: ReadonlyArray<string>): CmdLaunch =>
      isShim(command) ? cmdExeArguments(command, args) : { ok: true, args }
    const exec = (signal: AbortSignal, command: string, args: ReadonlyArray<string>) => {
      const failed = (reason: string) => new CommandFailed({ command: args.join(" "), reason })
      const launch = launchOf(command, args)
      const program = isShim(command) ? "cmd.exe" : command
      type Answer = Effect.Effect<ExecResult, CommandFailed>
      return !launch.ok
        ? Effect.fail(failed(launch.reason))
        : signal.aborted
          ? Effect.fail(failed("it was stopped"))
          : Effect.acquireUseRelease(
              Effect.try({
                try: () => {
                  const stop = new AbortController()
                  const settled = pi
                    .exec(program, [...launch.args], {
                      cwd: packageRoot,
                      signal: AbortSignal.any([signal, stop.signal]),
                      timeout: COMMAND_TIMEOUT_MS,
                    })
                    .then<Answer, Answer>(
                      (result) => Effect.succeed(result),
                      (cause) => Effect.fail(failed(String(cause))),
                    )
                  return { stop, settled }
                },
                catch: (cause) => failed(String(cause)),
              }),
              ({ settled }) =>
                Effect.callback<ExecResult, CommandFailed>((resume) => {
                  void settled.then((answer) => resume(answer))
                  const stopped = () => resume(Effect.fail(failed("it was stopped")))
                  if (signal.aborted) stopped()
                  signal.addEventListener("abort", stopped, { once: true })
                  return Effect.sync(() => signal.removeEventListener("abort", stopped))
                }),
              ({ stop, settled }, exit) => {
                // A command that answered has exited; any other end stops it and waits for its exit.
                if (Exit.isSuccess(exit)) return Effect.void
                stop.abort()
                return exited(settled, graceMs)
              },
            )
    }

    // The Bun that starts `argv`: the one found before while cmd.exe can still start it with these
    // arguments, else the next one on the search path, or why there is none.
    const bunFor = (
      argv: ReadonlyArray<string>,
    ):
      | { readonly ok: true; readonly program: string }
      | { readonly ok: false; readonly reason: string; readonly refused: boolean } => {
      if (bun === undefined || !launchOf(bun, argv).ok) {
        const lookup = findBun(platform, platformPath, bunSearch, (candidate) => {
          const launch = launchOf(candidate, argv)
          return launch.ok ? undefined : launch.reason
        })
        if (!lookup.found) return { ok: false, reason: lookup.looked, refused: lookup.refused }
        bun = lookup.program
        bunOnPath = lookup.onPath
      }
      return { ok: true, program: bun }
    }

    // One of the package's bundles with arguments after it, as a program to start: Bun, found as
    // above and started with the wrapper's flags, else the Node that runs Pi and this extension, so
    // a machine with no Bun still runs HolyAgent (Bun stays the first choice, being faster). The
    // Node start says why Bun was not used (`fallback`), and with no Node (Pi runs on Bun, whose
    // own executable is not one) a missing Bun fails with that reason.
    const bundleLaunch = (
      script: string,
      rest: ReadonlyArray<string> = [],
    ):
      | {
          readonly ok: true
          readonly program: string
          readonly args: ReadonlyArray<string>
          readonly fallback?: { readonly reason: string; readonly refused: boolean }
        }
      | { readonly ok: false; readonly reason: string } => {
      const argv = [...scriptArgs(packageRoot, script, platformPath), ...rest]
      const found = bunFor(argv)
      if (!found.ok)
        return node === undefined
          ? { ok: false, reason: `${found.reason}; there is no Node to run it on instead` }
          : {
              ok: true,
              program: node,
              args: [...nodeScriptArgs(packageRoot, script, platformPath), ...rest],
              fallback: { reason: found.reason, refused: found.refused },
            }
      const launch = launchOf(found.program, argv)
      return launch.ok
        ? {
            ok: true,
            program: isShim(found.program) ? "cmd.exe" : found.program,
            args: launch.args,
          }
        : { ok: false, reason: launch.reason }
    }

    // The program the model's commands name for the agent CLI, with `/` separators: the Node that
    // runs Pi when no Bun is found, or the full path of a Bun found where a shell would not look
    // (`~/.bun/bin` of a Pi started from a desktop, whose shell has no such `PATH`); nothing while
    // the bare name `bun` finds it, so the commands name Bun. A `.cmd` shim stays a bare name,
    // since only `cmd.exe` starts it.
    const modelRuntime = (): { readonly node?: string; readonly bun?: string } => {
      const found = bunFor(scriptArgs(packageRoot, "holyagent-cli.js", platformPath))
      if (!found.ok) return node === undefined ? {} : { node: toPosix(node, platformPath.sep) }
      return bunOnPath || isShim(found.program)
        ? {}
        : { bun: toPosix(found.program, platformPath.sep) }
    }
    const fill = (text: string) => fillPackageRoot(text, packageRoot, platformPath, modelRuntime())

    // The bash tool's shell: the package's `scripts/just-bash.js`, started in the package's folder
    // like every other program, on Bun found the same way as for the CLI or else on Node. It is
    // registered once a collection finds the capability on, and runs Pi's own bash while it is off.
    const shellLaunch = (): ShellLaunch => {
      const launch = bundleLaunch(SHELL_BUNDLE)
      return launch.ok ? { ...launch, cwd: packageRoot } : launch
    }
    const bash = createBash(pi, {
      active: () => held?.justBash === true,
      launch: shellLaunch,
      platform,
    })

    // The top of the work tree holds the project's config; outside git the project folder does, and
    // so does its state. Only git's own answer that the folder is not in a repository means "not
    // git": a timeout, a refusal over ownership or a missing git would otherwise put a project in a
    // work tree under the wrong config, so those fail closed as the notice. Git exits 128 for every
    // fatal error and says which in the person's language, and Pi's exec takes no environment to ask
    // for English, so where the text is not known the folders say whether there is a repository.
    const topOf = (signal: AbortSignal, project: string) =>
      exec(signal, "git", ["-C", project, "rev-parse", "--show-toplevel"]).pipe(
        Effect.flatMap((result) => {
          const top = result.stdout.trim()
          if (result.code === 0 && !result.killed && top !== "")
            return Effect.succeed({ top, git: true })
          return !result.killed &&
            result.code === 128 &&
            (NOT_A_REPOSITORY.test(result.stderr) ||
              (env["GIT_DIR"] === undefined && outsideRepositories(project)))
            ? Effect.succeed({ top: project, git: false })
            : Effect.fail(
                new CommandFailed({
                  command: "git rev-parse --show-toplevel",
                  reason: reasonOf(result),
                }),
              )
        }),
      )

    // The configs whose exclusions the root keeps whatever the merged config says.
    const boundConfigs = (defaults: Config, user: Config | undefined): ReadonlyArray<Config> =>
      user === undefined ? [defaults] : [defaults, user]

    // The form of the machine, from its environment alone, as setup and doctor detect it; a screen
    // specialist takes the form of the agent file it was launched from instead, so its servers and
    // its tools agree.
    const machineForm = (): CapabilityForm => {
      const agent = childAgent(pi.getSessionName())
      return isScreenAgent(agent) ? screenFormOf(agent) : detectForm(env, platform).form
    }

    // The session's role: a child the package launched is a specialist whatever the flag says, since
    // the flag defaults to the root in every Pi session and a child has no launch line of its own.
    const sessionRole = () =>
      isChild() ? "specialist" : (pi.getFlag(ROLE_FLAG) ?? DEFAULT_PI_ROLE)
    const roleOf = Effect.suspend(() => {
      const flag = sessionRole()
      return Schema.decodeUnknownEffect(PiRoleSchema)(flag).pipe(
        Effect.mapError(() => new UnknownRole({ value: String(flag) })),
      )
    })

    // What a failed collection leaves the session when the config decided nothing: the settings of
    // the defaults, so that the root keeps its prompt and its tool exclusions and a config nobody
    // can read cannot lift them. A role that cannot be read is the default role, the root. `config`
    // is the one that was read, when the failure came after it.
    const closedSettings = (
      config: Config | undefined,
      user: Config | undefined,
    ): Effect.Effect<Collected> =>
      Effect.gen(function* () {
        const role = yield* roleOf.pipe(Effect.orElseSucceed((): PiRole => DEFAULT_PI_ROLE))
        const defaults = yield* defaultConfig
        return settingsFor(config ?? defaults, role, boundConfigs(defaults, user), machineForm())
      }).pipe(Effect.orDie)

    // The root's exclusions before any config is known: the defaults', so a run in flight while a
    // reload, resume or fork collects is gated. Other roles have none.
    const startingExclusions = Effect.gen(function* () {
      const role = yield* roleOf.pipe(Effect.orElseSucceed((): PiRole => DEFAULT_PI_ROLE))
      return role === "root" ? rootExclusions([yield* defaultConfig]) : []
    }).pipe(Effect.orDie)

    // The native root capability needs the root role in a session that no package launched, and
    // then either the explicit flag or a session a person drives: Pi's terminal UI or T3 Code (see
    // `drivenByPerson`). The subagent package gives every child a `#<id>` name and binds it with no
    // mode, so a child fails both ways even when its role reads as the default root; RPC
    // automation outside T3 Code needs the flag. `personDriven` is read at each start and
    // compaction, since `ctx` is a live view that Pi stops after a reload; a read that throws
    // counts as not driven.
    let personDriven = false
    const isRoot = () => sessionRole() === "root" && !packageChildName(pi.getSessionName())
    const isPersonDriven = () => personDriven
    const native = registerNativeTools(pi, { env, isRoot, isPersonDriven })
    const agentWait = registerAgentWait(pi, isRoot, false, isPersonDriven)
    let aliasesAllowed = false
    let ownedAliases: ReadonlyArray<string> = []
    let suppressedAliases: ReadonlyArray<string> = []
    const suspendAliases = () => {
      aliasesAllowed = false
      Effect.runSync(
        Effect.try(() => {
          const active = pi.getActiveTools()
          const removed = active.filter((name) => ownedAliases.includes(name))
          if (removed.length > 0) {
            suppressedAliases = [...new Set([...suppressedAliases, ...removed])]
            pi.setActiveTools(active.filter((name) => !removed.includes(name)))
          }
        }).pipe(Effect.orElseSucceed(() => undefined)),
      )
    }
    const disableAgentWait = () =>
      Effect.runSync(
        Effect.try(() => agentWait.disable()).pipe(Effect.orElseSucceed(() => undefined)),
      )

    const collect = (
      cwd: string,
      signal: AbortSignal,
      reason: Reason,
      model: ExtensionContext["model"],
    ) => {
      // What the config decided, kept once known so a later failure of the collection (the status
      // command, the deadline) still leaves the root its prompt, tools and provider settings.
      let configured: Collected | undefined
      let read: Config | undefined
      let user: Config | undefined
      let homeNotice: Delivery | undefined
      // The user's own file is read alone (no project folder), first and apart from git, the merged
      // config and the state folder: only it may lift the gates, and its exclusions stay whatever a
      // project says, so no failure of those (a project's malformed `.git` among them) may keep
      // it from being used. A file that cannot be read, or that is still being read at the
      // deadline is reported. It keeps the default exclusions and supplies no auto-review opt-in.
      const readUser = (project: string) =>
        (coreServices === undefined
          ? loadHolyagentConfig({ projectDirectories: [], env })
          : coreServices.config(project, [], signal)
        ).pipe(
          Effect.map((own) => {
            user = own
          }),
          Effect.timeoutOrElse({
            duration: deadlineMs,
            orElse: () =>
              Effect.fail(
                new CommandFailed({
                  command: "config",
                  reason: `it did not finish within ${deadlineMs / 1000}s`,
                }),
              ),
          }),
          Effect.catch((error) =>
            Effect.sync(() => {
              homeNotice = notice(`the home-level config could not be read: ${error.message}`)
            }),
          ),
        )
      return Effect.gen(function* () {
        // Every command starts in the package's folder, so a relative `cwd` would resolve against
        // that folder, not the project's: it is made absolute here, once.
        const project = resolve(cwd)
        const userRead = yield* Effect.forkChild(readUser(project))
        // A failure waits for the user's read, which ends by its own deadline, so that the settings
        // it leaves are the ones the user's file gives.
        const failed = (text: string): Effect.Effect<Collected> =>
          Fiber.await(userRead).pipe(
            Effect.andThen(() =>
              configured === undefined ? closedSettings(read, user) : Effect.succeed(configured),
            ),
            Effect.map((kept): Collected => ({ ...kept, delivery: notice(text) })),
          )
        const collected = yield* Effect.gen(function* () {
          const located = yield* topOf(signal, project)
          // Read the merged config and state location directly through the Node-capable core.
          const attempt = yield* Effect.result(
            Effect.all(
              [
                coreServices === undefined
                  ? loadHolyagentConfig({
                      projectDirectories: [join(located.top, STATE_DIRECTORY)],
                      env,
                    })
                  : coreServices.config(project, [join(located.top, STATE_DIRECTORY)], signal),
                Effect.result(
                  coreServices === undefined
                    ? resolveState(project, env, "peek", false).pipe(
                        Effect.map(({ directory }) => directory),
                      )
                    : coreServices.directory(project, located.top, located.git, signal),
                ),
              ],
              { concurrency: "unbounded" },
            ),
          )
          yield* Fiber.join(userRead)
          const [config, folder] = yield* Effect.fromResult(attempt)
          read = config
          const bound = boundConfigs(yield* defaultConfig, user)
          if (user !== undefined && !user.pi.enable)
            return { enabled: false, gatesOff: true } satisfies Collected
          if (!config.pi.enable) {
            if (user !== undefined && !user.pi.enable)
              return { enabled: false, gatesOff: true } satisfies Collected
            // Only the user's `pi.enable: false` stands the root's guard down; a project's adds no
            // context and no settings, and leaves the root its prompt and its exclusions.
            const off = settingsFor(
              config,
              yield* roleOf.pipe(Effect.orElseSucceed((): PiRole => DEFAULT_PI_ROLE)),
              bound,
              machineForm(),
            )
            return {
              enabled: false,
              ...(off.rootPrompt === undefined ? {} : { rootPrompt: off.rootPrompt }),
              ...(off.tools === undefined ? {} : { tools: off.tools }),
            } satisfies Collected
          }
          const role = yield* roleOf
          configured = {
            ...settingsFor(config, role, bound, machineForm()),
            profileRouting: piRoutingProfile(config.pi) !== undefined,
            ...(user?.pi.enable === true ? { nativeEnabled: true as const } : {}),
          }
          // Status first, then reconcile: for a project that keeps state, status makes the state
          // worktree that the next calls read.
          const nativeContext =
            coreServices === undefined
              ? yield* makeContext({
                  cwd: project,
                  env,
                  host: "pi",
                  authorize: () => true,
                  deferRouting: true,
                })
              : undefined
          const snapshot =
            coreServices === undefined && nativeContext !== undefined
              ? yield* coreStatus(nativeContext, {})
              : undefined
          const status =
            snapshot === undefined
              ? yield* coreServices!.status(project, signal)
              : statusFrom(snapshot, { requireShip: snapshot.requireShip })
          const reconcile = RECONCILED.has(reason)
            ? coreServices === undefined && nativeContext !== undefined
              ? reconcileRows(yield* coreReconcile(nativeContext, {}), wordsFor("pi"))
              : yield* coreServices!.reconcile(project, signal)
            : undefined
          // The root and a plain session lost the requirements with the conversation; a specialist
          // is given its Assignment, not the Intent's requirements, and its context is unchanged.
          // A host that supplies its own `coreServices` reads no snapshot, so it adds none.
          const requirements =
            RECONCILED.has(reason) && role !== "specialist" && snapshot !== undefined
              ? yield* requirementsOf(snapshot)
              : undefined
          const directory = yield* Effect.fromResult(folder)
          const kept = typeof directory === "string" && (yield* hasStateFolder(directory))
          // Without a state folder, the folders of the older products that hold state to convert.
          const legacy =
            kept || role === "specialist"
              ? []
              : yield* legacyFoldersWithState(located.top).pipe(
                  Effect.orElseSucceed((): ReadonlyArray<string> => []),
                )
          const state: ProjectState | undefined = kept
            ? {
                status,
                ...(reconcile === undefined ? {} : { reconcile }),
                ...(requirements === undefined ? {} : { requirements }),
              }
            : undefined
          const content = piContext(
            role,
            root,
            state,
            activePiFamily(
              model,
              configured.uniformCodex === true ? configured.codex?.rootFamily : undefined,
            ),
            legacy,
            modelRuntime(),
          )
          // The provider is checked only after a collection that ended well: a failed one already
          // carries a notice, and the checks would start commands after its deadline.
          const ended = {
            ...configured,
            ...(user?.pi.enable === true ? { aliases: true as const } : {}),
            ...(role === "root" ? { config } : {}),
          }
          return content === undefined
            ? ({ ...ended } satisfies Collected)
            : ({
                ...ended,
                delivery: { customType: CONTEXT_MESSAGE, content, display: false },
              } satisfies Collected)
        }).pipe(
          // Every command of the collection shares one deadline, as the Claude hook has one timeout.
          Effect.timeoutOrElse({
            duration: deadlineMs,
            orElse: () => Effect.fail(new DeadlineExceeded({ ms: deadlineMs })),
          }),
          // A failure adds one line and never reaches Pi; the settings stay as far as they are
          // known, and are the defaults' when the config could not be read (see closedSettings).
          Effect.catch((error) => failed(error.message)),
          Effect.catchCause((cause) => failed(Cause.pretty(cause))),
        )
        // Only a verified opt-in read from the user's file can enable auto-review.
        const decided = { ...collected, autoReview: autoReviewChoice(user) }
        return homeNotice === undefined ? decided : { ...decided, homeNotice }
      })
    }

    // Safe to call twice, and with nothing held. The promise settles once every collection ever
    // started has ended, the ones of an older start or compaction included, and every child they
    // started has exited or its stop grace (STOP_GRACE_MS, the graceMs option) has passed.
    const release = (): Promise<void> => {
      personDriven = false
      suspendAliases()
      disableAgentWait()
      native.setEnabled(false)
      const taken = held
      held = undefined
      taken?.current?.abort()
      taken?.probe?.abort()
      return Promise.all([
        native.shutdown(),
        Effect.runPromise(
          Effect.forEach([...running], (ended) => Effect.promise(() => ended), {
            concurrency: "unbounded",
            discard: true,
          }),
        ),
      ]).then(() => undefined)
    }

    // The notice for a provider that is not ready or lacks a route's model, or undefined when the
    // provider is fine or could not be asked. The checks are Pi's own CLI probes (`pi auth check`,
    // `pi --list-models`), run through `pi.exec` since the extension runs under Node and has no
    // Bun Shell. A probe that did not start, was stopped or timed out says nothing about the
    // provider, so it adds no notice; the probes have one deadline of their own, of the collection's
    // length, which bounds both together. They run with the provider's variables already applied,
    // since Pi's exec starts them with the process environment.
    const checkProvider = (signal: AbortSignal, config: Config) => {
      let unanswered = false
      const run: CommandRunner = (command, args) =>
        exec(signal, command, args).pipe(
          Effect.map((result) => {
            // Pi's exec reports a program that did not start (a missing `pi`) as exit 1 with the
            // spawn error on standard error, which `pi auth check` would read as "not logged in".
            // Under `cmd.exe` on Windows a missing `pi` is its exit code 9009 instead.
            const unstarted =
              (result.code === 1 &&
                result.stdout === "" &&
                SPAWN_FAILURE.test(result.stderr.trim())) ||
              (windows && result.code === CMD_NOT_FOUND)
            unanswered ||= result.killed || unstarted
            return {
              exitCode: unstarted ? 127 : result.code,
              stdout: result.stdout,
              stderr: result.stderr,
            }
          }),
          Effect.catch(() => {
            unanswered = true
            return Effect.succeed({ exitCode: 127, stdout: "", stderr: "" })
          }),
        )
      if (enabledPiProviders(config).length > 1 && config.pi.providers !== undefined)
        return mixedProviderCheck(run, config).pipe(
          Effect.map((lines): Delivery | undefined =>
            unanswered || lines.length === 0 ? undefined : notice(lines.join(" ")),
          ),
          Effect.timeoutOrElse({ duration: deadlineMs, orElse: () => Effect.succeed(undefined) }),
        )
      return requireProviderReady(run, config).pipe(
        Effect.andThen(validateModelCatalog(run, config)),
        Effect.as<Delivery | undefined>(undefined),
        // Only the provider's own blockers are reported; a listing that failed or was not
        // recognised is not a statement about the provider.
        Effect.catch((error) =>
          Effect.succeed(
            !unanswered &&
              (error._tag === "ProviderNotReady" ||
                error._tag === "ProviderInvalid" ||
                error._tag === "ModelsNotInCatalog")
              ? notice(error._tag === "ModelsNotInCatalog" ? error.brief : error.message)
              : undefined,
          ),
        ),
        Effect.timeoutOrElse({ duration: deadlineMs, orElse: () => Effect.succeed(undefined) }),
      )
    }

    // Runs the provider checks beside the session: startup never waits for them, and the notice
    // reaches the first run that starts after they end.
    const startProviderCheck = (taken: Held, config: Config) => {
      taken.probe?.abort()
      const own = new AbortController()
      taken.probe = own
      const ended = Effect.runPromise(checkProvider(own.signal, config)).then((delivery) => {
        if (!own.signal.aborted) taken.readiness = delivery
      })
      running.add(ended)
      void ended.then(() => running.delete(ended))
    }

    // The root's tools: its active selection plus its own tools, minus its excluded ones. On
    // Windows its own tools include `powershell`, beside the default `bash` that needs Git Bash.
    // Under T3 Code the tools of T3 the root keeps off (see isDeactivatedT3Tool) go too, as exact
    // names. A failure is a notice, not an error that reaches Pi.
    const applyRootTools = (
      tools: NonNullable<Collected["tools"]>,
      t3: boolean,
    ): Delivery | undefined =>
      Effect.runSync(
        Effect.try({
          try: () => {
            const registered = pi.getAllTools().map(({ name }) => name)
            const added = windows ? { ...tools, tools: [...tools.tools, POWERSHELL_ENTRY] } : tools
            const selection = t3
              ? {
                  ...added,
                  excludeTools: [...added.excludeTools, ...deactivatedT3Tools(registered)],
                }
              : added
            pi.setActiveTools([...rootActiveTools(selection, pi.getActiveTools(), registered)])
          },
          catch: (cause) => notice(`the root's tools were not applied: ${String(cause)}`),
        }).pipe(
          Effect.as<Delivery | undefined>(undefined),
          Effect.catch((failure) => Effect.succeed(failure)),
        ),
      )

    // T3 Code's bridge adds tools back in its own handlers (it never removes one), so the root's
    // set can drift from what the start applied. Only a drift is corrected, and only by taking the
    // deactivated T3 tools out of what is active now: a call that changes nothing keeps the
    // provider's tool list byte-stable for the prompt cache, and the tools T3 added for itself
    // (`tool_search`) and the user's own changes stay. The `tool_call` gate refuses what remains.
    const holdT3ToolsOff = (): void => {
      if (held?.t3Root !== true) return
      Effect.runSync(
        Effect.try(() => {
          const active = pi.getActiveTools()
          const drifted = deactivatedT3Tools(active)
          if (drifted.length > 0)
            pi.setActiveTools(active.filter((name) => !drifted.includes(name)))
        }).pipe(Effect.ignore),
      )
    }

    // The thread's access mode is below Full access: every tool call of the extension asks T3 Code
    // for approval. T3 drops a notification outside an active turn, so the warning goes out as the
    // setup notice, which the next run delivers once, and as the status T3 shows near the composer.
    // A status that cannot be set (a stale context) is not an error: the notice stands.
    const warnBelowFullAccess = (ctx: ExtensionContext): Delivery => {
      Effect.runSync(
        Effect.try(() => ctx.ui.setStatus(T3_STATUS_KEY, T3_ACCESS_STATUS)).pipe(Effect.ignore),
      )
      return notice(T3_ACCESS_NOTICE)
    }

    // A specialist the Codex config gives `apply_patch` (the ones that edit files; the module registers
    // the tool inactive) has it added to its active tools, beside what the package's agent file
    // gave it. The root never does, since it writes no files. A failure, or a tool that stays
    // inactive because nothing registered it, is told to the specialist on its first run, which
    // goes on with `write` and `edit`.
    const activateApplyPatch = (codex: CodexSettings): Delivery | undefined => {
      const kind = kindOfAgent(childAgent(pi.getSessionName()))
      if (kind === undefined || !codex.applyPatchKinds.includes(kind)) return undefined
      const reason = Effect.runSync(
        Effect.try(() => {
          pi.setActiveTools([...new Set([...pi.getActiveTools(), APPLY_PATCH_TOOL])])
          return pi.getActiveTools().includes(APPLY_PATCH_TOOL)
            ? undefined
            : "the tool is not registered"
        }).pipe(
          Effect.catch((error) =>
            Effect.succeed(error.cause instanceof Error ? error.cause.message : "it failed"),
          ),
        ),
      )
      return reason === undefined
        ? undefined
        : notice(
            `apply_patch could not be activated (${reason}); change files with write and edit instead`,
          )
    }

    // The MCP servers of the screen capability go into the session of a screen specialist only (see
    // `registerScreenServers`): Pi starts the servers of every session, so the root and the other
    // specialists would start one they never call. Servers registered while a session starts
    // connect right away. A server that cannot be registered is told to the specialist on its
    // first run, which then has none of that server's tools.
    // The no-server notice is told once for the process: a child is one session, and a later start
    // (a resume or a reload) has the notice in its history already.
    let noServerTold = false
    // Under T3 the browser-use server is left out (`withoutBrowserUseInT3`), and that is no missing
    // server: the specialist has T3's preview tools, so the no-server notice follows the config's
    // servers, not those kept.
    const registerScreen = (
      servers: ReadonlyArray<McpServer>,
      session: Held,
    ): Delivery | undefined => {
      const agent = childAgent(pi.getSessionName())
      // No server for a screen specialist: `pi.features.mcp` or the capability is off, so tell it.
      if (isScreenAgent(agent) && screenServersFor(agent, servers).length === 0) {
        if (noServerTold) return undefined
        noServerTold = true
        return notice(
          "no MCP server of the screen capability is registered (pi.features.mcp or pi.features.browserUse is false); work without browser tools and report that they are missing",
        )
      }
      const { failures, registered } = registerScreenServers(
        (name, server) => pi.registerMcpServer(name, server),
        agent,
        withoutBrowserUseInT3(servers, session.t3),
        homeDirectory(env),
        browserLauncher,
      )
      session.desktopAllowed = isChild() && registered.includes(CUA_DRIVER_NAME)
      return failures.length === 0
        ? undefined
        : notice(
            `an MCP server of the screen capability was not registered (${failures.join("; ")}); work without its tools and report that they are missing`,
          )
    }

    // A server that drives a Chromium it does not start is registered as `holyagent browser-server`:
    // the package's bundled runtime on Bun (else Node), which starts the Chromium, runs the server against it
    // and removes both when the server ends. Found and started like the bash tool's shell.
    const browserLauncher = (): {
      readonly command: string
      readonly args: ReadonlyArray<string>
    } => {
      const launch = bundleLaunch("holyagent.js", [BROWSER_SERVER_COMMAND])
      if (!launch.ok) throw new Error(launch.reason)
      return { command: launch.program, args: launch.args }
    }

    // A newer collection stops the older one, and the result of a stopped one is dropped: nobody
    // reads it, and a session that ended has nothing to be told. The root's tools and provider
    // checks belong to a session's start, so they run once, from the first collection that ends:
    // a compaction that ends after the start's collection must not undo a change the user made to
    // the tools since, and one that stopped the start's collection must not skip them. The provider's
    // variables are applied before the checks start, since the checks inherit the environment.
    const gather = (taken: Held, ctx: ExtensionContext, reason: Reason): Promise<void> => {
      personDriven = Effect.runSync(
        Effect.try(() => drivenByPerson(ctx, env)).pipe(Effect.orElseSucceed(() => false)),
      )
      suspendAliases()
      disableAgentWait()
      native.setEnabled(false)
      taken.current?.abort()
      const own = new AbortController()
      taken.current = own
      const collected = Effect.runPromise(collect(ctx.cwd, own.signal, reason, ctx.model), {
        signal: own.signal,
      }).catch(() => undefined)
      const ended = collected.then(() => undefined)
      running.add(ended)
      void ended.then(() => running.delete(ended))
      taken.pending = collected.then((result) => {
        if (own.signal.aborted) return undefined
        aliasesAllowed = result?.aliases === true
        if (aliasesAllowed && suppressedAliases.length > 0) {
          pi.setActiveTools([...new Set([...pi.getActiveTools(), ...suppressedAliases])])
          suppressedAliases = []
        }
        if (aliasesAllowed)
          ownedAliases = [
            ...new Set([...ownedAliases, ...registerToolAliases(pi, () => aliasesAllowed)]),
          ]
        if (coreServices === undefined && isRoot() && result?.aliases === true) agentWait.enable()
        else {
          disableAgentWait()
          // The root that is owed the wait is the one `registerAgentWait` would give it: the flag,
          // or a session a person drives with no flag.
          if (result?.enabled !== false && nativeRootGranted(pi, isRoot, isPersonDriven))
            taken.setupNotice = joinNotices(
              taken.setupNotice,
              notice("wait_for_agents unavailable: enabled Pi configuration could not be verified"),
            )
        }
        native.setEnabled(coreServices === undefined && result?.nativeEnabled === true)
        taken.gatesOff = result?.gatesOff === true
        if (!(result?.screenServers ?? []).some(({ name }) => name === CUA_DRIVER_NAME))
          taken.desktopAllowed = false
        if (result?.enabled === false) taken.profileRouting = false
        else if (result?.profileRouting !== undefined)
          taken.profileRouting =
            result.profileRouting || (env["HOLYAGENT_ROUTING_PROFILE"]?.trim() ?? "") !== ""
        if (result?.rootPrompt === true) taken.rootPrompt = true
        else if (result?.enabled === false) taken.rootPrompt = false
        // Only the user's own `pi.enable: false` clears the set; otherwise it grows, so a later
        // collection whose reads failed (and fell back to the defaults) cannot drop a pattern an
        // earlier one took from the user's config.
        if (result?.tools !== undefined)
          taken.excluded = [...new Set([...taken.excluded, ...result.tools.excludeTools])]
        else if (result?.enabled === false) taken.excluded = []
        if (result?.providerEnvironment !== undefined)
          applyEnvironment(env, result.providerEnvironment, true)
        if (result !== undefined) taken.codex = result.codex
        if (result !== undefined) taken.uniformCodex = result.uniformCodex === true
        if (result !== undefined) taken.webMode = result.webMode
        if (result?.autoReview !== undefined) taken.autoReview.fix(result.autoReview)
        if (result !== undefined) taken.justBash = result.justBash === true
        if (result?.justBash === true) bash.enable(ctx.cwd)
        if (!taken.started && result?.enabled !== false) {
          taken.started = true
          if (result?.webMode === "provider" && searchSpecialist(childAgent(pi.getSessionName()))) {
            const inventory = Effect.runSync(
              Effect.try(() =>
                nativeSearchInventory(
                  pi.getAllTools().map(({ name }) => name),
                  pi.getActiveTools(),
                ),
              ).pipe(
                Effect.orElseSucceed(() => ({
                  state: "unknown" as const,
                  reason: "native tool inventory failed",
                })),
              ),
            )
            if (inventory.state !== "exposed")
              taken.specialistNotice = joinOptional(
                taken.specialistNotice,
                notice(
                  `${inventory.reason}; search availability is unknown or disabled. Configure pi-web-kit explicitly if you intend to use it.`,
                ),
              )
          }
          if (
            result?.codex !== undefined &&
            (ctx.model?.provider === "openai-codex" ||
              (ctx.model === undefined && result.uniformCodex === true))
          )
            taken.specialistNotice = joinOptional(
              taken.specialistNotice,
              activateApplyPatch(result.codex),
            )
          if (result?.screenServers !== undefined)
            taken.specialistNotice = joinOptional(
              taken.specialistNotice,
              registerScreen(result.screenServers, taken),
            )
          if (result?.providerServers !== undefined && isChild()) {
            const { failures } = registerProviderServers(
              (name, server) => pi.registerMcpServer(name, server),
              childAgent(pi.getSessionName()),
              result.providerServers,
              env,
            )
            if (failures.length > 0)
              taken.specialistNotice = joinOptional(
                taken.specialistNotice,
                notice(
                  `a provider MCP server was not registered (${failures.join("; ")}); work without its tools and report that they are missing`,
                ),
              )
          }
          if (isRoot()) {
            // A Bun that exists and cannot be started is something to fix; no Bun at all is a
            // choice the Node start already covers, and with no Node either nothing can run.
            const launch = bundleLaunch("holyagent-cli.js")
            const why = launch.ok
              ? launch.fallback?.refused === true
                ? `${launch.fallback.reason}; HolyAgent runs on Node meanwhile`
                : undefined
              : launch.reason
            if (why !== undefined) taken.setupNotice = joinOptional(taken.setupNotice, notice(why))
          }
          if (result?.config !== undefined) startProviderCheck(taken, result.config)
          if (result?.tools !== undefined) {
            const notApplied = applyRootTools(result.tools, taken.t3)
            taken.t3Gate = taken.t3
            taken.t3Root = taken.t3 && notApplied === undefined
            taken.setupNotice = joinOptional(taken.setupNotice, notApplied)
            if (taken.t3 && belowFullAccess(env))
              taken.setupNotice = joinNotices(taken.setupNotice, warnBelowFullAccess(ctx))
          }
        }
        if (result?.homeNotice !== undefined)
          taken.setupNotice = joinNotices(taken.setupNotice, result.homeNotice)
        return result
      })
      return taken.pending.then(() => undefined)
    }

    pi.registerFlag(ROLE_FLAG, {
      description: `What this session is for: ${PI_ROLES.join(", ")} (default ${DEFAULT_PI_ROLE})`,
      type: "string",
      default: DEFAULT_PI_ROLE,
    })

    pi.on("session_start", (event, ctx) => {
      void release()
      held = {
        current: undefined,
        pending: undefined,
        gatesOff: false,
        rootPrompt: false,
        excluded: Effect.runSync(startingExclusions),
        started: false,
        t3: hostedByT3(ctx, env, isChild()),
        desktopAllowed: false,
        t3Gate: false,
        t3Root: false,
        codex: undefined,
        uniformCodex: false,
        webMode: undefined,
        profileRouting: (env["HOLYAGENT_ROUTING_PROFILE"]?.trim() ?? "") !== "",
        autoReview: createAutoReviewSettings(),
        justBash: false,
        probe: undefined,
        readiness: undefined,
        setupNotice: undefined,
        specialistNotice: undefined,
      }
      return gather(held, ctx, event.reason)
    })

    pi.on("session_compact", (_event, ctx) =>
      held === undefined ? undefined : gather(held, ctx, "compact"),
    )

    // The package's skills are native Pi skills, one folder for each model family. Pi lists the
    // folder this returns, so a session sees one variant of each skill: the family of the model it
    // starts or reloads on. A model picked later changes the prompts at once (see the next handler)
    // and the listed variant at the next reload; the prompts name the family's own paths.
    pi.on("resources_discover", (_event, ctx) => ({
      skillPaths: [
        platformPath.join(
          packageRoot,
          ...familySkills(activePiFamily(ctx.model, undefined) ?? DEFAULT_PI_FAMILY).split("/"),
        ),
      ],
    }))

    // The message is delivered once: the run that reads it takes it, and the next start or
    // compaction brings a new one. The root's system prompt is the HolyAgent root prompt, in front
    // of Pi's own, on every run; the prompt of other sessions is never touched. It goes in front
    // rather than in place of Pi's, because Pi's prompt carries what the Claude root keeps through
    // its memory files: the project's AGENTS.md, the skills list, the date and the working folder.
    // Before each run of the root the host variables are written, since the `holyagent` calls of
    // the run read them and the active tools can change; the settings the config decides are
    // written once, when the config is known, and a variable the user set stays. The provider's
    // variables go to every session, root or child, since both use the provider, but are written when
    // the collection ends (see gather), ahead of the provider checks. A child fills the package
    // folder into its prompt instead and leaves the rest of the environment to the root.
    pi.on(
      "before_agent_start",
      (
        event,
        ctx,
      ):
        | Promise<BeforeAgentStartEventResult | undefined>
        | BeforeAgentStartEventResult
        | undefined => {
        const child = isChild()
        if (!child) applyEnvironment(env, hostEnvironment(pi.getActiveTools()), false)
        const taken = held
        const pending = taken?.pending
        if (taken !== undefined) taken.pending = undefined
        const result = (
          collected: Collected | undefined,
        ): BeforeAgentStartEventResult | undefined => {
          if (!child && collected?.environment !== undefined)
            applyEnvironment(env, { ...collected.environment, [CACHE_RETENTION_ENV]: "long" }, true)
          // Select from the live model, including a model the user picked after session start.
          // Without a live model, only the root can fall back to its configured model.
          const family = activePiFamily(
            ctx.model,
            taken?.uniformCodex === true ? (child ? "gpt-6" : taken.codex?.rootFamily) : undefined,
          )
          const own = child
            ? family === undefined
              ? event.systemPrompt
              : familyAgentPrompt(
                  event.systemPrompt,
                  childAgent(pi.getSessionName()) ?? "",
                  family,
                  packageRoot,
                )
            : undefined
          const filled = own === undefined ? undefined : fill(own)
          const rootText =
            !child && taken?.rootPrompt === true
              ? [
                  fill(family === undefined ? PI_ROOT_PROMPT : PI_ROOT_PROMPTS[family]),
                  ...(taken.t3 ? [PI_T3_RULES] : []),
                ].join("\n\n")
              : undefined
          const rooted = rootText === undefined ? undefined : `${rootText}\n\n${event.systemPrompt}`
          const given = rooted ?? filled
          // HolyAgent's text names the snake_case tools; a session where an alias is missing or
          // suspended is told the original. The root's own fragment is scanned, so a backticked
          // name in the user's AGENTS.md cannot trigger the note; a specialist's prompt is Pi's
          // around the agent text and cannot be split.
          const named = rootText ?? (given === event.systemPrompt ? undefined : given)
          const note =
            named === undefined
              ? undefined
              : aliasFallbackNote(
                  Effect.runSync(
                    Effect.try(() =>
                      pi
                        .getAllTools()
                        .map(({ name }) => name)
                        .filter((name) => aliasesAllowed || !ownedAliases.includes(name)),
                    ).pipe(Effect.orElseSucceed((): ReadonlyArray<string> => [])),
                  ),
                  named,
                )
          const prompt = note === undefined || given === undefined ? given : `${given}\n\n${note}`
          const override =
            prompt === undefined || prompt === event.systemPrompt ? {} : { systemPrompt: prompt }
          const message = collected?.delivery
          return message === undefined && Object.keys(override).length === 0
            ? undefined
            : { ...(message === undefined ? {} : { message }), ...override }
        }
        return pending === undefined ? result(undefined) : pending.then(result)
      },
    )

    // The root's notices are their own messages, one per handler since a handler returns one, so
    // they never replace the context or each other. The setup notice is ready after the start's
    // collection; the provider notice comes from the checks that run beside the session, so it
    // reaches the first run that starts after they end. Each is delivered once.
    const noticeOnce =
      (slot: "readiness" | "setupNotice") => (): BeforeAgentStartEventResult | undefined => {
        const message = isChild() ? undefined : held?.[slot]
        if (held !== undefined) held[slot] = undefined
        return message === undefined ? undefined : { message }
      }
    // Root and specialists share the process's retention variable, so a user's short cache for the
    // specialists alone is applied to the child's own requests.
    pi.on("before_provider_request", (event) =>
      isChild() && env[SUBAGENT_CACHE_RETENTION_ENV] === "short"
        ? shortenCacheTtl(event.payload)
        : undefined,
    )
    pi.on("before_agent_start", noticeOnce("setupNotice"))
    pi.on("before_agent_start", noticeOnce("readiness"))
    // Pi loads the extension once per process and an install replaces the package in place, so the
    // code of a running session can be older than the `package.json` on disk. The first run after
    // an update says so, once for each newer version, and nothing is said while the versions match.
    // A specialist's short run is never told. One small file read per run; no network, no git.
    let announcedVersion: string | undefined
    pi.on(
      "before_agent_start",
      (): Promise<BeforeAgentStartEventResult | undefined> | undefined => {
        if (isChild()) return undefined
        return Effect.runPromise(
          installedPackageVersion(packageRoot).pipe(
            Effect.map((installed): BeforeAgentStartEventResult | undefined => {
              if (
                installed === undefined ||
                installed === announcedVersion ||
                compareVersions(installed, BUNDLED_VERSION) <= 0
              )
                return undefined
              announcedVersion = installed
              return { message: notice(versionChangeNotice(BUNDLED_VERSION, installed)) }
            }),
          ),
        )
      },
    )
    // Only a specialist ever has this notice (the root's `apply_patch` is never activated, and no
    // server of the screen capability is registered for it).
    pi.on("before_agent_start", (): BeforeAgentStartEventResult | undefined => {
      const message = held?.specialistNotice
      if (held !== undefined) held.specialistNotice = undefined
      return message === undefined ? undefined : { message }
    })

    // After the start's collection has applied the root's tools (the handler above awaits it).
    pi.on("before_agent_start", () => {
      holdT3ToolsOff()
      return undefined
    })
    pi.on("session_tree", () => {
      holdT3ToolsOff()
    })

    // The bridge can re-add a tool after our startup handlers. Also filter Pi's final,
    // provider-neutral tool declarations after the host restores the transcript's tool state.
    pi.on("context_with_system", (event) => {
      if (held?.t3Gate !== true) return undefined
      const messages = hideDeactivatedT3Declarations(event.messages)
      return messages === undefined ? undefined : { messages }
    })
    // A search happens within the agent loop, without another before_agent_start. Restore the
    // active set now, and don't say the disabled matches are callable. Leave replacement search
    // extensions and their results alone; the declaration and execution gates still apply.
    pi.on("tool_result", (event) => {
      if (held?.t3Gate !== true || event.toolName !== "tool_search") return undefined
      holdT3ToolsOff()
      if (event.isError) return undefined
      const registered = pi.getAllTools()
      if (
        !registered.some(
          ({ name, sourceInfo }) =>
            name === "tool_search" && sourceInfo?.path === "builtin:tool-search",
        )
      )
        return undefined
      return hideDeactivatedT3SearchResults(event.details, registered)
    })

    // Only a specialist the package launched is held to a complete report.
    pi.on("message_end", (event) => {
      if (!isChild()) return undefined
      const message = failedFinalMessage(event.message)
      return message === undefined ? undefined : { message }
    })

    // Pi draws a call while the model still streams it, before the gate below sees the script, and
    // the package's own drawing of a workflow call evaluates the script's meta fragment on the host.
    // The drawing is replaced for every session, since the render path runs ahead of any gate.
    pi.registerToolRenderer(workflowRenderers)

    // The gates stand down only for the user's own `pi.enable: false`; a project's cannot lift them,
    // nor take an exclusion away. The root's excluded tools are refused first, whatever else the call is.
    pi.on("tool_call", (event, ctx) => {
      const gate = () =>
        refuseExcludedTool(event, held?.excluded ?? []) ??
        refuseUnassignedDesktop(event, held?.desktopAllowed === true && isChild()) ??
        (isChild()
          ? (refuseUnassignedWebTool(event, childAgent(pi.getSessionName())) ??
            refusePrematureWebFallback(
              event,
              held?.webMode,
              pi.getAllTools().map(({ name }) => name),
              pi.getActiveTools(),
            ))
          : undefined) ??
        (held?.t3Gate === true ? refuseDeactivatedT3Tool(event) : undefined) ??
        refuseT3PreviewOutsideT3(event, childAgent(pi.getSessionName()), held?.t3 === true) ??
        Effect.runPromise(
          Effect.gen(function* () {
            const agent = event.toolName === "Agent" || event.toolName === "agent"
            const workflow =
              event.toolName === "SubagentWorkflow" || event.toolName === "subagent_workflow"
            const type = agent ? event.input["subagent_type"] : undefined
            const managed = agent && isManagedProfileAgent(type)
            const resume = agent && isResume(event.input)
            const current =
              managed || workflow || resume ? yield* currentProfileRouting(ctx.cwd, env) : false
            if (current === undefined && held?.profileRouting !== true)
              return {
                block: true,
                reason:
                  "Current routing configuration is unavailable. Restore it and redispatch the Assignment.",
              } satisfies ToolCallEventResult
            const active = current ?? held?.profileRouting ?? false
            const registry =
              active && agent
                ? yield* Effect.try(() => ctx.modelRegistry).pipe(
                    Effect.orElseSucceed(() => undefined),
                  )
                : undefined
            const refusal = refuseProfileLaunch(event, active, registry)
            if (refusal !== undefined) return refusal
            if (active && managed) {
              const reason = yield* checkProfileLaunch(
                event.input,
                ctx.cwd,
                env,
                authenticatedPiModels(() => registry),
              )
              if (reason !== undefined) return { block: true, reason } satisfies ToolCallEventResult
            }
            return refuseNonSpecialist(event) ?? (yield* refuseNonSpecialistWorkflow(event))
          }),
        )
      const agent = event.toolName === "Agent" || event.toolName === "agent"
      const managed = agent && isManagedProfileAgent(event.input["subagent_type"])
      const resume = agent && isResume(event.input)
      const workflow =
        event.toolName === "SubagentWorkflow" || event.toolName === "subagent_workflow"
      if (!managed && !resume && !workflow) return held?.gatesOff === true ? undefined : gate()
      return Effect.runPromise(
        currentUserDisabled(env).pipe(
          Effect.flatMap((disabled): Effect.Effect<ToolCallEventResult | undefined> =>
            disabled === true
              ? Effect.succeed(undefined)
              : disabled === false
                ? Effect.promise(() => Promise.resolve(gate()))
                : Effect.succeed({
                    block: true,
                    reason:
                      "Current user configuration is unavailable. Restore it and redispatch the Assignment.",
                  } satisfies ToolCallEventResult),
          ),
        ),
      )
    })

    // A provider that answers 401, 402 or 429 (Pi fires this for every 4xx and 5xx response) cools
    // down in the clone's local state, so the next dispatch picks the next provider of the
    // Assignment's fallback chain and shows why. The provider is the active model's, the session's
    // own: a child's response is its child's provider.
    // The same response names when the provider's quota window resets, which orders providers that
    // serve a role equally.
    const quotaSeen = new Map<string, number>()
    pi.on("after_provider_response", (event, ctx) =>
      Effect.runPromise(
        recordProviderFailure(ctx.cwd, env, ctx.model?.provider, event).pipe(
          Effect.andThen(recordProviderQuota(ctx.cwd, env, ctx.model?.provider, event, quotaSeen)),
          Effect.asVoid,
        ),
      ),
    )

    // Pi finishes the shutdown when the handler's promise settles, and the folder may be removed
    // then: it settles only after every child has exited or its stop grace (STOP_GRACE_MS, 2 s,
    // the graceMs option) has passed.
    pi.on("session_shutdown", () => release())

    // The Stop reminder: a session that left Assignments Running is reminded once nothing runs,
    // unless the user switched HolyAgent off.
    registerReminder(pi, { env, isChild, off: () => held?.gatesOff === true })

    // A hillclimb that wrote a skill file is listed by Pi only after a reload, which this starts once the turn ends.
    registerSkillReload(pi, { isChild, off: () => held?.gatesOff === true })

    // The launcher records a dispatched Assignment's specialist, as the Claude hook does.
    registerLaunchRecord(pi, {
      env,
      // A package child that is not a specialist is not the root either, as `isRoot` reads it.
      isChild: () => isChild() || packageChildName(pi.getSessionName()),
      off: () => held?.gatesOff === true,
      fill,
    })

    // The time that passed and the context used, which Pi does not tell the model.
    registerSessionClock(pi, { off: () => held?.gatesOff === true, notice })

    // Last, so the handlers above keep their places in each event's order, and the module's own
    // handlers see the state they leave. The Codex provider's module is inert while the config
    // selects another provider.
    registerCodex(pi, {
      settings: () => held?.codex,
      notify: (text) => {
        if (held !== undefined) held.setupNotice = joinNotices(held.setupNotice, notice(text))
      },
    })
    // After every other gate, so a call they refuse is never sent to review. When the user opts in,
    // the gate applies whenever the active model is served by Codex.
    registerAutoReview(pi, {
      settings: () => held?.autoReview.settings(),
    })
  }

/**
 * The HolyAgent extension for Pi. Pi calls this factory when it loads the package and passes the
 * extension API. It registers the `--holyagent-role` flag and its handlers and starts no process,
 * socket, watcher or timer; see {@link createExtension}.
 */
export default createExtension()
