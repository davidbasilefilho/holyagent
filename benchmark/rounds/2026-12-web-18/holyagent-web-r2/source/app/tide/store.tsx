"use client"

import { Toast } from "@base-ui/react/toast"
import {
  createContext,
  type ReactNode,
  use,
  useEffect,
  useEffectEvent,
  useReducer,
  useState,
} from "react"
import { flushSync } from "react-dom"

import { STEP, type Task } from "./data"
import {
  clashAt,
  createState,
  type Draft,
  minuteOfDay,
  nearestFree,
  type Preview,
  reduce,
  type State,
} from "./state"
import { clock, dateParts, length, span, withinDay } from "./time"

/** How a vision moves a task that was just put down: the keyframe timing of its landing. */
export interface Landing {
  readonly duration: number
  readonly easing: string
}

/** Messages with something to do in them; everything else is only spoken by the live region. */
export const messages = Toast.createToastManager()

const tell = (text: string, undo?: () => void) =>
  messages.add({
    title: text,
    timeout: undo === undefined ? 6000 : 9000,
    ...(undo === undefined ? {} : { actionProps: { children: "Undo", onClick: undo } }),
  })

export const prefersStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/** The element that shows a task, wherever it is now, skipping the ones in a hidden view. */
export const blockOf = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-block="${id}"]`)].find((element) =>
    element.checkVisibility(),
  )

/** For each removed task, the one next to it, which takes the focus over. */
const heirs = new Map<string, string>()

/** Moves the focus to a task's element, or to the first control in it. */
export const focusBlock = (id: string) => {
  const block = blockOf(id) ?? blockOf(heirs.get(id) ?? "")
  // Where the task is in a list that is not showing, the main control about it takes the focus.
  const target = block?.matches("button, [tabindex]")
    ? block
    : (block ?? document).querySelector<HTMLElement>(block ? "button" : "[data-refuge]")
  target?.focus({ preventScroll: true })
  block?.scrollIntoView({
    block: "nearest",
    inline: "nearest",
    behavior: prefersStill() ? "auto" : "smooth",
  })
}

interface EditorState {
  readonly open: boolean
  /** The task being edited, or null for a new one. */
  readonly id: string | null
  /** Changes with every opening, so the form starts afresh. */
  readonly round: number
}

const useStore = (
  seededAt: number,
  strict: boolean,
  landing: Landing,
  views: ReadonlyArray<string>,
) => {
  const firstView = views[0] ?? "day"
  const [state, dispatch] = useReducer(reduce, seededAt, (now) => createState(now, strict))
  const [editor, setEditor] = useState<EditorState>({ open: false, id: null, round: 0 })
  const [view, showView] = useState(() => {
    const asked = location.hash.slice(1)
    return views.includes(asked) ? asked : firstView
  })
  const [spoken, setSpoken] = useState({ text: "", round: 0 })
  const running = state.timer?.status === "running"

  const say = (text: string) => setSpoken(({ round }) => ({ text, round: round + 1 }))

  useEffect(() => {
    const beat = () => dispatch({ type: "tick", real: Date.now() })
    const timer = setInterval(beat, running ? 250 : 5000)
    return () => {
      beat()
      clearInterval(timer)
    }
  }, [running])

  const timed = state.tasks.find(({ id }) => id === state.timer?.taskId)
  const up = state.timer?.status === "up"
  const timeUp = useEffectEvent(() => {
    if (timed !== undefined) tell(`Time is up on “${timed.title}”.`)
  })
  useEffect(() => {
    if (up) timeUp()
  }, [up])

  const taskOf = (id: string | null | undefined) => state.tasks.find((task) => task.id === id)
  const now = minuteOfDay(state.now)
  const byStart = state.tasks
    .filter((task): task is Task & { readonly start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)

  const setView = (next: string) => {
    showView(next)
    dispatch({ type: "cancel" })
    history.replaceState(history.state, "", next === firstView ? location.pathname : `#${next}`)
  }

  const land = (id: string) => {
    if (!prefersStill())
      blockOf(id)?.animate(
        [
          { opacity: 0, scale: "0.94" },
          { opacity: 1, scale: "1" },
        ],
        landing,
      )
  }

  /** Puts the previewed task down where the preview shows it. */
  const drop = (preview: Preview | null = state.preview) => {
    if (preview === null) return false
    const task = taskOf(preview.id)
    if (task === undefined) return false
    const clash = clashAt(state.tasks, task.id, preview.start, task.minutes)
    if (clash?.start !== undefined && clash.start !== null) {
      tell(
        `“${clash.title}” is there from ${span(clash.start, clash.minutes)}. Choose a free slot.`,
      )
      dispatch({ type: "drop" })
      return false
    }
    flushSync(() => dispatch({ type: "drop" }))
    say(`${task.title} is set for ${span(preview.start, task.minutes)}.`)
    return true
  }

  const extend = (id: string) => {
    const task = taskOf(id)
    if (task === undefined) return false
    const minutes = task.minutes + STEP
    const next =
      task.start === null ? undefined : clashAt(state.tasks, task.id, task.start, minutes)
    if (next !== undefined) {
      tell(`“${next.title}” starts right after. Move it first to add time.`)
      return false
    }
    dispatch({ type: "edit", id, draft: { minutes } })
    say(`${task.title} is now ${length(minutes)}.`)
    return true
  }

  const actions = {
    say,
    setView,
    drop,
    extend,
    hover: (id: string, minute: number | null) => dispatch({ type: "hover", id, minute }),
    cancel: () => dispatch({ type: "cancel" }),
    nudge: (steps: number) => dispatch({ type: "nudge", steps }),
    select: (id: string | null) => dispatch({ type: "select", id }),
    setSpeed: (speed: number) => dispatch({ type: "speed", speed }),

    /** Starts placing a task with the keyboard or with taps. */
    place: (id: string) => {
      const task = taskOf(id)
      if (task === undefined) return
      if (nearestFree(state.tasks, id, task.minutes, now) === null) {
        tell(`No gap of ${length(task.minutes)} is left today.`)
        return
      }
      // The first view is the one with the timeline.
      if (view !== firstView) setView(firstView)
      dispatch({ type: "place", id })
    },
    placeNow: () => {
      const id = state.preview?.id
      if (drop() && id !== undefined) {
        land(id)
        focusBlock(id)
      }
    },
    cancelPlacing: () => {
      const id = state.preview?.id
      flushSync(() => dispatch({ type: "cancel" }))
      if (id !== undefined) focusBlock(id)
    },
    unschedule: (id: string) => {
      const task = taskOf(id)
      if (task === undefined || task.start === null) return
      flushSync(() => dispatch({ type: "edit", id, draft: { start: null } }))
      if (document.activeElement === document.body) focusBlock(id)
      say(`${task.title} is waiting again.`)
    },
    toggle: (id: string) => {
      const task = taskOf(id)
      dispatch({ type: "toggle", id })
      if (task !== undefined) say(`${task.title} is ${task.done ? "open again" : "done"}.`)
    },
    remove: (id: string) => {
      const task = taskOf(id)
      if (task === undefined) return
      const list = task.start === null ? state.tasks.filter((one) => one.start === null) : byStart
      const at = list.findIndex((one) => one.id === id)
      const heir = list[at + 1] ?? list[at - 1]
      if (heir !== undefined) heirs.set(id, heir.id)
      flushSync(() => {
        dispatch({ type: "remove", id })
        if (state.selected === id) dispatch({ type: "select", id: heir?.id ?? null })
      })
      if (document.activeElement === document.body) focusBlock(id)
      tell(`Removed “${task.title}”.`, () => dispatch({ type: "restore", task }))
    },
    start: (id: string) => {
      const task = taskOf(id)
      if (task === undefined) return
      if (task.start === null) {
        const from = Math.floor(withinDay(now) / STEP) * STEP
        const start = nearestFree(state.tasks, id, task.minutes, from)
        if (start === null) {
          tell(`No gap of ${length(task.minutes)} is left today.`)
          return
        }
        dispatch({ type: "edit", id, draft: { start } })
      }
      if (task.focused >= task.minutes * 60 && !extend(id)) return
      dispatch({ type: "start", id })
      say(`Focusing on ${task.title}.`)
    },
    pause: () => {
      dispatch({ type: "tick", real: Date.now() })
      dispatch({ type: "pause" })
      say("Paused.")
    },
    stop: () => {
      dispatch({ type: "tick", real: Date.now() })
      dispatch({ type: "stop" })
      say(`Stopped${timed === undefined ? "" : ` ${timed.title}`}.`)
    },
    openEditor: (id: string | null) => {
      dispatch({ type: "cancel" })
      setEditor(({ round }) => ({ open: true, id, round: round + 1 }))
    },
    closeEditor: () => setEditor((current) => ({ ...current, open: false })),
    save: (id: string | null, draft: Draft) => {
      if (id === null) {
        const fresh = `task-${Date.now()}`
        dispatch({ type: "add", id: fresh, draft })
        say(
          draft.start === null
            ? `Added ${draft.title}. It is waiting to be scheduled.`
            : `Added ${draft.title} at ${clock(draft.start)}.`,
        )
        return fresh
      }
      dispatch({ type: "edit", id, draft })
      say(`Saved ${draft.title}.`)
      return id
    },
  }

  return {
    ...state,
    ...actions,
    landing,
    editor,
    view,
    spoken,
    running,
    timed,
    taskOf,
    /** The minute of the day it is, with seconds as a fraction. */
    minute: now,
    date: dateParts(state.now),
    /** The focus that happened outside its task's own slot, which the slot itself cannot show. */
    elsewhere: state.sessions.filter(({ taskId, start, end }) => {
      const slot = taskOf(taskId)
      return (
        slot === undefined ||
        slot.start === null ||
        start < slot.start ||
        end > slot.start + slot.minutes
      )
    }),
    scheduled: byStart,
    waiting: state.tasks.filter((task) => task.start === null),
    /** What the focus panel is about: the timed task, else the selected one, else the next one. */
    focus: timed ?? taskOf(state.selected) ?? byStart.find((task) => !task.done),
    totals: {
      planned: byStart.reduce((total, task) => total + task.minutes, 0),
      focused: state.tasks.reduce((total, task) => total + task.focused, 0) / 60,
      done: byStart.filter((task) => task.done).length,
      tasks: byStart.length,
    },
  }
}

export type Tide = ReturnType<typeof useStore>
export type { State }

const TideContext = createContext<Tide | null>(null)
const HostContext = createContext<HTMLElement | null>(null)

/** Everything about the day and what can be done with it. */
export const useTide = () => {
  const tide = use(TideContext)
  if (tide === null) throw new Error("useTide needs a TideProvider above it")
  return tide
}

/** The element popups are put in, so they take the vision's fonts and colours. */
export const useHost = () => use(HostContext)

/**
 * The planner of one vision. `className` carries the vision's fonts and colours, for the page and
 * for every popup alike.
 */
export function TideProvider({
  className,
  children,
  landing,
  strict = false,
  views = ["day"],
}: {
  readonly className: string
  readonly children: ReactNode
  readonly landing: Landing
  readonly strict?: boolean
  /** The names of the views, the first one being where a visit starts. */
  readonly views?: ReadonlyArray<string>
}) {
  const [seededAt] = useState(() => Date.now())
  const tide = useStore(seededAt, strict, landing, views)
  const [host, setHost] = useState<HTMLElement | null>(null)
  return (
    <TideContext value={tide}>
      <HostContext value={host}>
        <div className={className}>
          {children}
          <div ref={setHost} />
          <output className="sr-only">
            <span key={tide.spoken.round}>{tide.spoken.text}</span>
          </output>
        </div>
      </HostContext>
    </TideContext>
  )
}
