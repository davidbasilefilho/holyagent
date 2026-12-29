import { isSessionId } from "@holyagent/core/state/delivery.ts"
import { Option, Schema } from "effect"

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown))

/** The MCP server of the host's cloud sessions; its tools create, check and archive sessions. */
const SERVER = "mcp__claude-code-remote__"

/** The tools whose results tell the Stop reminder which child cloud sessions are running. */
export const CHILD_TOOLS = ["create_session", "archive_session", "get_session", "list_sessions"]

/** The PostToolUse matcher of the hook that follows child cloud sessions. */
export const CHILD_TOOL_MATCHER = `^${SERVER}(?:${CHILD_TOOLS.join("|")})$`

// A cloud session id is `session_` and a tag; any other id (an environment's, say) is not one.
const SESSION_ID = /\bsession_[A-Za-z0-9]+\b/

// The `status_bucket` values that show a session is over: `working`, `blocked` and `review_ready`
// are all still the child's to finish or the root's to review, so they keep the root waiting.
const ENDED_BUCKETS: ReadonlySet<string> = new Set(["completed", "failed"])

/**
 * What the host hands a hook for an MCP tool result: the text blocks of the result, a text, or an
 * object. This flattens it to the JSON values it carries, reading a text as JSON when it is.
 */
const valuesOf = (response: unknown): ReadonlyArray<unknown> => {
  if (typeof response === "string") {
    const parsed = decodeJson(response)
    return [Option.isSome(parsed) ? parsed.value : response]
  }
  if (Array.isArray(response)) return response.flatMap(valuesOf)
  if (typeof response === "object" && response !== null) {
    const text = "text" in response && typeof response.text === "string" ? response.text : undefined
    const nested =
      "content" in response
        ? valuesOf(response.content)
        : "structuredContent" in response
          ? [response.structuredContent]
          : []
    return [...(text === undefined ? [response] : valuesOf(text)), ...nested]
  }
  return []
}

/** Every object inside the values, at any depth. */
const objectsIn = (value: unknown, depth = 0): ReadonlyArray<Readonly<Record<string, unknown>>> => {
  if (depth > 6 || typeof value !== "object" || value === null) return []
  const own = Array.isArray(value) ? [] : [value as Readonly<Record<string, unknown>>]
  return [...own, ...Object.values(value).flatMap((inner: unknown) => objectsIn(inner, depth + 1))]
}

const idOf = (row: Readonly<Record<string, unknown>>): string | undefined => {
  for (const key of ["session_id", "sessionId", "id"]) {
    const value = row[key]
    if (typeof value === "string" && SESSION_ID.test(value) && isSessionId(value)) return value
  }
  return undefined
}

const endedRow = (row: Readonly<Record<string, unknown>>): boolean =>
  (typeof row["status_bucket"] === "string" && ENDED_BUCKETS.has(row["status_bucket"])) ||
  row["status"] === "archived"

/** What {@link createdChild} returns for a created session whose result names no id. */
export const UNIDENTIFIED = "unidentified"

/**
 * The child cloud session a successful `create_session` made: its id, or {@link UNIDENTIFIED} when
 * the result names none (the session was made all the same, so the reminder stays quiet for a
 * while), or undefined when the result already shows it over.
 */
export const createdChild = (response: unknown): string | undefined => {
  const rows = valuesOf(response).flatMap((value) => objectsIn(value))
  const named = rows.find((row) => idOf(row) !== undefined)
  if (named !== undefined) return endedRow(named) ? undefined : idOf(named)
  const text = valuesOf(response)
    .flatMap((value) => (typeof value === "string" ? [value] : []))
    .join("\n")
  return SESSION_ID.exec(text)?.[0] ?? UNIDENTIFIED
}

/**
 * The child cloud sessions a successful call shows are over: the one `archive_session` archived,
 * and any session that `get_session` or `list_sessions` reports completed, failed or archived.
 * Everything else, a working or blocked session or a result of another shape, shows nothing.
 */
export const endedChildren = (
  tool: string,
  input: Readonly<Record<string, unknown>> | undefined,
  response: unknown,
): ReadonlyArray<string> => {
  if (tool === `${SERVER}archive_session`) {
    const id = input?.["session_id"]
    return typeof id === "string" && isSessionId(id) ? [id] : []
  }
  if (tool !== `${SERVER}get_session` && tool !== `${SERVER}list_sessions`) return []
  return valuesOf(response)
    .flatMap((value) => objectsIn(value))
    .flatMap((row) => {
      const id = idOf(row)
      return id !== undefined && endedRow(row) ? [id] : []
    })
}

/** Whether the tool is the one that creates a child cloud session. */
export const isCreateSession = (tool: string | undefined): boolean =>
  tool === `${SERVER}create_session`
