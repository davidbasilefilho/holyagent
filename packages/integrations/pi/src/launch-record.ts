import { resolve } from "node:path"

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { Effect } from "effect"

import { recordedLaunch, safeAgentId } from "../../../runtime/src/cli/agent-launch.ts"
import { canonicalPiToolName } from "../../../runtime/src/domain/host.ts"
import { isResume } from "./specialists.ts"

/**
 * The longest the recording may take, in milliseconds: as long as the Claude host gives its hook. A
 * launch that is not recorded by then is handed back to the root like any other failure.
 */
export const LAUNCH_RECORD_MS = 10_000

/** What {@link registerLaunchRecord} needs from the extension. */
export interface LaunchRecordOptions {
  /** The environment the state is found with. */
  readonly env: Readonly<Record<string, string | undefined>>
  /** True for a session that is a specialist the package launched, which records nothing. */
  readonly isChild: () => boolean
  /** True while HolyAgent is switched off for the session, which records nothing. */
  readonly off: () => boolean
  /**
   * Names the installed CLI in the hand-back text, as the package fills it into the root's own
   * text.
   */
  readonly fill: (text: string) => string
  /** The longest to wait for the recording in milliseconds; {@link LAUNCH_RECORD_MS} by default. */
  readonly waitMs?: number
}

/** The agent id the subagent package's launch tool reports: `details.agentId` of a result. */
const reportedAgent = (details: unknown): string | undefined =>
  typeof details === "object" && details !== null && "agentId" in details
    ? safeAgentId(details.agentId)
    : undefined

/**
 * Registers the launch record, the Pi counterpart of the Claude `agent-launch` hook. When the
 * launch tool (`agent`) returns for a prompt that came from `assignment dispatch`, it records the
 * launched agent as `pi:<agent-id>` through the same code as the Claude hook, and adds one line to
 * the result that says so; when the launch cannot be recorded the line says why and what the root
 * does about it. A launch that is not a dispatched Assignment's, a failed launch, a `resume`
 * (recorded by hand, as a Claude `SendMessage` is), a specialist's session and a session with
 * HolyAgent switched off leave the result alone. The handler never throws into Pi: anything it
 * cannot handle leaves no line, and the root records by hand when no line says the launcher did.
 */
export const registerLaunchRecord = (pi: ExtensionAPI, options: LaunchRecordOptions): void => {
  pi.on("tool_result", (event, ctx) => {
    if (canonicalPiToolName(event.toolName) !== "Agent" || event.isError) return undefined
    if (options.isChild() || options.off()) return undefined
    const input = event.input
    if (isResume(input)) return undefined
    const agent = reportedAgent(event.details)
    const type = input["subagent_type"]
    return Effect.runPromise(
      recordedLaunch({
        prompt: input["prompt"],
        // The package matches types without regard to case or surrounding space, so a launch it
        // runs is recorded under the type the Assignment names.
        type: typeof type === "string" ? type.trim().toLowerCase() : type,
        // The package runs a launch that names no model or thinking on the session's own.
        effort: input["thinking"] ?? ctx.thinkingLevel,
        model:
          input["model"] ??
          (ctx.model === undefined ? undefined : `${ctx.model.provider}/${ctx.model.id}`),
        host: "pi",
        agentId: agent === undefined ? undefined : `pi:${agent}`,
        cwd: resolve(ctx.cwd),
        env: options.env,
        placeholder: "pi:<agent-id>",
        waitMs: options.waitMs ?? LAUNCH_RECORD_MS,
      }).pipe(
        Effect.map((text) =>
          text === undefined
            ? undefined
            : { content: [...event.content, { type: "text" as const, text: options.fill(text) }] },
        ),
        Effect.catchCause(() => Effect.succeed(undefined)),
      ),
    )
  })
}
