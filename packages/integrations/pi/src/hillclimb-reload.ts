import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

/**
 * The command the extension registers to reload Pi's skills, prompts and context files. It is the
 * same flow as `/reload`, which a tool cannot start itself, so the handoff sends it as a message.
 */
export const RELOAD_SKILLS_COMMAND = "holyagent-reload-skills"

/** What {@link registerSkillReload} needs from the extension. */
export interface SkillReloadOptions {
  /** True for a session that is a specialist the package launched, which keeps its own skill list. */
  readonly isChild: () => boolean
  /** True while HolyAgent is switched off for the session, which gets no reload. */
  readonly off: () => boolean
}

/** A hillclimb command that can write or remove a generated skill, typed in the shell. */
const SHELL_WRITE = /\bholyagent-cli\s+hillclimb\s+(?:save|approve|remove|start)\b/

/** A native hillclimb tool that can write or remove a generated skill. */
const NATIVE_WRITE = /^holyagent_hillclimb_(?:save|approve|remove|start)$/

/**
 * The `skillChanged` line of a hillclimb command's output, which the command prints only when it
 * wrote or removed a skill.
 */
const SKILL_CHANGED = /^skillChanged: true$/m

const textOf = (content: unknown): string =>
  (Array.isArray(content) ? content : [])
    .flatMap((part) =>
      typeof part === "object" && part !== null && "text" in part && typeof part.text === "string"
        ? [part.text]
        : [],
    )
    .join("\n")

/**
 * What {@link skillsChanged} reads of a Pi `tool_result` event. Every field but the tool's name may
 * be missing from an event another extension emits, and a handler must not throw into Pi.
 */
export interface ToolResultLike {
  readonly toolName: string
  readonly input?: Readonly<Record<string, unknown>> | undefined
  readonly content?: unknown
  readonly details?: unknown
  readonly isError?: boolean | undefined
}

/**
 * Whether a tool result is a hillclimb command that wrote or removed a skill file: a shell call of
 * `holyagent-cli hillclimb save|approve|remove|start` whose output says `skillChanged: true`, or
 * the same native tool whose result carries it. A failed call, any other tool and a hillclimb
 * command that left the skills as they were change nothing.
 */
export const skillsChanged = (event: ToolResultLike): boolean => {
  if (event.isError) return false
  if (NATIVE_WRITE.test(event.toolName)) {
    const details = event.details
    return (
      typeof details === "object" &&
      details !== null &&
      "data" in details &&
      typeof details.data === "object" &&
      details.data !== null &&
      "skillChanged" in details.data &&
      details.data.skillChanged === true
    )
  }
  const command = event.input?.["command"]
  return (
    typeof command === "string" &&
    SHELL_WRITE.test(command) &&
    SKILL_CHANGED.test(textOf(event.content))
  )
}

/**
 * Registers the Pi reload handoff for generated hillclimb skills. Pi lists skills when it starts or
 * reloads, and a tool cannot reload, so a `hillclimb` command that wrote or removed a skill records
 * the request and the reload command runs from `agent_settled`, once the turn that made the skill
 * ends (the pattern Pi documents for a tool that needs a reload). The running turn reads the new
 * file by the path the command printed; the reload makes the skill appear in the list for the next
 * turns. A session start clears a request left over from before.
 */
export const registerSkillReload = (pi: ExtensionAPI, options: SkillReloadOptions): void => {
  let requested = false
  pi.registerCommand(RELOAD_SKILLS_COMMAND, {
    description: "Reload Pi's skills, prompts and context files after HolyAgent generated a skill",
    handler: async (_args, ctx) => {
      await ctx.reload()
    },
  })
  pi.on("session_start", () => {
    requested = false
  })
  pi.on("tool_result", (event) => {
    if (!options.isChild() && !options.off() && skillsChanged(event)) requested = true
    return undefined
  })
  pi.on("agent_settled", (event) => {
    // An aborted run keeps the request for the next settle: the file is on disk either way.
    if (!requested || event.aborted) return
    requested = false
    pi.sendUserMessage(`/${RELOAD_SKILLS_COMMAND}`, { expandPromptTemplates: true })
  })
}
