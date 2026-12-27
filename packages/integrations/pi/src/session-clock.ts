import type {
  BeforeAgentStartEventResult,
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent"
import { Clock, Effect } from "effect"

import { longCallLine, pauseLine } from "../../../runtime/src/hooks/elapsed.ts"

/** How much more of the context window has to fill before it is said again, in percent. */
export const CONTEXT_STEP = 10

/** What {@link registerSessionClock} needs from the extension. */
export interface SessionClockOptions {
  /** True while HolyAgent is switched off for the session, which adds no line. */
  readonly off: () => boolean
  /** Makes the message that carries a line, as the extension's other notices are made. */
  readonly notice: (text: string) => NonNullable<BeforeAgentStartEventResult["message"]>
}

/** When the last reply on the session's branch was written, in milliseconds, or undefined. */
const lastReply = (ctx: ExtensionContext): number | undefined => {
  const entry = ctx.sessionManager
    .getBranch()
    .findLast((item) => item.type === "message" && item.message.role === "assistant")
  return entry === undefined ? undefined : Date.parse(entry.timestamp)
}

const thousands = (tokens: number): string => `${Math.round(tokens / 1000)}k`

/**
 * Registers the lines that let the model see the time and its context, which Pi shows only to the
 * person: the pause before a message that comes a while after the last reply, how long a slow call
 * took, and how full the context is each time another {@link CONTEXT_STEP} percent of it fills. A
 * line about a call goes at the end of its result, so the text sent before it stays as it was and
 * the provider's cache holds. Claude Code says the last two by itself. The handlers never throw
 * into Pi: what they cannot read leaves no line.
 */
export const registerSessionClock = (pi: ExtensionAPI, options: SessionClockOptions): void => {
  const started = new Map<string, number>()
  let said = 0
  const quiet = <A>(effect: Effect.Effect<A | undefined, unknown>): A | undefined =>
    options.off()
      ? undefined
      : Effect.runSync(effect.pipe(Effect.catchCause(() => Effect.succeed(undefined))))

  pi.on("before_agent_start", (_event, ctx) =>
    quiet(
      Effect.gen(function* () {
        const repliedAt = yield* Effect.try(() => lastReply(ctx))
        const line = pauseLine(repliedAt, yield* Clock.currentTimeMillis)
        return line === undefined ? undefined : { message: options.notice(line) }
      }),
    ),
  )

  pi.on("tool_execution_start", (event) => {
    if (event.parentToolCallId !== undefined) return
    started.set(event.toolCallId, Effect.runSync(Clock.currentTimeMillis))
  })

  // A call that a script made is part of the script's own call, which gets the line.
  pi.on("tool_result", (event, ctx) => {
    const startedAt = started.get(event.toolCallId)
    if (startedAt === undefined) return undefined
    started.delete(event.toolCallId)
    return quiet(
      Effect.gen(function* () {
        const slow = longCallLine(startedAt, yield* Clock.currentTimeMillis)
        const usage = yield* Effect.try(() => ctx.getContextUsage())
        const percent = usage?.percent ?? undefined
        const step = percent === undefined ? said : Math.floor(percent / CONTEXT_STEP)
        const context =
          step > said && typeof usage?.tokens === "number"
            ? `${thousands(usage.tokens)} of the ${thousands(usage.contextWindow)} tokens of context are used. When it is nearly full, Pi compacts it and the work goes on.`
            : undefined
        said = step
        const lines = [slow, context].filter((text) => text !== undefined)
        return lines.length === 0
          ? undefined
          : {
              content: [
                ...event.content,
                ...lines.map((text) => ({ type: "text" as const, text: `holyagent: ${text}` })),
              ],
            }
      }),
    )
  })
}
