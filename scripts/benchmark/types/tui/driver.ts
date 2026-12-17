/**
 * Renders one vision of a terminal run headless, inside the run's workspace, with the workspace's
 * own OpenTUI and Solid: the terminal capture (`capture.ts`) copies this file into the workspace,
 * runs `bun <copy> <request.json> <result.json>` there (so the workspace's `bunfig.toml` preload
 * gives the vision's TSX the Solid transform, as `bun run start` does) and removes the copy after.
 * It imports nothing of the repository: the request and the result are plain JSON, which the
 * capture decodes strictly (`frames.ts`).
 *
 * For each size it mounts the vision on OpenTUI's test renderer, lets it settle and keeps the frame
 * (the text and every span's colours and attributes). Then it mounts the vision once more at the
 * interaction size and plays the scripted keys, keeping a frame whenever the screen changed, with
 * its time. Every thrown error, uncaught exception, unhandled rejection and `console.error` is
 * kept, with where it happened. The result file is written after the vision loads, after each still
 * and after the interaction, so a hang or a crash later keeps what was seen before it.
 */
import { renameSync } from "node:fs"

import { testRender } from "@opentui/solid"
import { createComponent } from "solid-js"

interface Size {
  readonly width: number
  readonly height: number
}

interface Step {
  readonly label: string
  readonly keys: ReadonlyArray<string>
  readonly holdMs: number
}

interface Request {
  readonly vision: number
  readonly entry: string
  readonly sizes: ReadonlyArray<Size>
  readonly settleMs: number
  readonly sampleMs: number
  readonly interaction: Size & { readonly steps: ReadonlyArray<Step> }
}

type Setup = Awaited<ReturnType<typeof testRender>>

const [requestPath = "", resultPath = ""] = process.argv.slice(2)
// The capture wrote the request itself; it decodes the result strictly, so no check is repeated here.
const request = (await Bun.file(requestPath).json()) as Request

const errors: Array<string> = []
let where = "load"
const describe = (value: unknown) =>
  value instanceof Error ? `${value.name}: ${value.message}` : String(value)
process.on("uncaughtException", (error) => errors.push(`${where}: uncaught ${describe(error)}`))
process.on("unhandledRejection", (reason) =>
  errors.push(`${where}: unhandled rejection ${describe(reason)}`),
)
console.error = (...values: Array<unknown>) =>
  void errors.push(`${where}: console.error ${values.map(describe).join(" ")}`)

const hex = (ints: readonly [number, number, number, number]) =>
  `#${ints
    .map((value) =>
      Math.max(0, Math.min(255, Math.round(value)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`

const frameOf = (setup: Setup) => {
  const captured = setup.captureSpans()
  return {
    cols: captured.cols,
    rows: captured.rows,
    cursor: [captured.cursor[0], captured.cursor[1]],
    text: setup.captureCharFrame(),
    lines: captured.lines.map((line) => ({
      spans: line.spans.map((span) => ({
        text: span.text,
        width: span.width,
        fg: hex(span.fg.toInts()),
        bg: hex(span.bg.toInts()),
        attributes: span.attributes,
      })),
    })),
  }
}

/** Renders frames for `ms`, so timers and animations run, and returns the last one. */
const hold = async (setup: Setup, ms: number, sampleMs: number, each?: () => void) => {
  const end = performance.now() + ms
  for (;;) {
    await setup.renderOnce()
    each?.()
    if (performance.now() >= end) return
    await Bun.sleep(Math.min(sampleMs, Math.max(0, end - performance.now())))
  }
}

const press = (setup: Setup, key: string) => {
  const input = setup.mockInput
  if (key === "up" || key === "down" || key === "left" || key === "right") input.pressArrow(key)
  else if (key === "enter") input.pressEnter()
  else if (key === "escape") input.pressEscape()
  else if (key === "tab") input.pressTab()
  else if (key === "space") input.pressKey(" ")
  else input.pressKey(key)
}

const options = { consoleMode: "disabled", openConsoleOnError: false } as const

const loaded: unknown = await import(`${process.cwd()}/${request.entry}`).catch(
  (error: unknown) => {
    errors.push(`load: ${describe(error)}`)
    return undefined
  },
)
const Vision =
  typeof loaded === "object" &&
  loaded !== null &&
  "default" in loaded &&
  typeof loaded.default === "function"
    ? (loaded.default as () => never)
    : undefined
if (loaded !== undefined && Vision === undefined)
  errors.push(`load: ${request.entry} has no default export that is a component`)

const stills: Array<{ width: number; height: number; frame: unknown; errors: Array<string> }> = []
let interaction: unknown = null

/** Writes what is known so far, whole or not at all: the file is renamed into place. */
const save = async () => {
  const partial = `${resultPath}.partial`
  await Bun.write(
    partial,
    JSON.stringify({
      vision: request.vision,
      loaded: Vision !== undefined,
      stills,
      interaction,
      errors,
    }),
  )
  renameSync(partial, resultPath)
}

await save()
if (Vision !== undefined) {
  for (const size of request.sizes) {
    where = `${size.width}x${size.height}`
    const before = errors.length
    let frame: unknown = null
    let setup: Setup | undefined
    try {
      setup = await testRender(() => createComponent(Vision, {}), { ...size, ...options })
      await hold(setup, request.settleMs, request.sampleMs)
      frame = frameOf(setup)
    } catch (error) {
      errors.push(`${where}: ${describe(error)}`)
    } finally {
      setup?.renderer.destroy()
    }
    stills.push({ ...size, frame, errors: errors.splice(before) })
    await save()
  }
  const { steps, ...size } = request.interaction
  where = `interaction at ${size.width}x${size.height}`
  const before = errors.length
  const frames: Array<{ atMs: number; step: number; frame: unknown }> = []
  let setup: Setup | undefined
  try {
    setup = await testRender(() => createComponent(Vision, {}), { ...size, ...options })
    const started = performance.now()
    let last = ""
    for (const [index, step] of steps.entries()) {
      where = `interaction step ${index + 1} (${step.label})`
      const current = setup
      const keep = (always: boolean) => {
        const frame = frameOf(current)
        const key = JSON.stringify(frame)
        if (!always && key === last) return
        last = key
        frames.push({ atMs: Math.round(performance.now() - started), step: index, frame })
      }
      for (const key of step.keys) {
        press(current, key)
        await current.renderOnce()
      }
      await hold(current, step.holdMs, request.sampleMs, () => keep(false))
      if (frames.at(-1)?.step !== index) keep(true)
    }
  } catch (error) {
    errors.push(`${where}: ${describe(error)}`)
  } finally {
    setup?.renderer.destroy()
  }
  interaction = { ...size, frames, errors: errors.splice(before) }
}

await save()
process.exit(0)
