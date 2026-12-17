/** @jsxImportSource react */
import { useQuery } from "@tanstack/react-query"
import type { CSSProperties, ReactNode } from "react"

import type { Frame, Span } from "../../../../scripts/benchmark/types/tui/frames.ts"
import { cn } from "../lib/cn.ts"
import { Block } from "./skeleton.tsx"

// A terminal frame is replayed the way `scripts/benchmark/types/tui/replay.ts` draws the pictures:
// each span is a box exactly as many cells wide as the renderer drew it, in its own colours and
// attributes, on a black terminal with white text. The attribute bits are OpenTUI's.
const BOLD = 1
const DIM = 2
const ITALIC = 4
const UNDERLINE = 8
const INVERSE = 32
const HIDDEN = 64
const STRIKETHROUGH = 128

const BACKGROUND = "#000000"
const FOREGROUND = "#ffffff"

/** A Geist Mono cell is 0.6 em wide, and a row is 1.25 em tall (16 by 20 px at a full-size cell). */
const CELL_WIDTH = 0.6
const ROW_HEIGHT = 1.25
/** The font size a frame is drawn at when there is room, and the smallest it is read at. */
const FULL_SIZE = 16
const LEAST_SIZE = 9.6

/** A colour is the terminal's default when its alpha byte is 00. */
const opaque = (colour: string) => !colour.endsWith("00")

/**
 * The style of one span: its colours with inversion, dimming and hiding applied, and its
 * attributes.
 */
const styleOf = (span: Span): CSSProperties => {
  let foreground = opaque(span.fg) ? span.fg : FOREGROUND
  let background = opaque(span.bg) ? span.bg : "transparent"
  if ((span.attributes & INVERSE) !== 0) {
    const swapped = background === "transparent" ? BACKGROUND : background
    background = foreground
    foreground = swapped
  }
  if ((span.attributes & DIM) !== 0)
    foreground = `color-mix(in srgb, ${foreground} 55%, ${background === "transparent" ? BACKGROUND : background})`
  if ((span.attributes & HIDDEN) !== 0) foreground = "transparent"
  const lines = [
    ...((span.attributes & UNDERLINE) !== 0 ? ["underline"] : []),
    ...((span.attributes & STRIKETHROUGH) !== 0 ? ["line-through"] : []),
  ]
  return {
    width: `${span.width}ch`,
    color: foreground,
    background,
    ...((span.attributes & BOLD) !== 0 ? { fontWeight: 700 } : {}),
    ...((span.attributes & ITALIC) !== 0 ? { fontStyle: "italic" } : {}),
    ...(lines.length > 0 ? { textDecoration: lines.join(" ") } : {}),
  }
}

/**
 * The geometry of a terminal of `cols` columns: how wide it is at a full-size and at the smallest
 * cell.
 */
const widthAt = (cols: number, size: number) => cols * CELL_WIDTH * size

/**
 * The room a terminal is drawn in. The frame fills the width it is given, down to a smallest cell
 * of 9.6 px; a narrower screen scrolls the terminal sideways, and the scroller takes focus so the
 * keyboard can scroll it. Its children size themselves from this box (`cqw`), so a split view over
 * two frames and a single frame fit the same way.
 */
export function TerminalViewport({
  cols,
  label,
  children,
  className,
}: {
  readonly cols: number
  readonly label: string
  readonly children: ReactNode
  readonly className?: string
}) {
  return (
    <div
      role="group"
      aria-label={label}
      tabIndex={0}
      className={cn(
        "overflow-x-auto rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        className,
      )}>
      <div
        className="mx-auto"
        style={{
          minWidth: `${widthAt(cols, LEAST_SIZE)}px`,
          maxWidth: `${widthAt(cols, FULL_SIZE)}px`,
          containerType: "inline-size",
        }}>
        {children}
      </div>
    </div>
  )
}

/**
 * A frame, cell for cell: rows of spans in Geist Mono at the size its viewport allows. It is a
 * block of real text, so it can be selected and read by a screen reader row by row.
 */
export function FrameGrid({ frame }: { readonly frame: Frame }) {
  return (
    <div
      className="overflow-hidden bg-black text-white"
      style={{
        fontFamily: "var(--font-mono)",
        fontVariantLigatures: "none",
        fontSize: `min(${FULL_SIZE}px, calc(100cqw / ${frame.cols * CELL_WIDTH}))`,
        lineHeight: ROW_HEIGHT,
        width: `${frame.cols}ch`,
      }}>
      {frame.lines.map((line, row) => (
        <div
          key={row}
          className="overflow-hidden whitespace-pre"
          style={{ height: `${ROW_HEIGHT}em` }}>
          {line.spans.map((span, index) => (
            <span
              key={index}
              className="inline-block overflow-hidden align-top"
              style={styleOf(span)}>
              {span.text}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

/**
 * The frame file at `url`, fetched once; the exporter checked its shape, so it is read as a
 * {@link Frame}.
 */
const useFrameFile = (url: string | undefined) =>
  useQuery({
    queryKey: ["designbench", "frame", url],
    enabled: url !== undefined,
    staleTime: Infinity,
    queryFn: async (): Promise<Frame> => {
      const response = await fetch(url ?? "")
      if (!response.ok) throw new Error(`${url} answered ${response.status}`)
      return (await response.json()) as Frame
    },
  })

/**
 * One frame of a run, fetched and replayed, in a box of its terminal's size while it loads. With no
 * `url` (the run left no frame at this size) it says so in the same box.
 */
export function TerminalFrame({
  url,
  cols,
  rows,
  missing,
}: {
  readonly url: string | undefined
  readonly cols: number
  readonly rows: number
  /** What to say when the run has no frame here. */
  readonly missing: string
}) {
  const query = useFrameFile(url)
  const shape = { aspectRatio: `${cols * CELL_WIDTH} / ${rows * ROW_HEIGHT}` }
  return (
    <div className="relative bg-black" style={shape}>
      <Block
        className={cn("absolute inset-0 rounded-none", query.data !== undefined && "hidden")}
      />
      <p
        role="status"
        className={cn(
          "absolute inset-0 flex items-center justify-center bg-surface-2 p-6 text-center t-body text-ink-2",
          url !== undefined && !query.isError && "hidden",
        )}>
        {url === undefined ? missing : "This frame could not be loaded."}
      </p>
      <div className={cn(query.data === undefined && "hidden")}>
        <FrameGrid frame={query.data ?? EMPTY} />
      </div>
    </div>
  )
}

const EMPTY: Frame = { cols: 0, rows: 0, cursor: [0, 0], text: "", lines: [] }
