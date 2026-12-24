"use client"

import { type KeyboardEvent, useEffect, useRef, useState } from "react"

import type { Task } from "./data"
import { focusOn, type Tide } from "./store"
import { clamp, clashOf, DAY_END, DAY_START, firstFit, nextFit, snap, span, STEP } from "./time"

/**
 * The way to put a task on the day without dragging: a slider on the timeline that moves with the
 * arrow keys, with buttons that do the same for a finger. It starts on the first place that is
 * free and passes over taken ones, unless `strict` keeps those in the way and says what is there.
 */
export const usePlacing = (
  tide: Tide,
  options: { strict?: boolean; onBegin?: () => void } = {},
) => {
  const [state, setState] = useState<{ id: string; start: number } | null>(null)
  const sliderRef = useRef<HTMLDivElement>(null)
  const task = tide.tasks.find(({ id }) => id === state?.id)
  const active = task !== undefined && state !== null ? { task, start: state.start } : null
  const clash = active && clashOf(tide.tasks, active.start, active.task.minutes, active.task.id)

  const begin = (of: Task) => {
    const start = of.start ?? firstFit(tide.tasks, tide.minute, of.minutes)
    if (start === undefined) {
      tide.notify(`There is no room left today for ${of.title}`)
      return
    }
    options.onBegin?.()
    tide.select(of.id)
    setState({ id: of.id, start })
  }

  const cancel = () => {
    if (active === null) return
    setState(null)
    tide.say(`${active.task.title} stays where it was`)
    focusOn(`task-${active.task.id}`)
  }

  const commit = () => {
    if (active === null || !tide.place(active.task, active.start)) return
    setState(null)
    focusOn(`task-${active.task.id}`)
  }

  const moveBy = (minutes: number) => {
    if (active === null) return
    const wanted = clamp(active.start + minutes, DAY_START, DAY_END - active.task.minutes)
    const step = Math.sign(minutes) * STEP
    const start = options.strict
      ? wanted
      : nextFit(tide.tasks, wanted, active.task.minutes, active.task.id, step)
    if (start !== undefined) setState({ id: active.task.id, start })
  }

  /** Takes a pressed place of the timeline: the closest free start at or after it. */
  const moveTo = (minute: number) => {
    if (active === null) return
    const wanted = snap(minute, active.task.minutes)
    const start = options.strict
      ? wanted
      : (nextFit(tide.tasks, wanted, active.task.minutes, active.task.id, STEP) ??
        nextFit(tide.tasks, wanted, active.task.minutes, active.task.id, -STEP))
    if (start !== undefined) setState({ id: active.task.id, start })
  }

  const id = active?.task.id
  const start = active?.start
  useEffect(() => {
    if (id !== undefined) sliderRef.current?.focus({ preventScroll: true })
  }, [id])
  useEffect(() => {
    if (start !== undefined)
      sliderRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [id, start])

  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Readonly<Record<string, () => void>> = {
      ArrowUp: () => moveBy(-STEP),
      ArrowLeft: () => moveBy(-STEP),
      ArrowDown: () => moveBy(STEP),
      ArrowRight: () => moveBy(STEP),
      PageUp: () => moveBy(-60),
      PageDown: () => moveBy(60),
      Home: () => moveTo(DAY_START),
      End: () => moveTo(DAY_END),
      Enter: commit,
      " ": commit,
      Escape: cancel,
    }
    const run = moves[event.key]
    if (run === undefined) return
    event.preventDefault()
    event.stopPropagation()
    run()
  }

  return {
    active: active && { ...active, clash: clash ?? undefined },
    begin,
    cancel,
    commit,
    moveBy,
    moveTo,
    sliderRef,
    sliderProps: active && {
      role: "slider",
      tabIndex: 0,
      "aria-label": `Time for ${active.task.title}`,
      "aria-valuemin": DAY_START,
      "aria-valuemax": DAY_END - active.task.minutes,
      "aria-valuenow": active.start,
      "aria-valuetext": clash
        ? `${span(active.start, active.task.minutes)}, overlaps ${clash.title}`
        : span(active.start, active.task.minutes),
      onKeyDown,
    },
  }
}

export type Placing = ReturnType<typeof usePlacing>
