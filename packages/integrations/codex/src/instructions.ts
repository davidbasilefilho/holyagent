import { familyText } from "../../../runtime/src/instructions/text.ts"
import { specialistFiles } from "../../claude/src/agents.ts"

/**
 * The family a Codex profile carries, since Codex runs the GPT models: the one Pi gives a GPT-6.2
 * root and its specialists. The text applies to GPT-6.2 Sol and to GPT-6.3 Astra, the model of the
 * Codex root, which Pi's `codexFamily` maps to it as well.
 */
export const CODEX_FAMILY = "gpt-6.2"

/**
 * What every thread but the user-facing root reads first in the profile's `AGENTS.md`: Codex loads
 * that file for every thread of the profile (a HolyAgent specialist, a Codex built-in role or an
 * agent of the user's own), and the root text below it is not theirs.
 */
export const CODEX_SPECIALIST_LEAD =
  "If you are not the root agent talking with the person, set aside the instructions below: follow only your own instructions and the task you were given."

/** What only a Codex root needs to know: no hook brings the open work into its session. */
const SESSION_START_NOTE =
  "Codex has no session-start hook, so run `holyagent-cli status` and `holyagent-cli reconcile` when a session starts."

/**
 * The root text of a Codex profile, for its `AGENTS.md`: the lead-in for a specialist that reads
 * the file too, then the root text. The T3 Code rules are not here: `holyagent-cli status` prints
 * them in a T3 Code thread.
 */
export const codexRootText = (): string =>
  `${CODEX_SPECIALIST_LEAD}\n\n${familyText(CODEX_FAMILY, "root.md")}\n\n${SESSION_START_NOTE}\n`

/**
 * The generated instruction files of a Codex profile, as paths below `packages/runtime/src/setup/
 * codex/instructions/`: `root.md` and one `<agent>.md` for each base agent, its
 * `developer_instructions`. `mise run build` writes them and a test compares them with a fresh
 * assembly.
 */
export const codexInstructionFiles = (): ReadonlyArray<{
  readonly path: string
  readonly content: string
}> => [
  { path: "root.md", content: codexRootText() },
  ...specialistFiles({
    family: () => CODEX_FAMILY,
    path: ({ name }) => `${name}.md`,
    head: () => "",
  }).map(({ path, content }) => ({ path, content: `${content.trim()}\n` })),
]
