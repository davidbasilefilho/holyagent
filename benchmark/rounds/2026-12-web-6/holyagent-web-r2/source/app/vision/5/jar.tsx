"use client"

import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { STEP, type Task } from "../../tide/data"
import type { Tide } from "../../tide/store"
import { length, timerText } from "../../tide/time"

import styles from "./jar.module.css"

const GLASS =
  "M62 34V50C62 62 30 68 30 100V222C30 244 42 254 62 254H158C178 254 190 244 190 222V100C190 68 158 62 158 50V34Z"

/** The water at its lowest and at its highest, as a height in the drawing of the jar. */
const LOW = 250
const HIGH = 74

/** Where the pebbles of a task come to rest: rows of four, each row set between the one below. */
const rest = (index: number) => {
  const row = Math.floor(index / 4)
  const column = index % 4
  return {
    x: 54 + column * 36 + (row % 2) * 9 - (row > 0 ? 4 : 0),
    y: 238 - row * 26 + (column % 2) * 3,
    turn: ((index * 47) % 40) - 20,
  }
}

const Digits = ({ text }: { readonly text: string }) => (
  <span
    className={styles["digits"]}
    aria-hidden="true"
    data-long={text.length > 5 ? "" : undefined}
  >
    {text.split("").map((character, index) => (
      // The digits are places in the numeral: their order is what they are.
      // oxlint-disable-next-line react/no-array-index-key
      <span key={index} data-narrow={character === ":" ? "" : undefined}>
        {character}
      </span>
    ))}
  </span>
)

/** The focus timer: the task's pebbles in a jar, and water that rises as its time is used. */
export function Jar({ tide, task }: { readonly tide: Tide; readonly task: Task | undefined }) {
  const { timer } = tide
  if (task === undefined)
    return <p className={styles["empty"]}>Pick a pebble and start it to fill the jar.</p>
  const share = tide.shareOf(task)
  const remaining = tide.remainingOf(task)
  const text = timerText(remaining)
  const pebbles = Array.from({ length: task.duration / STEP }, (_, index) => rest(index))
  return (
    <div className={styles["jar"]} data-running={timer?.running ? "" : undefined}>
      <svg viewBox="0 0 220 266" aria-hidden="true">
        <defs>
          <clipPath id="jar-inside">
            <path d={GLASS} />
          </clipPath>
        </defs>
        <path className={styles["glass"]} d={GLASS} />
        <g clipPath="url(#jar-inside)">
          <g
            className={styles["water"]}
            style={{ transform: `translateY(${LOW - share * (LOW - HIGH)}px)` }}
          >
            <path
              className={styles["back"]}
              d="M-220 4C-192 -5 -138 -5 -110 4S-28 13 0 4S82 -5 110 4S192 13 220 4S302 -5 330 4S412 13 440 4V300H-220Z"
            />
          </g>
          <g key={`${task.id}-${timer?.taskId === task.id}`}>
            {pebbles.map((pebble, index) => (
              <g key={`${pebble.x}-${pebble.y}`} transform={`translate(${pebble.x} ${pebble.y})`}>
                <ellipse
                  className={styles["pebble"]}
                  data-category={task.category}
                  rx={18}
                  ry={13.5}
                  style={{ "--turn": `${pebble.turn}deg`, "--order": index } as CSSProperties}
                />
              </g>
            ))}
          </g>
          <g
            className={styles["water"]}
            style={{ transform: `translateY(${LOW - share * (LOW - HIGH)}px)` }}
          >
            <path
              className={styles["front"]}
              d="M-220 6C-192 14 -138 14 -110 6S-28 -2 0 6S82 14 110 6S192 -2 220 6S302 14 330 6S412 -2 440 6V300H-220Z"
            />
          </g>
        </g>
        <path className={styles["rim"]} d={GLASS} />
        <rect className={styles["lip"]} x={54} y={22} width={112} height={16} rx={8} />
        <path className={styles["shine"]} d="M46 112V196" />
      </svg>

      <h3>{task.title}</h3>
      <div role="timer" aria-label={`${text} ${remaining < 0 ? "over the plan" : "left"}`}>
        <Digits text={text} />
      </div>
      <p>
        {length(tide.focusedOn(task) / 60)} in the jar of {length(task.duration)}
      </p>
      <div className={styles["controls"]}>
        {timer?.running ? (
          <button type="button" className={styles["go"]} onClick={tide.pause}>
            <IconPlayerPauseFilled aria-hidden="true" size={18} /> Pause
          </button>
        ) : (
          <button type="button" className={styles["go"]} onClick={() => tide.start(task)}>
            <IconPlayerPlayFilled aria-hidden="true" size={18} />
            {timer === null ? "Start focus" : "Resume"}
          </button>
        )}
        {timer === null ? null : (
          <button type="button" onClick={tide.stop}>
            <IconPlayerStopFilled aria-hidden="true" size={18} /> Stop
          </button>
        )}
      </div>
    </div>
  )
}
