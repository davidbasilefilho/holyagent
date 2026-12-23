import { STEP, type Task } from "../../tide/data"
import { shareOf } from "../../tide/plan"

import css from "./pebbles.module.css"

const WIDTH = 220
const HEIGHT = 230
const FLOOR = 214
const LEFT = 26
const RIGHT = 194
/** The full jar's water stands this high above the floor. */
const DEPTH = 150

const GLASS =
  "M62 14V34C62 46 20 50 20 78V196C20 212 30 222 46 222H174C190 222 200 212 200 196V78C200 50 158 46 158 34V14"

/** Lays the task's quarter hours out as pebbles, row on row from the floor of the jar. */
const layOut = (count: number) => {
  const columns = count <= 2 ? 2 : count <= 6 ? 3 : 4
  const rows = Math.ceil(count / columns)
  const width = (RIGHT - LEFT) / columns
  const height = Math.min(56, (DEPTH - 6) / rows)
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns)
    const inRow = Math.min(columns, count - row * columns)
    const indent = ((columns - inRow) * width) / 2
    const nudge = ((index * 37) % 5) - 2
    return {
      x: LEFT + indent + ((index % columns) + 0.5) * width,
      y: FLOOR - (row + 0.5) * height,
      rx: width / 2 - 3 - Math.abs(nudge) / 2,
      ry: height / 2 - 2 - ((index * 13) % 3) / 2,
      tilt: nudge * 3,
    }
  })
}

/**
 * The focus timer as a glass jar. Each quarter of an hour of the task is a pebble: it drops in once
 * it has been focused, an outline shows the ones still to come, and the water rises around them.
 */
export function Jar({ task, live }: { readonly task: Task; readonly live: boolean }) {
  const count = Math.round(task.minutes / STEP)
  const settled = Math.min(count, Math.floor(task.focusedSec / 60 / STEP))
  const level = shareOf(task) * DEPTH
  return (
    <svg
      className={css.jar}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      data-category={task.category}
      data-live={live || undefined}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="glass">
          <path d={`${GLASS}Z`} />
        </clipPath>
      </defs>
      <path className={css.glass} d={GLASS} />
      <g clipPath="url(#glass)">
        <g className={css.level} style={{ transform: `translateY(${-level}px)` }}>
          <path
            className={css.waterBack}
            d={`M-220 ${FLOOR + 8}q27.5 -9 55 0t55 0t55 0t55 0t55 0t55 0t55 0t55 0t55 0t55 0t55 0t55 0V460H-220Z`}
          />
        </g>
        {layOut(count).map(({ x, y, rx, ry, tilt }, index) => (
          <ellipse
            key={`${task.id}-${x}-${y}`}
            className={css.settled}
            data-in={index < settled || undefined}
            cx={x}
            cy={y}
            rx={rx}
            ry={ry}
            style={{ "--tilt": `${tilt}deg`, "--order": index }}
          />
        ))}
        <g className={css.level} style={{ transform: `translateY(${-level}px)` }}>
          <path
            className={css.waterFront}
            d={`M-220 ${FLOOR + 11}q27.5 8 55 0t55 0t55 0t55 0t55 0t55 0t55 0t55 0t55 0t55 0t55 0t55 0V460H-220Z`}
          />
        </g>
      </g>
      <path className={css.rim} d="M54 12H166" />
      <path className={css.shine} d="M36 92V150" />
    </svg>
  )
}
