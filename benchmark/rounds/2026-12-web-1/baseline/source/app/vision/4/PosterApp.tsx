"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import { IconX } from "@tabler/icons-react"
import { useRef, useState } from "react"

import {
  LiveRegion,
  TideProvider,
  formatDurationLong,
  formatSpan,
  minuteOfDay,
  sessionElapsedMs,
  taskRemainingMs,
  timelineWindow,
  useTide,
} from "../../../lib/tide"
import { FocusStrip, FocusTakeover } from "./Focus"
import { nextFreeStart } from "./format"
import { Masthead } from "./Masthead"
import { TaskEditor, type EditorTarget } from "./TaskEditor"
import { TodayView } from "./TodayView"
import { PosterUIContext, cx, type PosterUI } from "./ui-context"
import { WeekView } from "./WeekView"
import p from "./poster.module.css"

type View = "today" | "week"

/** The client root of the Poster vision: one Tide store, one toast stack. */
export function PosterApp() {
  const [toastManager] = useState(() => Toast.createToastManager())
  return (
    <TideProvider>
      <Toast.Provider toastManager={toastManager} limit={3}>
        <Poster />
        <Toast.Portal>
          <Toast.Viewport className={cx(p.theme, p.toastViewport)}>
            <ToastList />
          </Toast.Viewport>
        </Toast.Portal>
      </Toast.Provider>
    </TideProvider>
  )
}

function Poster() {
  const { state, actions } = useTide()
  const toasts = Toast.useToastManager()
  const [view, setView] = useState<View>("today")
  const [editor, setEditor] = useState<EditorTarget>({ open: false, taskId: null, key: 0 })
  const [takeoverOpen, setTakeoverOpen] = useState(false)
  const [message, setMessage] = useState("")
  /** A message held back until a modal dialog has closed, so it lands in a live region that is not hidden. */
  const pending = useRef<string | null>(null)

  const focus = state.focus
  const focusTask = focus === null ? undefined : state.tasks.find((task) => task.id === focus.taskId)

  const announce = (next: string) => {
    setMessage((previous) => (previous === next ? `${next} ` : next))
  }

  const announceAfterClose = (next: string) => {
    pending.current = next
  }

  const flushPending = (open: boolean) => {
    if (open || pending.current === null) return
    const next = pending.current
    pending.current = null
    announce(next)
  }

  const findTask = (id: string) => state.tasks.find((task) => task.id === id)

  const ui: PosterUI = {
    openNew() {
      setEditor((previous) => ({ open: true, taskId: null, key: previous.key + 1 }))
    },
    openEdit(id) {
      setEditor((previous) => ({ open: true, taskId: id, key: previous.key + 1 }))
    },
    startFocus(id) {
      const task = findTask(id)
      if (task === undefined) return
      const now = Date.now()
      const resuming = focus?.taskId === id
      actions.focusStart(id)
      setTakeoverOpen(true)
      const left = taskRemainingMs(task, resuming ? focus : null, now)
      announce(
        `${resuming ? "Focus resumed" : "Focus started"} on ${task.title}. ` +
          (left >= 0 ? `${formatDurationLong(left / 60_000)} left.` : "Already over the plan."),
      )
    },
    pauseFocus() {
      if (focus === null || focus.status !== "running") return
      const elapsed = sessionElapsedMs(focus, Date.now())
      actions.focusPause()
      announce(`Timer paused at ${formatDurationLong(elapsed / 60_000)}.`)
    },
    resumeFocus() {
      if (focus === null || focus.status !== "paused") return
      actions.focusResume()
      announce(`Timer resumed${focusTask ? ` on ${focusTask.title}` : ""}.`)
    },
    stopFocus() {
      if (focus === null) return
      const elapsed = sessionElapsedMs(focus, Date.now())
      const text = `Timer stopped. ${formatDurationLong(elapsed / 60_000)} of focus banked${
        focusTask ? ` on ${focusTask.title}` : ""
      }.`
      actions.focusStop()
      if (takeoverOpen) {
        announceAfterClose(text)
        setTakeoverOpen(false)
      } else {
        announce(text)
      }
    },
    openTakeover() {
      if (focus !== null) setTakeoverOpen(true)
    },
    toggleDone(id) {
      const task = findTask(id)
      if (task === undefined) return
      const stopsTimer = !task.done && focus?.taskId === id
      actions.toggleDone(id)
      const text = `${task.title} marked ${task.done ? "not done" : "done"}.${stopsTimer ? " Timer stopped." : ""}`
      if (stopsTimer && takeoverOpen) {
        announceAfterClose(text)
        setTakeoverOpen(false)
      } else if (editor.open) {
        announceAfterClose(text)
      } else {
        announce(text)
      }
    },
    removeTask(id) {
      const removed = actions.remove(id)
      if (removed === null) return
      if (focus?.taskId === id) setTakeoverOpen(false)
      const toastId = toasts.add({
        title: "Removed",
        description: removed.task.title,
        timeout: 8000,
        actionProps: {
          children: "Undo",
          onClick() {
            actions.restore(removed.task, removed.index)
            toasts.close(toastId)
            announce(`${removed.task.title} restored.`)
          },
        },
      })
    },
    scheduleNext(id) {
      const task = findTask(id)
      if (task === undefined) return
      const nowMinute = minuteOfDay(Date.now())
      const start = nextFreeStart(state.tasks, id, task.duration, nowMinute, timelineWindow(nowMinute))
      actions.schedule(id, start)
      announce(`${task.title} scheduled ${formatSpan(start, task.duration)}.`)
    },
    unschedule(id) {
      const task = findTask(id)
      if (task === undefined) return
      actions.schedule(id, null)
      announce(`${task.title} moved back to the deck.`)
    },
    announce(next) {
      if (editor.open || takeoverOpen) announceAfterClose(next)
      else announce(next)
    },
  }

  return (
    <PosterUIContext value={ui}>
      <div className={cx(p.theme, p.root)}>
        <Tabs.Root value={view} onValueChange={(value) => setView(value === "week" ? "week" : "today")}>
          <Masthead />
          <main className={p.main}>
            <Tabs.Panel value="today" className={p.panel}>
              <TodayView />
            </Tabs.Panel>
            <Tabs.Panel value="week" className={p.panel}>
              <WeekView />
            </Tabs.Panel>
          </main>
        </Tabs.Root>
        <footer className={p.footer}>
          <p>Tide · Vision 4 · Poster</p>
          <p>Everything lives in this tab: a reload starts the day over.</p>
        </footer>
        <FocusStrip hidden={takeoverOpen} />
        <LiveRegion message={message} />
      </div>
      <FocusTakeover
        open={takeoverOpen && focus !== null}
        onOpenChange={setTakeoverOpen}
        onOpenChangeComplete={flushPending}
        message={message}
      />
      <TaskEditor
        target={editor}
        onOpenChange={(open) => setEditor((previous) => ({ ...previous, open }))}
        onOpenChangeComplete={flushPending}
        onSaved={announceAfterClose}
      />
    </PosterUIContext>
  )
}

function ToastList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={p.toast}>
      <Toast.Content className={p.toastContent}>
        <div className={p.toastText}>
          <Toast.Title className={p.toastTitle} />
          <Toast.Description className={p.toastDescription} />
        </div>
        <Toast.Action className={p.toastAction} />
        <Toast.Close className={p.toastClose} aria-label="Dismiss">
          <IconX size={18} stroke={3} aria-hidden />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}
