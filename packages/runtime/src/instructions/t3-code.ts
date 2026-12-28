import source from "./t3-code.md" with { type: "text" }

/**
 * The words of the T3 Code rules that depend on the host. Everything else in `t3-code.md` reads the
 * same everywhere, so the hosts cannot drift apart.
 */
export interface T3Words {
  /** How the text says that it applies: a fact, since every host adds it only inside T3 Code. */
  readonly scope: string
  /** How a question the user asks in the middle of the work is answered before the turn ends. */
  readonly answerNow: string
  /** How the user gets to read in full what a question depends on. */
  readonly beforeQuestion: string
  /** Who binds the thread of a specialist to its Assignment. */
  readonly recorded: string
}

/** The words of Claude Code, whose session-start hook adds the rules only in a T3 Code thread. */
export const CLAUDE_T3_WORDS: T3Words = {
  scope: "This session is a T3 Code thread.",
  answerNow:
    "Answer one you can answer as soon as you read it, in full with `send_to_user`, and go on. When it needs a check, say so the same way and send the answer once you have it. What you sent there needs no repeat in the final message.",
  beforeQuestion:
    "Send what the question depends on (a draft, a plan, a finding) in full with `send_to_user`, then ask with AskUserQuestion. Text before a tool call may reach the user as one line.",
  recorded: "A hook binds the thread to its Assignment and says so.",
}

/** The words of Codex, which runs no HolyAgent hook: `status` prints the rules in a T3 Code thread. */
export const CODEX_T3_WORDS: T3Words = {
  scope: "This session is a T3 Code thread.",
  answerNow:
    "Answer one you can answer as soon as you read it, in full in a message before your next call, and go on. When it needs a check, say so the same way and answer once you have it.",
  beforeQuestion:
    "Put what the question depends on (a draft, a plan, a finding) in full in the same message, above the question, or send it before you call `request_user_input`.",
  recorded:
    "Bind each to its Assignment with `holyagent-cli assignment record <id> --agent <childThreadId>`, from the result of the call.",
}

/** The words of `agy`, whose session-start hook adds the rules only in a T3 Code thread. */
export const AGY_T3_WORDS: T3Words = {
  scope: "This session is a T3 Code thread.",
  answerNow:
    "Answer one you can answer as soon as you read it, in full with `send_to_user`, and go on. When it needs a check, say so the same way and send the answer once you have it. What you sent there needs no repeat in the final message.",
  beforeQuestion:
    "Send what the question depends on (a draft, a plan, a finding) in full with `send_to_user`, then ask with `ask_question`. Text before a tool call may reach the user as one line.",
  recorded:
    "Bind each to its Assignment with `holyagent-cli assignment record <id> --agent <childThreadId>`, from the result of the call.",
}

/** The T3 Code rules in the words of one host; a placeholder left without a word fails the build. */
export const t3Rules = (words: T3Words): string =>
  source.trim().replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    if (!Object.hasOwn(words, name)) throw new Error(`t3-code.md: no word for {{${name}}}`)
    return words[name as keyof T3Words]
  })

/** The rules that hold under Pi, by the name each opens with. */
const PI_RULES = ["Visuals", "Rendered checks"]

/**
 * The T3 Code rules of a Pi root. HolyAgent keeps T3 Code's tools off there but for the ones that
 * show something (`isDeactivatedT3Tool`), so only the rules on those apply.
 */
export const PI_T3_RULES: string = [
  "## In T3 Code",
  "This session is a T3 Code thread. Of T3 Code's tools you have the ones that show something: its visuals, the browser the user shares and the devices. The rest are off, so do that work the way HolyAgent's other rules say.",
  source
    .trim()
    .split("\n")
    .filter((line) => PI_RULES.some((name) => line.startsWith(`- **${name}.**`)))
    .join("\n"),
].join("\n\n")
