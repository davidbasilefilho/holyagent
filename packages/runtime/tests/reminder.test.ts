import { describe, expect, test } from "bun:test"

import { parkIntent, remind, reminderText, type Touched } from "@holyagent/core/domain/reminder.ts"

import { assignment, intent, NOW, ok, project, refused, running, succeeded } from "./fixtures.ts"

const approval = { stops: 2, userAnswer: "yes, twice" }
const touched = (intents: Array<string>, assignments: Array<string> = []): Touched => ({
  intents,
  assignments,
})

describe("the items a reminder lists", () => {
  test("lists the Running Assignments of the session, and no other open record", () => {
    const state = project(
      [
        assignment({ id: "assignment-ready" }),
        running({ id: "assignment-running" }),
        succeeded({ id: "assignment-unaccepted" }),
        succeeded({ id: "assignment-accepted" }, 1),
        assignment({ id: "assignment-failed", state: "Failed", result: "no" }),
        running({ id: "assignment-other" }),
      ],
      [
        intent(),
        intent({ id: "intent-other" }),
        intent({ id: "intent-done", state: "Closed", closeReason: "x" }),
      ],
    )
    const found = remind(
      state,
      touched(
        ["intent-a", "intent-done"],
        [
          "assignment-ready",
          "assignment-running",
          "assignment-unaccepted",
          "assignment-accepted",
          "assignment-failed",
        ],
      ),
      {},
    )
    expect(found.assignments.map((row) => row.id)).toEqual(["assignment-running"])
    expect(found).not.toHaveProperty("intents")
  })

  test("removes control, format and tag characters from the listed objectives", () => {
    const hidden = "\u0007\u202E\u200B\u2066\uFEFF\u{E0041}\u{E007F}\u{E0001}"
    const text = reminderText(
      remind(
        project([running({ objective: `Build${hidden}\nit\tnow${hidden}` })], [intent()]),
        touched(["intent-a"], ["assignment-a"]),
        {},
      ),
    )
    expect(text).toContain("Worker.implementation: Build it now")
    for (const char of hidden) expect(text).not.toContain(char)
  })
})

describe("snooze and park transitions", () => {
  test("park keeps the reason and the answer, replaces a snooze and is refused twice", () => {
    const snoozed = project([], [intent({ snooze: { ...approval, at: NOW } })])
    const parked = ok(
      parkIntent(snoozed, "intent-a", { reason: "blocked", userAnswer: "ok" }, NOW),
    ).intent
    expect(parked.parked).toEqual({ reason: "blocked", userAnswer: "ok", at: NOW })
    expect(parked.snooze).toBeUndefined()
    const again = parkIntent(
      project([], [parked]),
      "intent-a",
      { reason: "b", userAnswer: "ok" },
      NOW,
    )
    expect(refused(again)._tag).toBe("InvalidTransition")
    expect(
      refused(parkIntent(snoozed, "intent-a", { reason: "blocked", userAnswer: "" }, NOW))._tag,
    ).toBe("InvalidDraft")
  })
})
