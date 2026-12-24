"use client"

import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react"

import { clockTime, spokenDuration, timeSpan } from "./format"
import { clashWith, DAY_END, DAY_START, firstFreeFrom, fits, STEP, stepFree } from "./model"
import { focusTask, type Planner } from "./planner"

import styles from "./ui.module.css"

/**
 * Placing a task without dragging: one preview on the timeline that the arrow keys, two buttons or
 * a press on the timeline move, and that Enter or a button puts down.
 */
export const usePlacing = (planner: Planner, { allowTaken = false } = {}) => {
  const [place, setPlace] = useState<{ id: string; start: number } | null>(null)
  const { tasks } = planner
  const task = place === null ? undefined : tasks.find(({ id }) => id === place.id)
  const current =
    place === null || task === undefined || task.done ? null : { task, start: place.start }

  const cancel = () => {
    if (current !== null) focusTask(current.task.id)
    setPlace(null)
  }
  const put = (start: number) => {
    if (current === null) return false
    const { id, minutes, title } = current.task
    const clash = clashWith(tasks, id, start, minutes)
    if (clash !== undefined || !fits(tasks, id, start, minutes)) {
      planner.say(`${title} cannot go there: ${clash?.title ?? "the day ends"} is in the way`)
      return false
    }
    planner.schedule(id, start)
    setPlace(null)
    focusTask(id)
    return true
  }
  const move = (steps: number) => {
    if (current === null) return
    const { id, minutes } = current.task
    const wanted = current.start + steps * STEP
    const last = DAY_END - minutes
    const start = allowTaken
      ? Math.min(last, Math.max(DAY_START, wanted))
      : fits(tasks, id, wanted, minutes)
        ? wanted
        : stepFree(
            tasks,
            id,
            Math.min(last, Math.max(DAY_START, wanted)),
            minutes,
            steps > 0 ? 1 : -1,
          )
    if (start !== null) setPlace({ id, start })
  }

  return {
    current:
      current === null
        ? null
        : {
            ...current,
            clash: clashWith(tasks, current.task.id, current.start, current.task.minutes),
          },
    begin: (id: string) => {
      const next = tasks.find((candidate) => candidate.id === id)
      if (next === undefined) return
      planner.hush()
      const start = next.start ?? firstFreeFrom(tasks, id, planner.minute, next.minutes)
      if (start === null) planner.say(`The day has no room for ${next.title}`)
      else setPlace({ id, start })
    },
    move,
    put,
    confirm: () => {
      if (current !== null) put(current.start)
    },
    cancel,
  }
}

export type Placing = ReturnType<typeof usePlacing>

const KEYS: Readonly<Record<string, number>> = {
  ArrowUp: -1,
  ArrowLeft: -1,
  ArrowDown: 1,
  ArrowRight: 1,
  PageUp: -4,
  PageDown: 4,
}

/**
 * The preview itself, with a slider over the hours of the day laid on it that takes the focus when
 * it appears.
 */
export const PlaceSlider = ({
  placing,
  className,
  style,
  children,
}: {
  readonly placing: Placing
  readonly className?: string | undefined
  readonly style?: CSSProperties
  readonly children?: ReactNode
}) => {
  const slider = useRef<HTMLInputElement>(null)
  const start = placing.current?.start
  const id = placing.current?.task.id
  useEffect(() => {
    slider.current?.focus({ preventScroll: true })
  }, [id])
  useEffect(() => {
    // After the timeline's own scroll to the present, when both happen in one update.
    const frame = requestAnimationFrame(() =>
      slider.current?.parentElement?.scrollIntoView({ block: "nearest", inline: "nearest" }),
    )
    return () => cancelAnimationFrame(frame)
  }, [start, id])
  if (placing.current === null) return null
  const { task, clash } = placing.current
  const onKeyDown = (event: KeyboardEvent) => {
    const steps = KEYS[event.key]
    if (steps !== undefined) placing.move(steps)
    else if (event.key === "Enter" || event.key === " ") placing.confirm()
    else if (event.key === "Escape") placing.cancel()
    else return
    event.preventDefault()
    event.stopPropagation()
  }
  return (
    <div data-clash={clash ? "" : undefined} className={className} style={style}>
      {children ?? `${task.title} ${timeSpan(placing.current.start, task.minutes)}`}
      <input
        ref={slider}
        type="range"
        className={styles["slider"]}
        aria-label={`Start of ${task.title}. Arrow keys move it, Enter places it, Escape cancels.`}
        aria-valuetext={`${clockTime(placing.current.start)}, ${spokenDuration(task.minutes)}${clash ? `, overlaps ${clash.title}` : ""}`}
        min={DAY_START}
        max={DAY_END - task.minutes}
        step={STEP}
        value={placing.current.start}
        onChange={(event) => {
          const steps = Math.round((event.target.valueAsNumber - (start ?? 0)) / STEP)
          if (steps !== 0) placing.move(steps)
        }}
        onKeyDown={onKeyDown}
      />
    </div>
  )
}
