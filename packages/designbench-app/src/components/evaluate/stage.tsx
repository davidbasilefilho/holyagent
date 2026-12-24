/** @jsxImportSource react */
import { useEffect, useRef, useState } from "react"
import type { ReactNode, RefObject } from "react"

import { CHANNEL, isFromFrame } from "../../frame/protocol.ts"
import type { Mark, Pick, ToFrame } from "../../frame/protocol.ts"
import { cn } from "../../lib/cn.ts"

/** Message bodies the page sends to the design, without the channel. */
type Command = ToFrame extends infer M ? (M extends ToFrame ? Omit<M, "channel"> : never) : never

/** The room the stage leaves around the design for the floating tools, in CSS pixels. */
export interface Insets {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

/**
 * The link to the design in the frame: what it picked, and the way to talk back to it. Marks are
 * sent again each time the design (re)loads, so a reload or a new vision shows them too. A design
 * loads with annotating off and is told the switch each time it loads or `annotating` changes; the
 * baseline beside the design never turns it on, and a pick or pin from a frame that is not
 * annotating is ignored. `onScroll` hears where either kind is scrolled to.
 */
export const useFrame = ({
  marks,
  onPick,
  onEscape,
  onScroll,
  onReady,
  onPin,
  annotating = false,
  reading = false,
  scale = 1,
}: {
  readonly marks: ReadonlyArray<Mark>
  readonly onPick: (pick: Pick) => void
  readonly onEscape: () => void
  readonly onScroll?: (x: number, y: number) => void
  readonly onReady?: () => void
  /** Called with the saved note whose pin was clicked and where it is, in the frame's viewport. */
  readonly onPin?: (id: string, at: { readonly x: number; readonly y: number }) => void
  readonly annotating?: boolean
  /** Whether the person only reads the notes: pins open and nothing is picked. */
  readonly reading?: boolean
  /** How much the stage scales the design down, so its pins keep one size on the screen. */
  readonly scale?: number
}) => {
  const ref = useRef<HTMLIFrameElement | null>(null)
  const [loads, setLoads] = useState(0)

  const post = (command: Command) =>
    ref.current?.contentWindow?.postMessage({ ...command, channel: CHANNEL }, "*")

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source === null || event.source !== ref.current?.contentWindow) return
      if (!isFromFrame(event.data)) return
      if (event.data.type === "ready") {
        setLoads((count) => count + 1)
        onReady?.()
      }
      if (event.data.type === "scroll") onScroll?.(event.data.x, event.data.y)
      if (!annotating) return
      if (event.data.type === "pick") onPick(event.data.pick)
      if (event.data.type === "escape") onEscape()
      if (event.data.type === "pin") onPin?.(event.data.id, event.data.anchor)
    }
    window.addEventListener("message", listen)
    return () => window.removeEventListener("message", listen)
  }, [onPick, onEscape, onScroll, onReady, onPin, annotating])

  useEffect(() => {
    ref.current?.contentWindow?.postMessage(
      { type: "annotate", on: annotating, reading, channel: CHANNEL },
      "*",
    )
  }, [annotating, reading, loads])

  useEffect(() => {
    ref.current?.contentWindow?.postMessage({ type: "scale", scale, channel: CHANNEL }, "*")
  }, [scale, loads])

  useEffect(() => {
    ref.current?.contentWindow?.postMessage({ type: "marks", marks, channel: CHANNEL }, "*")
  }, [marks, loads])

  return { ref, post, loaded: loads > 0 }
}

/** One design shown on the stage: its page, its frame, and an optional line above it. */
export interface Pane {
  readonly id: string
  readonly src: string | undefined
  readonly title: string
  readonly frameRef: RefObject<HTMLIFrameElement | null>
  /** What sits above the design (its name, a vision picker); a stage with none has no such row. */
  readonly label?: ReactNode
  /** Kept in place but out of the room and out of sight, as the baseline is until it is asked for. */
  readonly hidden?: boolean
}

/** The height of the row above each design that carries its label, in CSS pixels. */
const LABEL = 36
/** The gap between two designs shown together. */
const BETWEEN = 12

/**
 * The built design, live, as large as the stage allows: drawn at its real width and scaled down
 * only when the room is narrower, then centred in the room the floating tools leave (the panel
 * docked beside it takes its own room through `insets`). Two designs (the baseline opened beside
 * the one being evaluated) share that room at the same scale, side by side or, with `stacked`, one
 * above the other. A change of room moves and scales them with a transform, so a design never lays
 * out again.
 */
export function Stage({
  panes,
  width,
  deviceHeight,
  insets,
  stacked = false,
  bare = false,
  onScale,
}: {
  readonly panes: ReadonlyArray<Pane>
  readonly width: number
  /**
   * The height of the device the design is shown on, which keeps its shape and is drawn as large as
   * the room allows. Without it a design takes all of the room's height and is never enlarged.
   */
  readonly deviceHeight?: number | undefined
  readonly insets: Insets
  /** Stack the designs instead of setting them side by side, for a room that is narrow. */
  readonly stacked?: boolean
  /** Draw the design with no corners and no shadow, for one that takes the whole window. */
  readonly bare?: boolean
  /** Called with the scale the designs are drawn at, each time it changes. */
  readonly onScale?: (scale: number) => void
}) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [room, setRoom] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const box = boxRef.current
    if (box === null) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined)
        setRoom({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  const count = panes.filter((pane) => pane.hidden !== true).length
  const labelled = panes.some((pane) => pane.hidden !== true && pane.label !== undefined)
  const label = labelled ? LABEL : 0
  const side = !stacked && count > 1
  const freeWidth = Math.max(0, room.width - insets.left - insets.right)
  const freeHeight = Math.max(0, room.height - insets.top - insets.bottom)
  const across = side ? count * width + (count - 1) * BETWEEN : width
  const most = deviceHeight === undefined ? 1 : freeHeight / deviceHeight
  const scale = freeWidth === 0 ? 1 : Math.min(most, freeWidth / across)
  useEffect(() => {
    if (scale > 0) onScale?.(scale)
  }, [scale, onScale])
  // A stacked room shares its height between the designs; otherwise one design takes all of it.
  const rows = stacked ? count : 1
  const paneHeight =
    deviceHeight === undefined
      ? Math.max(0, (freeHeight - (rows - 1) * BETWEEN) / rows - label)
      : deviceHeight * scale
  const top = insets.top + (deviceHeight === undefined ? 0 : (freeHeight - paneHeight) / 2)
  const height = scale === 0 ? 0 : paneHeight / scale
  const left = insets.left + Math.max(0, (freeWidth - across * scale) / 2)

  return (
    <div ref={boxRef} className="absolute inset-0 overflow-hidden">
      {panes.map((pane, index) => {
        // A pane that is out of sight takes no slot, so the others share the room as if it were not there.
        const at = panes.slice(0, index).filter((other) => other.hidden !== true).length
        const x = left + (side ? at * (width + BETWEEN) * scale : 0)
        const y = top + (stacked ? at * (paneHeight + label + BETWEEN) : 0)
        return (
          <div key={pane.id} className={cn(pane.hidden === true && "invisible")}>
            <div
              className={cn(
                "absolute top-0 left-0 flex items-center gap-2 overflow-hidden transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)]",
                pane.label === undefined && "hidden",
              )}
              style={{
                width: `${width * scale}px`,
                height: `${LABEL}px`,
                transform: `translate(${x}px, ${y}px)`,
              }}>
              {pane.label}
            </div>
            <div
              className={cn(
                "absolute top-0 left-0 origin-top-left overflow-hidden rounded-[10px] bg-white shadow-panel transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)]",
                bare && "rounded-none shadow-none transition-none",
                room.width === 0 && "opacity-0",
              )}
              data-design={pane.hidden === true ? undefined : pane.id}
              style={{
                width: `${width}px`,
                height: `${height}px`,
                transform: `translate(${x}px, ${y + label}px) scale(${scale})`,
              }}>
              <iframe
                ref={pane.frameRef}
                key={pane.src}
                src={pane.src}
                title={pane.title}
                sandbox="allow-scripts allow-forms allow-popups allow-modals"
                className={cn("block size-full border-0", pane.src === undefined && "invisible")}
              />
              <div
                className={cn(
                  "absolute inset-0 flex items-center justify-center bg-surface-2 p-8 text-center t-body text-ink-2",
                  pane.src !== undefined && "hidden",
                )}>
                This run left no built site to open, so its captures are all there is.
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
