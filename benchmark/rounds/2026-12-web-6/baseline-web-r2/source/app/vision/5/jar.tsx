import { type CSSProperties, useId } from "react"

import { countdown, duration, SLOT, spokenCountdown } from "../../tide/time"
import { progressOf, type Tide } from "../../tide/use-tide"

import styles from "./pebbles.module.css"

const INSIDE = { left: 22, right: 178, top: 80, bottom: 232 }
const DEPTH = INSIDE.bottom - INSIDE.top

/** Where each of a task's pebbles comes to rest: rows of three and two, from the floor up. */
const pileUp = (count: number) => {
  const shown = Math.min(count, 14)
  const radius = shown <= 3 ? 27 : shown <= 6 ? 24 : shown <= 9 ? 20 : 16
  const across = Math.floor((INSIDE.right - INSIDE.left - 8) / (radius * 2))
  const stones: Array<{ x: number; y: number; radius: number }> = []
  let row = 0
  while (stones.length < shown) {
    const room = row % 2 === 0 ? across : across - 1
    const here = Math.min(room, shown - stones.length)
    for (let index = 0; index < here; index += 1) {
      stones.push({
        x: 100 + (index - (here - 1) / 2) * (radius * 2 + 1) + (row % 2 === 0 ? 0 : 3),
        y: INSIDE.bottom - 4 - radius - row * radius * 1.72,
        radius: radius - ((index + row) % 3),
      })
    }
    row += 1
  }
  return stones
}

const PHASES = {
  ready: "Ready to drop in",
  running: "The water is rising",
  paused: "Paused",
  up: "Full to the brim",
} as const

/** The glass: a task's pebbles, one for each quarter of an hour, and the water around them. */
function Glass({ tide }: { readonly tide: Tide }) {
  const clip = useId()
  const task = tide.focus
  const { phase } = tide
  const progress = task ? progressOf(task) : 0
  const count = task ? Math.ceil(task.minutes / SLOT) : 0
  const inside = task !== undefined && (phase !== "ready" || task.focused > 0)
  const surface = INSIDE.bottom - DEPTH * progress
  return (
    <svg viewBox="0 0 200 244" className={styles["glass"]} aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <path d="M52 34V46C52 54 22 58 22 82V204C22 222 32 232 50 232H150C168 232 178 222 178 204V82C178 58 148 54 148 46V34Z" />
        </clipPath>
      </defs>
      <path
        className={styles["glassBack"]}
        d="M52 34V46C52 54 22 58 22 82V204C22 222 32 232 50 232H150C168 232 178 222 178 204V82C178 58 148 54 148 46V34Z"
      />
      {inside ? (
        <g key={task.id}>
          {pileUp(count).map((stone, index) => (
            <ellipse
              key={`${stone.x}-${stone.y}`}
              className={styles["jarStone"]}
              data-category={task.category}
              cx={stone.x}
              cy={stone.y}
              rx={stone.radius}
              ry={stone.radius * 0.9}
              style={{ "--order": index } as CSSProperties}
            />
          ))}
        </g>
      ) : null}
      <g clipPath={`url(#${CSS_SAFE(clip)})`}>
        <g
          className={styles["jarWater"]}
          data-still={phase !== "running" || undefined}
          style={{ transform: `translateY(${surface}px)` }}
        >
          <path
            className={styles["jarWave"]}
            d="M-100 0C-83 -6 -67 -6 -50 0S-17 6 0 0S33 -6 50 0S83 6 100 0S133 -6 150 0S183 6 200 0S233 -6 250 0S283 6 300 0V260H-100Z"
          />
          <path className={styles["jarLevel"]} d="M0 0H200V260H0Z" />
        </g>
      </g>
      {Array.from({ length: Math.min(count, 16) }, (_, index) => {
        const y = INSIDE.bottom - (DEPTH * (index + 1)) / count
        return (
          <path
            key={y}
            className={styles["mark"]}
            data-past={progress >= (index + 1) / count || undefined}
            d={`M178 ${y}H${(index + 1) % 4 === 0 ? 158 : 166}`}
          />
        )
      })}
      <path
        className={styles["glassEdge"]}
        d="M52 34V46C52 54 22 58 22 82V204C22 222 32 232 50 232H150C168 232 178 222 178 204V82C178 58 148 54 148 46V34"
      />
      <rect className={styles["rim"]} x="42" y="20" width="116" height="16" rx="8" />
      <path className={styles["shine"]} d="M36 92V160" />
    </svg>
  )
}

/** `useId` gives characters a `url()` must not hold as they are. */
const CSS_SAFE = (id: string) => id.replace(/[^\w:-]/g, (character) => `\\${character}`)

/** The focus timer: the glass, the time left, and its controls. */
export function Jar({ tide }: { readonly tide: Tide }) {
  const task = tide.focus
  const { phase, left } = tide
  return (
    <>
      <div className={styles["panelHead"]}>
        <h2 id="jar-title">Jar</h2>
        <output>{task ? PHASES[phase] : "Empty"}</output>
      </div>
      <div className={styles["jarBody"]}>
        <Glass tide={tide} />
        <p className={styles["timer"]} role="timer" aria-label={spokenCountdown(left)}>
          {countdown(left)}
        </p>
        <p className={styles["jarTask"]}>
          {task ? task.title : "Choose a pebble to focus on"}
          {task ? (
            <small>
              {duration(Math.floor(task.focused / 60))} of {duration(task.minutes)} done
            </small>
          ) : null}
        </p>
        {task ? (
          <div className={styles["jarButtons"]}>
            {phase === "running" ? (
              <button type="button" className={styles["primary"]} onClick={tide.pause}>
                Pause
              </button>
            ) : phase === "up" ? (
              <>
                <button
                  type="button"
                  className={styles["primary"]}
                  onClick={() => tide.setDone(task.id, true)}
                >
                  Done
                </button>
                <button type="button" className={styles["secondary"]} onClick={tide.extend}>
                  15 min more
                </button>
              </>
            ) : (
              <button
                type="button"
                className={styles["primary"]}
                onClick={() => tide.start(task.id)}
              >
                {phase === "paused" ? "Carry on" : "Start focus"}
              </button>
            )}
            {phase === "running" || phase === "paused" ? (
              <button type="button" className={styles["secondary"]} onClick={tide.stop}>
                Stop
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  )
}
