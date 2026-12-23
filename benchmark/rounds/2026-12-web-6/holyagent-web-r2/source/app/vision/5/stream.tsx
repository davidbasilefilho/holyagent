"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties, Ref } from "react"

import { categoryName, DAY_END, DAY_START, type Task } from "../../tide/data"
import type { Placement } from "../../tide/placement"
import type { Tide } from "../../tide/store"
import { clockTime, span } from "../../tide/time"
import { Pebble } from "./pebble"

import styles from "./stream.module.css"

/** The pixels of an hour along the stream. */
const HOUR = 96
export const STREAM_HEIGHT = ((DAY_END - DAY_START) / 60) * HOUR
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index + 6)

/** How far down the stream a minute of the day is, in pixels. */
export const depthOf = (minute: number) => ((minute - DAY_START) / 60) * HOUR

/** How the stream lies in its panel: the middle of the water, how far it swings and how wide it is. */
interface Bed {
  readonly middle: number
  readonly swing: number
  readonly width: number
}

const WIDE: Bed = { middle: 124, swing: 24, width: 100 }
const NARROW: Bed = { middle: 98, swing: 14, width: 78 }

const bendAt = (bed: Bed, depth: number) => bed.middle + bed.swing * Math.sin(depth / 78)

const course = (bed: Bed) => {
  const points = Array.from({ length: Math.ceil(STREAM_HEIGHT / 16) + 5 }, (_, index) => {
    const depth = index * 16 - 32
    return `${bendAt(bed, depth).toFixed(1)},${depth}`
  })
  return `M${points.join(" L")}`
}

/** The height a label needs, so that the labels of short neighbouring tasks do not cover each other. */
const LABEL = 58

const labelShifts = (tasks: ReadonlyArray<Task>) => {
  let free = Number.NEGATIVE_INFINITY
  return tasks.map((task) => {
    const wanted = depthOf((task.start ?? 0) + task.duration / 2)
    const depth = Math.max(wanted, free)
    free = depth + LABEL
    return depth - wanted
  })
}

interface StreamProps {
  readonly tide: Tide
  readonly placement: Placement
  readonly narrow: boolean
  readonly ref: Ref<HTMLOListElement>
  readonly openId: string | null
  readonly onOpen: (task: Task, anchor: HTMLElement) => void
}

/** The day as a stream: hours along its bank, each task a pebble in the water at its hour. */
export function Stream({ tide, placement, narrow, ref, openId, onOpen }: StreamProps) {
  const bed = narrow ? NARROW : WIDE
  const path = course(bed)
  const { draft } = placement
  const shifts = labelShifts(tide.scheduled)
  const at = (minute: number) => {
    const depth = depthOf(minute)
    return { "--depth": `${depth}px`, "--bend": `${bendAt(bed, depth)}px` } as CSSProperties
  }
  return (
    <div
      className={styles["stream"]}
      style={{ height: STREAM_HEIGHT, "--bed": `${bed.width}px` } as CSSProperties}
    >
      <svg className={styles["water"]} height={STREAM_HEIGHT} aria-hidden="true">
        <path className={styles["bank"]} d={path} strokeWidth={bed.width + 8} />
        <path className={styles["bed"]} d={path} strokeWidth={bed.width} />
        <path className={styles["current"]} d={path} transform="translate(-22 0)" />
        <path className={styles["current"]} d={path} transform="translate(24 40)" />
      </svg>
      <div aria-hidden="true">
        {HOURS.map((hour) => (
          <span
            key={hour}
            className={styles["hour"]}
            style={at(hour * 60)}
            data-under={Math.abs(hour * 60 - tide.now) < 14 ? "" : undefined}
          >
            {clockTime(hour * 60)}
          </span>
        ))}
        {tide.sessions.map((session) => (
          <i
            key={`${session.taskId}-${session.from}`}
            className={styles["trail"]}
            style={
              {
                ...at(session.from),
                height: `${Math.max(3, depthOf(session.to) - depthOf(session.from))}px`,
              } as CSSProperties
            }
          />
        ))}
        <span className={styles["now"]} style={at(tide.now)}>
          <b>{clockTime(tide.now)}</b>
        </span>
      </div>
      <ol ref={ref} aria-label="Scheduled tasks">
        {tide.scheduled.map((task, index) => {
          const start = task.start ?? DAY_START
          return (
            <li
              key={`${task.id}-${start}`}
              className={styles["place"]}
              style={
                {
                  ...at(start + task.duration / 2),
                  "--shift": `${shifts[index] ?? 0}px`,
                } as CSSProperties
              }
              data-moving={draft?.task.id === task.id ? "" : undefined}
              data-selected={tide.selected?.id === task.id ? "" : undefined}
              data-running={tide.timer?.taskId === task.id ? "" : undefined}
              data-done={task.done ? "" : undefined}
              onPointerDown={(event) => placement.carry(event, task)}
            >
              <button
                type="button"
                className={styles["stone"]}
                data-lift={task.id}
                aria-haspopup="dialog"
                aria-expanded={openId === task.id}
                onClick={(event) => onOpen(task, event.currentTarget)}
              >
                <span className={styles["seat"]}>
                  <Pebble
                    minutes={task.duration}
                    category={task.category}
                    done={task.done}
                    cut={index}
                  />
                </span>
                <span className={styles["label"]}>
                  <strong>{task.title}</strong>
                  <span>{span(start, task.duration)}</span>
                  <span className={styles["spoken"]}>
                    {categoryName(task.category)}
                    {task.done ? ", done" : ""}
                  </span>
                </span>
              </button>
              <Checkbox.Root
                className={styles["check"] ?? ""}
                checked={task.done}
                onCheckedChange={() => tide.toggle(task)}
                aria-label={`Done: ${task.title}`}
                data-nodrag=""
              >
                <Checkbox.Indicator className={styles["tick"] ?? ""}>
                  <IconCheck aria-hidden="true" size={16} stroke={3.5} />
                </Checkbox.Indicator>
              </Checkbox.Root>
            </li>
          )
        })}
        {draft === null || draft.start === null ? null : (
          <li
            className={styles["draft"]}
            data-by={draft.by}
            style={at(draft.start + draft.task.duration / 2)}
            aria-hidden="true"
          >
            <span className={styles["seat"]}>
              <Pebble minutes={draft.task.duration} category={draft.task.category} />
            </span>
            <span className={styles["label"]}>
              <strong>{clockTime(draft.start)}</strong>
              <span>{draft.task.title}</span>
            </span>
          </li>
        )}
      </ol>
    </div>
  )
}
