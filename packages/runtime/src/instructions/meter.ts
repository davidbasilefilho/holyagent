import {
  CLOUD_IDENTITY,
  CONTEXT_BUDGET,
  ROOT_TAKEOVER,
  SESSION_REMINDER,
} from "../cli/sessioncontext.ts"
import { PI_REMINDERS, piRootCore } from "../hooks/pi-context.ts"
import { CODEX_STARTUP_NOTE } from "../setup/codex/assets.ts"
import { ROOT_CORE } from "./claude-5.5/root-core.ts"
import type { Family, PiFamily } from "./families.ts"

/**
 * The harnesses that inject text at session start: Claude Code's hook, Pi's extension and the
 * startup note of the Codex profile.
 */
export type MeterHarness = "claude" | "pi" | "codex"

/**
 * The characters the budget tests keep free of static text so the session status has room: the
 * static parts stay within `CONTEXT_BUDGET - STATUS_HEADROOM` (`sessioncontext.test.ts`).
 */
export const STATUS_HEADROOM = 1000

/** One injected part and its size in characters, as `String.length` counts them. */
export interface MeterPart {
  /** `root core`, `takeover`, `cloud identity` or `session reminder`. */
  readonly part: string
  readonly chars: number
}

/** The injected parts of one family on one harness, with the budget they count against. */
export interface MeterRow {
  readonly family: Family
  readonly harness: MeterHarness
  readonly parts: ReadonlyArray<MeterPart>
  /** The parts joined with a blank line, as the context builders join them. */
  readonly total: number
  /** The cap on the whole context ({@link CONTEXT_BUDGET}). */
  readonly budget: number
  /**
   * What the static parts may use: the budget less {@link STATUS_HEADROOM}, or the whole budget for
   * a harness that injects no status (Codex).
   */
  readonly staticLimit: number
  /** `staticLimit` less `total`; negative when the static parts are over. */
  readonly remaining: number
  /** True while `total` is within `staticLimit`. */
  readonly withinLimit: boolean
}

/**
 * The placeholder of the plugin folder in Claude Code's text, which the hook fills from the
 * environment.
 */
const CLAUDE_ROOT_PLACEHOLDER = "${CLAUDE_PLUGIN_ROOT}"

/** What {@link contextMeter} returns. */
export interface ContextMeter {
  readonly budget: number
  readonly headroom: number
  /**
   * True when the Claude row was measured with the installed plugin folder in place of
   * `${CLAUDE_PLUGIN_ROOT}`, as the hook fills it; false when the folder is not known and the
   * placeholder was measured as it stands, which is shorter than any real path.
   */
  readonly claudeRootFilled: boolean
  readonly rows: ReadonlyArray<MeterRow>
}

const SEPARATOR = "\n\n"

// `reserved` is what the harness keeps free for the status it injects; Codex injects none.
const row = (
  family: Family,
  harness: MeterHarness,
  parts: ReadonlyArray<readonly [string, string]>,
  reserved = STATUS_HEADROOM,
): MeterRow => {
  const total = parts.map(([, text]) => text).join(SEPARATOR).length
  const staticLimit = CONTEXT_BUDGET - reserved
  return {
    family,
    harness,
    parts: parts.map(([part, text]) => ({ part, chars: text.length })),
    total,
    budget: CONTEXT_BUDGET,
    staticLimit,
    remaining: staticLimit - total,
    withinLimit: total <= staticLimit,
  }
}

// `PI_REMINDERS` is typed by every Pi family, so a family added there is metered without a list here.
const PI_FAMILIES = Object.keys(PI_REMINDERS) as ReadonlyArray<PiFamily>

/**
 * The size of each part a session start injects, for every family and harness, against the context
 * budget. Claude Code's hook adds the root core, the takeover line, the cloud identity (cloud
 * sessions only) and the session reminder; the meter counts all four, as `sessioncontext.test.ts`
 * does for its headroom check. Pi's extension adds a family's core, with its CLI command filled in
 * for `piRoot` (the installed package folder, whose length changes the size), and that family's
 * reminder; its `session` role gets both, so that is the row. Codex's profile carries the startup
 * note (the `AGENTS.md` of the Codex home) and no status, so its row keeps no headroom. On the
 * other two the status and the open-Intents notice come on top and are what the headroom is for.
 * The hook fills `${CLAUDE_PLUGIN_ROOT}` in the root core and the takeover line with the plugin
 * folder, so the Claude row uses `claudeRoot` for it when given and otherwise measures the
 * placeholder, which `claudeRootFilled` records. Pure: reads the same text the builders use.
 */
export const contextMeter = (piRoot: string, claudeRoot?: string): ContextMeter => {
  const fill = (text: string): string =>
    claudeRoot === undefined ? text : text.replaceAll(CLAUDE_ROOT_PLACEHOLDER, () => claudeRoot)
  return {
    budget: CONTEXT_BUDGET,
    headroom: STATUS_HEADROOM,
    claudeRootFilled: claudeRoot !== undefined,
    rows: [
      row("claude-5.5", "claude", [
        ["root core", fill(ROOT_CORE)],
        ["takeover", fill(ROOT_TAKEOVER)],
        ["cloud identity", CLOUD_IDENTITY],
        ["session reminder", SESSION_REMINDER],
      ]),
      ...PI_FAMILIES.map((family) =>
        row(family, "pi", [
          ["root core", piRootCore(piRoot, family)],
          ["session reminder", PI_REMINDERS[family]],
        ]),
      ),
      row("gpt-6.2", "codex", [["startup note", CODEX_STARTUP_NOTE]], 0),
    ],
  }
}

/** The meter as indented JSON, for a machine reader. */
export const renderMeterJson = (meter: ContextMeter): string => JSON.stringify(meter, null, 2)

const n = (value: number): string => value.toLocaleString("en-US")

/** The meter as plain text: one block per family and harness, each part's size and the room left. */
export const renderMeterText = (meter: ContextMeter): string =>
  [
    `Context budget ${n(meter.budget)} characters; the static parts keep ${n(meter.headroom)} free for the status where a status is injected (Codex injects none).`,
    ...(meter.claudeRootFilled
      ? []
      : [
          "The Claude row is measured with ${CLAUDE_PLUGIN_ROOT} unfilled (set CLAUDE_PLUGIN_ROOT to the plugin folder to measure the path the hook fills in).",
        ]),
    ...meter.rows.flatMap((entry) => [
      "",
      `${entry.family} on ${entry.harness}:`,
      ...entry.parts.map(({ part, chars }) => `  ${part}: ${n(chars)}`),
      `  static total: ${n(entry.total)} of ${n(entry.staticLimit)} (${entry.withinLimit ? `${n(entry.remaining)} left` : `${n(-entry.remaining)} over`})`,
    ]),
  ].join("\n")
