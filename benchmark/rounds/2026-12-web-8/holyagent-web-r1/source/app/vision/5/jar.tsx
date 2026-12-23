"use client"

import { Switch } from "@base-ui/react/switch"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { CategoryIcon } from "../../../tide/category-icon"
import { Digits } from "../../../tide/digits"
import type { Planner, Task } from "../../../tide/planner"
import { countdown, duration, share } from "../../../tide/time"

import styles from "./pebbles.module.css"

/** Every pebble in the jar stands for five minutes of the task. */
const PEBBLE = 5

/** The inside of the glass, in the units of the drawing. */
const WIDE = 220
const LEFT = 27
const ROOM = WIDE - 2 * LEFT
const FLOOR = 303
const FULL = 246

const GLASS =
  "M58 30C58 46 18 46 18 82V280Q18 310 48 310H172Q202 310 202 280V82C202 46 162 46 162 30Z"

/** A waterline two jars wide with the water below it, for a wave that moves by one crest. */
const WAVE = `M-110 0${"q13.75 -7 27.5 0t27.5 0".repeat(8)}V320H-110Z`

/** Pebbles worn round, one unit in size. */
const WORN = [
  "M-.96 .1C-.99-.52-.52-.92 .08-.9C.68-.88 1-.42 .97 .12C.93 .64 .5 .9-.05 .88C-.6 .86-.93 .62-.96 .1Z",
  "M-.95-.08C-.9-.6-.42-.86 .14-.88C.72-.88 .98-.3 .95 .18C.9 .7 .42 .88-.12 .9C-.7 .9-1 .46-.95-.08Z",
  "M-.94 .16C-1-.36-.66-.86-.06-.9C.52-.92 .96-.56 .96-.04C.96 .56 .6 .9 .04 .9C-.5 .9-.88 .66-.94 .16Z",
] as const

const worn = (index: number) => WORN[index % WORN.length]
const turned = (index: number, size: number) =>
  `rotate(${(index * 67) % 360}) scale(${size * 0.98})`

interface Lying {
  readonly x: number
  readonly y: number
}

/** Rows of pebbles that rest in the gaps of the row below, as large as the jar has room for. */
const pack = (count: number) => {
  for (let columns = 2; ; columns += 1) {
    const size = ROOM / (2 * columns)
    const at: Array<Lying> = []
    let row = 0
    while (at.length < count) {
      const long = columns - (row % 2)
      const first = LEFT + size * (1 + (row % 2))
      for (let index = 0; index < long && at.length < count; index += 1)
        at.push({ x: first + index * 2 * size, y: FLOOR - size * (1 + row * 1.68) })
      row += 1
    }
    const height = count === 0 ? 0 : size * (2 + (row - 1) * 1.68)
    if (height <= FULL) return { size, at, height }
  }
}

/** Vision 5's focus timer: a jar whose pebbles settle and whose water rises as the task goes on. */
export function Jar({ planner }: { readonly planner: Planner }) {
  const { focus: task, timer, running } = planner
  const status = timer?.status
  return (
    <section className={styles.jarPanel} data-pane="jar" aria-labelledby="jar-title">
      <div className={styles.panelHead}>
        <h2 id="jar-title" tabIndex={-1} data-fallback="">
          The jar
        </h2>
        <label className={styles.fast} htmlFor="fast-clock">
          Fast clock 60×
          <Switch.Root
            id="fast-clock"
            className={styles.switch}
            checked={planner.fast}
            onCheckedChange={planner.setFast}
          >
            <Switch.Thumb className={styles.thumb} />
          </Switch.Root>
        </label>
      </div>
      <Glass key={task?.id ?? "none"} task={task} running={running} tickMs={planner.tickMs} />
      {task === undefined ? (
        <p className={styles.jarEmpty}>The jar is empty. Pick a pebble and start to focus on it.</p>
      ) : (
        <div className={styles.jarCard}>
          <h3>{task.title}</h3>
          <div className={styles.timer} role="timer" aria-label="Time left">
            <Digits value={countdown(task.minutes - task.focused)} />
          </div>
          <p>
            {duration(task.focused)} in the jar, {duration(Math.ceil(task.minutes - task.focused))}{" "}
            left
          </p>
          <div className={styles.controls}>
            {status === "finished" ? (
              <>
                <button
                  type="button"
                  className={styles.strong}
                  onClick={() => planner.toggleDone(task.id)}
                >
                  <IconCheck size={18} stroke={3} aria-hidden="true" />
                  Mark done
                </button>
                <button
                  type="button"
                  className={styles.plain}
                  onClick={() => planner.extend(task.id)}
                >
                  Add 15 min
                </button>
              </>
            ) : (
              <>
                {running ? (
                  <button type="button" className={styles.strong} onClick={planner.pause}>
                    <IconPlayerPauseFilled size={18} aria-hidden="true" />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles.strong}
                    disabled={task.done}
                    onClick={() => planner.start(task.id)}
                  >
                    <IconPlayerPlayFilled size={18} aria-hidden="true" />
                    {status === "paused" ? "Resume" : "Start focus"}
                  </button>
                )}
                <button
                  type="button"
                  className={styles.plain}
                  disabled={status === undefined}
                  onClick={planner.stop}
                >
                  <IconPlayerStopFilled size={18} aria-hidden="true" />
                  Stop
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

function Glass({
  task,
  running,
  tickMs,
}: {
  readonly task: Task | undefined
  readonly running: boolean
  readonly tickMs: number
}) {
  const count = task === undefined ? 0 : task.minutes / PEBBLE
  const { size, at, height } = pack(count)
  const settled = task === undefined ? 0 : Math.floor(task.focused / PEBBLE + 1e-6)
  // The last minute brings the water just over the topmost pebble.
  const level = FLOOR + 15 - share(task?.focused ?? 0, task?.minutes ?? 0) * (height + 21)
  const surface = {
    transform: `translateY(${level}px)`,
    transitionDuration: running ? `${tickMs}ms` : undefined,
  } as CSSProperties
  return (
    <svg
      className={styles.jar}
      viewBox="0 0 220 318"
      data-running={running ? "" : undefined}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="jar-inside">
          <path d={GLASS} />
        </clipPath>
      </defs>
      <path className={styles.glassBack} d={GLASS} />
      <g clipPath="url(#jar-inside)">
        <g className={styles.surface} style={surface}>
          <path className={styles.waveBack} d={WAVE} />
        </g>
        {at.map(({ x, y }, index) => (
          <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
            {task === undefined || index >= settled ? (
              <path className={styles.toCome} transform={turned(index, size)} d={worn(index)} />
            ) : (
              <g
                className={styles.settled}
                data-category={task.category}
                style={{ "--index": index } as CSSProperties}
              >
                <path transform={turned(index, size)} d={worn(index)} />
                <g transform={`translate(${-size * 0.45} ${-size * 0.45})`}>
                  <CategoryIcon category={task.category} size={size * 0.9} stroke={2} />
                </g>
              </g>
            )}
          </g>
        ))}
        <g className={styles.surface} style={surface}>
          <path className={styles.waveFront} d={WAVE} />
        </g>
      </g>
      <path className={styles.glass} d={GLASS} />
      <path className={styles.shine} d="M32 92C33 76 42 70 52 64M31 108V160" />
      <rect className={styles.rim} x="48" y="12" width="124" height="20" rx="10" />
    </svg>
  )
}
