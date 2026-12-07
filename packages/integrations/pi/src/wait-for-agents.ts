import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { Type } from "typebox"

import { canonicalPiToolName } from "../../../runtime/src/domain/host.ts"
import { encodeRecord } from "../../../runtime/src/toon.ts"
import { subagentEventsKnown } from "./host-features.ts"
import { NATIVE_ROOT_FLAG } from "./native-tools.ts"

/** A wait result; completion details remain with the host's ordinary notification. */
export type WaitResult =
  | { readonly reason: "agent"; readonly id: string; readonly status: "completed" | "failed" }
  | { readonly reason: "input" | "cancelled" | "unavailable"; readonly detail?: string }
  | { readonly reason: "timeout"; readonly timeoutMs: number; readonly cache: "unknown" }

/** The synchronous event bus exposed by Pi to extensions. */
export interface WaitBus {
  on(channel: string, handler: (payload: unknown) => void): () => void
}

/** The per-session ledger; it never consumes a host completion notification or user text. */
export const createAgentWait = (bus: WaitBus | undefined) => {
  const active = new Set<string>()
  const completed: Array<Extract<WaitResult, { reason: "agent" }>> = []
  let pendingInput = false
  let cancelled = false
  let ready = false
  let disposed = false
  let healthy = bus !== undefined
  let wake: (() => void) | undefined
  const idOf = (value: unknown): string | undefined =>
    typeof value === "object" && value !== null && "id" in value && typeof value.id === "string"
      ? value.id
      : undefined
  const start = (value: unknown) => {
    const id = idOf(value)
    if (id !== undefined) active.add(id)
  }
  const finish = (status: "completed" | "failed") => (value: unknown) => {
    const id = idOf(value)
    if (id === undefined) return
    active.delete(id)
    completed.push({ reason: "agent", id, status })
    wake?.()
  }
  const unsubscribe: Array<() => void> = []
  const release = () => {
    // Clear first, so a throwing or reentrant unsubscribe cannot prevent the others running twice.
    for (const off of unsubscribe.splice(0)) {
      try {
        off()
      } catch {
        /* A broken host must not prevent the remaining cleanup. */
      }
    }
  }
  const subscriptions: ReadonlyArray<readonly [string, (payload: unknown) => void]> = [
    [
      "subagents:ready",
      () => {
        ready = true
        wake?.()
      },
    ],
    ["subagents:created", start],
    ["subagents:started", start],
    ["subagents:completed", finish("completed")],
    ["subagents:failed", finish("failed")],
    [
      "subagents:disposed",
      () => {
        disposed = true
        wake?.()
      },
    ],
  ]
  for (const [channel, handler] of subscriptions) {
    if (bus === undefined) break
    try {
      const off: unknown = bus.on(channel, (payload) => {
        // A broken bus may retain a handler for which it gave no unsubscribe.
        if (healthy && !disposed) handler(payload)
      })
      if (typeof off !== "function") throw new Error("event subscription has no unsubscribe")
      unsubscribe.push(off as () => void)
    } catch {
      healthy = false
      release()
      break
    }
  }
  const next = (): WaitResult | undefined => {
    if (disposed) return { reason: "cancelled", detail: "session disposed" }
    if (cancelled) {
      cancelled = false
      return { reason: "cancelled", detail: "Pi configuration is unavailable" }
    }
    const agent = completed.shift()
    if (agent !== undefined) return agent
    if (pendingInput) {
      pendingInput = false
      return { reason: "input" }
    }
    return undefined
  }
  return {
    /** Whether all required subscriptions are installed and the session remains live. */
    available(): boolean {
      return healthy && !disposed
    },
    /** Cancel a pending wait if the integration is disabled or cannot verify its config. */
    cancel(): void {
      if (wake !== undefined) {
        cancelled = true
        wake()
      }
    },
    /** Record submitted interactive/RPC input without taking or returning the text. */
    input(source: string): void {
      if (!healthy || disposed || (source !== "interactive" && source !== "rpc")) return
      pendingInput = true
      wake?.()
    },
    /** Wait only for observed top-level activity. Workflow children have no public event. */
    wait(options: {
      readonly timeoutMs: number
      readonly signal?: AbortSignal
      readonly workflowPending?: boolean
    }): Promise<WaitResult> {
      if (options.signal?.aborted === true) return Promise.resolve({ reason: "cancelled" })
      if (disposed) return Promise.resolve({ reason: "cancelled", detail: "session disposed" })
      if (!healthy)
        return Promise.resolve({
          reason: "unavailable",
          detail: "agent lifecycle events unavailable",
        })
      const immediate = next()
      if (immediate !== undefined) return Promise.resolve(immediate)
      if (options.workflowPending === true)
        return Promise.resolve({
          reason: "unavailable",
          detail: "workflow completion has no public wait event; return to host notifications",
        })
      if (!ready || active.size === 0)
        return Promise.resolve({
          reason: "unavailable",
          detail: !ready
            ? "agent lifecycle events unavailable"
            : "no observed top-level agent is running",
        })
      if (wake !== undefined)
        return Promise.resolve({ reason: "unavailable", detail: "a wait is already pending" })
      const timeoutMs = Math.max(1, Math.min(options.timeoutMs, 60_000))
      return new Promise((resolve) => {
        const timer = setTimeout(
          () => finishWait({ reason: "timeout", timeoutMs, cache: "unknown" }),
          timeoutMs,
        )
        const finishWait = (result: WaitResult) => {
          clearTimeout(timer)
          options.signal?.removeEventListener("abort", abort)
          wake = undefined
          resolve(result)
        }
        const abort = () => finishWait({ reason: "cancelled" })
        wake = () => {
          const result = next()
          if (result !== undefined) finishWait(result)
        }
        options.signal?.addEventListener("abort", abort, { once: true })
        if (options.signal?.aborted === true) abort()
        else wake()
      })
    },
    /** Cancel pending work and unsubscribe before this extension/session is discarded. */
    dispose(): void {
      disposed = true
      wake?.()
      release()
    },
  }
}
/** Register the wait tool behind the current session role and explicit root flag. */
export const registerAgentWait = (
  pi: ExtensionAPI,
  isRoot: () => boolean,
  registerRootFlag = true,
): { readonly enable: () => void; readonly disable: () => void } => {
  if (registerRootFlag)
    pi.registerFlag(NATIVE_ROOT_FLAG, {
      type: "boolean",
      description: "Enable root-only HolyAgent tools",
    })
  const eventBus = (): WaitBus | undefined => {
    try {
      const bus = pi.events
      return typeof bus?.on === "function" ? bus : undefined
    } catch {
      return undefined
    }
  }
  const initialBus = eventBus()
  if (initialBus === undefined) return { enable: () => {}, disable: () => {} }
  let waiting = createAgentWait(initialBus)
  let closed = false
  let registered = false
  let permitted = false
  let suppressed = false
  let workflowPending = false
  pi.on("session_start", () => {
    if (closed) {
      waiting = createAgentWait(eventBus())
      closed = false
      workflowPending = false
    }
    permitted = false
  })
  const disable = () => {
    permitted = false
    waiting.cancel()
    if (registered && pi.getActiveTools().includes("wait_for_agents")) {
      suppressed = true
      pi.setActiveTools(pi.getActiveTools().filter((name) => name !== "wait_for_agents"))
    }
  }
  const allowed = () => {
    try {
      return pi.getFlag(NATIVE_ROOT_FLAG) === true && isRoot()
    } catch {
      return false
    }
  }
  const enable = () => {
    if (!allowed() || !waiting.available() || !subagentEventsKnown(pi)) {
      disable()
      return
    }
    if (registered) {
      permitted = true
      if (suppressed) pi.setActiveTools([...new Set([...pi.getActiveTools(), "wait_for_agents"])])
      suppressed = false
      return
    }
    if (pi.getAllTools().some((tool) => tool.name === "wait_for_agents")) return
    registered = true
    permitted = true
    pi.registerTool({
      name: "wait_for_agents",
      label: "Wait for agents or input",
      description:
        "Wait for an observed top-level agent completion or submitted input. Workflows have no supported completion event: pass workflow_pending and return to host notifications. The timeout uses an explicit fallback, not a known cache TTL.",
      parameters: Type.Object({
        timeout_ms: Type.Optional(Type.Integer({ minimum: 1, maximum: 60_000 })),
        workflow_pending: Type.Optional(Type.Boolean()),
      }),
      execute: async (_id, args, signal) => {
        const result =
          permitted && allowed()
            ? await waiting.wait({
                timeoutMs: args.timeout_ms ?? 30_000,
                ...(signal === undefined ? {} : { signal }),
                workflowPending: workflowPending || args.workflow_pending === true,
              })
            : {
                reason: "unavailable" as const,
                detail: "root capability or enabled Pi configuration is unavailable",
              }
        return { content: [{ type: "text", text: encodeRecord(result) }], details: result }
      },
    })
  }
  pi.on("tool_call", (event) => {
    if (canonicalPiToolName(event.toolName) === "SubagentWorkflow") workflowPending = true
  })
  pi.on("input", (event) => {
    if (event.streamingBehavior !== undefined) waiting.input(event.source)
    return { action: "continue" }
  })
  pi.on("session_shutdown", () => {
    waiting.dispose()
    closed = true
    permitted = false
  })
  return { enable, disable }
}
