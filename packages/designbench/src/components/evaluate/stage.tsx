/** @jsxImportSource react */
import { useEffect, useRef, useState } from "react"
import type { RefObject } from "react"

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
 * sent again each time the design (re)loads, so a reload or a new vision shows them too.
 */
export const useFrame = ({
  marks,
  onPick,
  onEscape,
}: {
  readonly marks: ReadonlyArray<Mark>
  readonly onPick: (pick: Pick) => void
  readonly onEscape: () => void
}) => {
  const ref = useRef<HTMLIFrameElement | null>(null)
  const [loads, setLoads] = useState(0)

  const post = (command: Command) =>
    ref.current?.contentWindow?.postMessage({ ...command, channel: CHANNEL }, "*")

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source === null || event.source !== ref.current?.contentWindow) return
      if (!isFromFrame(event.data)) return
      if (event.data.type === "ready") setLoads((count) => count + 1)
      if (event.data.type === "pick") onPick(event.data.pick)
      if (event.data.type === "escape") onEscape()
    }
    window.addEventListener("message", listen)
    return () => window.removeEventListener("message", listen)
  }, [onPick, onEscape])

  useEffect(() => {
    ref.current?.contentWindow?.postMessage({ type: "marks", marks, channel: CHANNEL }, "*")
  }, [marks, loads])

  return { ref, post, loaded: loads > 0 }
}

/**
 * The built design, live, as large as the stage allows: drawn at its real width and scaled down
 * only when the stage is narrower, centred in the room the floating tools leave, or held to the
 * start edge (`align`) while a panel floats over the other side, so as much of it as possible stays
 * uncovered. A change of room or alignment moves and scales it with a transform, so the design
 * never lays out again.
 */
export function Stage({
  src,
  width,
  title,
  frameRef,
  insets,
  align = "center",
}: {
  readonly src: string | undefined
  readonly width: number
  readonly title: string
  readonly frameRef: RefObject<HTMLIFrameElement | null>
  readonly insets: Insets
  readonly align?: "center" | "start"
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

  const freeWidth = Math.max(0, room.width - insets.left - insets.right)
  const freeHeight = Math.max(0, room.height - insets.top - insets.bottom)
  const scale = freeWidth === 0 ? 1 : Math.min(1, freeWidth / width)
  const x = insets.left + (align === "start" ? 0 : Math.max(0, (freeWidth - width * scale) / 2))
  const y = insets.top
  const height = scale === 0 ? 0 : freeHeight / scale

  return (
    <div ref={boxRef} className="absolute inset-0 overflow-hidden">
      <div
        className={cn(
          "absolute top-0 left-0 origin-top-left overflow-hidden rounded-[10px] bg-white shadow-panel transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)]",
          room.width === 0 && "opacity-0",
        )}
        style={{
          width: `${width}px`,
          height: `${height}px`,
          transform: `translate(${x}px, ${y}px) scale(${scale})`,
        }}>
        <iframe
          ref={frameRef}
          key={src}
          src={src}
          title={title}
          sandbox="allow-scripts allow-forms allow-popups allow-modals"
          className={cn("block size-full border-0", src === undefined && "invisible")}
        />
        <div
          className={cn(
            "absolute inset-0 flex items-center justify-center bg-surface-2 p-8 text-center t-body text-ink-2",
            src !== undefined && "hidden",
          )}>
          This run left no built site to open, so its captures are all there is.
        </div>
      </div>
    </div>
  )
}
