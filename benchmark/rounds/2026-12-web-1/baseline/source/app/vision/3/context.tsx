"use client"

import { Toast } from "@base-ui/react/toast"
import { createContext, use, useState, type ReactNode } from "react"

import {
  SNAP_MINUTES,
  formatDurationLong,
  formatSpan,
  formatTimerLong,
  minuteOfDay,
  sessionElapsedMs,
  taskRemainingMs,
  timelineWindow,
  useTide,
  type Task,
} from "../../../lib/tide"

/** Which task the editor dialog is working on: `null` adds a new one. */
export interface EditorState {
  readonly open: boolean
  readonly taskId: string | null
  /** Bumped on every opening so that the form starts fresh. */
  readonly key: number
  /** Epoch ms of the opening, for the start-time choices (read in an event, never during render). */
  readonly openedAt: number
}

export interface EbbUi {
  readonly announcement: string
  announce(message: string): void
  readonly selectedId: string | null
  select(id: string | null): void
  readonly editor: EditorState
  openEditor(taskId: string | null): void
  closeEditor(): void
  /** Removes a task and offers to undo it; focus moves to `fallbackFocusId` once the task's controls are gone. */
  removeWithUndo(id: string, fallbackFocusId: string): void
  startFocus(task: Task): void
  pauseFocus(): void
  resumeFocus(): void
  stopFocus(): void
  toggleDone(task: Task): void
  /** Puts an unscheduled task on the dial at the next quarter hour. */
  scheduleNext(task: Task): void
}

const EbbContext = createContext<EbbUi | null>(null)

/** Moves focus to an element once React has rendered the change that moved it (two frames later). */
export function focusSoon(find: () => HTMLElement | null) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      find()?.focus()
    })
  })
}

/** Moves focus to a task's drag handle, wherever it now lives. */
export function focusHandleSoon(taskId: string) {
  focusSoon(() => document.querySelector<HTMLElement>(`[data-tide-handle="${CSS.escape(taskId)}"]`))
}

export function useEbb(): EbbUi {
  const ui = use(EbbContext)
  if (ui === null) throw new Error("useEbb must be used inside EbbProvider")
  return ui
}

/** Ebb's interface state: selection, the editor, announcements and the actions that speak. */
export function EbbProvider({ children }: { readonly children: ReactNode }) {
  const { state, actions } = useTide()
  const toasts = Toast.useToastManager()
  const [announcement, setAnnouncement] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorState>({ open: false, taskId: null, key: 0, openedAt: 0 })

  const announce = (message: string) => {
    setAnnouncement((previous) => (previous === message ? `${message} ` : message))
  }

  const titleOf = (id: string) => state.tasks.find((task) => task.id === id)?.title ?? "the task"

  const ui: EbbUi = {
    announcement,
    announce,
    selectedId,
    select: setSelectedId,
    editor,
    openEditor(taskId) {
      setEditor((previous) => ({ open: true, taskId, key: previous.key + 1, openedAt: Date.now() }))
    },
    closeEditor() {
      setEditor((previous) => ({ ...previous, open: false }))
    },
    removeWithUndo(id, fallbackFocusId) {
      const removed = actions.remove(id)
      if (removed === null) return
      if (selectedId === id) setSelectedId(null)
      const { task, index } = removed
      const toastId: string = toasts.add({
        title: "Task removed",
        description: `“${task.title}” is off today’s plan.`,
        timeout: 8000,
        actionProps: {
          children: "Undo",
          onClick() {
            actions.restore(task, index)
            toasts.close(toastId)
            announce(`${task.title} restored.`)
          },
        },
      })
      focusSoon(() => document.getElementById(fallbackFocusId))
    },
    startFocus(task) {
      const focus = state.focus
      if (focus?.taskId === task.id) {
        if (focus.status === "paused") ui.resumeFocus()
        return
      }
      actions.focusStart(task.id)
      setSelectedId(task.id)
      const left = taskRemainingMs(task, null, null)
      announce(
        left > 0
          ? `Focus started on ${task.title}. ${formatDurationLong(left / 60_000)} left of the plan.`
          : `Focus started on ${task.title}. Its planned time is already used up.`,
      )
    },
    pauseFocus() {
      const focus = state.focus
      if (focus === null || focus.status === "paused") return
      const elapsed = sessionElapsedMs(focus, Date.now())
      actions.focusPause()
      announce(`Focus paused at ${formatTimerLong(elapsed)}.`)
    },
    resumeFocus() {
      const focus = state.focus
      if (focus === null || focus.status === "running") return
      actions.focusResume()
      announce(`Focus resumed on ${titleOf(focus.taskId)}.`)
    },
    stopFocus() {
      const focus = state.focus
      if (focus === null) return
      const elapsed = sessionElapsedMs(focus, Date.now())
      actions.focusStop()
      announce(`Focus stopped. ${formatTimerLong(elapsed)} on ${titleOf(focus.taskId)}.`)
    },
    toggleDone(task) {
      const wasFocused = state.focus?.taskId === task.id
      actions.toggleDone(task.id)
      announce(
        task.done
          ? `${task.title} marked not done.`
          : `${task.title} done.${wasFocused ? " Focus stopped." : ""}`,
      )
    },
    scheduleNext(task) {
      const minute = minuteOfDay(Date.now())
      const window = timelineWindow(minute)
      const next = Math.ceil(minute / SNAP_MINUTES) * SNAP_MINUTES
      const start = Math.min(Math.max(next, window.start), Math.max(window.start, window.end - task.duration))
      actions.schedule(task.id, start)
      setSelectedId(task.id)
      announce(`${task.title} scheduled ${formatSpan(start, task.duration)}.`)
      focusHandleSoon(task.id)
    },
  }

  return <EbbContext value={ui}>{children}</EbbContext>
}
