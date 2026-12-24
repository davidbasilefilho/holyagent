"use client"

import { Toast } from "@base-ui/react/toast"
import { useEffect, useReducer, useState, useSyncExternalStore } from "react"

import type { Task } from "./data"
import { type Draft, FAST, INITIAL, reduce } from "./state"
import { length, span } from "./time"

const midnight = () => new Date().setHours(0, 0, 0, 0)

const everyMinute = (notify: () => void) => {
  const id = setInterval(notify, 60_000)
  return () => clearInterval(id)
}

/** Today's date. The page is built ahead of time, so the browser's date replaces the build's. */
export const useToday = () => {
  const [built] = useState(midnight)
  return new Date(useSyncExternalStore(everyMinute, midnight, () => built))
}

/** Runs `then` once the coming render is on the page. */
export const afterRender = (then: () => void) =>
  requestAnimationFrame(() => requestAnimationFrame(then))

/** How a view scrolls by itself: gliding, or at once for people who turned motion down. */
export const gliding = (): ScrollBehavior =>
  matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"

/** Focuses the first of the selectors that is on the page and visible. */
export const focusOn = (...selectors: ReadonlyArray<string>) =>
  afterRender(() => {
    for (const selector of selectors)
      for (const element of document.querySelectorAll<HTMLElement>(selector))
        if (element.checkVisibility({ visibilityProperty: true })) {
          element.focus({ preventScroll: true })
          // One inside a part that is turned off does not take the focus.
          if (document.activeElement === element) return
        }
  })

/** Focuses the first of the selectors, only when the focused control has gone from the page. */
export const keepFocus = (...selectors: ReadonlyArray<string>) =>
  afterRender(() => {
    const focused = document.activeElement
    if (
      focused === null ||
      focused === document.body ||
      (focused instanceof HTMLElement && !focused.checkVisibility())
    )
      focusOn(...selectors)
  })

/** The state of one Tide page with everything a person can do to it. */
export const useTide = () => {
  const [state, dispatch] = useReducer(reduce, INITIAL)
  const { add: notify, close } = Toast.useToastManager()
  const today = useToday()

  useEffect(() => {
    let last = performance.now()
    const id = setInterval(
      () => {
        const time = performance.now()
        dispatch({ type: "tick", seconds: ((time - last) / 1000) * state.pace })
        last = time
      },
      state.pace === 1 ? 1000 : 250,
    )
    return () => clearInterval(id)
  }, [state.pace])

  /** Shows one message in place of the last, so an Undo always belongs to the latest step. */
  const say = (title: string, undo?: () => void, id?: string) => {
    close()
    const onClick = () => {
      undo?.()
      close()
      if (id !== undefined) focusOn(`[data-task="${id}"]`, "[data-fallback]")
    }
    notify({
      title,
      timeout: 6000,
      ...(undo === undefined ? {} : { actionProps: { children: "Undo", onClick } }),
    })
  }

  return {
    state,
    today,
    say,
    add: (draft: Draft) => {
      dispatch({ type: "add", draft })
      say(
        draft.start === null
          ? `Added ${draft.title}`
          : `Added ${draft.title}, ${span(draft.start, draft.minutes)}`,
      )
      return `task-${state.nextNumber}`
    },
    edit: (id: string, draft: Draft) => {
      dispatch({ type: "edit", id, draft })
      say(`Saved ${draft.title}`)
    },
    remove: (task: Task) => {
      const index = state.tasks.findIndex(({ id }) => id === task.id)
      dispatch({ type: "remove", id: task.id })
      say(`Removed ${task.title}`, () => dispatch({ type: "restore", task, index }), task.id)
    },
    place: (task: Task, start: number) => {
      dispatch({ type: "place", id: task.id, start })
      say(
        `${task.title}: ${span(start, task.minutes)}`,
        () => dispatch({ type: "place", id: task.id, start: task.start }),
        task.id,
      )
    },
    unplace: (task: Task) => {
      dispatch({ type: "place", id: task.id, start: null })
      say(
        `${task.title} is waiting again`,
        () => dispatch({ type: "place", id: task.id, start: task.start }),
        task.id,
      )
    },
    setDone: (task: Task, done: boolean) => {
      dispatch({ type: "done", id: task.id, done })
      say(
        done
          ? `Done: ${task.title}, ${length(task.focused / 60)} focused`
          : `Open again: ${task.title}`,
        done ? () => dispatch({ type: "done", id: task.id, done: false }) : undefined,
        task.id,
      )
    },
    start: (id: string) => dispatch({ type: "start", id }),
    pause: () => dispatch({ type: "pause" }),
    stop: () => {
      const task = state.tasks.find(({ id }) => id === state.activeId)
      dispatch({ type: "stop" })
      if (task !== undefined)
        say(`Stopped: ${length(task.focused / 60)} focused on ${task.title} so far`)
    },
    fast: state.pace !== 1,
    setFast: (fast: boolean) => dispatch({ type: "pace", pace: fast ? FAST : 1 }),
  }
}

export type Tide = ReturnType<typeof useTide>
