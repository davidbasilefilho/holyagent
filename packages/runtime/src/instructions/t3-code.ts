import source from "./t3-code.md" with { type: "text" }

/**
 * The words of the T3 Code rules that depend on the host. Everything else in `t3-code.md` reads the
 * same everywhere, so the hosts cannot drift apart.
 */
export interface T3Words {
  /** How the text says when it applies: as a fact where a hook adds it only inside T3 Code. */
  readonly scope: string
  /** How a question the user asks in the middle of the work is answered before the turn ends. */
  readonly answerNow: string
  /** How the user gets to read in full what a question depends on. */
  readonly beforeQuestion: string
  /** How specialists start with the host's own agent tool. */
  readonly launch: string
  /** When T3 Code's own delegation is used, which depends on what the host's tool cannot do. */
  readonly delegate: string
}

/**
 * Whether T3 Code started this Claude Code session as one of its threads. The thread id alone does
 * not say so: T3 Code's own terminal sets it too, and a `claude` typed there has none of T3's
 * tools.
 */
export const inT3Thread = (env: Readonly<Record<string, string | undefined>>): boolean =>
  env["CLAUDE_CODE_ENTRYPOINT"] === "t3-code" && Boolean(env["T3CODE_THREAD_ID"])

/**
 * Whether T3 Code started this `agy` conversation as one of its threads. T3 Code gives the agents
 * it runs over ACP the address of its tools in `T3_ACP_MCP_ENDPOINT`; its own terminal, where a
 * person types `agy`, has the thread id alone.
 */
export const inT3AgyThread = (env: Readonly<Record<string, string | undefined>>): boolean =>
  Boolean(env["T3_ACP_MCP_ENDPOINT"]) && Boolean(env["T3CODE_THREAD_ID"])

/** The condition for a host that carries the rules in its fixed text, whatever runs it. */
const WHEN_IN_T3 =
  "Follow this section only in a T3 Code thread, where your instructions include T3 Code's own and your tools include its `link_pull_request` and `html_render`. Anywhere else, skip it."

/** The words of Claude Code, whose session-start hook adds the rules only in a T3 Code thread. */
export const CLAUDE_T3_WORDS: T3Words = {
  scope: "This session is a T3 Code thread.",
  answerNow:
    "Answer one you can answer as soon as you read it, in full with `send_to_user`, and go on. When it needs a check, say so the same way and send the answer once you have it. What you sent there needs no repeat in the final message.",
  beforeQuestion:
    "Send what the question depends on (a draft, a plan, a finding) in full with `send_to_user`, then ask with AskUserQuestion. Text before a tool call may reach the user as one line.",
  launch:
    "Launch them with Agent and `run_in_background: false`, independent ones in one message, so they run together and report in the same turn. Use Workflow only when the user asks for it, even where `plan` recommends one.",
  delegate:
    'only when the user asks for it, for a piece that has to run beside your own work, such as another request that came meanwhile (start it with `mode: "async"` and give it the request in full with its limits; T3 Code allows no background Agent)',
}

/** The words of Codex, which runs no HolyAgent hook, so its root text states the condition. */
export const CODEX_T3_WORDS: T3Words = {
  scope: WHEN_IN_T3,
  answerNow:
    "Answer one you can answer as soon as you read it, in full in a message before your next call, and go on. When it needs a check, say so the same way and answer once you have it.",
  beforeQuestion:
    "Put what the question depends on (a draft, a plan, a finding) in full in the same message, above the question, or send it before you call `request_user_input`.",
  launch:
    "Launch them with `spawn_agent`, independent ones one after the other, then call `wait_agent`, so they run together and report in the same turn. While one runs beside your own work, call `wait_agent` only when nothing else is left to do.",
  delegate: "only when the user asks for it",
}

/**
 * The words of `agy`, whose session-start hook adds the rules only in a T3 Code thread. Its
 * subagents always run in the background and wake the root with a message, so the launch differs.
 */
export const AGY_T3_WORDS: T3Words = {
  scope: "This session is a T3 Code thread.",
  answerNow:
    "Answer one you can answer as soon as you read it, in full with `send_to_user`, and go on. When it needs a check, say so the same way and send the answer once you have it. What you sent there needs no repeat in the final message.",
  beforeQuestion:
    "Send what the question depends on (a draft, a plan, a finding) in full with `send_to_user`, then ask with `ask_question`. Text before a tool call may reach the user as one line.",
  launch:
    "Launch them with `invoke_subagent`, independent ones in one message, so they run together. They always run in the background: say what you wait for and end the turn, and their messages wake the thread.",
  delegate: "only when the user asks for it",
}

/** The T3 Code rules in the words of one host; a placeholder left without a word fails the build. */
export const t3Rules = (words: T3Words): string =>
  source.trim().replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    if (!Object.hasOwn(words, name)) throw new Error(`t3-code.md: no word for {{${name}}}`)
    return words[name as keyof T3Words]
  })
