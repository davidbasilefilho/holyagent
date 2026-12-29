import type {
  BeforeAgentStartEventResult,
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent"
import { Clock, Effect } from "effect"

import { longCallLine, pauseLine } from "../../../runtime/src/hooks/elapsed.ts"
import { type Step, visualsLine } from "../../../runtime/src/hooks/visuals.ts"

/** What {@link registerSessionClock} needs from the extension. */
export interface SessionClockOptions {
  /** True while HolyAgent is switched off for the session, which adds no line. */
  readonly off: () => boolean
  /** True for a root in T3 Code, where an answer can come with a visual. */
  readonly draws: () => boolean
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

/**
 * The steps of the session's branch, newest first. A visual can also be drawn by a script, whose
 * call has the name of the tool only in its code.
 */
function* branchSteps(ctx: ExtensionContext): Generator<Step> {
  for (const item of ctx.sessionManager.getBranch().toReversed()) {
    if (item.type !== "message") continue
    if (item.message.role === "user") yield "asked"
    if (item.message.role === "assistant")
      yield item.message.content.map((part) =>
        part.type === "text"
          ? { text: part.text }
          : {
              drew:
                part.type === "toolCall" &&
                /__html_render\b/.test(`${part.name} ${JSON.stringify(part.arguments)}`),
            },
      )
  }
}

/**
 * Registers the lines that tell the model what Pi shows only to the person: the pause before a
 * message that comes a while after the last reply, how many of the last longer answers in T3 Code
 * had no visual, and how long a slow call took. A line about a call goes at the end of its result,
 * so the text sent before it stays as it was and the provider's cache holds. The handlers never
 * throw into Pi: what they cannot read leaves no line.
 */
export const registerSessionClock = (pi: ExtensionAPI, options: SessionClockOptions): void => {
  const started = new Map<string, number>()
  const quiet = <A>(effect: Effect.Effect<A | undefined, unknown>): A | undefined =>
    options.off()
      ? undefined
      : Effect.runSync(effect.pipe(Effect.catchCause(() => Effect.succeed(undefined))))

  pi.on("before_agent_start", (_event, ctx) =>
    quiet(
      Effect.gen(function* () {
        const repliedAt = yield* Effect.try(() => lastReply(ctx))
        const lines = [
          pauseLine(repliedAt, yield* Clock.currentTimeMillis),
          options.draws() ? visualsLine(branchSteps(ctx)) : undefined,
        ].filter((line) => line !== undefined)
        return lines.length === 0 ? undefined : { message: options.notice(lines.join("\n\n")) }
      }),
    ),
  )

  pi.on("tool_execution_start", (event) => {
    if (event.parentToolCallId !== undefined) return
    started.set(event.toolCallId, Effect.runSync(Clock.currentTimeMillis))
  })

  // A call that a script made is part of the script's own call, which gets the line.
  pi.on("tool_result", (event) => {
    const startedAt = started.get(event.toolCallId)
    if (startedAt === undefined) return undefined
    started.delete(event.toolCallId)
    return quiet(
      Effect.gen(function* () {
        const slow = longCallLine(startedAt, yield* Clock.currentTimeMillis)
        return slow === undefined
          ? undefined
          : {
              content: [...event.content, { type: "text" as const, text: `holyagent: ${slow}` }],
            }
      }),
    )
  })
}
