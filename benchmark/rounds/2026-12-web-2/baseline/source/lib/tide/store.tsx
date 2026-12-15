"use client"

import {
  createContext,
  type CSSProperties,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react"

import { DAY_END, DAY_START, INITIAL_STATE, SNAP_MIN } from "./data"
import { clamp, minuteOfDay, scheduledTasks, snapStart, unscheduledTasks } from "./time"
import type { FocusSegment, FocusState, Task, TaskInput, TideState } from "./types"

/**
 * The in-memory state of Tide, shared by every vision through `TideProvider`
 * and `useTide()`. Each page gets its own copy, seeded from the example data.
 */

type Action =
  | { type: "add"; task: Task }
  | { type: "update"; id: string; patch: Partial<Omit<Task, "id">> }
  | { type: "remove"; id: string; now: number }
  | { type: "toggleDone"; id: string; now: number }
  | { type: "schedule"; id: string; startMin: number | null }
  | { type: "start"; id: string; now: number }
  | { type: "pause"; now: number }
  | { type: "resume"; now: number }
  | { type: "stop"; now: number }

/** Closes the running segment of a focus session at `now`. */
function closeSegment(
  focus: FocusState,
  now: number,
): { focus: FocusState; segment: FocusSegment | null } {
  if (focus.status !== "running" || focus.segmentStartedAt === null) {
    return { focus, segment: null }
  }
  const elapsed = Math.max(0, now - focus.segmentStartedAt)
  const startMin = focus.segmentStartMin ?? minuteOfDay(focus.segmentStartedAt)
  return {
    focus: {
      ...focus,
      status: "paused",
      segmentStartedAt: null,
      segmentStartMin: null,
      accumulatedMs: focus.accumulatedMs + elapsed,
    },
    segment:
      elapsed >= 1000 ? { taskId: focus.taskId, startMin, endMin: startMin + elapsed / 60_000 } : null,
  }
}

/** Ends the focus session, banking its time on the task. */
function endFocus(state: TideState, now: number): TideState {
  if (!state.focus) return state
  const { focus, segment } = closeSegment(state.focus, now)
  return {
    tasks: state.tasks.map((task) =>
      task.id === focus.taskId ? { ...task, focusedMs: task.focusedMs + focus.accumulatedMs } : task,
    ),
    segments: segment ? [...state.segments, segment] : state.segments,
    focus: null,
  }
}

function reducer(state: TideState, action: Action): TideState {
  switch (action.type) {
    case "add":
      return { ...state, tasks: [...state.tasks, action.task] }
    case "update":
      return {
        ...state,
        tasks: state.tasks.map((task) => (task.id === action.id ? { ...task, ...action.patch } : task)),
      }
    case "remove": {
      const base = state.focus?.taskId === action.id ? endFocus(state, action.now) : state
      return {
        ...base,
        tasks: base.tasks.filter((task) => task.id !== action.id),
        segments: base.segments.filter((segment) => segment.taskId !== action.id),
      }
    }
    case "toggleDone": {
      const task = state.tasks.find((t) => t.id === action.id)
      if (!task) return state
      const base = !task.done && state.focus?.taskId === action.id ? endFocus(state, action.now) : state
      return {
        ...base,
        tasks: base.tasks.map((t) => (t.id === action.id ? { ...t, done: !t.done } : t)),
      }
    }
    case "schedule":
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id ? { ...task, startMin: action.startMin } : task,
        ),
      }
    case "start": {
      if (state.focus?.taskId === action.id) {
        return state.focus.status === "paused" ? reducer(state, { type: "resume", now: action.now }) : state
      }
      const base = endFocus(state, action.now)
      const nowMin = minuteOfDay(action.now)
      return {
        ...base,
        // A task started from the list lands on the timeline at the current time.
        tasks: base.tasks.map((task) => {
          if (task.id !== action.id) return task
          const startMin =
            task.startMin ?? snapStart(Math.floor(nowMin / 5) * 5, task.durationMin, 5)
          return { ...task, startMin, done: false }
        }),
        focus: {
          taskId: action.id,
          status: "running",
          segmentStartedAt: action.now,
          segmentStartMin: nowMin,
          accumulatedMs: 0,
        },
      }
    }
    case "pause": {
      if (!state.focus || state.focus.status !== "running") return state
      const { focus, segment } = closeSegment(state.focus, action.now)
      return { ...state, focus, segments: segment ? [...state.segments, segment] : state.segments }
    }
    case "resume": {
      if (!state.focus || state.focus.status !== "paused") return state
      return {
        ...state,
        focus: {
          ...state.focus,
          status: "running",
          segmentStartedAt: action.now,
          segmentStartMin: minuteOfDay(action.now),
        },
      }
    }
    case "stop":
      return endFocus(state, action.now)
  }
}

let nextId = 0
function newId(): string {
  nextId += 1
  return `t-new-${Date.now().toString(36)}-${nextId}`
}

export interface TideApi {
  readonly state: TideState
  readonly tasks: readonly Task[]
  /** Scheduled tasks, by start time. */
  readonly scheduled: readonly Task[]
  /** Unscheduled tasks, in the order they were added. */
  readonly unscheduled: readonly Task[]
  readonly focus: FocusState | null
  /** Focus segments finished today (the running one is `focus`). */
  readonly segments: readonly FocusSegment[]
  getTask(id: string): Task | undefined
  /** Adds a task and returns its id. Without `startMin` it goes to the unscheduled list. */
  addTask(input: TaskInput): string
  updateTask(id: string, patch: Partial<Omit<Task, "id">>): void
  removeTask(id: string): void
  toggleDone(id: string): void
  /** Puts a task on the timeline at `startMin` (snapped and clamped to the day). */
  scheduleTask(id: string, startMin: number): void
  unscheduleTask(id: string): void
  /** Starts (or resumes) focus on a task; an unscheduled task is placed at now. */
  startFocus(id: string): void
  pauseFocus(): void
  resumeFocus(): void
  stopFocus(): void
  /** Says something to screen readers through the shared polite live region. */
  announce(message: string): void
}

const TideContext = createContext<TideApi | null>(null)

const visuallyHidden: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
}

/** The id of the hidden text that explains how to move a task with the keyboard. */
export const DRAG_INSTRUCTIONS_ID = "tide-drag-instructions"

export function TideProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE)
  const [message, setMessage] = useState("")
  const flip = useRef(false)

  const announce = useCallback((text: string) => {
    // Alternate a trailing zero-width space so repeating a message is announced again.
    flip.current = !flip.current
    setMessage(text + (flip.current ? "​" : ""))
  }, [])

  const api = useMemo<TideApi>(() => {
    const getTask = (id: string) => state.tasks.find((task) => task.id === id)
    return {
      state,
      tasks: state.tasks,
      scheduled: scheduledTasks(state.tasks),
      unscheduled: unscheduledTasks(state.tasks),
      focus: state.focus,
      segments: state.segments,
      getTask,
      addTask(input) {
        const durationMin = clamp(Math.round(input.durationMin ?? 30), 5, 8 * 60)
        const task: Task = {
          id: newId(),
          title: input.title.trim() || "Untitled task",
          notes: input.notes?.trim() ?? "",
          tag: input.tag ?? "deep",
          durationMin,
          startMin:
            input.startMin === undefined || input.startMin === null
              ? null
              : snapStart(input.startMin, durationMin, 5),
          done: false,
          focusedMs: 0,
        }
        dispatch({ type: "add", task })
        return task.id
      },
      updateTask(id, patch) {
        const next = { ...patch }
        if (next.title !== undefined) next.title = next.title.trim() || "Untitled task"
        if (next.durationMin !== undefined) next.durationMin = clamp(Math.round(next.durationMin), 5, 8 * 60)
        dispatch({ type: "update", id, patch: next })
      },
      removeTask(id) {
        dispatch({ type: "remove", id, now: Date.now() })
      },
      toggleDone(id) {
        dispatch({ type: "toggleDone", id, now: Date.now() })
      },
      scheduleTask(id, startMin) {
        const task = getTask(id)
        const duration = task?.durationMin ?? SNAP_MIN
        dispatch({
          type: "schedule",
          id,
          startMin: clamp(Math.round(startMin), DAY_START, DAY_END - duration),
        })
      },
      unscheduleTask(id) {
        dispatch({ type: "schedule", id, startMin: null })
      },
      startFocus(id) {
        dispatch({ type: "start", id, now: Date.now() })
      },
      pauseFocus() {
        dispatch({ type: "pause", now: Date.now() })
      },
      resumeFocus() {
        dispatch({ type: "resume", now: Date.now() })
      },
      stopFocus() {
        dispatch({ type: "stop", now: Date.now() })
      },
      announce,
    }
  }, [state, announce])

  return (
    <TideContext value={api}>
      {children}
      <output aria-live="polite" aria-atomic="true" style={visuallyHidden}>
        {message}
      </output>
      <p id={DRAG_INSTRUCTIONS_ID} style={visuallyHidden}>
        Press Space or Enter to pick the task up. Then use the arrow keys to move it by 15 minutes,
        Shift with an arrow or Page Up and Page Down to move it by an hour, Home and End for the
        start and end of the day. Press Space or Enter again to drop it there, or Escape to cancel.
      </p>
    </TideContext>
  )
}

/** The shared state and actions. Call it inside `TideProvider`. */
export function useTide(): TideApi {
  const api = useContext(TideContext)
  if (!api) throw new Error("useTide() needs a <TideProvider> above it.")
  return api
}
