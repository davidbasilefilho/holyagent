"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import { IconX } from "@tabler/icons-react"
import { useState } from "react"

import {
  DEFAULT_WINDOW,
  LiveRegion,
  SNAP_MINUTES,
  TideProvider,
  formatDurationLong,
  formatSpan,
  formatTimerLong,
  minuteOfDay,
  sessionElapsedMs,
  taskRemainingMs,
  timelineWindow,
  useTide,
  type Task,
  type TimelineWindow,
} from "../../../lib/tide"
import styles from "./almanac.module.css"
import { DayView } from "./DayView"
import { EntryDialog, type Editor } from "./EntryDialog"
import { Masthead } from "./Masthead"
import { NowBand } from "./NowBand"
import { cx, nextFreeSlot } from "./shared"
import { UiContext, type AlmanacUi } from "./ui"
import { WeekView } from "./WeekView"

/** The client root of the Almanac: Tide's state, toasts and the page. */
export function Almanac({ fontClass }: { readonly fontClass: string }) {
  return (
    <TideProvider>
      <Toast.Provider limit={3} timeout={8000}>
        <Shell fontClass={fontClass} />
      </Toast.Provider>
    </TideProvider>
  )
}

type Section = "today" | "week"

function currentWindow(): { window: TimelineWindow; minute: number } {
  const minute = minuteOfDay(Date.now())
  return { window: timelineWindow(minute), minute }
}

/** Moves focus somewhere sensible after the element that had it was removed. */
function recoverFocus(preferredId: string | null) {
  window.setTimeout(() => {
    const active = document.activeElement
    if (active !== null && active !== document.body && active.isConnected) return
    const preferred =
      preferredId === null
        ? null
        : document.querySelector<HTMLElement>(`[data-tide-handle="${CSS.escape(preferredId)}"]`)
    const target = preferred ?? document.querySelector<HTMLElement>("[data-almanac-add]")
    target?.focus()
  }, 260)
}

function Shell({ fontClass }: { readonly fontClass: string }) {
  const { state, actions } = useTide()
  const toasts = Toast.useToastManager()
  const theme = cx(styles.theme, fontClass)
  const [section, setSection] = useState<Section>("today")
  const [message, setMessage] = useState("")
  const [editorOpen, setEditorOpen] = useState(false)
  const [editor, setEditor] = useState<Editor>({ mode: "add", start: null, window: DEFAULT_WINDOW, key: 0 })

  const announce = (text: string) => {
    setMessage((previous) => (previous === text ? `${text} ` : text))
  }

  const focusedTask = state.focus === null ? undefined : state.tasks.find((task) => task.id === state.focus?.taskId)

  const ui: AlmanacUi = {
    theme,
    announce,
    openAdd(start = null) {
      setEditor((previous) => ({ mode: "add", start, window: currentWindow().window, key: previous.key + 1 }))
      setEditorOpen(true)
    },
    openEdit(id) {
      setEditor((previous) => ({ mode: "edit", id, window: currentWindow().window, key: previous.key + 1 }))
      setEditorOpen(true)
    },
    remove(id) {
      const handle = document.querySelector(`[data-tide-handle="${CSS.escape(id)}"]`)
      const item = handle?.closest("li")
      const neighbour = item?.nextElementSibling ?? item?.previousElementSibling ?? null
      const neighbourId = neighbour?.querySelector("[data-tide-handle]")?.getAttribute("data-tide-handle") ?? null
      const removed = actions.remove(id)
      if (removed === null) return
      const toastId = toasts.add({
        title: "Struck from the day",
        description: `“${removed.task.title}” was removed.`,
        actionProps: {
          children: "Undo",
          onClick() {
            actions.restore(removed.task, removed.index)
            toasts.close(toastId)
            announce(`${removed.task.title} restored.`)
          },
        },
      })
      recoverFocus(neighbourId)
    },
    begin(task) {
      const focus = state.focus
      if (focus?.taskId === task.id) {
        if (focus.status === "paused") {
          actions.focusResume()
          announce(`Focus resumed on ${task.title}.`)
        }
        return
      }
      actions.focusStart(task.id)
      const remaining = taskRemainingMs(task, null, null)
      const left =
        remaining > 0
          ? `${formatDurationLong(remaining / 60_000)} of planned time left.`
          : "It is already past its planned time."
      const replaced = focusedTask === undefined ? "" : ` The session on ${focusedTask.title} was stopped.`
      announce(`Focus started on ${task.title}. ${left}${replaced}`)
    },
    pause() {
      if (state.focus === null || state.focus.status === "paused") return
      const elapsed = sessionElapsedMs(state.focus, Date.now())
      actions.focusPause()
      announce(`Focus paused at ${formatTimerLong(elapsed)}.`)
    },
    resume() {
      if (state.focus === null || state.focus.status === "running") return
      actions.focusResume()
      announce(`Focus resumed${focusedTask ? ` on ${focusedTask.title}` : ""}.`)
    },
    stop() {
      if (state.focus === null) return
      const elapsed = sessionElapsedMs(state.focus, Date.now())
      actions.focusStop()
      announce(`Focus stopped. ${formatTimerLong(elapsed)} logged${focusedTask ? ` on ${focusedTask.title}` : ""}.`)
    },
    toggleDone(task) {
      const wasFocused = !task.done && state.focus?.taskId === task.id
      actions.toggleDone(task.id)
      announce(`${task.title} marked ${task.done ? "not done" : "done"}.${wasFocused ? " Focus stopped." : ""}`)
    },
    scheduleNext(task) {
      const { window, minute } = currentWindow()
      const from = Math.max(window.start, minute)
      const free = nextFreeSlot(state.tasks, task.duration, from, window, task.id)
      const fallback = Math.min(
        Math.max(window.start, Math.ceil(from / SNAP_MINUTES) * SNAP_MINUTES),
        window.end - task.duration,
      )
      const start = free ?? fallback
      actions.schedule(task.id, start)
      announce(`${task.title} scheduled ${formatSpan(start, task.duration)}.`)
    },
    unschedule(task) {
      actions.schedule(task.id, null)
      announce(`${task.title} moved back to unscheduled.`)
    },
  }

  const band = state.focus === null ? undefined : section === "week" ? "all" : "narrow"

  return (
    <UiContext value={ui}>
      <div className={cx(theme, styles.root)} data-band={band}>
        <Tabs.Root
          value={section}
          onValueChange={(value) => setSection(value === "week" ? "week" : "today")}
          className={styles.tabs}
        >
          <header className={styles.header}>
            <Masthead />
            <Tabs.List className={styles.sections} aria-label="Sections">
              <Tabs.Tab value="today" className={styles.section}>
                Today
              </Tabs.Tab>
              <Tabs.Tab value="week" className={styles.section}>
                The Week
              </Tabs.Tab>
            </Tabs.List>
          </header>
          <main className={styles.main}>
            <Tabs.Panel value="today" className={styles.panel}>
              <DayView />
            </Tabs.Panel>
            <Tabs.Panel value="week" className={styles.panel}>
              <WeekView />
            </Tabs.Panel>
          </main>
        </Tabs.Root>

        <footer className={styles.footer}>
          <p>
            Set in Geist Serif, Geist Sans and Geist Mono. Printed in your browser; nothing leaves this page, and a
            reload starts a fresh edition.
          </p>
        </footer>

        <NowBand />
        <LiveRegion message={message} />
      </div>

      <EntryDialog editor={editor} open={editorOpen} onOpenChange={setEditorOpen} />

      <Toast.Portal>
        <Toast.Viewport className={cx(theme, styles.toastViewport)} data-band={band}>
          <UndoToasts />
        </Toast.Viewport>
      </Toast.Portal>
    </UiContext>
  )
}

function UndoToasts() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={styles.toast}>
      <Toast.Content className={styles.toastContent}>
        <span className={styles.toastKicker} aria-hidden="true">
          Correction
        </span>
        <Toast.Title className={styles.toastTitle} />
        <Toast.Description className={styles.toastDescription} />
        <div className={styles.toastActions}>
          <Toast.Action className={styles.toastUndo} />
          <Toast.Close className={styles.toastClose} aria-label="Dismiss">
            <IconX size={14} stroke={1.75} aria-hidden="true" />
          </Toast.Close>
        </div>
      </Toast.Content>
    </Toast.Root>
  ))
}
