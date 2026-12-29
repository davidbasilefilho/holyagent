import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent"
import { makeContext } from "@holyagent/core"
import { canonicalPiToolName } from "@holyagent/core/domain/host.ts"
import { Cause, Effect, Schema } from "effect"
import { type TSchema, Type } from "typebox"

import { CAPABILITIES, executeNative, inventory } from "../../../runtime/src/native/catalog.ts"
import { firstPassPrompt } from "../../../runtime/src/prompts/index.ts"
import { encodeRecord } from "../../../runtime/src/toon.ts"
import { reportsToolExposure } from "./host-features.ts"
import { isT3Session } from "./t3.ts"

/**
 * Explicit root capability, an override of the default grant; child sessions do not inherit
 * extension flags on pinned Pi.
 */
export const NATIVE_ROOT_FLAG = "holyagent-native-root"

/** Settings supplied by the extension rather than a model tool input. */
export interface NativeHost {
  readonly env: Readonly<Record<string, string | undefined>>
  /** Whether this is the root role and not a session the subagent package launched. */
  readonly isRoot: () => boolean
  /**
   * Whether a person drives this session (see {@link drivenByPerson}). The pinned subagent package
   * binds its children with no mode, so with the root role it grants the root capability by
   * default. Absent or false, only the explicit flag grants it.
   */
  readonly isPersonDriven?: () => boolean
  /**
   * The program written in Blood that does the operations, when one is ready. Absent or undefined,
   * the TypeScript operations run in this process.
   */
  readonly program?: () => string | undefined
}

/**
 * Whether a person drives the session: Pi's terminal UI (`ctx.mode` is `tui`) or T3 Code (see
 * {@link isT3Session}). `ctx.hasUI` does not tell, since Pi's RPC mode binds a user interface
 * unconditionally and RPC is also how SDK clients, CI and orchestrators automate Pi; those still
 * need the explicit flag.
 */
export const drivenByPerson = (
  context: Pick<ExtensionContext, "mode">,
  env: Readonly<Record<string, string | undefined>>,
): boolean => context.mode === "tui" || isT3Session(context, env)

/**
 * Whether the session holds the native root capability: the root role, and either the explicit flag
 * or, with no flag, a session a person drives. A throwing host or role check denies, so an
 * unreadable session never gains authority.
 */
export const nativeRootGranted = (
  pi: Pick<ExtensionAPI, "getFlag">,
  isRoot: () => boolean,
  isPersonDriven: () => boolean = () => false,
): boolean => {
  try {
    return isRoot() && (pi.getFlag(NATIVE_ROOT_FLAG) === true || isPersonDriven())
  } catch {
    return false
  }
}

/** Controls current-session native capability and revokes in-flight operations. */
export interface NativeTools {
  readonly setEnabled: (enabled: boolean) => void
  readonly shutdown: () => Promise<void>
}

const safeText = (value: string): string =>
  Array.from(value, (character) => {
    const code = character.charCodeAt(0)
    return (code < 32 && code !== 9 && code !== 10) || (code >= 127 && code <= 159)
      ? `\\u${code.toString(16).padStart(4, "0")}`
      : character
  }).join("")

/** Registers typed core tools behind a fail-closed root capability and its explicit flag. */
export const registerNativeTools = (pi: ExtensionAPI, host: NativeHost): NativeTools => {
  let enabled = false
  let registered = false
  const active = new Map<AbortController, Promise<unknown>>()
  const rootFlag = () => {
    try {
      return reportsToolExposure(pi) && nativeRootGranted(pi, host.isRoot, host.isPersonDriven)
    } catch {
      return false
    }
  }
  const allowed = () => enabled && rootFlag()
  const shutdown = async () => {
    setEnabled(false)
    await Promise.allSettled(active.values())
  }
  pi.registerFlag(NATIVE_ROOT_FLAG, {
    description:
      "Grant HolyAgent native tools to this root session outside the terminal UI and T3 Code (they are on by default in both, and need this flag for RPC automation, print and JSON modes)",
    type: "boolean",
  })
  const setEnabled = (confirmed: boolean) => {
    enabled = confirmed && rootFlag()
    if (!enabled) for (const controller of active.keys()) controller.abort()
    if (!enabled && !registered) return
    for (const command of inventory(true)) {
      const capability = CAPABILITIES[command]
      if (capability?.kind !== "supported") continue
      const document = Schema.toJsonSchemaDocument(capability.schema)
      const schema = Type.Unsafe({
        ...document.schema,
        ...(document.definitions === undefined ? {} : { $defs: document.definitions }),
      }) as TSchema
      pi.registerTool({
        name: `holyagent_${command.replaceAll(" ", "_")}`,
        label: `holyagent ${command}`,
        description: `Run the typed HolyAgent ${command} operation.`,
        parameters: schema,
        exposure: enabled ? "codemode" : "hidden",
        execute: async (_id, input, signal, _update, ctx) => {
          const controller = new AbortController()
          const effectiveSignal =
            signal === undefined ? controller.signal : AbortSignal.any([signal, controller.signal])
          const work = (async () => {
            if (!allowed()) throw new Error("HolyAgent native root capability is unavailable")
            const effect = Effect.gen(function* () {
              const context = yield* makeContext({
                cwd: ctx.cwd,
                env: { ...host.env, HOLYAGENT_HOST: "pi" },
                host: "pi",
                authorize: () => allowed(),
                ...(["assignment dispatch", "plan"].includes(command)
                  ? {}
                  : { deferRouting: true as const }),
                workflowsAvailable:
                  pi
                    .getActiveTools()
                    .some((name) => canonicalPiToolName(name) === "SubagentWorkflow") &&
                  pi.getActiveTools().includes("codemode"),
                firstPass: {
                  "Reviewer.code": firstPassPrompt("Reviewer.code") ?? "",
                  "Reviewer.security": firstPassPrompt("Reviewer.security") ?? "",
                },
              })
              if (!allowed()) throw new Error("HolyAgent native root capability is unavailable")
              return yield* executeNative(context, command, input, host.program?.())
            }).pipe(
              Effect.matchCause({
                onFailure: (cause) => ({ ok: false as const, message: Cause.pretty(cause) }),
                onSuccess: (data) => ({ ok: true as const, data }),
              }),
            )
            return Effect.runPromise(effect, { signal: effectiveSignal })
          })()
          active.set(controller, work)
          try {
            const result = await work
            const cancelled = effectiveSignal.aborted
            const text = cancelled
              ? "Cancelled; a state update may have completed. Reconcile state before retrying."
              : result.ok
                ? encodeRecord(result.data)
                : result.message
            return {
              content: [{ type: "text" as const, text: safeText(text) }],
              details: result,
              ...(!result.ok || cancelled ? { isError: true } : {}),
            }
          } catch (error) {
            const text = effectiveSignal.aborted
              ? "Cancelled; a state update may have completed. Reconcile state before retrying."
              : error instanceof Error
                ? error.message
                : String(error)
            return {
              content: [{ type: "text" as const, text: safeText(text) }],
              details: { ok: false, cancelled: effectiveSignal.aborted },
              isError: true,
            }
          } finally {
            active.delete(controller)
          }
        },
      })
    }
    registered = true
  }
  return { setEnabled, shutdown }
}
