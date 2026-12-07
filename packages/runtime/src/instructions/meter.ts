import {
  CLOUD_IDENTITY,
  CONTEXT_BUDGET,
  ROOT_TAKEOVER,
  SESSION_REMINDER,
} from "../cli/sessioncontext.ts"
import { piRootCore } from "../hooks/pi-context.ts"
import { ROOT_CORE } from "./claude-5.5/root-core.ts"
import type { Family, PiFamily } from "./families.ts"
import gpt62Reminder from "./gpt-6.2/session-reminder.md" with { type: "text" }
import gptReminder from "./gpt-6/session-reminder.md" with { type: "text" }
import kimiReminder from "./kimi-k3.1/session-reminder.md" with { type: "text" }
import { stripCitations } from "./skills.ts"

/** The harnesses that inject text at session start: Claude Code's hook and Pi's extension. */
export type MeterHarness = "claude" | "pi"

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
  /** What the static parts may use: the budget less {@link STATUS_HEADROOM}. */
  readonly staticLimit: number
  /** `staticLimit` less `total`; negative when the static parts are over. */
  readonly remaining: number
  /** True while `total` is within `staticLimit`. */
  readonly withinLimit: boolean
}

/** What {@link contextMeter} returns. */
export interface ContextMeter {
  readonly budget: number
  readonly headroom: number
  readonly rows: ReadonlyArray<MeterRow>
}

const SEPARATOR = "\n\n"

const row = (
  family: Family,
  harness: MeterHarness,
  parts: ReadonlyArray<readonly [string, string]>,
): MeterRow => {
  const total = parts.map(([, text]) => text).join(SEPARATOR).length
  const staticLimit = CONTEXT_BUDGET - STATUS_HEADROOM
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

const piReminders: Readonly<Record<PiFamily, string>> = {
  "kimi-k3.1": stripCitations(kimiReminder).trim(),
  "gpt-6": stripCitations(gptReminder).trim(),
  "gpt-6.2": stripCitations(gpt62Reminder).trim(),
}

const PI_FAMILIES: ReadonlyArray<PiFamily> = ["kimi-k3.1", "gpt-6", "gpt-6.2"]

/**
 * The size of each part a session start injects, for every family and harness, against the context
 * budget. Claude Code's hook adds the root core, the takeover line, the cloud identity (cloud
 * sessions only) and the session reminder; the meter counts all four, as `sessioncontext.test.ts`
 * does for its headroom check. Pi's extension adds a family's core, with its CLI command filled in
 * for `piRoot` (the installed package folder, whose length changes the size), and that family's
 * reminder; its `session` role gets both, so that is the row. The status and the open-Intents
 * notice come on top and are what the headroom is for. Pure: reads the same text the builders use.
 */
export const contextMeter = (piRoot: string): ContextMeter => ({
  budget: CONTEXT_BUDGET,
  headroom: STATUS_HEADROOM,
  rows: [
    row("claude-5.5", "claude", [
      ["root core", ROOT_CORE],
      ["takeover", ROOT_TAKEOVER],
      ["cloud identity", CLOUD_IDENTITY],
      ["session reminder", SESSION_REMINDER],
    ]),
    ...PI_FAMILIES.map((family) =>
      row(family, "pi", [
        ["root core", piRootCore(piRoot, family)],
        ["session reminder", piReminders[family]],
      ]),
    ),
  ],
})

/** The meter as indented JSON, for a machine reader. */
export const renderMeterJson = (meter: ContextMeter): string => JSON.stringify(meter, null, 2)

const n = (value: number): string => value.toLocaleString("en-US")

/** The meter as plain text: one block per family and harness, each part's size and the room left. */
export const renderMeterText = (meter: ContextMeter): string =>
  [
    `Context budget ${n(meter.budget)} characters; the static parts keep ${n(meter.headroom)} free for the status.`,
    ...meter.rows.flatMap((entry) => [
      "",
      `${entry.family} on ${entry.harness}:`,
      ...entry.parts.map(({ part, chars }) => `  ${part}: ${n(chars)}`),
      `  static total: ${n(entry.total)} of ${n(entry.staticLimit)} (${entry.withinLimit ? `${n(entry.remaining)} left` : `${n(-entry.remaining)} over`})`,
    ]),
  ].join("\n")
