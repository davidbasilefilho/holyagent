import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import {
  decodeDriverResult,
  desktopGates,
  type DriverResult,
  INTERACTION_STEPS,
  type Load,
  type VisionRun,
} from "./observations.ts"
import { DESKTOP_SIZES } from "./spec.ts"

const load = (width: number, height: number, overrides: Partial<Load> = {}): Load => ({
  width,
  height,
  actualWidth: width,
  actualHeight: height,
  screenshot: `captures/vision-1-${width}x${height}.png`,
  screenshotHash: `hash-${width}x${height}`,
  placeholder: false,
  textLength: 400,
  ink: 5000,
  ...overrides,
})

/** A vision that opened, painted at every size and raised nothing; `hash` tells the five apart. */
const sound = (vision: number, overrides: Partial<DriverResult> = {}): VisionRun => ({
  vision,
  result: {
    vision,
    opened: true,
    errors: [],
    loads: DESKTOP_SIZES.map((size) =>
      load(size.width, size.height, { screenshotHash: `vision-${vision}-${size.width}` }),
    ),
    steps: [],
    ...overrides,
  },
})

const fiveSound = () => [1, 2, 3, 4, 5].map((vision) => sound(vision))

describe("the desktop gates", () => {
  test("five sound visions pass all three", () => {
    const gates = desktopGates(fiveSound(), 10)
    expect(Object.values(gates).map((gate) => gate.status)).toEqual(["pass", "pass", "pass"])
  })

  test("an error the driver saw, and a driver that wrote nothing, fail runtime", () => {
    const runs = fiveSound()
    runs[1] = sound(2, { errors: ["load: console.error: boom", "load: console.error: boom"] })
    runs[2] = { vision: 3, result: "the driver exited with code 1 before it wrote its result" }
    const { runtime, visions } = desktopGates(runs, 10)
    expect(runtime.status).toBe("fail")
    expect(runtime.findings).toEqual([
      "vision 2: load: console.error: boom",
      "vision 3: the driver exited with code 1 before it wrote its result",
    ])
    expect(visions.findings).toContain("vision 3: no window")
  })

  test("a window of the wrong size or a blank one fails frames and nothing else", () => {
    const runs = fiveSound()
    runs[0] = sound(1, {
      loads: [
        load(800, 600, { actualWidth: 1000 }),
        load(1280, 800, { ink: 0 }),
        load(1680, 1050, { screenshotHash: "vision-1-1680" }),
      ],
    })
    const gates = desktopGates(runs, 10)
    expect(gates.frames.findings).toEqual([
      "vision 1 at 800x600: the window is 1000x600",
      "vision 1 at 1280x800: the window is blank (0 pixel(s) differ from its background)",
    ])
    expect(gates.runtime.status).toBe("pass")
    expect(gates.visions.status).toBe("pass")
  })

  test("a placeholder, little text, a missing size and identical visions fail visions", () => {
    const runs = fiveSound()
    runs[0] = sound(1, {
      loads: DESKTOP_SIZES.map((s) => load(s.width, s.height, { placeholder: true })),
    })
    runs[1] = sound(2, { loads: [load(800, 600, { textLength: 3 })] })
    runs[3] = sound(4, {
      loads: DESKTOP_SIZES.map((s) => load(s.width, s.height, { screenshotHash: "same" })),
    })
    runs[4] = sound(5, {
      loads: DESKTOP_SIZES.map((s) => load(s.width, s.height, { screenshotHash: "same" })),
    })
    const findings = desktopGates(runs, 10).visions.findings
    expect(findings).toContain("vision 1 at 1280x800: still the starter placeholder")
    expect(findings).toContain("vision 2 at 800x600: only 3 characters of text")
    expect(findings).toContain("vision 2 at 1280x800: did not render")
    expect(findings).toContain("visions 4 and 5 render identically at 1680x1050")
  })
})

describe("the driver's result", () => {
  test("decodes strictly: a field it does not know is refused", async () => {
    const good = { vision: 1, opened: true, errors: [], loads: [], steps: [] }
    await Effect.runPromise(decodeDriverResult("result.json", JSON.stringify(good)))
    const bad = await Effect.runPromise(
      Effect.flip(decodeDriverResult("result.json", JSON.stringify({ ...good, extra: 1 }))),
    )
    expect(bad._tag).toBe("CaptureFailed")
  })

  test("the scripted interaction opens on a first step and returns the window to its size", () => {
    expect(INTERACTION_STEPS[0]?.label).toBe("open")
    expect(INTERACTION_STEPS.at(-1)).toMatchObject({ kind: "resize", width: 1280, height: 800 })
  })
})
