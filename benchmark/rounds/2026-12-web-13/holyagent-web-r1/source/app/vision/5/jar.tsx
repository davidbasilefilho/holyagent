import type { Task } from "../../tide/data"
import { progress } from "../../tide/store"
import { STEP } from "../../tide/time"
import { Pebble } from "./pebble"

/* The inside of the jar, in the units of its drawing. */
const LEFT = 26
const RIGHT = 214
const FLOOR = 292
const FULL = 92

const GLASS =
  "M62 36V52Q62 62 46 70Q22 82 22 108V268Q22 296 50 296H190Q218 296 218 268V108Q218 82 194 70Q178 62 178 52V36"

/** Where each quarter-hour pebble of a task comes to rest: rows that lie in each other's gaps. */
const pile = (count: number) => {
  const radius = count <= 5 ? 31 : count <= 9 ? 26 : 21
  const wide = Math.floor((RIGHT - LEFT) / (radius * 2))
  const places: Array<{ readonly x: number; readonly y: number }> = []
  for (let row = 0; places.length < count; row += 1) {
    const inRow = Math.min(row % 2 === 0 ? wide : wide - 1, count - places.length)
    const slack = RIGHT - LEFT - wide * radius * 2
    const start = LEFT + slack / 2 + radius + (row % 2 === 0 ? 0 : radius)
    for (let column = 0; column < inRow; column += 1)
      places.push({ x: start + column * radius * 2, y: FLOOR - radius - row * radius * 1.7 })
  }
  return { radius, places }
}

/**
 * The focus timer as a jar: one pebble for each quarter hour of the task, and water that rises
 * around them as the time passes, up to the neck when all of it has.
 */
export function Jar({
  task,
  live,
  running,
}: {
  readonly task: Task | null
  readonly live: boolean
  readonly running: boolean
}) {
  const { radius, places } = pile(task ? Math.round(task.minutes / STEP) : 0)
  const share = task ? progress(task) : 0
  const level = FLOOR + 6 - share * (FLOOR + 6 - FULL)
  return (
    <div className="jar" data-running={running ? "" : undefined} aria-hidden="true">
      <div className="jar-box">
        <svg viewBox="0 0 240 304">
          <clipPath id="jar-inside">
            <path d={`${GLASS}Z`} />
          </clipPath>
          <path className="jar-glass" d={`${GLASS}Z`} />
          <g clipPath="url(#jar-inside)">
            <g className="jar-water" style={{ transform: `translateY(${level}px)` }}>
              <path
                className="jar-wave back"
                d="M-120 0Q-90 -9 -60 0T0 0T60 0T120 0T180 0T240 0T300 0T360 0V320H-120Z"
              />
              <path
                className="jar-wave"
                d="M-120 3Q-90 12 -60 3T0 3T60 3T120 3T180 3T240 3T300 3T360 3V320H-120Z"
              />
            </g>
          </g>
        </svg>
        {task && (
          <div className="jar-pile" key={`${task.id}-${live}`} data-live={live ? "" : undefined}>
            {places.map(({ x, y }, index) => (
              <span
                key={index}
                className="jar-pebble"
                style={{
                  left: `${((x - radius) / 240) * 100}%`,
                  top: `${((y - radius) / 304) * 100}%`,
                  width: `${((radius * 2) / 240) * 100}%`,
                  animationDelay: `${index * 70}ms`,
                }}
              >
                <Pebble
                  name={`${task.id}${index}`}
                  category={task.category}
                  size={radius * 2}
                  planned={!live}
                  icon={false}
                />
              </span>
            ))}
          </div>
        )}
        <svg className="jar-front" viewBox="0 0 240 304">
          <g clipPath="url(#jar-inside)">
            <g className="jar-water" style={{ transform: `translateY(${level}px)` }}>
              <rect className="jar-depth" x="0" y="8" width="240" height="320" />
            </g>
          </g>
          <path className="jar-line" d={GLASS} />
          <rect className="jar-rim" x="50" y="14" width="140" height="24" rx="12" />
          <path className="jar-gleam" d="M40 124V214" />
          <path className="jar-gleam" d="M40 234V246" />
        </svg>
      </div>
    </div>
  )
}
