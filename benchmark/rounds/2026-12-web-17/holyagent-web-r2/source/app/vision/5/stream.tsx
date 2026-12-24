import { IconCheck } from "@tabler/icons-react"
import type { ComponentProps, RefObject } from "react"

import { CATEGORY_NAMES, type Task } from "../../tide/data"
import type { Drag, useTaskDrag } from "../../tide/drag"
import { PlacingSurface } from "../../tide/parts"
import type { Placing } from "../../tide/placing"
import { progress, type Tide } from "../../tide/store"
import { TaskPopover } from "../../tide/task-popover"
import { clock, DAY_LENGTH, DAY_START, duration, HOURS, span } from "../../tide/time"
import { fonts } from "./fonts"
import { Pebble } from "./pebble"

import styles from "./vision.module.css"

/** The length of an hour along the stream, in pixels: a quarter of one still holds a line. */
export const HOUR = 100

const LENGTH = (DAY_LENGTH / 60) * HOUR
const CENTRE = 106
const HALF = 52
const SWAY = 18

/** The middle of the stream at a height, as it winds down the day. */
const middleAt = (y: number) => CENTRE + SWAY * Math.sin(y / 88)

const toPixels = (minutes: number) => (minutes / 60) * HOUR

const round = (value: number) => Math.round(value * 10) / 10

/** A line that follows the stream at a distance from its middle. */
const bank = (offset: number, isUpward = false) => {
  const steps = Array.from({ length: LENGTH / 20 + 3 }, (_, index) => (index - 1) * 20)
  const heights = isUpward ? steps.toReversed() : steps
  return heights.map((y) => `${round(middleAt(y) + offset)} ${y}`).join("L")
}

const WATER = `M${bank(-HALF)}L${bank(HALF, true)}Z`
const RIPPLES = [-26, 4, 30].map((offset) => `M${bank(offset)}`)

/** How wide a pebble lies in the stream: wider the longer the task, never past the banks. */
const widthOf = (minutes: number) => Math.min(94, Math.round(28 + minutes * 1.05))

interface StreamProps {
  readonly tide: Tide
  readonly drag: Drag | null
  readonly placing: Placing
  readonly track: RefObject<HTMLDivElement | null>
  readonly dragProps: ReturnType<typeof useTaskDrag>["dragProps"]
  readonly options: ComponentProps<typeof TaskPopover>["options"]
  readonly onStart: (task: Task) => void
  readonly minuteAt: (y: number) => number
}

/** The day as a stream that winds down the page, with each pebble at rest at its hour. */
export const Stream = ({
  tide,
  drag,
  placing,
  track,
  dragProps,
  options,
  onStart,
  minuteAt,
}: StreamProps) => {
  const coming =
    drag !== null
      ? drag.start === null
        ? undefined
        : { task: drag.task, start: drag.start }
      : placing.task === undefined
        ? undefined
        : { task: placing.task, start: placing.start }
  const nowAt = toPixels(tide.minute - DAY_START)
  return (
    <div ref={track} className={styles.stream} style={{ height: LENGTH }}>
      <svg className={styles.water} width={220} height={LENGTH} aria-hidden="true">
        <path className={styles.flow} d={WATER} />
        {RIPPLES.map((ripple) => (
          <path key={ripple} className={styles.ripple} d={ripple} />
        ))}
      </svg>
      <ol className={styles.hours} aria-hidden="true">
        {HOURS.map((hour, index) => (
          <li
            key={hour}
            data-near={Math.abs(hour * 60 - tide.minute) < 12 || undefined}
            style={{ top: index * HOUR, left: middleAt(index * HOUR) - HALF - 10 }}
          >
            {String(hour).padStart(2, "0")}
          </li>
        ))}
      </ol>
      {tide.minute >= DAY_START ? (
        <div className={styles.now} style={{ transform: `translateY(${nowAt}px)` }}>
          <span>
            <span className="sr-only">Now </span>
            {clock(tide.minute)}
          </span>
        </div>
      ) : null}
      <ol className={styles.resting} aria-label="Pebbles in the stream">
        {tide.scheduled.map((task) => {
          const top = toPixels((task.start ?? 0) - DAY_START)
          const height = toPixels(task.minutes)
          const width = widthOf(task.minutes)
          const middle = middleAt(top + height / 2)
          return (
            <li
              key={task.id}
              className={styles.rest}
              data-task={task.id}
              data-done={task.done || undefined}
              data-dragged={drag?.task.id === task.id || undefined}
              data-running={
                (tide.focus?.running === true && tide.focus.taskId === task.id) || undefined
              }
              style={{ top, height, left: middle - width / 2 }}
              {...dragProps(task)}
            >
              <TaskPopover
                tide={tide}
                task={task}
                options={options}
                className={styles.restButton}
                onStart={onStart}
                styles={{ ...styles, fonts }}
              >
                <Pebble
                  name={task.id}
                  category={task.category}
                  width={width}
                  height={height - 3}
                  wet={task.done ? 0 : progress(task)}
                />
                <span
                  className={styles.tag}
                  data-short={task.minutes < 30 || undefined}
                  style={{
                    marginLeft: middleAt(top + height / 2) + HALF + 8 - (middle + width / 2),
                  }}
                >
                  <span className={styles.tagTitle}>
                    {task.title}
                    {task.done ? <IconCheck aria-label="done" size={16} stroke={2.5} /> : null}
                  </span>
                  <span className={styles.tagTime}>
                    {span(task.start ?? 0, task.minutes)}
                    <span className="sr-only">, {CATEGORY_NAMES[task.category]}</span>
                  </span>
                </span>
              </TaskPopover>
            </li>
          )
        })}
      </ol>
      <PlacingSurface
        placing={placing}
        className={styles.surface}
        minuteAt={(event) => minuteAt(event.clientY) - (placing.task?.minutes ?? 0) / 2}
      />
      {coming === undefined ? null : (
        <div
          className={styles.coming}
          style={{
            top: toPixels(coming.start - DAY_START),
            height: toPixels(coming.task.minutes),
            left:
              middleAt(toPixels(coming.start - DAY_START + coming.task.minutes / 2)) -
              widthOf(coming.task.minutes) / 2,
          }}
          {...(drag === null ? placing.sliderProps : { "aria-hidden": true })}
        >
          <Pebble
            name={coming.task.id}
            category={coming.task.category}
            width={widthOf(coming.task.minutes)}
            height={toPixels(coming.task.minutes) - 3}
            isPlace
          />
          <span className={styles.comingTime}>
            {clock(coming.start)}
            <span className="sr-only"> for {duration(coming.task.minutes)}</span>
          </span>
        </div>
      )}
    </div>
  )
}
