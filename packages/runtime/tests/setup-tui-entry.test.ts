import { describe, expect, test } from "bun:test"

import { createTestRenderer } from "@opentui/core/testing"
import { Effect } from "effect"

import { BACKGROUND_TIMEOUT_MS } from "../src/setup/tui/background.ts"
import { reviewOf } from "../src/setup/tui/session.ts"
import type { Review, TuiInput, TuiOutcome } from "../src/setup/tui/types.ts"
import { PREVIEW } from "./setup-tui-harness.ts"

// The harness registers the Solid transform, which the entry's JSX needs.
const { showSetup } = await import("../src/setup/tui/entry.tsx")

const input = (signals: Array<AbortSignal> = []): TuiInput => ({
  // COLORFGBG names the background, so the interface starts without waiting for the terminal.
  env: { TERM: "xterm-256color", COLORFGBG: "15;0" },
  offer: { t3: true, device: undefined, worktrees: true, capabilities: [], form: "normal" },
  initial: { worktrees: true, deviceAccess: false, capabilities: {} },
  dryRun: false,
  review: (choices): Promise<Review> => Promise.resolve(reviewOf(PREVIEW, choices)),
  apply: (_choices, signal) => {
    signals.push(signal)
    return new Promise(() => undefined)
  },
})

const timeout = (ms: number): Promise<"timeout"> => Bun.sleep(ms).then(() => "timeout")

// What the setup command sees: the outcome of the interface, or "timeout" when it never ends.
const outcomeOf = (run: Promise<TuiOutcome>) => Promise.race([run, timeout(1000)])

describe("showSetup when the renderer is destroyed", () => {
  test("ends as interrupted when the renderer was destroyed before the interface started", async () => {
    const { renderer } = await createTestRenderer({ width: 80, height: 24, exitOnCtrlC: false })
    renderer.destroy()
    const run = Effect.runPromise(showSetup(Effect.succeed(renderer), input()))
    expect(await outcomeOf(run)).toEqual({ _tag: "Interrupted" })
  })

  test("stops a running apply", async () => {
    const signals: Array<AbortSignal> = []
    const { renderer, mockInput } = await createTestRenderer({
      width: 80,
      height: 24,
      exitOnCtrlC: false,
    })
    const run = Effect.runPromise(showSetup(Effect.succeed(renderer), input(signals)))
    await Bun.sleep(20)
    // Focus Review choices, open the plan, then activate Apply.
    mockInput.pressKey("\u001B[F")
    mockInput.pressEnter()
    await Bun.sleep(20)
    mockInput.pressEnter()
    await Bun.sleep(20)
    expect(signals).toHaveLength(1)
    expect(signals[0]?.aborted).toBe(false)
    renderer.destroy()
    expect(await outcomeOf(run)).toEqual({ _tag: "Interrupted" })
    expect(signals[0]?.aborted).toBe(true)
  })
})

describe("showSetup on a terminal that is silent about its background", () => {
  test("shows the screen in the dark palette once the wait is over", async () => {
    const { renderer, captureCharFrame, renderOnce } = await createTestRenderer({
      width: 80,
      height: 24,
      exitOnCtrlC: false,
    })
    const input = {
      env: { TERM: "xterm-256color" },
      offer: { t3: true, device: undefined, worktrees: true, capabilities: [], form: "normal" },
      initial: { worktrees: true, deviceAccess: false, capabilities: {} },
      dryRun: false,
      review: () => Promise.reject(new Error("unused")),
      apply: () => new Promise<never>(() => undefined),
    }
    const run = Effect.runPromise(showSetup(Effect.succeed(renderer), input))
    await Bun.sleep(BACKGROUND_TIMEOUT_MS + 250)
    await renderOnce()
    expect(captureCharFrame()).toContain("HolyAgent  ·  setup")
    renderer.destroy()
    expect(await run).toEqual({ _tag: "Interrupted" })
  })
})
