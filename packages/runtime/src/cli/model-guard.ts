import { lstat, mkdir } from "node:fs/promises"
import { tmpdir, userInfo } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { ROUTES } from "../domain/route.ts"
import { isSessionId } from "../state/delivery.ts"
import { StateIo } from "../state/errors.ts"
import { commitFile, io, readText } from "../state/files.ts"
import type { Payload } from "./hook-payload.ts"

// A subagent launch that names no model, or the root's own, runs on the root's model. This guard
// refuses that default and nothing else: any other model is the root's to choose, and the route
// table is not enforced. The Claude `PreToolUse` hook on the Agent tool and Pi's `tool_call` gate
// share the exception line and the refusal text below, so the two hosts teach the same thing.

/** The line a prompt carries to say the same model is a deliberate choice for this launch. */
export const EXCEPTION_LINE = "Same model because:"

/** What a refusal tells the root to do when the same model really is the right choice. */
export const EXCEPTION_NOTE = `If the same model is the right choice here, add a line starting "${EXCEPTION_LINE}" followed by the reason to the prompt, and launch again.`

/** A line that starts with the exception text and gives a reason on the same line. */
const EXCEPTION = new RegExp(`^[ \\t]*${EXCEPTION_LINE}[ \\t]*\\S`, "m")

/**
 * True when a launch prompt holds a line starting with {@link EXCEPTION_LINE} followed by a
 * non-empty reason: the root's statement that the same model is deliberate. A prompt that is not
 * text has none.
 */
export const hasExceptionLine = (prompt: unknown): boolean =>
  typeof prompt === "string" && EXCEPTION.test(prompt)

/**
 * The text of a refusal: what the launch would run on, what to pass instead, and how to justify the
 * same model. Both hosts build theirs through here, so the exception reads the same.
 */
export const sameModelRefusal = (subject: string, instead: string): string =>
  `${subject} ${instead} ${EXCEPTION_NOTE}`

/** The model families Claude Code names by alias, in the order a refusal offers them. */
const OFFERED: ReadonlyArray<string> = ["sonnet", "opus", "haiku"]

const FAMILY = /(fable|opus|sonnet|haiku)/

/** A model text the record and the comparison accept: an alias or an id, never free text. */
const SAFE_MODEL = /^[\w.:/@[\]-]{1,100}$/

/**
 * The identity two models are compared by: the family an alias or id names (`opus`,
 * `claude-opus-5-5` and `opus[1m]` are all `opus`), else the lowercased text itself, so a gateway's
 * own model names still compare with themselves. Nothing for a value that is not a plausible model
 * text.
 */
export const modelKey = (model: unknown): string | undefined => {
  if (typeof model !== "string") return undefined
  const text = model.trim().toLowerCase()
  return SAFE_MODEL.test(text) ? (FAMILY.exec(text)?.[1] ?? text) : undefined
}

/**
 * The agent types Claude Code ships with no `model` of their own, which inherit the root's: a
 * launch that names no type is `general-purpose`. A type outside this list and outside the plugin
 * (a project's or user's own agent) may pin a model in a file the guard does not read, so it is
 * left alone.
 */
const BUILT_IN_TYPES: ReadonlySet<string> = new Set([
  "general-purpose",
  "explore",
  "plan",
  "claude",
  "web-fetch",
])

/**
 * The built-in types that `CLAUDE_CODE_SUBAGENT_MODEL` alone does not move: Claude Code's
 * sub-agents page says they keep the parent's model unless the variable is forced onto every
 * subagent, so the variable is no reason to let them through.
 */
const FALLBACK_IGNORED: ReadonlySet<string> = new Set(["explore", "plan"])

const NAMESPACE = "holyagent:"

/**
 * The model alias the plugin's agent file of a specialist pins in its frontmatter, which a launch
 * with no `model` runs on; nothing for any other type.
 */
const routedModel = (type: string | undefined): string | undefined =>
  type?.startsWith(NAMESPACE) === true
    ? ROUTES.find((route) => route.agent === type.slice(NAMESPACE.length))?.model
    : undefined

/** What the guard knows about one launch. */
export interface Launch {
  /** The `subagent_type` of the call; none means the host's `general-purpose`. */
  readonly type: string | undefined
  /** The `model` of the call, as given. */
  readonly model: unknown
  /** The `prompt` of the call, which may carry the exception line. */
  readonly prompt: unknown
  /** The {@link modelKey} of the root's model; nothing when the session's model is unknown. */
  readonly root: string | undefined
  /** `CLAUDE_CODE_SUBAGENT_MODEL`, which a built-in type with no `model` runs on when it is set. */
  readonly fallback: string | undefined
}

/** The guard's answer for one launch: let it through, or refuse it with the text the root reads. */
export type Verdict =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: string }

const ALLOWED: Verdict = { allowed: true }

/** The model of a launch that runs on whatever the root runs on. */
const INHERIT = "inherit"

const list = (items: ReadonlyArray<string>): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`

/**
 * Decides one launch. It is refused when its model resolves to the root's own and is not the routed
 * model of the plugin specialist launched: a built-in type with no `model` (the root's model even
 * when the root's model is unknown), `model: "inherit"`, or a `model` of the root's family. A
 * specialist with no `model` runs on the model its agent file pins and is let through, as is any
 * other model, any custom type that names none and any launch with the exception line. An explicit
 * model is compared with a root model that is known; with none known it is let through.
 */
export const decideLaunch = ({ type, model, prompt, root, fallback }: Launch): Verdict => {
  if (hasExceptionLine(prompt)) return ALLOWED
  const name = type?.trim() ?? ""
  const routed = routedModel(name)
  const named = typeof model === "string" ? model.trim() : ""
  const explicit = named === "" ? undefined : (modelKey(named) ?? named.toLowerCase())
  const builtIn = name === "" || BUILT_IN_TYPES.has(name.toLowerCase())
  const inherited = FALLBACK_IGNORED.has(name.toLowerCase()) ? undefined : modelKey(fallback)
  const chosen = explicit ?? routed ?? (builtIn ? (inherited ?? INHERIT) : undefined)
  if (chosen === undefined) return ALLOWED
  if (chosen !== INHERIT && (root === undefined || chosen !== root || chosen === routed))
    return ALLOWED
  const own = root === undefined ? "" : ` (${root})`
  const subject =
    explicit === undefined || explicit === INHERIT
      ? `This launch would run on your own model${own}.`
      : `The model "${named}" is your own${own}.`
  const others = list(OFFERED.filter((family) => family !== root).map((family) => `"${family}"`))
  return {
    allowed: false,
    reason: sameModelRefusal(
      subject,
      routed === undefined
        ? `Pass \`model\` as another family (${others}).`
        : `${name} is routed to ${routed}: omit \`model\` to keep that, or pass another family (${others}).`,
    ),
  }
}

// The root's model of a session is the one thing the guard remembers between hooks, since the
// PreToolUse payload carries none. It lives where the rules-delivery markers do, in the temporary
// folder of the machine, which the system clears: nothing accumulates, and no project is touched.

const markers = () =>
  join(
    tmpdir(),
    `holyagent-models-${(process.getuid?.() ?? userInfo().username).toString().replace(/[^\w.-]/g, "_")}`,
  )

/**
 * The marker folder, made private (mode 0700) when absent and checked, without following a link, to
 * be a real directory owned by this user and closed to others, as the rules-delivery folder is.
 * Where the system has no user ids or modes (Windows), only the real-directory check applies.
 */
const ensureMarkers = () => {
  const folder = markers()
  const uid = process.getuid?.()
  return io(folder, () => mkdir(folder, { recursive: true, mode: 0o700 })).pipe(
    Effect.andThen(io(folder, () => lstat(folder))),
    Effect.filterOrFail(
      (found) =>
        found.isDirectory() &&
        (uid === undefined || (found.uid === uid && (found.mode & 0o022) === 0)),
      () =>
        new StateIo({
          path: folder,
          cause: new Error("not a private directory owned by the current user"),
        }),
    ),
    Effect.as(folder),
  )
}

/**
 * Records the model of a session's root, as its {@link modelKey}, replacing an earlier record. A
 * missing or implausible model, an unusable session id and any failure to write leave the record as
 * it was and say nothing: a hook must not fail for lack of a record.
 */
export const recordRootModel = (
  sessionId: string | undefined,
  model: unknown,
): Effect.Effect<void> => {
  const key = modelKey(model)
  return key === undefined || !isSessionId(sessionId)
    ? Effect.void
    : ensureMarkers().pipe(
        Effect.flatMap((folder) => commitFile(join(folder, sessionId), key)),
        Effect.ignore,
      )
}

/**
 * The recorded model of a session's root, as its {@link modelKey}; nothing when none was recorded,
 * the id is unusable or the record cannot be read, since an unknown model lets an explicit `model`
 * through.
 */
export const rootModelOf = (sessionId: string | undefined): Effect.Effect<string | undefined> =>
  isSessionId(sessionId)
    ? ensureMarkers().pipe(
        Effect.flatMap((folder) => readText(join(folder, sessionId))),
        Effect.map((text) => modelKey(text)),
        Effect.orElseSucceed(() => undefined),
      )
    : Effect.succeed(undefined)

/**
 * Records the model a SessionStart payload names, for the root of the main thread. A payload
 * without a `model` (the host leaves it out after some starts) keeps what was recorded.
 */
export const recordSessionModel = (payload: typeof Payload.Type): Effect.Effect<void> =>
  payload.agent_id === undefined ? recordRootModel(payload.session_id, payload.model) : Effect.void

const refusal = (reason: string): string =>
  `${JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  })}\n`

/**
 * The stdout of the `model-guard` hook for a payload. A PostModelSwitch payload records the new
 * model of the session and says nothing. A PreToolUse payload for the Agent tool, from the main
 * thread, is decided by {@link decideLaunch} against the recorded model of the session: a `deny`
 * decision whose reason the model reads, or nothing, which leaves the normal permission flow alone
 * (the hook never allows a launch itself). Anything else, a call from a subagent included, is
 * nothing.
 */
export const modelGuardReply = (
  payload: typeof Payload.Type,
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<string> => {
  if (payload.agent_id !== undefined) return Effect.succeed("")
  if (payload.hook_event_name === "PostModelSwitch")
    return recordRootModel(payload.session_id, payload.to_model).pipe(Effect.as(""))
  if (payload.tool_name !== "Agent") return Effect.succeed("")
  const input = payload.tool_input ?? {}
  const type = input.subagent_type
  return rootModelOf(payload.session_id).pipe(
    Effect.map((root) => {
      const verdict = decideLaunch({
        type: typeof type === "string" ? type : undefined,
        model: input.model,
        prompt: input.prompt,
        root,
        fallback: env.CLAUDE_CODE_SUBAGENT_MODEL,
      })
      return verdict.allowed ? "" : refusal(verdict.reason)
    }),
  )
}
