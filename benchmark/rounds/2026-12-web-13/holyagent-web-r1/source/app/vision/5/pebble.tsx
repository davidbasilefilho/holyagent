import { useId } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import type { Category } from "../../tide/data"
import { clamp } from "../../tide/time"

/** The width of a task's pebble in pixels: its area, not its width, grows with its length. */
export const sizeOf = (minutes: number) => Math.round(clamp(10.4 * Math.sqrt(minutes), 46, 150))

/** A number between 0 and 1 that is always the same for the same words and step. */
const chance = (words: string, step: number) => {
  let hash = 2166136261 + step * 97
  for (const letter of words) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619)
  return ((hash >>> 0) % 1000) / 1000
}

const CORNERS = 7

/** The outline of a pebble in a square of 100, worn into a shape of its own by its name. */
const outline = (name: string) => {
  const corners = Array.from({ length: CORNERS }, (_, index) => {
    const angle = ((index + chance(name, index) * 0.45) / CORNERS) * Math.PI * 2
    const reach = 48 + chance(name, index + 20) * 8
    return {
      x: 50 + Math.cos(angle) * reach,
      y: 51 + Math.sin(angle) * reach * 0.92,
    }
  })
  const between = corners.map((corner, index) => {
    const next = corners[(index + 1) % CORNERS] ?? corner
    return { x: (corner.x + next.x) / 2, y: (corner.y + next.y) / 2 }
  })
  const last = between.at(-1) ?? { x: 0, y: 0 }
  const curve = corners.map((corner, index) => {
    const end = between[index] ?? corner
    return `Q${corner.x.toFixed(1)} ${corner.y.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`
  })
  return `M${last.x.toFixed(1)} ${last.y.toFixed(1)}${curve.join("")}Z`
}

/** A task as a pebble: its size is its length, its colour and icon are its category. */
export function Pebble({
  name,
  category,
  size,
  wet = 0,
  planned = false,
  icon = true,
}: {
  readonly name: string
  readonly category: Category
  readonly size: number
  /** How far it stands in water, from 0 to 1. */
  readonly wet?: number
  /** Drawn as a dashed outline: a pebble that was planned and never came. */
  readonly planned?: boolean
  readonly icon?: boolean
}) {
  const clip = useId()
  const shape = outline(name)
  // The line keeps its weight whatever the size of the pebble.
  const line = (2.5 * 100) / size
  return (
    <span
      className="pebble"
      data-kind={category}
      data-planned={planned ? "" : undefined}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" width={size} height={size}>
        <path className="pebble-stone" d={shape} />
        {wet > 0 && (
          <>
            <clipPath id={clip}>
              <path d={shape} />
            </clipPath>
            <g clipPath={`url(#${clip})`}>
              <rect
                className="pebble-water"
                x={-5}
                y={0}
                width={110}
                height={110}
                style={{ transform: `translateY(${100 - wet * 100}px)` }}
              />
            </g>
          </>
        )}
        {!planned && size > 24 && <path className="pebble-shine" d="M22 40Q28 20 48 17" />}
        <path className="pebble-line" d={shape} strokeWidth={line} />
      </svg>
      {icon && (
        <span className="pebble-icon">
          <CategoryIcon
            category={category}
            size={Math.round(clamp(size * 0.3, 18, 30))}
            stroke={2}
          />
        </span>
      )}
    </span>
  )
}
