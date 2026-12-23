"use client"

import { IconGripVertical } from "@tabler/icons-react"

import {
  CATEGORY_NAMES,
  DAY_END,
  DAY_MINUTES,
  DAY_START,
  HOURS,
  scheduledOf,
  type Task,
} from "../../tide/data"
import type { Tide } from "../../tide/store"
import { clock, length, progress, span } from "../../tide/time"
import type { Mover } from "../../tide/use-move"
import { Pebble, sizeIn } from "./pebble"

import s from "./pebbles.module.css"

/** Pixels an hour of the stream runs, and the calm water above the first and below the last. */
const HOUR = 78
const BANK = 28
const LENGTH = (DAY_MINUTES / 60) * HOUR + 2 * BANK

export interface Bed {
  readonly middle: number
  readonly sway: number
  readonly width: number
}

export const yOf = (minute: number) => BANK + ((minute - DAY_START) / 60) * HOUR
export const minuteOf = (y: number) => DAY_START + ((y - BANK) / HOUR) * 60

/** The middle of the stream at a height: two slow curves laid over each other. */
const xOf = (y: number, { middle, sway }: Bed) =>
  middle + sway * (0.75 * Math.sin(y / 62) + 0.25 * Math.sin(y / 27 + 1))

/** The stream's course between two heights, as a line to be drawn as wide as the water. */
const course = (from: number, to: number, bed: Bed, shift = 0) => {
  const steps = Math.max(1, Math.ceil((to - from) / 7))
  return Array.from({ length: steps + 1 }, (_, index) => {
    const y = from + ((to - from) * index) / steps
    return `${index === 0 ? "M" : "L"}${(xOf(y, bed) + shift).toFixed(1)} ${y.toFixed(1)}`
  }).join("")
}

/** Where the labels of the pebbles go: beside them, moved down only as far as they must be. */
const labelled = (tasks: ReadonlyArray<Task & { readonly start: number }>, wide: boolean) =>
  tasks.reduce<
    ReadonlyArray<{ readonly task: Task & { readonly start: number }; readonly top: number }>
  >((places, task) => {
    const tall = task.title.length > (wide ? 21 : 15) ? 66 : 48
    const before = places.at(-1)
    const bottom =
      before === undefined
        ? 0
        : before.top + (before.task.title.length > (wide ? 21 : 15) ? 66 : 48) + 5
    const wanted = yOf(task.start + task.minutes / 2) - tall / 2
    return [...places, { task, top: Math.max(bottom, wanted) }]
  }, [])

/** The day as a stream: hours on its banks, and each scheduled pebble in the water at its hour. */
export const Stream = ({
  tide,
  mover,
  bed,
  onOpen,
}: {
  readonly tide: Tide
  readonly mover: Mover
  readonly bed: Bed
  readonly onOpen: (task: Task) => void
}) => {
  const tasks = scheduledOf(tide.tasks)
  const { move } = mover
  const now = tide.seconds / 60
  const side = bed.middle + bed.sway + bed.width / 2 + 10
  const running = tide.timer?.running === true
  return (
    <div className={s.track} data-track="" style={{ height: LENGTH }}>
      <svg
        className={s.water}
        width={side + 20}
        height={LENGTH}
        aria-hidden="true"
        data-running={running ? "" : undefined}
      >
        <path className={s.shore} d={course(0, LENGTH, bed)} strokeWidth={bed.width + 12} />
        <path className={s.flow} d={course(0, LENGTH, bed)} strokeWidth={bed.width} />
        {tasks.map((task) => {
          const from = yOf(task.start) + 2
          const to = yOf(task.start + task.minutes) - 2
          const share = progress(task)
          return (
            <g key={task.id}>
              <path className={s.stretch} d={course(from, to, bed)} strokeWidth={bed.width} />
              {share > 0 && (
                <path
                  className={s.focused}
                  d={course(from, from + (to - from) * share, bed)}
                  strokeWidth={bed.width}
                />
              )}
            </g>
          )
        })}
        <path className={s.ripple} d={course(0, LENGTH, bed, -bed.width * 0.3)} />
        <path className={s.ripple} d={course(0, LENGTH, bed, bed.width * 0.33)} data-late="" />
      </svg>

      <div aria-hidden="true">
        {HOURS.map(
          (hour) =>
            Math.abs(hour * 60 - now) > 16 && (
              <span key={hour} className={s.hour} style={{ top: yOf(hour * 60) }}>
                {hour}:00
              </span>
            ),
        )}
      </div>
      {now <= DAY_END && (
        <div className={s.now} style={{ transform: `translateY(${yOf(now)}px)` }}>
          <span>
            <span className="sr-only">Now </span>
            {clock(tide.minute)}
          </span>
          <i style={{ width: xOf(yOf(now), bed) + bed.width / 2 }} />
        </div>
      )}

      <ol aria-label="Pebbles in the stream">
        {labelled(tasks, bed.width > 90).map(({ task, top }, index) => {
          const size = sizeIn.stream(task.minutes)
          const y = yOf(task.start + task.minutes / 2)
          const lean = (index % 2 === 0 ? -1 : 1) * Math.max(0, (bed.width - size) / 2 - 14) * 0.5
          return (
            <li
              key={task.id}
              data-selected={tide.selected?.id === task.id ? "" : undefined}
              data-done={task.done ? "" : undefined}
            >
              <div
                className={s.resting}
                style={{
                  top: y - size / 2,
                  left: xOf(y, bed) + lean - (size * 1.1) / 2,
                  animationDelay: `${index * 45}ms`,
                }}
                {...mover.taskProps(task)}
                onClick={() => onOpen(task)}
                aria-hidden="true"
              >
                <Pebble id={task.id} category={task.category} size={size} done={task.done} />
              </div>
              <div className={s.label} style={{ top, left: side }} {...mover.taskProps(task)}>
                <button
                  type="button"
                  className={s.labelName}
                  aria-pressed={tide.selected?.id === task.id}
                  onClick={() => onOpen(task)}
                >
                  <span className={s.labelTitle}>{task.title}</span>
                  <span className="sr-only">
                    , {CATEGORY_NAMES[task.category]}
                    {task.done ? ", done" : ""},{" "}
                  </span>
                  <span className={s.labelTime}>
                    {clock(task.start)}, {length(task.minutes)}
                  </span>
                </button>
                <button {...mover.gripProps(task)} className={s.grip}>
                  <IconGripVertical aria-hidden="true" size={18} />
                </button>
              </div>
            </li>
          )
        })}
      </ol>

      {move !== null &&
        move.start !== null &&
        (() => {
          const size = sizeIn.stream(move.task.minutes)
          const y = yOf(move.start + move.task.minutes / 2)
          return (
            <div
              className={s.berth}
              data-preview=""
              style={{ top: y - size / 2, left: xOf(y, bed) - (size * 1.1) / 2 }}
            >
              <i style={{ width: size * 1.1, height: size }} />
              {move.by === "keys" && <span>{span(move.start, move.task.minutes)}</span>}
            </div>
          )
        })()}
    </div>
  )
}
