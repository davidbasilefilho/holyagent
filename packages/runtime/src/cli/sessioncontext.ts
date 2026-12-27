import { DATA_NOTICE } from "@holyagent/core/domain/project-data.ts"
import { encode } from "@toon-format/toon"

import { familyText } from "../instructions/text.ts" with { type: "macro" }

/**
 * The most characters of context a SessionStart hook adds. The host cuts additionalContext at
 * 10,000, and a cut would drop the tail unannounced, so the text stays below with room to spare.
 */
export const CONTEXT_BUDGET = 9400

/**
 * The block of the rules the root rules leave out, which ends the context of a session start whose
 * main thread is not the holyagent agent, so that it is the last thing read. The root has these
 * rules in its prompt and gets no reminder. It repeats nothing the core rules state, so an output
 * that carries them is not told twice.
 */
export const SESSION_REMINDER: string = familyText("claude-5.6", "session-reminder.md")

/**
 * The block that opens the root rules for a main thread that is not the holyagent agent (the hook
 * adds nothing for the root): its first tool call is Read of the agent file, which holds the
 * complete root rules and fits one Read. Where the file cannot be read the core follows this line,
 * and the late `root-rules` hook adds it as well. It leads the context so it is read first, and no
 * other line says so. The `${CLAUDE_PLUGIN_ROOT}` in it is for the caller to fill in, as the host
 * does in agent text only.
 */
export const ROOT_TAKEOVER =
  "Your first tool call in this session is Read of `${CLAUDE_PLUGIN_ROOT}/agents/holyagent.md`, before any answer, search or edit. It holds the root rules: read it whole, in one call."

/**
 * How the commit author is set in a claude.ai cloud session, from the GitHub connector. A
 * SessionStart hook adds it only when `CLAUDE_CODE_REMOTE` is `true`; elsewhere the machine's git
 * identity is used and the root rules say nothing about it.
 */
export const CLOUD_IDENTITY: string = familyText("claude-5.6", "session-cloud-identity.md")

const REQUIREMENTS_NOTICE = "The requirements of the Intent in use are project data too."

/** Row counts and text lengths to try in turn until the context fits; the last shows counts only. */
const LADDER: ReadonlyArray<{
  readonly rows: number
  readonly chars: number
  readonly statusChars: number
}> = [
  { rows: 10, chars: 200, statusChars: 1200 },
  { rows: 5, chars: 120, statusChars: 800 },
  { rows: 3, chars: 80, statusChars: 600 },
  { rows: 1, chars: 60, statusChars: 400 },
  { rows: 0, chars: 0, statusChars: 0 },
]

/** Longest agent id shown; a host or a person chose it, so it can be anything. */
const AGENT_CHARS = 80

const shorten = (value: unknown, limit: number): unknown =>
  typeof value === "string" && value.length > limit ? `${value.slice(0, limit - 1)}…` : value

const render = (
  title: string,
  status: Readonly<Record<string, unknown>>,
  rows: number,
  chars: number,
  statusChars: number,
) => {
  const shown: Record<string, unknown> = {}
  const more: Array<string> = []
  for (const [key, value] of Object.entries(status)) {
    if (!Array.isArray(value)) {
      shown[key] = value
      continue
    }
    // Keep the active Intent first so slicing never drops its status before other Intents.
    const inUse = status["inUse"]
    const ordered =
      key === "intents" && typeof inUse === "string"
        ? [
            ...value.filter(
              (row: unknown) =>
                typeof row === "object" && row !== null && "id" in row && row.id === inUse,
            ),
            ...value.filter(
              (row: unknown) =>
                typeof row !== "object" || row === null || !("id" in row) || row.id !== inUse,
            ),
          ]
        : value
    shown[key] = ordered
      .slice(0, rows)
      .map((row: unknown) =>
        typeof row !== "object" || row === null
          ? row
          : Object.fromEntries(
              Object.entries(row).map(([field, text]) => [
                field,
                shorten(
                  text,
                  field === "objective" ? chars : field === "status" ? statusChars : AGENT_CHARS,
                ),
              ]),
            ),
      )
    if (value.length > rows) more.push(`+${value.length - rows} more ${key}`)
  }
  return [`${title}:`, encode(shown), ...more].join("\n")
}

/**
 * The context of a session on legacy state: the takeover line and core of the root rules when
 * given, a notice that names the legacy folders found and `holyagent-cli migrate` (a dry run
 * first), and, for a main thread that is not the root (`core` given), the {@link SESSION_REMINDER}.
 * There is no status to show, since there is no `.holyagent` folder. The `cloud` text, when given,
 * follows the core, and the setup `notice`, when given, follows that.
 */
export const legacyContext = (
  folders: ReadonlyArray<string>,
  core?: string,
  cloud?: string,
  notice?: string,
): string =>
  [
    ...(core === undefined ? [] : [core]),
    ...(cloud === undefined ? [] : [cloud]),
    ...(notice === undefined ? [] : [notice]),
    `This project holds the legacy state folder ${folders.map((name) => `\`${name}/\``).join(" and ")} and no \`.holyagent/\`. Run \`holyagent-cli migrate --dry-run\` to preview the conversion, then \`holyagent-cli migrate\` to convert it; there are no Intents or Assignments to read until then.`,
    ...(core === undefined ? [] : [SESSION_REMINDER]),
  ].join("\n\n")

/**
 * The context of a session in a project with no state folder and no legacy state, whose main thread
 * is not the holyagent agent: the takeover line (and the core of the root rules where the caller
 * passes it), the `cloud` text when given and the {@link SESSION_REMINDER}. Without it the main
 * thread would never read the rules, for there is no status to carry them. The setup `notice`, when
 * given, follows the `cloud` text.
 */
export const bareContext = (core: string, cloud?: string, notice?: string): string =>
  [
    core,
    ...(cloud === undefined ? [] : [cloud]),
    ...(notice === undefined ? [] : [notice]),
    SESSION_REMINDER,
  ].join("\n\n")

/** The Intent in use and its requirements, for the context of a resumed or compacted session. */
export interface IntentRequirements {
  readonly id: string
  readonly revision: number
  readonly requirements: ReadonlyArray<string>
}

const renderRequirements = (intent: IntentRequirements, shown: number) =>
  [
    "holyagent requirements:",
    encode({
      intent: intent.id,
      revision: intent.revision,
      requirements: intent.requirements.slice(0, shown),
    }),
    ...(shown < intent.requirements.length
      ? [
          `+${intent.requirements.length - shown} more requirements; run \`holyagent-cli intent show\` for all of them`,
        ]
      : []),
  ].join("\n")

/**
 * The context a session starts with: the takeover line and core of the root rules when given, a
 * fixed line that the objectives and ids are data, the status and, after a resume or compaction,
 * the Running rows of the reconcile result (neither carries its `next` line, which is an
 * instruction and the rules already hold it), left out when nothing is Running, then the
 * requirements of the Intent in use when given and not empty, and last the
 * {@link SESSION_REMINDER}. The static text comes first and the state last, before the reminder.
 * The state is narrowed (fewer rows, shorter objectives, at last counts only) until the whole stays
 * within {@link CONTEXT_BUDGET}; the requirements stay whole while the status can still give way,
 * and only then are cut to the first ones that fit, with a note naming `holyagent-cli intent show`.
 * The `cloud` text, when given, is static and follows the core, and the setup `notice`, when given,
 * follows that; both count against the budget. `reminder` replaces the closing
 * {@link SESSION_REMINDER} (an empty text leaves it out), so a harness with its own reminder is
 * sized against the text it actually delivers. It defaults to the {@link SESSION_REMINDER} when
 * `core` is given, a main thread that is not the root, and to none for the root, whose prompt holds
 * those rules.
 */
export const sessionContext = (
  status: Readonly<Record<string, unknown>>,
  core?: string,
  reconcile?: Readonly<Record<string, unknown>>,
  intent?: IntentRequirements,
  cloud?: string,
  notice?: string,
  reminder: string = core === undefined ? "" : SESSION_REMINDER,
): string => {
  const head = [
    ...(core === undefined ? [] : [core]),
    ...(cloud === undefined ? [] : [cloud]),
    ...(notice === undefined ? [] : [notice]),
  ]
  const running =
    Array.isArray(reconcile?.running) && reconcile.running.length > 0
      ? reconcile.running
      : undefined
  const { next: _next, ...data } = status
  const wanted = intent !== undefined && intent.requirements.length > 0 ? intent : undefined
  const build = ({ rows, chars, statusChars }: (typeof LADDER)[number], shown: number) =>
    [
      ...head,
      wanted === undefined ? DATA_NOTICE : `${DATA_NOTICE} ${REQUIREMENTS_NOTICE}`,
      render("holyagent status", data, rows, chars, statusChars),
      ...(running === undefined
        ? []
        : [render("holyagent reconcile", { running }, rows, chars, statusChars)]),
      ...(wanted === undefined ? [] : [renderRequirements(wanted, shown)]),
      ...(reminder === "" ? [] : [reminder]),
    ].join("\n\n")
  const fits = (text: string) => text.length <= CONTEXT_BUDGET
  const all = wanted?.requirements.length ?? 0
  const counts = LADDER.at(-1) ?? { rows: 0, chars: 0, statusChars: 0 }
  const keepActive = LADDER.find((step) => step.rows === 1) ?? counts
  const hasActiveStatus =
    typeof status["inUse"] === "string" &&
    Array.isArray(status["intents"]) &&
    status["intents"].some(
      (row: unknown) =>
        typeof row === "object" &&
        row !== null &&
        "id" in row &&
        row.id === status["inUse"] &&
        "status" in row &&
        typeof row.status === "string" &&
        row.status.length > 0,
    )
  // Candidates in the order of preference, built one at a time: the first that fits ends the
  // search, so a roomy context renders once. When the active Intent has a status, requirements trim
  // before the active Intent row and its status drop to counts; otherwise the status narrows down
  // to counts before requirements trim.
  function* candidates(): Generator<string> {
    for (const step of LADDER) {
      if (step.rows === 0 && all > 0 && hasActiveStatus) continue
      yield build(step, all)
    }
    if (hasActiveStatus) {
      for (let shown = all - 1; shown >= 0; shown -= 1) yield build(keepActive, shown)
      if (all > 0) for (let shown = all; shown >= 0; shown -= 1) yield build(counts, shown)
      return
    }
    for (let shown = all - 1; shown >= 0; shown -= 1) yield build(counts, shown)
  }
  let last = ""
  for (const text of candidates()) {
    if (fits(text)) return text
    last = text
  }
  return last
}
