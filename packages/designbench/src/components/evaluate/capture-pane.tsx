/** @jsxImportSource react */
import { IconFocus2, IconX } from "@tabler/icons-react"
import { Activity, useState } from "react"
import type { KeyboardEvent, PointerEvent } from "react"

import type { Region } from "../../shared/evaluation.ts"
import { Button } from "../ui/button.tsx"

/** A saved note's region on this capture, outlined so the maintainer sees what is already said. */
export interface Mark {
  readonly id: string
  readonly label: string
  readonly region: Region
}

/** The size of a capture in its own pixels, known once it has loaded. */
interface Natural {
  readonly width: number
  readonly height: number
}

const MIN_SIDE = 8
const KEY_STEP = 10
const DEFAULT_SIDE = { width: 240, height: 160 } as const

const clampRegion = (region: Region, natural: Natural): Region => {
  const width = Math.min(Math.max(region.width, MIN_SIDE), natural.width)
  const height = Math.min(Math.max(region.height, MIN_SIDE), natural.height)
  return {
    x: Math.round(Math.min(Math.max(region.x, 0), natural.width - width)),
    y: Math.round(Math.min(Math.max(region.y, 0), natural.height - height)),
    width: Math.round(width),
    height: Math.round(height),
  }
}

const box = (region: Region, natural: Natural) => ({
  left: `${(region.x / natural.width) * 100}%`,
  top: `${(region.y / natural.height) * 100}%`,
  width: `${(region.width / natural.width) * 100}%`,
  height: `${(region.height / natural.height) * 100}%`,
})

/**
 * One capture, to select an element on. Drag on the image to draw a region, or press "Select a
 * region" to place one and move it with the arrow keys (Shift with an arrow resizes it). The region
 * is kept in pixels of the capture, whatever size the capture is shown at.
 */
export function CapturePane({
  url,
  alt,
  region,
  marks,
  onRegion,
  disabled,
}: {
  readonly url: string | undefined
  readonly alt: string
  readonly region: Region | undefined
  readonly marks: ReadonlyArray<Mark>
  readonly onRegion: (region: Region | undefined) => void
  readonly disabled: boolean
}) {
  const [natural, setNatural] = useState<Natural | null>(null)
  const [drag, setDrag] = useState<{ readonly x: number; readonly y: number } | null>(null)

  const point = (event: PointerEvent<HTMLElement>, size: Natural) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) / rect.width) * size.width,
      y: ((event.clientY - rect.top) / rect.height) * size.height,
    }
  }
  const draw = (
    event: PointerEvent<HTMLElement>,
    from: { x: number; y: number },
    size: Natural,
  ) => {
    const to = point(event, size)
    onRegion(
      clampRegion(
        {
          x: Math.min(from.x, to.x),
          y: Math.min(from.y, to.y),
          width: Math.abs(to.x - from.x),
          height: Math.abs(to.y - from.y),
        },
        size,
      ),
    )
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (natural === null || region === undefined) return
    const step = KEY_STEP
    const moves: Record<string, readonly [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const move = moves[event.key]
    if (event.key === "Escape" || event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault()
      onRegion(undefined)
      return
    }
    if (move === undefined) return
    event.preventDefault()
    onRegion(
      clampRegion(
        event.shiftKey
          ? { ...region, width: region.width + move[0], height: region.height + move[1] }
          : { ...region, x: region.x + move[0], y: region.y + move[1] },
        natural,
      ),
    )
  }

  const place = () => {
    if (natural === null) return
    onRegion(
      clampRegion(
        {
          x: natural.width / 2 - DEFAULT_SIDE.width / 2,
          y: Math.min(natural.height / 4, 400),
          ...DEFAULT_SIDE,
        },
        natural,
      ),
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={disabled || natural === null} onClick={place}>
          <IconFocus2 aria-hidden size={16} />
          Select a region
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={region === undefined}
          onClick={() => onRegion(undefined)}>
          <IconX aria-hidden size={16} />
          Clear region
        </Button>
        <p role="status" className="text-sm text-ink-2">
          {region === undefined
            ? disabled
              ? "Sign in as the maintainer to select."
              : "Drag on the capture, or press Select a region."
            : `Region ${region.width} by ${region.height} px at ${region.x}, ${region.y}.`}
        </p>
      </div>
      <div
        role="region"
        aria-label="Capture"
        tabIndex={0}
        className="max-h-[70dvh] overflow-auto rounded-xl border border-line bg-surface-2">
        <div className="relative">
          <img
            src={url}
            alt={alt}
            draggable={false}
            onLoad={(event) =>
              setNatural({
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              })
            }
            className="block w-full select-none"
          />
          <Activity mode={natural === null ? "hidden" : "visible"}>
            {natural === null ? null : (
              <>
                {marks.map((mark) => (
                  <div
                    key={mark.id}
                    aria-hidden
                    className="pointer-events-none absolute border-2 border-dashed border-holyagent"
                    style={box(mark.region, natural)}>
                    <span className="absolute -top-0.5 left-0 -translate-y-full bg-holyagent px-1.5 text-xs font-semibold text-bg">
                      {mark.label}
                    </span>
                  </div>
                ))}
                <div
                  className={
                    disabled ? "absolute inset-0" : "absolute inset-0 cursor-crosshair touch-none"
                  }
                  onPointerDown={(event) => {
                    if (disabled) return
                    event.currentTarget.setPointerCapture(event.pointerId)
                    setDrag(point(event, natural))
                  }}
                  onPointerMove={(event) => {
                    if (drag !== null) draw(event, drag, natural)
                  }}
                  onPointerUp={(event) => {
                    if (drag !== null) draw(event, drag, natural)
                    setDrag(null)
                  }}
                />
                {region === undefined ? null : (
                  <div
                    role="group"
                    tabIndex={0}
                    aria-label={`Selected region, ${region.width} by ${region.height} pixels at ${region.x}, ${region.y}. Arrow keys move it, Shift with an arrow resizes it, Escape clears it.`}
                    onKeyDown={onKeyDown}
                    className="absolute border-2 border-accent bg-accent/15 outline-offset-2"
                    style={box(region, natural)}
                  />
                )}
              </>
            )}
          </Activity>
        </div>
      </div>
    </div>
  )
}
