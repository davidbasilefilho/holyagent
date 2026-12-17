/** @jsxImportSource react */
import { IconStar, IconStarFilled, IconStarHalfFilled } from "@tabler/icons-react"
import { useState } from "react"
import type { KeyboardEvent, PointerEvent } from "react"

import { cn } from "../../lib/cn.ts"
import { MAX_STARS } from "../../shared/evaluation.ts"

const STARS = [1, 2, 3, 4, 5] as const

/** A star count as people say it: `3½ stars`, `1 star`, `no stars`. */
export const starWords = (stars: number): string => {
  if (stars === 0) return "No stars"
  const whole = Math.floor(stars)
  const half = stars - whole === 0.5
  const number = half ? (whole === 0 ? "½" : `${whole}½`) : String(whole)
  return `${number} ${stars === 1 ? "star" : "stars"}`
}

/** A point of the rubric's scale in words, as a legend reads it: `5 stars`, `2½ stars`, `0 stars`. */
export const scaleWords = (stars: number): string => (stars === 0 ? "0 stars" : starWords(stars))

/** The icon of one star at a value: full, half or empty. */
function Star({
  at,
  value,
  size,
}: {
  readonly at: number
  readonly value: number
  readonly size: number
}) {
  const Icon = value >= at ? IconStarFilled : value >= at - 0.5 ? IconStarHalfFilled : IconStar
  return (
    <Icon
      aria-hidden
      size={size}
      className={cn(
        "shrink-0 transition-[color,transform] duration-[var(--dur-1)]",
        value >= at - 0.5 ? "text-accent" : "text-ink-3/60",
      )}
    />
  )
}

/** Stars shown, not set: the judge's score or a rubric anchor, on the same scale as the rating. */
export function StarRow({
  value,
  size = 16,
  className,
}: {
  readonly value: number
  readonly size?: number
  readonly className?: string
}) {
  return (
    <span
      role="img"
      aria-label={starWords(value)}
      className={cn("inline-flex items-center", className)}>
      {STARS.map((at) => (
        <Star key={at} at={at} value={value} size={size} />
      ))}
    </span>
  )
}

/**
 * The one scale a person scores with: up to five stars in half steps. Press or drag along the row;
 * the left edge is no stars. From the keyboard it is a slider: arrows move half a star, Home and
 * End go to the ends, and the digits 0 to 5 set whole stars.
 */
export function StarRating({
  value,
  onValueChange,
  disabled,
  label,
}: {
  /** The stars given, or `null` while the criterion is not scored. */
  readonly value: number | null
  readonly onValueChange: (stars: number) => void
  readonly disabled: boolean
  readonly label: string
}) {
  const [preview, setPreview] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const shown = preview ?? value ?? 0

  const starsAt = (event: PointerEvent<HTMLDivElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect()
    const raw = ((event.clientX - rect.left - 8) / (rect.width - 16)) * MAX_STARS
    if (raw < 0.2) return 0
    return Math.min(MAX_STARS, Math.ceil(raw * 2) / 2)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    const now = value ?? 0
    const next =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? Math.min(MAX_STARS, now + 0.5)
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? Math.max(0, now - 0.5)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? MAX_STARS
              : /^[0-5]$/.test(event.key)
                ? Number(event.key)
                : undefined
    if (next === undefined) return
    event.preventDefault()
    event.stopPropagation()
    onValueChange(next)
  }

  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={MAX_STARS}
      aria-valuenow={value ?? 0}
      aria-valuetext={value === null ? "Not scored" : starWords(value)}
      aria-disabled={disabled}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        setDragging(true)
        setPreview(starsAt(event))
      }}
      onPointerMove={(event) => {
        if (disabled || (event.pointerType === "touch" && !dragging)) return
        setPreview(starsAt(event))
      }}
      onPointerUp={(event) => {
        if (disabled || !dragging) return
        setDragging(false)
        setPreview(null)
        onValueChange(starsAt(event))
      }}
      onPointerCancel={() => {
        setDragging(false)
        setPreview(null)
      }}
      onPointerLeave={() => {
        if (!dragging) setPreview(null)
      }}
      className={cn(
        "group -mx-2 inline-flex w-fit touch-none items-center gap-1 rounded-xl px-2 py-1.5 outline-none select-none focus-visible:ring-2 focus-visible:ring-accent",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
      )}>
      {STARS.map((at) => (
        <span
          key={at}
          className={cn(
            "inline-flex transition-transform duration-[var(--dur-1)] ease-[var(--ease-out)]",
            preview !== null && shown >= at - 0.5 && "scale-110",
            dragging && "duration-75",
          )}>
          <Star at={at} value={shown} size={34} />
        </span>
      ))}
    </div>
  )
}
