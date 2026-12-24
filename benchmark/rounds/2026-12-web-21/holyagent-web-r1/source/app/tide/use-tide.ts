import { Toast } from "@base-ui/react/toast"
import { type MouseEvent, type RefObject, useReducer, useState } from "react"
import { flushSync } from "react-dom"

import type { Task } from "./content"
import { useDrag } from "./drag"
import { type Settle, settleInto, visibleElement } from "./motion"
import {
  agendaOf,
  blockerAt,
  changePlan,
  freeStarts,
  initialPlan,
  nearestStart,
  nextId,
  quarterNow,
  rangeOf,
  suggestedTask,
  type TaskFields,
  waitingOf,
} from "./plan"
import { DAY_END, readClock, span, STEP, useMinute } from "./time"

/** What the task dialog is open for: a new task, or the task with this id. */
export type FormTarget = { readonly id: string | null; readonly opener: Element | null }

/** An open menu of a task's actions, at an element or at the point of a secondary press. */
export interface MenuTarget {
  readonly id: string
  /** The task as it was when the menu opened, to close on once the task is removed. */
  readonly task: Task
  readonly opener: HTMLElement
  readonly at: DOMRect | null
}

/** A task being given a time with the keyboard or by tapping. */
export interface Placing {
  readonly id: string
  readonly start: number
}

export interface TideOptions {
  /** What this vision calls its list of waiting tasks, such as `inbox`. */
  readonly shelf: string
  /** With `refuse`, a carried task over a taken time is turned down instead of moved aside. */
  readonly overlap: "aside" | "refuse"
  readonly settle: Settle
  readonly minuteAt: (x: number, y: number) => number | null
  /** Whether a task from the waiting list is held by its start or by its middle. */
  readonly hold?: "start" | "middle"
  readonly scroller?: RefObject<HTMLElement | null>
  /** Brings the day into view when a task is about to be put on it. */
  readonly showDay?: (id: string) => void
}

/** Everything a vision needs to show and change the day; the vision itself is only its looks. */
export const useTide = (options: TideOptions) => {
  const { shelf, overlap, settle, minuteAt, hold = "start", scroller, showDay } = options
  const [plan, change] = useReducer(changePlan, undefined, () => initialPlan(readClock()))
  const minute = useMinute()
  const { tasks, focus } = plan
  const range = rangeOf(tasks, minute)
  const [selectedId, select] = useState<string | null>(null)
  const [form, setForm] = useState<{ open: boolean; key: number } & FormTarget>({
    open: false,
    key: 0,
    id: null,
    opener: null,
  })
  const [menu, setMenu] = useState<({ open: boolean } & MenuTarget) | null>(null)
  const [placing, setPlacing] = useState<Placing | null>(null)
  const [said, setSaid] = useState({ text: "", turn: 0 })
  const [toasts] = useState(() => Toast.createToastManager())

  const taskOf = (id: string | null | undefined) => tasks.find((task) => task.id === id) ?? null
  const running = focus !== null && focus.since !== null
  const selected = taskOf(selectedId)
  const current =
    taskOf(focus?.taskId) ??
    (selected !== null && !selected.done ? selected : suggestedTask(tasks, minute))

  /** Tells a screen reader what changed on screen. */
  const say = (text: string) => setSaid(({ turn }) => ({ text, turn: turn + 1 }))

  /** Shows a short message to everyone. */
  const tell = (text: string, action?: { readonly label: string; readonly run: () => void }) => {
    toasts.add({
      id: "tide",
      title: text,
      timeout: action === undefined ? 5000 : 8000,
      ...(action === undefined
        ? {}
        : {
            actionProps: {
              children: action.label,
              onClick: () => {
                toasts.close("tide")
                action.run()
              },
            },
          }),
    })
  }

  /** The button that starts the focus, of the ones on screen. */
  const startButton = () =>
    [...document.querySelectorAll<HTMLElement>("[data-start]")].find((element) =>
      element.checkVisibility(),
    )

  /** Puts the keyboard on a task, or on the start button when a small screen hides its list. */
  const focusTask = (id: string) => (visibleElement("data-task", id) ?? startButton())?.focus()

  /** Puts the keyboard on the task's neighbour before the task leaves its list. */
  const neighbourOf = (id: string) => {
    const element = visibleElement("data-task", id)
    const all = [...document.querySelectorAll<HTMLElement>("[data-task]")].filter((entry) =>
      entry.checkVisibility(),
    )
    const index = element === undefined ? -1 : all.indexOf(element)
    return all[index + 1] ?? all[index - 1] ?? null
  }

  const place = (id: string, start: number) => {
    const task = taskOf(id)
    if (task === null) return
    change({ type: "place", id, start })
    say(`${task.title} is scheduled for ${span(start, task.minutes)}`)
  }

  const shelve = (id: string) => {
    const task = taskOf(id)
    if (task === null || task.start === null) return
    change({ type: "place", id, start: null })
    say(`${task.title} is back in the ${shelf}`)
  }

  const refuse = (task: Task, blocker: Task | null) =>
    tell(
      blocker === null
        ? `No free time is long enough for ${task.title}`
        : `${blocker.title} already takes that time, so ${task.title} was not placed`,
    )

  const landing = (id: string, wanted: number) => {
    const task = taskOf(id)
    if (task === null) return { start: null, blocker: null }
    const snapped = Math.max(
      range.from,
      Math.min(DAY_END - task.minutes, Math.round(wanted / STEP) * STEP),
    )
    if (overlap === "refuse") {
      const blocker = blockerAt(tasks, id, snapped, task.minutes)
      return { start: snapped, blocker }
    }
    return {
      start: nearestStart(freeStarts(tasks, id, task.minutes, range), wanted),
      blocker: null,
    }
  }

  const { drag, ghostRef, grab } = useDrag({
    minuteAt,
    landing,
    scroller,
    grip: (id, at) => {
      const task = taskOf(id)
      if (task === null) return 0
      if (task.start !== null && at !== null) return at - task.start
      return hold === "middle" ? task.minutes / 2 : STEP / 2
    },
    onLift: (id) => {
      setPlacing(null)
      setMenu((open) => (open === null ? null : { ...open, open: false }))
      showDay?.(id)
    },
    onDrop: ({ id, zone, start, blocker }, ghost) => {
      const task = taskOf(id)
      if (task === null) return
      flushSync(() => {
        if (zone === "shelf") shelve(id)
        else if (zone === "day" && start !== null && blocker === null) {
          place(id, start)
          select(id)
        } else if (zone === "day") refuse(task, blocker)
      })
      if (ghost !== null) settleInto(id, ghost, settle)
    },
  })

  /** Begins giving a task a time without dragging, on the first place where it fits. */
  const beginPlacing = (id: string) => {
    const task = taskOf(id)
    if (task === null) return
    const starts = freeStarts(tasks, id, task.minutes, range)
    const now = quarterNow(minute)
    const start = task.start ?? starts.find((free) => free >= now) ?? starts[0]
    if (start === undefined) {
      refuse(task, null)
      return
    }
    select(id)
    setPlacing({ id, start })
    showDay?.(id)
  }

  /** Moves the task being placed to the free time nearest to `wanted`, onwards from where it is. */
  const movePlacing = (wanted: number) => {
    const task = taskOf(placing?.id)
    if (task === null || placing === null) return
    const starts = freeStarts(tasks, task.id, task.minutes, range)
    const onwards = starts.filter((start) =>
      wanted > placing.start ? start > placing.start : start < placing.start,
    )
    const start = wanted === placing.start ? wanted : nearestStart(onwards, wanted)
    if (start !== null) setPlacing({ id: task.id, start })
  }

  const endPlacing = (commit: boolean) => {
    if (placing === null) return
    const { id, start } = placing
    flushSync(() => {
      setPlacing(null)
      if (commit) place(id, start)
    })
    focusTask(id)
  }

  /** Puts the task being placed at a time the person pointed at. */
  const placeAt = (wanted: number) => {
    const task = taskOf(placing?.id)
    if (task === null) return
    const { start, blocker } = landing(task.id, wanted - STEP / 2)
    if (start === null || blocker !== null) refuse(task, blocker)
    else setPlacing({ id: task.id, start })
  }

  const startFocus = (id: string) => {
    const task = taskOf(id)
    if (task === null) return
    const now = readClock()
    const start =
      task.start ??
      freeStarts(tasks, id, task.minutes, range).find((free) => free >= quarterNow(now)) ??
      null
    change({ type: "start", id, now, start })
    select(id)
    setPlacing(null)
    say(
      task.start === null && start !== null
        ? `Focus started on ${task.title}, scheduled for ${span(start, task.minutes)}`
        : `Focus started on ${task.title}`,
    )
  }

  const pauseFocus = () => {
    change({ type: "pause", now: readClock() })
    say("Focus paused")
  }

  const stopFocus = () => {
    const id = focus?.taskId
    flushSync(() => {
      change({ type: "stop", now: readClock() })
      if (id !== undefined) select(id)
      say("Focus stopped, the time is kept on the task")
    })
    startButton()?.focus({ preventScroll: true })
  }

  /** Starts, pauses or resumes the focus on a task: what its one main button does. */
  const toggleFocus = (id: string) => {
    if (focus?.taskId === id && running) pauseFocus()
    else startFocus(id)
  }

  const setDone = (id: string, done: boolean) => {
    const task = taskOf(id)
    if (task === null) return
    change({ type: "done", id, done, now: readClock() })
    if (placing?.id === id) setPlacing(null)
    say(`${task.title} is ${done ? "done" : "open again"}`)
  }

  const remove = (id: string) => {
    const task = taskOf(id)
    if (task === null) return
    const next = neighbourOf(id)
    const index = tasks.indexOf(task)
    flushSync(() => {
      change({ type: "remove", id, now: readClock() })
      if (placing?.id === id) setPlacing(null)
      if (selectedId === id) select(null)
    })
    next?.focus({ preventScroll: true })
    tell(`${task.title} is removed`, {
      label: "Undo",
      run: () => {
        flushSync(() => change({ type: "restore", task, index }))
        focusTask(id)
      },
    })
  }

  const openForm = (target: FormTarget) =>
    setForm(({ key }) => ({ ...target, open: true, key: key + 1 }))

  const openAdd = () => openForm({ id: null, opener: document.activeElement })
  const openEdit = (id: string, opener: Element | null = document.activeElement) =>
    openForm({ id, opener })
  const closeForm = () => setForm((open) => ({ ...open, open: false }))

  const add = (fields: TaskFields) => {
    const id = nextId(plan)
    change({ type: "add", fields })
    select(id)
    say(
      fields.start === null
        ? `${fields.title} is added to the ${shelf}`
        : `${fields.title} is added at ${span(fields.start, fields.minutes)}`,
    )
    return id
  }

  const submitForm = (fields: TaskFields) => {
    if (form.id === null) add(fields)
    else {
      change({ type: "edit", id: form.id, fields })
      say(`${fields.title} is saved`)
    }
    closeForm()
  }

  const openMenu = (id: string, opener: HTMLElement, event?: MouseEvent) => {
    if (event !== undefined) event.preventDefault()
    const task = taskOf(id)
    if (task === null) return
    select(id)
    setMenu({
      id,
      task,
      opener,
      open: true,
      at: event === undefined ? null : new DOMRect(event.clientX, event.clientY, 0, 0),
    })
  }
  const closeMenu = () => setMenu((open) => (open === null ? null : { ...open, open: false }))

  const planned = agendaOf(tasks).reduce((sum, task) => sum + task.minutes, 0)
  const counted = tasks.filter((task) => task.start !== null || task.done)

  return {
    plan,
    tasks,
    focus,
    running,
    current,
    selected,
    selectedId,
    select,
    agenda: agendaOf(tasks),
    waiting: waitingOf(tasks),
    range,
    minute,
    shelf,
    taskOf,
    totals: {
      planned,
      done: counted.filter((task) => task.done).length,
      tasks: counted.length,
    },
    drag,
    ghostRef,
    grab,
    placing,
    beginPlacing,
    movePlacing,
    endPlacing,
    placeAt,
    place,
    shelve,
    startFocus,
    pauseFocus,
    stopFocus,
    toggleFocus,
    setDone,
    remove,
    add,
    form,
    openAdd,
    openEdit,
    closeForm,
    submitForm,
    menu,
    openMenu,
    closeMenu,
    say,
    tell,
    said,
    toasts,
    focusTask,
  }
}

export type Tide = ReturnType<typeof useTide>
