"use client"

import { Toast } from "@base-ui/react/toast"
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { flushSync } from "react-dom"

import { STEP, type Task } from "./data"
import { type Draft, usePlanner } from "./planner"
import {
  blockerAt,
  clampStart,
  freeStarts,
  nearestFree,
  nextFree,
  range,
  remaining,
  snap,
  span,
} from "./time"

// Everything the visions share besides their looks: the day's state, the actions with their
// spoken and shown feedback, and the two ways to put a task on the timeline (a pointer drag, and
// steps with the keyboard or the buttons of the place bar).

interface Point {
  readonly x: number
  readonly y: number
}

/** A task on its way to a place on the day. */
export interface Placing {
  readonly id: string
  readonly via: "pointer" | "steps"
  /** Where it would land, or null while the pointer is off the timeline. */
  readonly start: number | null
  /** The task in the way there, in a vision that refuses an overlap. */
  readonly blocker: Task | undefined
  /** Whether letting go here puts it back with the waiting tasks. */
  readonly shelving: boolean
}

export interface TimelineOptions {
  /** The minutes after midnight under a point of the viewport, or null off the timeline. */
  readonly minutesAt: (x: number, y: number) => number | null
  /** The element that scrolls the timeline, which scrolls on when a drag nears its edges. */
  readonly scroller?: () => HTMLElement | null
  /** Where a scheduled task can be dropped to unschedule it. */
  readonly shelf?: () => HTMLElement | null
  /** Whether a task slides to the nearest free slot, or is refused where another one is. */
  readonly overlap: "slide" | "refuse"
  /** Runs as a task is picked up, for example to bring the timeline into view. */
  readonly onPick?: () => void
  /** Moves a dropped element into its slot; `from` is how far off the pointer left it. */
  readonly land?: (element: HTMLElement, from: Point) => void
}

interface Press extends Point {
  readonly id: string
  readonly pointerId: number
  readonly touch: boolean
  readonly element: HTMLElement
  /** Minutes between the start of the task and the point it was picked up at. */
  readonly grab: number
}

const HOLD_MS = 240
const EDGE = 56

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Moves the focus once React has drawn the element that should have it. */
const focusSoon = (...selectors: ReadonlyArray<string>) =>
  requestAnimationFrame(() => {
    for (const selector of selectors) {
      const found = [...document.querySelectorAll<HTMLElement>(selector)].find((element) =>
        element.checkVisibility({ visibilityProperty: true }),
      )
      if (found !== undefined) {
        found.focus()
        return
      }
    }
  })

const taskSelector = (id: string) => `[data-task="${id}"]`
const FALLBACK = "[data-focus-fallback]"

const edgeSpeed = (position: number, low: number, high: number) => {
  if (position < low + EDGE) return -Math.min(14, (low + EDGE - position) / 3)
  if (position > high - EDGE) return Math.min(14, (position - high + EDGE) / 3)
  return 0
}

export const useTide = (options: TimelineOptions) => {
  const toasts = Toast.useToastManager()
  const [message, setMessage] = useState("")
  const [selectedId, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ readonly id: string | null } | null>(null)
  const [press, setPress] = useState<Press | null>(null)
  const [placing, setPlacing] = useState<Placing | null>(null)
  const ghost = useRef<HTMLDivElement>(null)

  /** Tells a screen reader what happened; the same words twice are still two messages. */
  const say = (text: string) =>
    setMessage((previous) => (previous === text ? `${text}\u00a0` : text))

  const planner = usePlanner((state, seconds, act) => {
    const task = state.tasks.find((entry) => entry.id === state.timer?.id)
    if (task === undefined || state.timer?.running !== true) return
    const left = remaining(task)
    if (left <= 0 || left > seconds) return
    toasts.add({
      title: `Time is up on ${task.title}`,
      description: "The timer keeps counting until you stop it.",
      actionProps: {
        children: "Mark done",
        onClick: () => act({ type: "done", id: task.id, done: true }),
      },
    })
  })
  const { tasks, timer, now, dispatch } = planner

  const find = (id: string | null | undefined) => tasks.find((task) => task.id === id)
  const waiting = tasks.filter((task) => task.start === null)
  const scheduled = tasks
    .filter((task): task is Task & { readonly start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
  const minute = now / 60
  const selected = find(selectedId)
  const onNow = scheduled.find(
    (task) => !task.done && task.start <= minute && minute < task.start + task.minutes,
  )
  const upNext = scheduled.find((task) => !task.done && task.start >= minute)
  /** The task the timer shows: the one it is on, else the one it would start. */
  const current =
    find(timer?.id) ?? selected ?? onNow ?? upNext ?? waiting.find((task) => !task.done)

  const complete = (id: string, done: boolean) => {
    const task = find(id)
    if (task === undefined) return
    if (placing?.id === id) setPlacing(null)
    dispatch({ type: "done", id, done })
    say(done ? `${task.title} is done` : `${task.title} is open again`)
  }

  const remove = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    if (placing?.id === id) setPlacing(null)
    if (selectedId === id) setSelected(null)
    dispatch({ type: "remove", id })
    const toast = toasts.add({
      title: `Removed ${task.title}`,
      actionProps: {
        children: "Undo",
        onClick: () => {
          dispatch({ type: "restore", task })
          toasts.close(toast)
          say(`${task.title} is back`)
          focusSoon(taskSelector(id))
        },
      },
    })
    focusSoon(FALLBACK)
  }

  const start = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    const resumed = timer?.id === id
    dispatch({ type: "start", id })
    say(
      `Focus ${resumed ? "resumed" : "started"} on ${task.title}, ${span(Math.max(0, remaining(task)) / 60)} left`,
    )
  }

  const pause = () => {
    dispatch({ type: "pause" })
    say("Focus paused")
  }

  const stop = () => {
    const task = find(timer?.id)
    dispatch({ type: "stop" })
    if (task !== undefined) say(`Focus stopped, ${span(task.focused / 60)} logged on ${task.title}`)
    focusSoon("[data-timer-main]")
  }

  const unschedule = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    dispatch({ type: "place", id, start: null })
    say(`${task.title} is waiting again`)
    focusSoon(taskSelector(id), FALLBACK)
  }

  /** Saves the form as a new task or over the one edited, and gives the id of the task. */
  const save = (draft: Draft) => {
    const id = editing?.id ?? `task-${crypto.randomUUID()}`
    dispatch({ type: editing?.id == null ? "add" : "edit", id, draft })
    setEditing(null)
    const where =
      draft.start === null ? "with the waiting tasks" : range(draft.start, draft.minutes)
    say(`${editing?.id == null ? "Added" : "Saved"} ${draft.title}, ${where}`)
    return id
  }

  // --- Placing ---------------------------------------------------------------------------------

  const slotOf = (task: Task) => ({ id: task.id, minutes: task.minutes })

  const spotAt = (task: Task, minutes: number) => {
    const wanted = clampStart(snap(minutes), task.minutes)
    if (options.overlap === "refuse")
      return { start: wanted, blocker: blockerAt(tasks, slotOf(task), wanted) }
    return { start: nearestFree(tasks, slotOf(task), wanted), blocker: undefined }
  }

  const describe = (task: Task, spot: Pick<Placing, "start" | "blocker">) => {
    if (spot.start === null) return "The day is full"
    const at = range(spot.start, task.minutes)
    return spot.blocker === undefined ? at : `${at}, overlaps ${spot.blocker.title}`
  }

  const refuse = (task: Task, blocker: Task) => {
    toasts.add({
      title: `${task.title} does not fit there`,
      description: `It would overlap ${blocker.title}, ${range(blocker.start ?? 0, blocker.minutes)}.`,
    })
  }

  /** Starts the steps: the task shows where it would go, and each step moves it. */
  const pick = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    options.onPick?.()
    const wanted = Math.ceil(minute / STEP) * STEP
    const spot = task.start ?? nextFree(tasks, slotOf(task), wanted)
    if (spot === null) {
      say("The day has no room for it")
      return
    }
    setPlacing({ id, via: "steps", start: spot, blocker: undefined, shelving: false })
  }

  const moveTo = (wanted: number) => {
    const task = find(placing?.id)
    if (placing === null || placing.start === null || task === undefined) return
    const from = placing.start
    let spot = spotAt(task, wanted)
    if (options.overlap === "slide") {
      // Step over a taken stretch rather than back to where the task already is.
      const free = freeStarts(tasks, slotOf(task))
      const start =
        wanted > from
          ? (free.find((entry) => entry >= wanted) ?? free.at(-1))
          : (free.findLast((entry) => entry <= wanted) ?? free[0])
      spot = { start: start ?? from, blocker: undefined }
    }
    setPlacing({ ...placing, ...spot })
  }

  const step = (minutes: number) => {
    if (placing?.start != null) moveTo(placing.start + minutes)
  }

  const place = () => {
    const task = find(placing?.id)
    if (placing === null || placing.start === null || task === undefined) return
    if (placing.blocker !== undefined) {
      refuse(task, placing.blocker)
      return
    }
    dispatch({ type: "place", id: task.id, start: placing.start })
    setPlacing(null)
    say(`${task.title} set at ${range(placing.start, task.minutes)}`)
    focusSoon(taskSelector(task.id))
  }

  /** Sets a task at a time without steps, as a typed command does. Gives the slot it got. */
  const setAt = (id: string, wanted: number) => {
    const task = find(id)
    if (task === undefined) return null
    const { start: spot } = spotAt(task, wanted)
    if (spot !== null) dispatch({ type: "place", id, start: spot })
    return spot
  }

  const cancel = () => {
    const id = placing?.id
    setPlacing(null)
    say("Nothing moved")
    if (id !== undefined) focusSoon(taskSelector(id))
  }

  const follow = useEffectEvent((point: Point) => {
    const task = find(press?.id)
    if (press === null || task === undefined) return
    if (ghost.current !== null)
      ghost.current.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`
    const minutes = options.minutesAt(point.x, point.y)
    const shelf = options.shelf?.()?.getBoundingClientRect()
    const shelving =
      minutes === null &&
      task.start !== null &&
      shelf !== undefined &&
      point.x >= shelf.left &&
      point.x <= shelf.right &&
      point.y >= shelf.top &&
      point.y <= shelf.bottom
    const spot =
      minutes === null ? { start: null, blocker: undefined } : spotAt(task, minutes - press.grab)
    setPlacing((previous) =>
      previous !== null &&
      previous.start === spot.start &&
      previous.shelving === shelving &&
      previous.blocker?.id === spot.blocker?.id
        ? previous
        : { id: task.id, via: "pointer", shelving, ...spot },
    )
  })

  const autoscroll = useEffectEvent((point: Point, page: boolean) => {
    const scroller = options.scroller?.()
    if (scroller != null) {
      const box = scroller.getBoundingClientRect()
      const inside =
        point.x > box.left && point.x < box.right && point.y > box.top && point.y < box.bottom
      if (inside && scroller.scrollWidth > scroller.clientWidth)
        scroller.scrollLeft += edgeSpeed(point.x, box.left, box.right)
      if (inside && scroller.scrollHeight > scroller.clientHeight)
        scroller.scrollTop += edgeSpeed(point.y, box.top, box.bottom)
    }
    if (page && document.documentElement.scrollHeight > window.innerHeight)
      window.scrollBy(0, edgeSpeed(point.y, 0, window.innerHeight))
  })

  const lift = useEffectEvent(() => options.onPick?.())

  const drop = useEffectEvent((point: Point) => {
    const task = find(placing?.id)
    if (placing === null || task === undefined) {
      setPlacing(null)
      return
    }
    const { start: spot, blocker, shelving } = placing
    const kept = blocker === undefined ? spot : null
    flushSync(() => {
      if (kept !== null) dispatch({ type: "place", id: task.id, start: kept })
      setPlacing(null)
    })
    if (blocker !== undefined) refuse(task, blocker)
    if (shelving) unschedule(task.id)
    if (kept === null) return
    say(`${task.title} set at ${range(kept, task.minutes)}`)
    const block = document.querySelector<HTMLElement>(`[data-block="${task.id}"]`)
    if (block === null || reducedMotion()) return
    const box = block.getBoundingClientRect()
    options.land?.(block, { x: point.x - box.left, y: point.y - box.top })
  })

  const abort = useEffectEvent(() => setPlacing(null))

  useEffect(() => {
    if (press === null) return
    const listening = new AbortController()
    const { signal } = listening
    let point: Point = press
    let active = false
    let frame = 0
    // A task picked up near the edge of the page must not send the page off at once.
    let clear = false
    const scroll = () => {
      clear ||= edgeSpeed(point.y, 0, window.innerHeight) === 0
      autoscroll(point, clear)
      follow(point)
      frame = requestAnimationFrame(scroll)
    }
    const begin = () => {
      active = true
      document.documentElement.dataset["dragging"] = ""
      lift()
      follow(point)
      frame = requestAnimationFrame(scroll)
    }
    const hold = press.touch ? setTimeout(begin, HOLD_MS) : undefined
    const end = () => {
      listening.abort()
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
      setPress(null)
    }
    window.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerId !== press.pointerId) return
        const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y)
        point = { x: event.clientX, y: event.clientY }
        if (active) return
        // A finger that moves before the hold is over wants to scroll the page.
        if (press.touch && moved > 10) end()
        if (!press.touch && moved > 5) begin()
      },
      { signal },
    )
    window.addEventListener(
      "pointerup",
      (event) => {
        if (event.pointerId !== press.pointerId) return
        if (active) {
          follow(point)
          // The click that ends a drag is not a press of what lies under it.
          const swallow = (click: MouseEvent) => {
            click.preventDefault()
            click.stopPropagation()
          }
          window.addEventListener("click", swallow, { capture: true, once: true })
          setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 60)
          drop(point)
        }
        end()
      },
      { signal },
    )
    const leave = () => {
      if (active) abort()
      end()
    }
    window.addEventListener("pointercancel", leave, { signal })
    window.addEventListener("blur", leave, { signal })
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") leave()
      },
      { signal },
    )
    window.addEventListener("contextmenu", (event) => event.preventDefault(), { signal })
    press.element.addEventListener(
      "touchmove",
      (event) => {
        if (active) event.preventDefault()
      },
      { signal, passive: false },
    )
    return () => {
      listening.abort()
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
    }
  }, [press])

  /** The props that make an element a handle to drag the task by. */
  const draggable = (task: Task) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement | SVGElement>) => {
      const target = event.target as Element
      if (event.button !== 0 || press !== null || target.closest("[data-nodrag]") !== null) return
      if (placing !== null) setPlacing(null)
      const under = options.minutesAt(event.clientX, event.clientY)
      setPress({
        id: task.id,
        x: event.clientX,
        y: event.clientY,
        pointerId: event.pointerId,
        touch: event.pointerType === "touch",
        element: event.currentTarget as HTMLElement,
        grab:
          task.start !== null && under !== null
            ? Math.min(task.minutes, Math.max(0, under - task.start))
            : 0,
      })
    },
    "data-draggable": "",
    "data-lifted": placing?.id === task.id ? "" : undefined,
  })

  // Keep the place a step moves to in view, wherever its scroller is.
  const steppedTo = placing?.via === "steps" ? placing.start : null
  useLayoutEffect(() => {
    if (steppedTo === null) return
    document
      .querySelector("[data-preview]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [steppedTo])

  const placingTask = find(placing?.id)
  const planned = scheduled.reduce((total, task) => total + task.minutes, 0)
  const focused = tasks.reduce((total, task) => total + task.focused, 0) / 60

  return {
    ...planner,
    find,
    waiting,
    scheduled,
    current,
    selected,
    select: setSelected,
    running: timer?.running === true,
    /** Totals of the day, in minutes and tasks. */
    totals: {
      planned,
      focused,
      done: tasks.filter((task) => task.done).length,
      tasks: tasks.length,
    },
    message,
    say,
    complete,
    remove,
    start,
    pause,
    stop,
    unschedule,
    setAt,
    save,
    editing,
    add: () => setEditing({ id: null }),
    edit: (id: string) => setEditing({ id }),
    closeEditor: () => setEditing(null),
    placing,
    placingTask,
    /** The words for where the task being placed would land. */
    placingText:
      placing === null || placingTask === undefined ? "" : describe(placingTask, placing),
    dragging: placing?.via === "pointer",
    ghost,
    press,
    pick,
    moveTo,
    step,
    place,
    cancel,
    draggable,
  }
}

export type Tide = ReturnType<typeof useTide>
