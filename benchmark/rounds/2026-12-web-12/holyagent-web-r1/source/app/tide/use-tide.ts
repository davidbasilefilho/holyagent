import {
  type Icon,
  IconCalendarPlus,
  IconCheck,
  IconArrowBackUp,
  IconArrowsMove,
  IconClockPlus,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconRotateClockwise,
  IconTrash,
} from "@tabler/icons-react"
import { useEffect, useState, useSyncExternalStore } from "react"

import { agendaOf, formatSpan, leftOf, overlapAt, type Task, waitingOf } from "./model"
import { createTideStore, type TideState, type TideStore } from "./store"

/** One vision's day: its store, its state now and what follows from it. */
export const useTide = () => {
  const [store] = useState(createTideStore)
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getServerState)

  // The day moves on whole seconds, counted from when it began so that ticks never drift.
  useEffect(() => {
    const began = performance.now()
    let counted = 0
    let timeout = 0
    const next = () => {
      const elapsed = performance.now() - began
      const whole = Math.floor(elapsed / 1000)
      if (whole > counted) {
        store.tick((whole - counted) * store.getState().speed)
        counted = whole
      }
      timeout = window.setTimeout(next, 1000 - (elapsed % 1000) + 4)
    }
    next()
    return () => window.clearTimeout(timeout)
  }, [store])

  const { tasks, timer, selectedId, placing, now } = state
  const byId = (id: string | null | undefined) => tasks.find((task) => task.id === id)
  const agenda = agendaOf(tasks)
  const selected = byId(selectedId)
  const running = byId(timer?.taskId)
  // The timer shows the task it runs on, else the chosen one, else the next one of the day.
  const focus =
    running ??
    selected ??
    agenda.find((task) => !task.done && (task.start + task.minutes) * 60 > now) ??
    agenda.find((task) => !task.done)
  const held = byId(placing?.taskId)

  return {
    store,
    state,
    agenda,
    waiting: waitingOf(tasks),
    selected,
    focus,
    isRunning: timer?.running === true,
    /** The task in hand and where it would land, or undefined while there is none. */
    held:
      held === undefined || placing === null
        ? undefined
        : {
            task: held,
            mode: placing.mode,
            start: placing.start,
            overlap:
              placing.start === null
                ? undefined
                : overlapAt(tasks, held.id, placing.start, held.minutes),
          },
  }
}

export type Tide = ReturnType<typeof useTide>

/** Something a person can do to a task: the same list in every vision, drawn by each. */
export interface TaskAction {
  readonly key: "focus" | "done" | "place" | "shelve" | "edit" | "remove"
  readonly label: string
  readonly icon: Icon
  readonly run: () => void
  readonly disabled?: boolean
}

/** Moves the keyboard to a task's own button, or to the first marked place when it is gone. */
export const focusTask = (id: string | null) =>
  requestAnimationFrame(() => {
    const own =
      id === null
        ? null
        : document.querySelector<HTMLElement>(
            `[data-task-el="${id}"] [data-task-button], [data-task-el="${id}"][data-task-button]`,
          )
    const target =
      own !== null && own.offsetParent !== null
        ? own
        : document.querySelector<HTMLElement>("[data-fallback-focus]")
    target?.focus()
  })

/** What the main button of the timer does for a task right now. */
export const focusAction = (store: TideStore, state: TideState, task: Task | undefined) => {
  if (task === undefined)
    return {
      label: "Start focus",
      icon: IconPlayerPlayFilled,
      disabled: true,
      run: () => undefined,
    }
  if (state.timer?.taskId === task.id)
    return state.timer.running
      ? { label: "Pause", icon: IconPlayerPauseFilled, disabled: false, run: store.toggleTimer }
      : { label: "Resume", icon: IconPlayerPlayFilled, disabled: false, run: store.toggleTimer }
  if (task.done)
    return {
      label: "Open again",
      icon: IconRotateClockwise,
      disabled: false,
      run: () => store.setDone(task.id, false),
    }
  if (leftOf(task) === 0)
    return {
      label: "Add 15 min",
      icon: IconClockPlus,
      disabled: false,
      run: () => store.extend(task.id),
    }
  return {
    label: "Start focus",
    icon: IconPlayerPlayFilled,
    disabled: false,
    run: () => store.start(task.id),
  }
}

/** The actions of a task, with the name a vision gives its list of waiting tasks. */
export const taskActions = (
  store: TideStore,
  state: TideState,
  task: Task,
  shelve: string,
): ReadonlyArray<TaskAction> => {
  const focus = focusAction(store, state, task)
  return [
    ...(task.done ? [] : [{ key: "focus" as const, ...focus }]),
    {
      key: "done",
      label: task.done ? "Open again" : "Mark done",
      icon: task.done ? IconRotateClockwise : IconCheck,
      run: () => store.setDone(task.id, !task.done),
    },
    {
      key: "place",
      label: task.start === null ? "Schedule" : "Move",
      icon: task.start === null ? IconCalendarPlus : IconArrowsMove,
      run: () => store.pickUp(task.id, "keys"),
    },
    ...(task.start === null
      ? []
      : [
          {
            key: "shelve" as const,
            label: shelve,
            icon: IconArrowBackUp,
            run: () => {
              store.unschedule(task.id)
              focusTask(task.id)
            },
          },
        ]),
    { key: "edit", label: "Edit", icon: IconPencil, run: () => store.openEditor(task.id) },
    {
      key: "remove",
      label: "Remove",
      icon: IconTrash,
      run: () => {
        store.remove(task.id)
        focusTask(null)
      },
    },
  ]
}

/** A task's name with its time and state, for a control that shows less than that. */
export const describeTask = (task: Task) =>
  [
    task.title,
    task.start === null ? `${task.minutes} minutes` : formatSpan(task.start, task.minutes),
    ...(task.done ? ["done"] : []),
  ].join(", ")
