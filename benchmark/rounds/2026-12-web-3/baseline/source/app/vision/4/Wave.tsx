import { wavePath } from "./shared"
import styles from "./wave.module.css"

const WIDTH = 1600
const PERIOD = 200

/**
 * A strip of gentle waves, twice as wide as its box, that drifts sideways in a seamless loop.
 * The shape is filled with `currentColor`; the flat part hangs below the crests by `depth`.
 */
export function Wave({
  className,
  paused = false,
  amplitude = 5,
  depth = 4,
  reverse = false,
}: {
  readonly className?: string
  readonly paused?: boolean
  readonly amplitude?: number
  readonly depth?: number
  readonly reverse?: boolean
}) {
  const height = amplitude * 2 + depth
  return (
    <svg
      className={`${styles.wave} ${className ?? ""}`}
      data-paused={paused ? "" : undefined}
      data-reverse={reverse ? "" : undefined}
      viewBox={`0 0 ${WIDTH} ${height}`}
      preserveAspectRatio="none"
      aria-hidden
      focusable="false"
    >
      <path d={wavePath(WIDTH, PERIOD, amplitude, depth)} fill="currentColor" />
    </svg>
  )
}
