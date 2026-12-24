"use client"

import {
  createContext,
  type ReactNode,
  use,
  useEffect,
  useReducer,
  useState,
  useSyncExternalStore,
} from "react"

import { type DayReview, exampleWeek, reviewOf, type Task } from "./data"
import { focusOn, rememberPlace } from "./motion"
import { type Action, blockerOf, initialState, reduce, secondsLeft, type TaskDraft } from "./state"
import { formatClock, minutesOf } from "./time"

export interface Editor {
  readonly open: boolean
  /** The task being edited, or null for a new one. */
  readonly task: Task | null
  readonly key: number
}

const usePlannerValue = () => {
  const [state, send] = useReducer(reduce, undefined, initialState)
  const [editor, setEditor] = useState<Editor>({ open: false, task: null, key: 0 })
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const dispatch = (action: Action) => send({ action, now: Date.now() })

  useEffect(() => {
    const tick = () => send({ action: { type: "tick" }, now: Date.now() })
    const timer = window.setInterval(tick, 1000)
    document.addEventListener("visibilitychange", tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [])

  const date = new Date(state.now)
  const byId = (id: string | undefined | null) => state.tasks.find((task) => task.id === id)
  const scheduled = state.tasks
    .filter((task): task is Task & { start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
  const waiting = state.tasks.filter((task) => task.start === null)
  const timerTask = byId(state.timer?.taskId)
  const selected = byId(state.selectedId)
  const today: DayReview = reviewOf(
    new Date(date.getFullYear(), date.getMonth(), date.getDate()),
    true,
    scheduled.map((task) => ({
      title: task.title,
      category: task.category,
      start: task.start,
      planned: task.duration,
      focused: task.focused / 60,
      done: task.done,
    })),
  )
  const placingTask = byId(state.placing?.id)
  const placing =
    state.placing === null || placingTask === undefined
      ? null
      : {
          task: placingTask,
          start: state.placing.start,
          blocker: blockerOf(
            state.tasks,
            placingTask.id,
            state.placing.start,
            placingTask.duration,
          ),
        }

  return {
    ...state,
    editor,
    root,
    setRoot,
    date,
    minute: minutesOf(date),
    scheduled,
    waiting,
    today,
    placing,
    selected,
    /** The task the timer is on, running or paused. */
    timerTask,
    running: state.timer?.running === true,
    /** What the focus panel is about: the timer's task, else the selected one. */
    focusTask: timerTask ?? selected,
    notify: (text: string) => dispatch({ type: "notify", text }),
    select: (id: string | null) => dispatch({ type: "select", id }),
    edit: (task: Task | null) => setEditor({ open: true, task, key: editor.key + 1 }),
    closeEditor: () => setEditor({ ...editor, open: false }),
    add: (draft: TaskDraft) => dispatch({ type: "add", draft }),
    save: (draft: TaskDraft) =>
      dispatch(
        editor.task === null
          ? { type: "add", draft }
          : { type: "update", id: editor.task.id, draft },
      ),
    remove: (id: string) => {
      dispatch({ type: "remove", id })
      focusOn("[data-after-remove]")
    },
    toggleDone: (id: string) => dispatch({ type: "toggleDone", id }),
    schedule: (id: string, start: number) => {
      rememberPlace(id)
      dispatch({ type: "schedule", id, start })
    },
    unschedule: (id: string) => {
      rememberPlace(id)
      dispatch({ type: "unschedule", id })
      focusOn(`[data-task="${id}"] button`, "[data-start]")
    },
    /** Schedules a task from where the pointer let it go. */
    drop: (id: string, start: number | null, rect: DOMRect) => {
      rememberPlace(id, rect)
      dispatch(start === null ? { type: "unschedule", id } : { type: "schedule", id, start })
    },
    start: (id: string) => dispatch({ type: "start", id }),
    pause: () => dispatch({ type: "pause" }),
    stop: () => {
      dispatch({ type: "stop" })
      focusOn("[data-start]")
    },
    extend: (id: string) => {
      dispatch({ type: "extend", id })
      focusOn("[data-start]")
    },
    undo: () => dispatch({ type: "undo" }),
    /** Opens the keyboard and button way to place a task. */
    place: (id: string) => {
      dispatch({ type: "place", id })
      focusOn("[data-placing]")
    },
    /** Gives up placing without moving the keyboard, for a change of view. */
    leavePlacing: () => {
      if (state.placing !== null) dispatch({ type: "placeEnd", commit: false })
    },
    placeAt: (start: number) => dispatch({ type: "placeAt", start }),
    placeEnd: (commit: boolean) => {
      dispatch({ type: "placeEnd", commit })
      if (!commit || placing?.blocker === undefined)
        focusOn(`[data-task="${state.placing?.id}"] button`, "[data-start]", "[aria-current]")
    },
  }
}

export type Planner = ReturnType<typeof usePlannerValue>

const PlannerContext = createContext<Planner | null>(null)

export const usePlanner = () => {
  const planner = use(PlannerContext)
  if (planner === null) throw new Error("usePlanner needs a PlannerProvider around it")
  return planner
}

/** The past seven days, today last and live. */
export const useWeek = (): ReadonlyArray<DayReview> => {
  const { date, today } = usePlanner()
  return [...exampleWeek(date), today]
}

/** What the look of a task says about it, in words for a screen reader. */
export function TaskState({ task }: { readonly task: Task }) {
  const minutes = Math.floor(task.focused / 60)
  const text = task.done ? ", done" : minutes > 0 ? `, ${minutes} minutes focused` : ""
  return text === "" ? null : <span className="sr-only">{text}</span>
}

function Root({
  className,
  children,
}: {
  readonly className?: string
  readonly children: ReactNode
}) {
  const planner = usePlannerValue()
  const { running, timerTask, said, setRoot } = planner
  const title =
    running && timerTask !== undefined
      ? `${formatClock(secondsLeft(timerTask))} ${timerTask.title}`
      : undefined

  useEffect(() => {
    if (title === undefined) return
    const usual = document.title
    document.title = title
    return () => {
      document.title = usual
    }
  }, [title])

  return (
    <PlannerContext value={planner}>
      <div className={className} ref={setRoot}>
        {children}
        <output className="sr-only">
          <span key={said?.key}>{said?.text}</span>
        </output>
      </div>
    </PlannerContext>
  )
}

const never = () => () => {}

/**
 * Holds a vision's planner. The page is generated ahead of its visit, so nothing that depends on
 * the clock is rendered before the browser has it; until then the vision's own ground shows.
 */
export function PlannerProvider(props: {
  readonly className?: string
  readonly children: ReactNode
}) {
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  )
  if (ready) return <Root {...props} />
  return (
    <div className={props.className}>
      <main>
        <h1 className="sr-only">Tide, your day</h1>
      </main>
    </div>
  )
}
