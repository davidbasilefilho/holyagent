"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import { useEffect, useRef, useState } from "react"

import {
  type TaskDraft,
  findTask,
  formatClock,
  formatDuration,
  nextFreeSlot,
  nowMinute,
  todaySummary,
  useAnnouncer,
  useNow,
  useTide,
  visuallyHidden,
} from "../../../lib/tide"
import { TaskDialog, type FormTarget } from "./TaskDialog"
import { Today } from "./Today"
import { Week } from "./Week"
import { formatLongDate } from "./shared"
import styles from "./vision1.module.css"

const toastManager = Toast.createToastManager()

type View = "today" | "week"

export interface PlannerCommands {
  readonly openAdd: () => void
  readonly openEdit: (id: string) => void
  readonly toggleDone: (id: string) => void
  readonly remove: (id: string) => void
  readonly unschedule: (id: string) => void
  readonly placeNext: (id: string) => void
  readonly place: (id: string, minute: number, fromMargin: boolean) => void
  readonly startFocus: (id: string) => void
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
}

/** Vision 1's client root: the pad, its two pages, the task form and the undo slips. */
export function GraphPaper({ fontClassName }: { readonly fontClassName: string }) {
  return (
    <Toast.Provider toastManager={toastManager}>
      <Planner fontClassName={fontClassName} />
      <Toast.Portal>
        <Toast.Viewport className={styles.toastViewport}>
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}

function Planner({ fontClassName }: { readonly fontClassName: string }) {
  const [state, actions] = useTide()
  const [message, announce] = useAnnouncer()
  const now = useNow("second")
  const [view, setView] = useState<View>("today")
  // Which way the page turns: only set once the reader has switched, so nothing slides on load.
  const [turn, setTurn] = useState<"left" | "right" | null>(null)
  const [form, setForm] = useState<FormTarget | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [written, setWritten] = useState<{ id: string; count: number } | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  // Where focus should go once the next render has put the element on the page.
  const pendingFocus = useRef<string | null>(null)

  useEffect(() => {
    const key = pendingFocus.current
    if (key === null) return
    pendingFocus.current = null
    const target = rootRef.current?.querySelector<HTMLElement>(`[data-focus-key="${key}"]`)
    target?.focus()
  })

  const markWritten = (id: string) =>
    setWritten((previous) => ({ id, count: (previous?.count ?? 0) + 1 }))

  const commands: PlannerCommands = {
    openAdd: () => {
      setForm({ mode: "add" })
      setFormOpen(true)
    },
    openEdit: (id) => {
      setForm({ mode: "edit", id })
      setFormOpen(true)
    },
    toggleDone: (id) => {
      const task = findTask(state, id)
      if (!task) return
      actions.toggleDone(id)
      announce(task.done ? `${task.title} is open again.` : `${task.title} done.`)
    },
    remove: (id) => {
      const task = findTask(state, id)
      const removed = actions.remove(id)
      if (!removed || !task) return
      pendingFocus.current = task.start === null ? "add" : "timeline"
      const toastId = toastManager.add({
        title: `Removed “${removed.task.title}”`,
        timeout: 8000,
        actionProps: {
          children: "Undo",
          onClick: () => {
            actions.restore(removed)
            toastManager.close(toastId)
            announce(`Restored ${removed.task.title}.`)
          },
        },
      })
    },
    unschedule: (id) => {
      const task = findTask(state, id)
      if (!task) return
      actions.schedule(id, null)
      pendingFocus.current = `note-${id}`
      announce(`${task.title} moved to unscheduled.`)
    },
    placeNext: (id) => {
      const task = findTask(state, id)
      if (!task) return
      const minute = nextFreeSlot(state.tasks, task.duration, Math.max(nowMinute(), 8 * 60))
      actions.schedule(id, minute)
      markWritten(id)
      pendingFocus.current = `block-${id}`
      announce(`${task.title} scheduled at ${formatClock(minute)}.`)
    },
    place: (id, minute, fromMargin) => {
      actions.schedule(id, minute)
      markWritten(id)
      if (fromMargin) pendingFocus.current = `block-${id}`
    },
    startFocus: (id) => {
      const task = findTask(state, id)
      if (!task) return
      const wasUnscheduled = task.start === null
      actions.startTimer(id)
      if (wasUnscheduled) markWritten(id)
      announce(`Focus started on ${task.title}.`)
    },
    pause: () => {
      actions.pauseTimer()
      announce("Focus paused.")
    },
    resume: () => {
      actions.resumeTimer()
      announce("Focus resumed.")
    },
    stop: () => {
      const task = findTask(state, state.timer.taskId)
      actions.stopTimer()
      announce(task ? `Focus stopped on ${task.title}.` : "Focus stopped.")
    },
  }

  const submitForm = (draft: TaskDraft) => {
    if (form?.mode === "edit") {
      const before = findTask(state, form.id)
      actions.update(form.id, draft)
      if (before && draft.start != null && draft.start !== before.start) markWritten(form.id)
      announce(`Saved ${draft.title.trim()}.`)
    } else {
      const id = actions.add(draft)
      if (draft.start != null) markWritten(id)
      announce(
        draft.start == null
          ? `Added ${draft.title.trim()} to unscheduled.`
          : `Added ${draft.title.trim()} at ${formatClock(draft.start)}.`,
      )
    }
    setFormOpen(false)
  }

  const summary = todaySummary(state, now)
  const editing = form?.mode === "edit" ? findTask(state, form.id) : undefined

  return (
    <Tabs.Root
      ref={rootRef}
      value={view}
      onValueChange={(value: View) => {
        setTurn(value === "week" ? "right" : "left")
        setView(value)
      }}
      className={`${styles.root} ${fontClassName}`}
    >
      <header className={styles.header}>
        <div className={styles.brand}>
          <span className={styles.wordmark}>Tide</span>
        </div>
        <div className={styles.titleBlock}>
          <h1 className={styles.date}>{now === null ? "Today" : formatLongDate(now)}</h1>
          <p className={styles.summary}>
            <span>
              <strong>{summary.tasksPlanned}</strong> on the timeline
            </span>
            <span>
              <strong>{summary.tasksDone}</strong> done
            </span>
            <span>
              <strong>{formatDuration(summary.focusedMin)}</strong> focused
            </span>
          </p>
        </div>
        <Tabs.List className={styles.tabs} aria-label="Pages">
          <Tabs.Tab value="today" className={styles.tab}>
            Today
          </Tabs.Tab>
          <Tabs.Tab value="week" className={styles.tab}>
            Week review
          </Tabs.Tab>
          <Tabs.Indicator className={styles.tabIndicator} />
        </Tabs.List>
      </header>

      <Tabs.Panel
        value="today"
        keepMounted
        className={`${styles.page} ${styles.todayPage} ${view === "today" && turn === "left" ? styles.turnLeft : ""}`}
      >
        <Today
          state={state}
          now={now}
          commands={commands}
          announce={announce}
          written={written}
          onWrittenEnd={() => setWritten(null)}
        />
      </Tabs.Panel>
      <Tabs.Panel
        value="week"
        keepMounted
        className={`${styles.page} ${styles.weekPage} ${view === "week" && turn === "right" ? styles.turnRight : ""}`}
      >
        <Week state={state} now={now} />
      </Tabs.Panel>

      <TaskDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        target={form}
        task={editing}
        onSubmit={submitForm}
        announce={announce}
        fontClassName={fontClassName}
      />

      <output style={visuallyHidden}>{message}</output>
    </Tabs.Root>
  )
}

function ToastList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={styles.toast}>
      <Toast.Content className={styles.toastContent}>
        <Toast.Title className={styles.toastTitle} />
        <Toast.Action className={styles.toastAction} />
        <Toast.Close className={styles.toastClose} aria-label="Dismiss">
          <span aria-hidden="true">×</span>
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}
