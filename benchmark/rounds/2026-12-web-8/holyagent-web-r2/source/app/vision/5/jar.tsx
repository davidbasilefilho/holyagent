import type { Category } from "../../tide/data"

import styles from "./pebbles.module.css"

/** The inside of the jar, in units of its drawing. */
const FLOOR = 262
const BRIM = 74
const LEFT = 26
const RIGHT = 214

/** Where each pebble rests: rows from the floor up, each a little off the one below. */
const restOf = (count: number) => {
  const across = count <= 6 ? 3 : 4
  const width = (RIGHT - LEFT) / across
  const size = width * 0.48
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / across)
    const inRow = Math.min(across, count - row * across)
    const column = index % across
    const start = (LEFT + RIGHT) / 2 - ((inRow - 1) * width * 0.94) / 2
    return {
      x: start + column * width * 0.94 + (row % 2 === 0 ? -3 : 3),
      y: FLOOR - size * 0.82 - row * size * 1.5 - (column % 2) * 3,
      rx: size * (0.96 + ((index * 5) % 3) * 0.05),
      ry: size * (0.8 - ((index * 7) % 3) * 0.04),
      tilt: ((index * 37) % 24) - 12,
    }
  })
}

/**
 * The focus timer as a glass jar: one pebble for each quarter of an hour of the task, dropped in
 * as its quarter begins, and water that rises with the time focused. What is still to come is a
 * dashed outline. The numbers beside it say the same, so it is hidden from a reader.
 */
export function Jar({
  id,
  category,
  pebbles,
  filled,
  level,
  running,
}: {
  readonly id: string
  readonly category: Category
  readonly pebbles: number
  /** How many quarters of an hour were focused, with the part of the current one. */
  readonly filled: number
  readonly level: number
  readonly running: boolean
}) {
  const dropped = Math.ceil(filled - 1e-6)
  const surface = (FLOOR - BRIM) * (1 - level)
  return (
    <svg
      className={styles.glass}
      viewBox="0 0 240 280"
      data-category={category}
      data-running={running ? "" : undefined}
      aria-hidden="true"
    >
      <clipPath id="jar-inside">
        <path d="M58 40H182V56C182 68 216 70 216 98V232C216 254 204 264 184 264H56C36 264 24 254 24 232V98C24 70 58 68 58 56Z" />
      </clipPath>
      <path
        className={styles.inside}
        d="M58 40H182V56C182 68 216 70 216 98V232C216 254 204 264 184 264H56C36 264 24 254 24 232V98C24 70 58 68 58 56Z"
      />
      <g clipPath="url(#jar-inside)">
        <g className={styles.level} style={{ transform: `translateY(${surface}px)` }}>
          <path className={styles.back} d={wave(BRIM - 3, 5)} />
        </g>
        {restOf(pebbles).map((rest, index) => (
          <g
            key={`${id}-${index}`}
            transform={`translate(${rest.x} ${rest.y}) rotate(${rest.tilt})`}
          >
            <ellipse className={styles.waiting} rx={rest.rx - 1} ry={rest.ry - 1} />
            {index < dropped ? (
              <g className={styles.drop}>
                <ellipse className={styles.inJar} rx={rest.rx} ry={rest.ry} />
                <ellipse
                  className={styles.shine}
                  cx={-rest.rx * 0.3}
                  cy={-rest.ry * 0.42}
                  rx={rest.rx * 0.34}
                  ry={rest.ry * 0.16}
                />
              </g>
            ) : null}
          </g>
        ))}
        <g className={styles.level} style={{ transform: `translateY(${surface}px)` }}>
          <path className={styles.front} d={wave(BRIM, 4)} />
        </g>
      </g>
      <path
        className={styles.outline}
        d="M58 40H182V56C182 68 216 70 216 98V232C216 254 204 264 184 264H56C36 264 24 254 24 232V98C24 70 58 68 58 56Z"
      />
      <path className={styles.gleam} d="M42 108V206M42 222V228" />
      <rect className={styles.lid} x="48" y="16" width="144" height="26" rx="13" />
    </svg>
  )
}

/** The top of the water, wide enough to slosh one wave to the side and come back. */
const wave = (y: number, height: number) => {
  const crests = Array.from({ length: 5 }, (_, index) => {
    const x = -160 + index * 120
    return `C${x + 30} ${y - height * 2} ${x + 30} ${y - height * 2} ${x + 60} ${y}S${x + 90} ${y + height * 2} ${x + 120} ${y}`
  })
  return `M-160 ${y}${crests.join("")}V480H-160Z`
}
