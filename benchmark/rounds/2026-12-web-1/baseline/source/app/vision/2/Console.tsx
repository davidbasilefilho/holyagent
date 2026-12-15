"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import { IconArrowLeft, IconX } from "@tabler/icons-react"
import Link from "next/link"
import { useState } from "react"

import {
  LiveRegion,
  SNAP_MINUTES,
  TideProvider,
  formatDurationLong,
  formatLongDate,
  formatSpan,
  formatTimerLong,
  minuteOfDay,
  sessionElapsedMs,
  taskRemainingMs,
  timelineWindow,
  useNow,
  useTide,
} from "../../../lib/tide"
import { Arrangement } from "./Arrangement"
import base from "./console.module.css"
import { TaskEditor } from "./TaskEditor"
import { Telemetry } from "./Telemetry"
import { Transport } from "./Transport"
import { ARRANGE_HEADING_ID, ConsoleContext, cx, type ConsoleUI, type EditorTarget } from "./ui"

type View = "arrange" | "telemetry"

/** The client root of the Console vision. */
export function Console() {
  return (
    <TideProvider>
      <Toast.Provider limit={3} timeout={6000}>
        <ConsoleShell />
      </Toast.Provider>
    </TideProvider>
  )
}

/** Moves focus somewhere sensible once the focused element has gone (e.g. a removed task's menu). */
function focusFallback() {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const active = document.activeElement
      if (active === null || active === document.body || !active.isConnected) {
        document.getElementById(ARRANGE_HEADING_ID)?.focus()
      }
    })
  })
}

function ConsoleShell() {
  const { state, actions } = useTide()
  const toasts = Toast.useToastManager()
  const [view, setView] = useState<View>("arrange")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorTarget, setEditorTarget] = useState<EditorTarget>({ mode: "create" })
  const [editorKey, setEditorKey] = useState(0)
  const [message, setMessage] = useState("")

  const announce = (text: string) => {
    setMessage((previous) => (previous === text ? `${text} ` : text))
  }

  const find = (id: string) => state.tasks.find((task) => task.id === id)

  const ui: ConsoleUI = {
    selectedId,
    select(id) {
      setSelectedId(id)
    },
    openEditor(target) {
      setEditorTarget(target)
      setEditorKey((key) => key + 1)
      setEditorOpen(true)
    },
    removeTask(id) {
      const removed = actions.remove(id)
      if (removed === null) return
      if (selectedId === id) setSelectedId(null)
      const toastId = toasts.add({
        title: "Clip removed",
        description: removed.task.title,
        timeout: 8000,
        actionProps: {
          children: "Undo",
          onClick() {
            actions.restore(removed.task, removed.index)
            toasts.close(toastId)
            setSelectedId(removed.task.id)
            announce(`${removed.task.title} restored.`)
          },
        },
      })
      focusFallback()
    },
    toggleDone(id) {
      const task = find(id)
      if (task === undefined) return
      actions.toggleDone(id)
      announce(task.done ? `${task.title} marked not done.` : `${task.title} marked done.`)
    },
    scheduleNext(id) {
      const task = find(id)
      if (task === undefined) return
      const nowMinute = minuteOfDay(Date.now())
      const window = timelineWindow(nowMinute)
      const next = Math.ceil(nowMinute / SNAP_MINUTES) * SNAP_MINUTES
      const start = Math.min(Math.max(next, window.start), window.end - task.duration)
      actions.schedule(id, start)
      setSelectedId(id)
      announce(`${task.title} scheduled ${formatSpan(start, task.duration)}.`)
    },
    unschedule(id) {
      const task = find(id)
      if (task === undefined) return
      actions.schedule(id, null)
      announce(`${task.title} moved to the clip bin.`)
    },
    startFocus(id) {
      const task = find(id)
      if (task === undefined) return
      actions.focusStart(id)
      setSelectedId(id)
      const left = taskRemainingMs(task, state.focus?.taskId === id ? state.focus : null, Date.now())
      announce(
        left > 0
          ? `Focus started on ${task.title}. ${formatDurationLong(left / 60_000)} planned left.`
          : `Focus started on ${task.title}. Already past its plan.`,
      )
    },
    pauseFocus() {
      const focus = state.focus
      if (focus === null) return
      actions.focusPause()
      const task = find(focus.taskId)
      announce(`Focus paused at ${formatTimerLong(sessionElapsedMs(focus, Date.now()))}${task ? ` on ${task.title}` : ""}.`)
    },
    resumeFocus() {
      const focus = state.focus
      if (focus === null) return
      actions.focusResume()
      const task = find(focus.taskId)
      announce(`Focus resumed${task ? ` on ${task.title}` : ""}.`)
    },
    stopFocus() {
      const focus = state.focus
      if (focus === null) return
      actions.focusStop()
      const task = find(focus.taskId)
      announce(
        `Focus stopped. ${formatTimerLong(sessionElapsedMs(focus, Date.now()))} banked${task ? ` on ${task.title}` : ""}.`,
      )
    },
    announce,
  }

  return (
    <ConsoleContext value={ui}>
      <div className={cx(base.tokens, base.root)}>
        <Tabs.Root
          value={view}
          onValueChange={(value) => {
            if (value === "arrange" || value === "telemetry") setView(value)
          }}
          className={base.shell}
        >
          <header className={base.header}>
            <Link href="/" className={base.homeLink}>
              <IconArrowLeft size={14} stroke={1.75} aria-hidden />
              <span>Index</span>
            </Link>
            <h1 className={base.brand}>
              <span className={base.brandMark} aria-hidden />
              <span>Tide</span>
              <span className={base.brandSub}>Console</span>
            </h1>
            <Tabs.List className={base.tabs} aria-label="Views">
              <Tabs.Tab value="arrange" className={base.tab}>
                Arrange
              </Tabs.Tab>
              <Tabs.Tab value="telemetry" className={base.tab}>
                Telemetry
              </Tabs.Tab>
              <Tabs.Indicator className={base.tabIndicator} />
            </Tabs.List>
            <HeaderDate />
          </header>

          <Transport />

          <main className={base.main}>
            <Tabs.Panel value="arrange" keepMounted className={base.panel}>
              <Arrangement />
            </Tabs.Panel>
            <Tabs.Panel value="telemetry" className={base.panel}>
              <Telemetry />
            </Tabs.Panel>
          </main>
        </Tabs.Root>

        <TaskEditor open={editorOpen} onOpenChange={setEditorOpen} target={editorTarget} formKey={editorKey} />
        <LiveRegion message={message} />

        <Toast.Portal>
          <Toast.Viewport className={cx(base.tokens, base.toastViewport)}>
            <ToastList />
          </Toast.Viewport>
        </Toast.Portal>
      </div>
    </ConsoleContext>
  )
}

/** Today's date, once the clock is known. */
function HeaderDate() {
  const now = useNow()
  return (
    <p className={base.headerDate}>
      <span className={base.micro}>Session</span>
      <span>{now === null ? "Today" : formatLongDate(new Date(now))}</span>
    </p>
  )
}

function ToastList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={base.toast}>
      <Toast.Content className={base.toastContent}>
        <span className={base.toastLed} aria-hidden />
        <div className={base.toastText}>
          <Toast.Title className={base.toastTitle} />
          <Toast.Description className={base.toastDescription} />
        </div>
        <Toast.Action className={cx(base.btn, base.btnPrimary, base.toastAction)} />
        <Toast.Close className={cx(base.btn, base.btnGhost, base.iconBtn, base.toastClose)} aria-label="Dismiss">
          <IconX size={14} stroke={2} aria-hidden />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}
