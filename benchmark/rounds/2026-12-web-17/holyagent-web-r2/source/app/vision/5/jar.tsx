import type { CSSProperties } from "react"

import { timerActions, timerStatus } from "../../tide/actions"
import type { Task } from "../../tide/data"
import { progress, remaining, type Tide } from "../../tide/store"
import { countdown, duration, SLOT } from "../../tide/time"
import { Pebble } from "./pebble"

import styles from "./vision.module.css"

const GLASS =
  "M56 26H184V44C184 56 212 60 212 88V226Q212 256 182 256H58Q28 256 28 226V88C28 60 56 56 56 44Z"

/** The height of a full jar's water, and of its floor, in the jar's drawing. */
const FULL = 84
const FLOOR = 256

/** Three waves of 80 side by side and one to spare, so the water can drift without an end. */
const WAVE = `M0 4${"c14 -7 26 -7 40 0s26 7 40 0".repeat(5)}V220H0Z`

interface Stone {
  readonly left: number
  readonly bottom: number
  readonly width: number
  readonly height: number
}

/** Where the stones of a task lie in the jar: one for each quarter of an hour, in rows. */
const heap = (count: number): ReadonlyArray<Stone> => {
  const perRow = count <= 4 ? 2 : count <= 9 ? 3 : 4
  const width = Math.min(76, 168 / perRow)
  const height = width * (count > 12 ? 0.62 : 0.72)
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / perRow)
    const inRow = Math.min(perRow, count - row * perRow)
    const column = index % perRow
    // Each row is pushed a little aside, so the stones look dropped and not set.
    const lean = (row % 2 === 0 ? -1 : 1) * Math.min(6, (172 - inRow * width) / 2)
    return {
      left: 120 - (inRow * width) / 2 + column * width + lean,
      bottom: row * height * 0.9 + ((index * 5) % 4),
      width,
      height,
    }
  })
}

/** A length of the jar's drawing, 240 wide, as it is on the page at any size of the jar. */
const inJar = (length: number) => `${(length / 240) * 100}cqw`

/** The jar: stones for the task, and water that rises around them as its time passes. */
const Jar = ({
  task,
  isRunning,
  isBegun,
}: {
  readonly task: Task
  readonly isRunning: boolean
  readonly isBegun: boolean
}) => {
  const level = FLOOR - progress(task) * (FLOOR - FULL)
  const stones = heap(Math.max(1, Math.round(task.minutes / SLOT)))
  return (
    <div className={styles.jar} data-running={isRunning || undefined} aria-hidden="true">
      <svg className={styles.jarBack} viewBox="0 0 240 270">
        <path className={styles.glassFill} d={GLASS} />
      </svg>
      <div className={styles.heap}>
        {stones.map((stone, index) => (
          <span
            key={`${task.id}-${isBegun}-${index}`}
            className={styles.inJar}
            data-begun={isBegun || undefined}
            style={
              {
                left: `${(stone.left / 240) * 100}%`,
                bottom: `${((270 - FLOOR + stone.bottom + 2) / 270) * 100}%`,
                "--delay": `${index * 55}ms`,
              } as CSSProperties
            }
          >
            <Pebble
              name={`${task.id}${index}`}
              category={task.category}
              width={inJar(stone.width - 2)}
              height={inJar(stone.height)}
              isPlace={!isBegun}
              hasIcon={false}
            />
          </span>
        ))}
      </div>
      <svg className={styles.jarFront} viewBox="0 0 240 270">
        <defs>
          <clipPath id="glass">
            <path d={GLASS} />
          </clipPath>
        </defs>
        <g clipPath="url(#glass)">
          <g className={styles.level} style={{ transform: `translateY(${level}px)` }}>
            <path className={styles.waveBack} d={WAVE} />
            <path className={styles.wave} d={WAVE} />
          </g>
        </g>
        {[0.25, 0.5, 0.75, 1].map((share) => {
          const y = FLOOR - share * (FLOOR - FULL)
          return (
            <path key={share} className={styles.mark} d={`M196 ${y}H${share === 1 ? 178 : 186}`} />
          )
        })}
        <path className={styles.glass} d={GLASS} />
        <path className={styles.gleam} d="M44 96V196" />
        <rect className={styles.lid} x={46} y={10} width={148} height={18} rx={9} />
      </svg>
    </div>
  )
}

/** The focus timer: the jar, the time that is left and the controls. */
export const JarPanel = ({ tide }: { readonly tide: Tide }) => {
  const task = tide.timerTask
  if (task === undefined) {
    return (
      <>
        <h2 id="jar-title">An empty jar</h2>
        <p className={styles.empty}>Add a pebble, then fill the jar with it.</p>
      </>
    )
  }
  const isOnTimer = tide.focus?.taskId === task.id
  const isBegun = isOnTimer || task.focused > 0
  return (
    <>
      <h2 id="jar-title" className={styles.jarTitle}>
        {task.title}
      </h2>
      <p className={styles.jarStatus}>{timerStatus(tide, task)}</p>
      <Jar task={task} isRunning={isOnTimer && tide.focus?.running === true} isBegun={isBegun} />
      <p className={styles.timer} role="timer" aria-label="Time left">
        {countdown(remaining(task))}
      </p>
      <p className={styles.jarNote}>
        {duration(Math.floor(task.focused / 60))} of {duration(task.minutes)} in the jar
      </p>
      <div className={styles.jarButtons}>
        {timerActions(tide, task).map(({ key, label, Icon, run }) => (
          <button
            key={key}
            type="button"
            data-action={key}
            className={key === "run" ? styles.primary : styles.quiet}
            onClick={run}
          >
            <Icon aria-hidden="true" size={18} stroke={2.25} />
            {label}
          </button>
        ))}
      </div>
    </>
  )
}
