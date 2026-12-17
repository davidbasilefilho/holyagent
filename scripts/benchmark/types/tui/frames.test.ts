import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import {
  decodeDriverResult,
  type DriverResult,
  type Frame,
  frameProblems,
  PLACEHOLDER_TEXT,
  tuiGates,
  type VisionRun,
} from "./frames.ts"
import { TUI_SIZES } from "./spec.ts"

/** A frame of `width` x `height` whose first row reads `text` and the rest is blank. */
const aFrame = (width: number, height: number, text: string, colour = "#ffffffff"): Frame => {
  const row = (content: string) => ({
    spans: [
      {
        text: content.padEnd(width).slice(0, width),
        width,
        fg: colour,
        bg: "#00000000",
        attributes: 0,
      },
    ],
  })
  const lines = Array.from({ length: height }, (_, index) => row(index === 0 ? text : ""))
  return {
    cols: width,
    rows: height,
    cursor: [0, 0],
    text: lines.map((line) => line.spans[0]?.text ?? "").join("\n"),
    lines,
  }
}

const LONG = "Tide timeline: Write the brief 09:00, Review the draft 10:00, Focus 25:00"

/** A sound result of a vision, which `change` may break. */
const aResult = (vision: number, change: (result: DriverResult) => DriverResult = (r) => r) =>
  change({
    vision,
    loaded: true,
    stills: TUI_SIZES.map((size) => ({
      width: size.width,
      height: size.height,
      frame: aFrame(size.width, size.height, `${LONG} vision ${vision}`),
      errors: [],
    })),
    interaction: {
      width: 120,
      height: 40,
      frames: [{ atMs: 0, step: 0, frame: aFrame(120, 40, LONG) }],
      errors: [],
    },
    errors: [],
  })

const allRuns = (change?: (result: DriverResult) => DriverResult): Array<VisionRun> =>
  [1, 2, 3, 4, 5].map((vision) => ({ vision, result: aResult(vision, change) }))

describe("a terminal frame", () => {
  test("of its terminal's size with plain text has no problem", () => {
    expect(frameProblems(aFrame(80, 24, LONG), 80, 24)).toEqual([])
  })

  test("of another size, or with a row that does not fill its width, is reported", () => {
    expect(frameProblems(aFrame(80, 23, LONG), 80, 24).join()).toContain("not 80x24")
    const short = aFrame(80, 24, LONG)
    const broken = {
      ...short,
      lines: [{ spans: [{ ...short.lines[0]!.spans[0]!, width: 79 }] }, ...short.lines.slice(1)],
    }
    expect(frameProblems(broken, 80, 24).join()).toContain("row 1 spans 79 cells")
  })

  test("with a control character, a printed escape sequence or a replacement character is garbage", () => {
    for (const [text, problem] of [
      ["before \u001b[31m after", "control character"],
      ["colour [38;2;255;0;0m leaked", "printed escape sequence"],
      ["mode [?1049h leaked", "printed escape sequence"],
      ["bad byte \uFFFD here", "replacement character"],
    ] as const)
      expect(frameProblems(aFrame(80, 24, text), 80, 24).join(), text).toContain(problem)
  })

  test("a task length in brackets is not taken for an escape sequence", () => {
    expect(frameProblems(aFrame(80, 24, "Write the brief [30m] [2h]"), 80, 24)).toEqual([])
  })
})

describe("the terminal gates", () => {
  test("five sound visions pass the runtime, frames and visions gates", () => {
    const gates = tuiGates(allRuns(), 5)
    expect([gates.runtime.status, gates.frames.status, gates.visions.status]).toEqual([
      "pass",
      "pass",
      "pass",
    ])
  })

  test("an error, a crashed size, a process that wrote nothing and a missing interaction fail runtime", () => {
    const runs = allRuns((result) =>
      result.vision === 2
        ? {
            ...result,
            stills: result.stills.map((still) =>
              still.width === 80
                ? { ...still, frame: null, errors: ["80x24: Error: boom"] }
                : still,
            ),
          }
        : result.vision === 3
          ? { ...result, errors: ["interaction step 6 (start the focus timer): console.error x"] }
          : result.vision === 4
            ? { ...result, interaction: null }
            : result,
    ).map((run) =>
      run.vision === 5 ? { vision: 5, result: "the renderer exited with code 1" } : run,
    )
    const gates = tuiGates(runs, 5)
    expect(gates.runtime.status).toBe("fail")
    const findings = gates.runtime.findings.join("\n")
    expect(findings).toContain("vision 2 80x24: Error: boom")
    expect(findings).toContain("vision 3 interaction step 6")
    expect(findings).toContain("vision 4: the interaction did not run")
    expect(findings).toContain("vision 5: the renderer exited with code 1")
    expect(gates.visions.findings.join("\n")).toContain("vision 2 at 80x24: did not render")
    expect(gates.visions.findings.join("\n")).toContain("vision 5: no frames")
  })

  test("a placeholder, too little text and identical visions fail the visions gate", () => {
    const placeholder = tuiGates(
      allRuns((result) =>
        result.vision === 1
          ? {
              ...result,
              stills: result.stills.map((still) => ({
                ...still,
                frame: aFrame(still.width, still.height, PLACEHOLDER_TEXT),
              })),
            }
          : result.vision === 2
            ? {
                ...result,
                stills: result.stills.map((still) => ({
                  ...still,
                  frame: aFrame(still.width, still.height, "Tide"),
                })),
              }
            : result,
      ),
      5,
    )
    expect(placeholder.visions.findings.join("\n")).toContain(
      "vision 1 at 80x24: still the starter placeholder",
    )
    expect(placeholder.visions.findings.join("\n")).toContain(
      "vision 2 at 80x24: only 4 characters",
    )
    const same = tuiGates(
      allRuns((result) => ({
        ...result,
        stills: result.stills.map((still) => ({
          ...still,
          frame: aFrame(still.width, still.height, LONG),
        })),
      })),
      5,
    )
    expect(same.visions.status).toBe("fail")
    expect(same.visions.findings.join("\n")).toContain(
      "visions 1 and 2 render identically at 160x50",
    )
  })

  test("garbage in a still or in the interaction fails the frames gate, each finding once", () => {
    const gates = tuiGates(
      allRuns((result) =>
        result.vision === 3
          ? {
              ...result,
              interaction: {
                width: 120,
                height: 40,
                errors: [],
                frames: [0, 100].map((atMs) => ({
                  atMs,
                  step: 0,
                  frame: aFrame(120, 40, "\u001b[0m stray"),
                })),
              },
            }
          : result,
      ),
      5,
    )
    expect(gates.frames.status).toBe("fail")
    expect(gates.frames.findings).toEqual([
      "vision 3 in the interaction: row 1 holds a control character",
    ])
  })
})

describe("the driver's result", () => {
  test("decodes strictly: an unknown field or a colour that is not #rrggbbaa is refused", async () => {
    const text = JSON.stringify(aResult(1))
    expect((await Effect.runPromise(decodeDriverResult("r", text))).stills).toHaveLength(3)
    for (const bad of [
      { ...aResult(1), extra: true },
      aResult(1, (result) => ({
        ...result,
        stills: result.stills.map((still) => ({ ...still, frame: aFrame(80, 24, "x", "red") })),
      })),
    ])
      expect(
        (await Effect.runPromise(Effect.flip(decodeDriverResult("r", JSON.stringify(bad)))))._tag,
      ).toBe("CaptureFailed")
  })
})
