/** @jsxImportSource react */
import { IconArrowLeft, IconArrowRight } from "@tabler/icons-react"
import { useRef, useState } from "react"
import type { KeyboardEvent, PointerEvent, ReactNode } from "react"

import { cn } from "../lib/cn.ts"

/**
 * One side of a {@link SplitView}: the image and what it is. A side with a `node` shows it in place
 * of the image, which is how a terminal frame is replayed as text in the same split.
 */
export interface SplitSide {
  readonly src: string | undefined
  readonly alt: string
  readonly label: ReactNode
  readonly node?: ReactNode
}

const clamp = (value: number) => Math.min(100, Math.max(0, value))

/**
 * Two captures in one frame, split by a line that is itself the control: press or drag anywhere on
 * the view and the line follows the pointer; the line's handle takes focus and moves with the arrow
 * keys, Home and End. What is left of the line is `before`, what is right of it is `after`; their
 * names sit above the frame, at its two edges, so nothing covers the captures. The position can be
 * shared between views (`position` and `onPosition`), so two splits move as one.
 */
export function SplitView({
  before,
  after,
  label,
  position: shared,
  onPosition,
  crop = false,
  scrolls = false,
  className,
}: {
  readonly before: SplitSide
  readonly after: SplitSide
  readonly label: string
  readonly position?: number
  readonly onPosition?: (position: number) => void
  /** Show only the top of the captures at a 16 to 10 frame, for a preview. */
  readonly crop?: boolean
  /**
   * The view sits in a sideways scroller (a terminal wider than the screen): a touch on it scrolls
   * the scroller, and on a touch screen only the line's handle moves the line.
   */
  readonly scrolls?: boolean
  readonly className?: string
}) {
  const [own, setOwn] = useState(50)
  const [dragging, setDragging] = useState(false)
  const frame = useRef<HTMLDivElement | null>(null)
  const position = shared ?? own
  const set = (next: number) => {
    const value = Math.round(clamp(next) * 10) / 10
    setOwn(value)
    onPosition?.(value)
  }
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = frame.current?.getBoundingClientRect()
    if (box === undefined || box.width === 0) return
    set(((event.clientX - box.left) / box.width) * 100)
  }
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 2
    const moves: Record<string, number> = {
      ArrowLeft: position - step,
      ArrowDown: position - step,
      ArrowRight: position + step,
      ArrowUp: position + step,
      Home: 0,
      End: 100,
      PageDown: position - 25,
      PageUp: position + 25,
    }
    const next = moves[event.key]
    if (next === undefined) return
    event.preventDefault()
    set(next)
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div aria-hidden className="flex items-baseline justify-between gap-4 t-label">
        <span className="inline-flex min-w-0 items-center gap-1">
          <IconArrowLeft size={14} className="shrink-0 text-ink-3" />
          <span className="truncate">{before.label}</span>
        </span>
        <span className="inline-flex min-w-0 items-center gap-1">
          <span className="truncate">{after.label}</span>
          <IconArrowRight size={14} className="shrink-0 text-ink-3" />
        </span>
      </div>
      <div
        ref={frame}
        role="group"
        aria-label={label}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          const onHandle = event.target instanceof Element && event.target.closest("[role=slider]")
          if (scrolls && event.pointerType === "touch" && !onHandle) return
          event.currentTarget.setPointerCapture(event.pointerId)
          setDragging(true)
          follow(event)
        }}
        onPointerMove={(event) => {
          if (dragging) follow(event)
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        className={cn(
          "group/split relative isolate grid cursor-ew-resize overflow-hidden rounded-xl bg-surface-2 select-none",
          scrolls ? "touch-manipulation" : "touch-pan-y",
          crop && "aspect-[16/10]",
          className,
        )}>
        <div className="col-start-1 row-start-1 self-start">
          {before.node ?? (
            <img
              src={before.src}
              alt={before.alt}
              draggable={false}
              className="block h-auto w-full"
            />
          )}
        </div>
        <div
          className="col-start-1 row-start-1 self-start"
          style={{ clipPath: `inset(0 0 0 ${position}%)` }}>
          {after.node ?? (
            <img
              src={after.src}
              alt={after.alt}
              draggable={false}
              className="block h-auto w-full"
            />
          )}
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label={`Split line: ${label}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(position)}
          aria-valuetext={`${Math.round(position)} percent shows the left capture`}
          onKeyDown={onKey}
          className={cn(
            "absolute inset-y-0 z-[3] w-11 -translate-x-1/2 outline-none",
            scrolls && "touch-none",
          )}
          style={{ left: `${position}%` }}>
          <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-surface shadow-[0_0_0_1px_rgb(0_0_0/0.15)]" />
          <span
            className={cn(
              "press absolute top-1/2 left-1/2 flex h-9 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-0.5 rounded-full bg-surface shadow-panel group-hover/split:scale-105",
              dragging && "scale-110",
              "[[role=slider]:focus-visible>&]:outline-2 [[role=slider]:focus-visible>&]:outline-offset-2 [[role=slider]:focus-visible>&]:outline-accent",
            )}>
            <span className="h-3.5 w-px bg-ink-3" />
            <span className="h-3.5 w-px bg-ink-3" />
          </span>
        </div>
      </div>
    </div>
  )
}
