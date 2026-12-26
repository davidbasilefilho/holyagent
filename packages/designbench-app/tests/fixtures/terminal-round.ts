/**
 * A small terminal (`tui`) round the exporter and the site are tested on: two conditions, two
 * visions rendered at 80x24, 120x40 and 160x50, one scripted interaction each, and a judge's
 * scores. It is written, never stored, so every file is encoded by the benchmark's own schemas and
 * cannot drift from them. `bun tests/fixtures/terminal-round.ts <rounds folder>` writes it for a
 * preview.
 */
import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import { deflateSync } from "node:zlib"

import { Effect } from "effect"

import { CRITERION_IDS } from "../../../../scripts/benchmark/rubrics/web-v1.ts"
import { encodeCapture, encodeManifest } from "../../../../scripts/benchmark/schema.ts"
import type {
  CaptureFile,
  CaptureReport,
  Condition,
  Manifest,
  Screenshot,
} from "../../../../scripts/benchmark/schema.ts"
import { GROUP_IDS } from "../../../../scripts/benchmark/scores.ts"
import type { Frame, Span } from "../../../../scripts/benchmark/types/tui/frames.ts"
import { TUI_GATES, TUI_SIZES } from "../../../../scripts/benchmark/types/tui/spec.ts"

/** The round's name. */
export const FIXTURE_ROUND = "2026-12-tui-1"

/** The visions the fixture holds frames for. */
export const FIXTURE_VISIONS = [1, 2] as const

/** The cell of a terminal as OpenTUI draws it: its text, how many columns it takes and its style. */
interface Cell {
  text: string
  width: number
  fg: string
  bg: string
  attributes: number
}

const DEFAULT = "#00000000"
const BOLD = 1
const DIM = 2
const ITALIC = 4
const UNDERLINE = 8
const INVERSE = 32

/** The colours of a vision: its accent, its panel and its muted text. */
const PALETTES = {
  1: { accent: "#5eead4ff", panel: "#0f2a2dff", muted: "#7a9a9aff", mark: "#f59e0bff" },
  2: { accent: "#f472b6ff", panel: "#2a1020ff", muted: "#a08090ff", mark: "#a3e635ff" },
} as const

const TASKS = [
  "Reply to Lena about the offsite",
  "Sketch the onboarding flow",
  "Read Shape Up, chapter 3",
  "Book the dentist",
  "Refactor the timer hook",
  "漢字 review with Aiko",
]

const BLOCKS = [
  { start: 9, length: 2, text: "Team standup" },
  { start: 11, length: 3, text: "Draft Q1 roadmap" },
  { start: 15, length: 2, text: "Lunch walk" },
]

/** One frame of a vision at a size, built cell by cell so its spans add up exactly. */
const frameOf = (vision: 1 | 2, cols: number, rows: number, flip: boolean): Frame => {
  const palette = PALETTES[flip ? (vision === 1 ? 2 : 1) : vision]
  const grid: Array<Array<Cell>> = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({
      text: " ",
      width: 1,
      fg: DEFAULT,
      bg: DEFAULT,
      attributes: 0,
    })),
  )
  const put = (
    x: number,
    y: number,
    text: string,
    style: Partial<Pick<Cell, "fg" | "bg" | "attributes">> = {},
  ) => {
    let column = x
    for (const glyph of text) {
      const wide = /[\u3000-\u9fff]/.test(glyph)
      const row = grid[y]
      if (row === undefined || column + (wide ? 2 : 1) > cols) return
      row[column] = {
        text: glyph,
        width: wide ? 2 : 1,
        fg: DEFAULT,
        bg: DEFAULT,
        attributes: 0,
        ...style,
      }
      if (wide) row[column + 1] = { text: "", width: 0, fg: DEFAULT, bg: DEFAULT, attributes: 0 }
      column += wide ? 2 : 1
    }
  }
  const fill = (x: number, y: number, width: number, bg: string) => {
    for (let column = x; column < Math.min(cols, x + width); column += 1) {
      const cell = grid[y]?.[column]
      if (cell !== undefined) cell.bg = bg
    }
  }
  const box = (x: number, y: number, width: number, height: number, title: string) => {
    put(x, y, `┌${"─".repeat(width - 2)}┐`, { fg: palette.muted })
    for (let row = 1; row < height - 1; row += 1) {
      put(x, y + row, "│", { fg: palette.muted })
      put(x + width - 1, y + row, "│", { fg: palette.muted })
    }
    put(x, y + height - 1, `└${"─".repeat(width - 2)}┘`, { fg: palette.muted })
    put(x + 2, y, ` ${title} `, { fg: palette.accent, attributes: BOLD })
  }

  fill(0, 0, cols, palette.panel)
  put(1, 0, vision === 1 ? "Tide" : "Tide  / ledger", {
    fg: palette.accent,
    bg: palette.panel,
    attributes: BOLD,
  })
  put(cols - 18, 0, "Tue 15 Dec  09:41", { fg: palette.muted, bg: palette.panel })

  const list = Math.min(36, Math.floor(cols * 0.4))
  box(0, 1, list, rows - 2, "Unscheduled")
  TASKS.slice(0, Math.max(2, Math.floor((rows - 4) / 2))).forEach((task, index) => {
    const y = 3 + index * 2
    const selected = index === 1
    if (selected) fill(1, y, list - 2, palette.accent)
    put(2, y, selected ? "▸ " : "  ", {
      fg: selected ? "#000000ff" : palette.accent,
      bg: selected ? palette.accent : DEFAULT,
    })
    put(4, y, task.slice(0, list - 7), {
      fg: selected ? "#000000ff" : DEFAULT,
      bg: selected ? palette.accent : DEFAULT,
      attributes: selected ? BOLD : 0,
    })
    put(4, y + 1, `${(index + 1) * 15} min`, { fg: palette.muted, attributes: DIM })
  })

  box(list, 1, cols - list, rows - 2, "Timeline")
  const span = Math.min(rows - 5, 15)
  for (let hour = 0; hour < span; hour += 1) {
    const y = 2 + hour
    put(list + 2, y, `${String(8 + hour).padStart(2, "0")}:00`, { fg: palette.muted })
  }
  for (const block of BLOCKS) {
    const top = 2 + block.start - 8
    if (top + block.length > rows - 3) continue
    for (let row = 0; row < block.length; row += 1)
      fill(list + 9, top + row, cols - list - 11, palette.mark)
    put(list + 10, top, block.text, { fg: "#000000ff", bg: palette.mark, attributes: BOLD })
    if (block.length > 1)
      put(list + 10, top + 1, "focused 20 min", {
        fg: "#000000ff",
        bg: palette.mark,
        attributes: ITALIC,
      })
  }

  put(1, rows - 1, "↑↓ move", { fg: palette.muted })
  put(10, rows - 1, "enter pick up", { fg: palette.muted })
  put(25, rows - 1, "space timer", { fg: palette.muted, attributes: UNDERLINE })
  put(38, rows - 1, " w review ", { fg: palette.accent, attributes: INVERSE })

  const lines = grid.map((row) => {
    const spans: Array<Span> = []
    for (const cell of row) {
      if (cell.width === 0) continue
      const last = spans.at(-1)
      if (
        last !== undefined &&
        last.fg === cell.fg &&
        last.bg === cell.bg &&
        last.attributes === cell.attributes
      )
        spans[spans.length - 1] = {
          ...last,
          text: last.text + cell.text,
          width: last.width + cell.width,
        }
      else
        spans.push({
          text: cell.text,
          width: cell.width,
          fg: cell.fg,
          bg: cell.bg,
          attributes: cell.attributes,
        })
    }
    return { spans }
  })
  return {
    cols,
    rows,
    cursor: [cols - 1, rows - 1],
    text: lines
      .map((line) =>
        line.spans
          .map((entry) => entry.text)
          .join("")
          .trimEnd(),
      )
      .join("\n"),
    lines,
  }
}

const crc32 = (bytes: Uint8Array) => Bun.hash.crc32(bytes)
const chunk = (type: string, data: Uint8Array) => {
  const body = new Uint8Array(4 + data.length)
  body.set(new TextEncoder().encode(type))
  body.set(data, 4)
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(body, 4)
  view.setUint32(8 + data.length, crc32(body))
  return out
}

/** The pixels each cell takes in a fixture picture. */
const PIXELS = { x: 6, y: 12 } as const

/**
 * A picture of a frame as a PNG, a block of pixels for each cell: bright where there is text, else
 * the cell's background. It stands in for the Geist Mono render the real capture stores.
 */
const pictureOf = (frame: Frame): Uint8Array => {
  const width = frame.cols * PIXELS.x
  const stride = width * 3 + 1
  const raw = new Uint8Array(stride * frame.rows * PIXELS.y)
  frame.lines.forEach((line, row) => {
    const pixels: Array<number> = []
    for (const span of line.spans)
      for (let cell = 0; cell < span.width; cell += 1) {
        const glyph = span.text.trim() !== ""
        const colour = glyph ? span.fg : span.bg
        const rgb = !colour.endsWith("00")
          ? [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
          : glyph
            ? [255, 255, 255]
            : [0, 0, 0]
        for (let dx = 0; dx < PIXELS.x; dx += 1) pixels.push(...rgb)
      }
    for (let dy = 0; dy < PIXELS.y; dy += 1) raw.set(pixels, (row * PIXELS.y + dy) * stride + 1)
  })
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, frame.rows * PIXELS.y)
  header.set([8, 2, 0, 0, 0], 8)
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array()),
  ]
  const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    png.set(part, offset)
    offset += part.length
  }
  return png
}

const write = async (path: string, data: string | Uint8Array) => {
  await mkdir(dirname(path), { recursive: true })
  await Bun.write(path, data)
}

const SHA = "a".repeat(64)

const manifestOf = (condition: Condition, round: string, later: boolean): Manifest => ({
  schemaVersion: 1,
  runId: `${condition}-tui-r1`,
  round,
  condition,
  cell: {
    holyagent:
      condition === "baseline"
        ? "none"
        : { version: "0.5.1", commit: "9d43f74599c5b3847f13014546a58dee65d342b0" },
    harness: { name: "claude-code", version: "2.1.347" },
    model: "opus",
    effort: "high",
    type: "tui",
    promptVersion: "tide-tui-v1",
    starterVersion: "tui-v1",
    repeat: 1,
  },
  hashes: {
    prompt: SHA,
    starter: SHA,
    ...(condition === "baseline" ? { frontendDesign: SHA } : {}),
  },
  startedAt: later ? "2026-12-18T09:00:00Z" : "2026-12-17T09:00:00Z",
  endedAt: later ? "2026-12-18T09:41:00Z" : "2026-12-17T09:41:00Z",
  exit: { status: "completed", code: 0 },
  turns: 31,
  tokens: { input: 40, output: 9000, cacheCreation: 30000, cacheRead: 2000000 },
  costUsd: 18.5,
  attempts: [],
})

const SIZE_NAMES = TUI_SIZES.map((size) => ({ ...size, name: `${size.width}x${size.height}` }))

/** Writes one run: its manifest, capture report, frames, pictures and interaction. */
const writeRun = async (
  rounds: string,
  condition: Condition,
  round: string,
  flip: boolean,
  later: boolean,
) => {
  const dir = join(rounds, round, condition)
  const screenshots: Array<Screenshot> = []
  const files: Array<CaptureFile> = []
  for (const vision of FIXTURE_VISIONS)
    for (const size of SIZE_NAMES) {
      const frame = frameOf(vision, size.width, size.height, flip)
      const name = `vision-${vision}-${size.name}`
      await write(join(dir, `captures/frames/${name}.json`), JSON.stringify(frame))
      await write(join(dir, `captures/${name}.png`), pictureOf(frame))
      const cells = { width: size.width, height: size.height, unit: size.unit } as const
      screenshots.push({ vision, ...cells, file: `captures/${name}.png` })
      files.push({ kind: "frame", vision, size: cells, file: `captures/frames/${name}.json` })
    }
  const interaction = SIZE_NAMES[1]
  if (interaction !== undefined)
    for (const vision of FIXTURE_VISIONS) {
      const frames = [0, 1, 2].map((step) => ({
        atMs: step * 400,
        step,
        frame: frameOf(vision, interaction.width, interaction.height, flip),
      }))
      await write(
        join(dir, `captures/interaction/vision-${vision}.json`),
        JSON.stringify({
          width: interaction.width,
          height: interaction.height,
          steps: [{ label: "open", keys: [] }],
          frames,
        }),
      )
      const cells = { width: interaction.width, height: interaction.height, unit: "cell" } as const
      files.push({
        kind: "interaction",
        vision,
        size: cells,
        file: `captures/interaction/vision-${vision}.json`,
      })
      await write(
        join(dir, `captures/interaction/vision-${vision}-step-1.png`),
        pictureOf(frameOf(vision, interaction.width, interaction.height, flip)),
      )
      files.push({
        kind: "interaction-step",
        vision,
        size: cells,
        label: "open",
        file: `captures/interaction/vision-${vision}-step-1.png`,
      })
    }
  const gate = (id: string, failing: boolean) => ({
    status: failing ? ("fail" as const) : ("pass" as const),
    summary: failing ? "1 problem(s) with the frames" : `${id} passed`,
    findings: failing ? ["vision 2 at 80x24: row 24 spans 79 cells, not 80"] : [],
    durationMs: 1200,
  })
  const report: CaptureReport = {
    schemaVersion: 1,
    runId: `${condition}-tui-r1`,
    type: "tui",
    startedAt: "2026-12-17T09:41:00Z",
    endedAt: "2026-12-17T09:43:00Z",
    gates: Object.fromEntries(
      TUI_GATES.map((entry) => [
        entry.id,
        gate(entry.id, condition === "baseline" && entry.id === "frames"),
      ]),
    ),
    screenshots,
    files,
  }
  await write(
    join(dir, "manifest.json"),
    await Effect.runPromise(encodeManifest(manifestOf(condition, round, later))),
  )
  await write(join(dir, "capture.json"), await Effect.runPromise(encodeCapture(report)))
}

/** How the fixture's judge scored: each criterion (`tui-v1`) or each group (`tui-v2`). */
export type Judged = "criterion" | "group"

const judgeScores = (runId: string, base: number, judged: Judged) => ({
  runId,
  visions: [1, 2, 3, 4, 5].map((vision) => {
    const score = (index: number) =>
      vision > FIXTURE_VISIONS.length ? 0 : base + ((index * 50) % 250)
    return {
      vision,
      ...(judged === "group"
        ? {
            groups: Object.fromEntries(
              GROUP_IDS.map((id, index) => [
                id,
                { score: score(index), note: `${id} read at 80x24, 120x40 and 160x50` },
              ]),
            ),
          }
        : {
            criteria: Object.fromEntries(
              CRITERION_IDS.map((id, index) => [
                id,
                { score: score(index), note: `${id} read at 80x24, 120x40 and 160x50` },
              ]),
            ),
          }),
      elementNotes:
        vision === 1
          ? [
              {
                id: "point-1",
                element: "Timeline hours",
                criterion: judged === "group" ? "arrangement" : "layout",
                note: "At 80x24 the timeline loses its last hours behind the footer.",
                sizes: ["80x24"],
                rank: 1,
              },
            ]
          : [],
    }
  }),
})

/**
 * Writes the fixture round under `rounds`: `<rounds>/<round>/{baseline,holyagent}` and its judge's
 * scores. The baseline's `frames` gate fails, so a viewer shows a failing finding, and it draws the
 * other palette than HolyAgent does. `flip` makes a later round with the palettes swapped, so two
 * rounds differ when they are compared. `judged` makes the judge score each group on `tui-v2`
 * instead of each criterion on `tui-v1`.
 */
export const writeTerminalRound = async (
  rounds: string,
  options: { readonly round?: string; readonly flip?: boolean; readonly judged?: Judged } = {},
) => {
  const round = options.round ?? FIXTURE_ROUND
  const flip = options.flip ?? false
  const judged = options.judged ?? "criterion"
  await writeRun(rounds, "baseline", round, !flip, flip)
  await writeRun(rounds, "holyagent", round, flip, flip)
  await write(
    join(rounds, round, "judge/scores.json"),
    JSON.stringify({
      schemaVersion: 1,
      category: "tui",
      rubric: judged === "group" ? "tui-v2" : "tui-v1",
      evaluator: { kind: "judge", id: "blinded-judge-fixture", blind: true },
      runs: [
        judgeScores("baseline-tui-r1", 500, judged),
        judgeScores("holyagent-tui-r1", 650, judged),
      ],
    }),
  )
}

if (import.meta.main) {
  const target = Bun.argv[2]
  if (target === undefined) throw new Error("usage: bun terminal-round.ts <rounds folder>")
  await writeTerminalRound(target)
  await writeTerminalRound(target, { round: "2026-12-tui-2", flip: true })
}
