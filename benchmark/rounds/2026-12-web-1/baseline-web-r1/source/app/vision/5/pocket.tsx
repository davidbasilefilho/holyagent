"use client"

import { Toast } from "@base-ui/react/toast"
import Link from "next/link"
import { useRef, useState } from "react"

import {
  LiveRegion,
  TideProvider,
  formatDurationLong,
  formatLongDate,
  formatTimer,
  minuteOfDay,
  sessionElapsedMs,
  useNow,
  useTide,
} from "../../../lib/tide"
import { DayScreen } from "./day-screen"
import { FocusScreen } from "./focus-screen"
import { PixelIcon, type PixelIconName } from "./pixel-icon"
import { PocketContext, isoClock, type PocketUi, type ScreenId } from "./pocket-context"
import s from "./pocket.module.css"
import { TaskDialog } from "./task-dialog"
import { WeekScreen } from "./week-screen"

/** The Pocket: Tide as a dot-matrix handheld. Mount point of the vision's state, toasts and dialogs. */
export function Pocket({ fontClassName }: { readonly fontClassName: string }) {
  return (
    <TideProvider>
      <Toast.Provider limit={3} timeout={8000}>
        <Device fontClassName={fontClassName} />
      </Toast.Provider>
    </TideProvider>
  )
}

const SCREENS: readonly { readonly id: ScreenId; readonly label: string; readonly icon: PixelIconName }[] = [
  { id: "day", label: "Day", icon: "day" },
  { id: "focus", label: "Focus", icon: "focus" },
  { id: "week", label: "Week", icon: "week" },
]

interface EditorState {
  readonly open: boolean
  readonly taskId: string | null
  readonly serial: number
}

function Device({ fontClassName }: { readonly fontClassName: string }) {
  const { state, actions } = useTide()
  const toasts = Toast.useToastManager()
  const now = useNow()
  const portal = useRef<HTMLDivElement>(null)
  const [screen, setScreen] = useState<ScreenId>("day")
  const [editor, setEditor] = useState<EditorState>({ open: false, taskId: null, serial: 0 })
  const [status, setStatus] = useState("")

  const announce = (message: string) => {
    setStatus((previous) => (previous === message ? `${message} ` : message))
  }
  const titleOf = (taskId: string) => state.tasks.find((task) => task.id === taskId)?.title ?? "Task"

  /** After the focused element disappears (a removed task), park focus on the visible screen's heading. */
  const rescueFocus = () => {
    window.setTimeout(() => {
      const active = document.activeElement
      if (active !== null && active !== document.body && active.isConnected) return
      const visible = SCREENS.map((entry) => document.getElementById(`pocket-${entry.id}-heading`)).find(
        (heading) => heading !== null && heading.offsetParent !== null,
      )
      visible?.focus()
    }, 80)
  }

  const ui: PocketUi = {
    portal,
    openNew() {
      setEditor((previous) => ({ open: true, taskId: null, serial: previous.serial + 1 }))
    },
    openEdit(taskId) {
      setEditor((previous) => ({ open: true, taskId, serial: previous.serial + 1 }))
    },
    removeTask(taskId) {
      const removed = actions.remove(taskId)
      if (removed === null) return
      const { task, index } = removed
      const toastId = toasts.add({
        title: "Removed",
        description: task.title,
        actionProps: {
          children: "Undo",
          onClick() {
            actions.restore(task, index)
            toasts.close(toastId)
            announce(`${task.title} restored.`)
          },
        },
      })
      rescueFocus()
    },
    toggleDone(taskId) {
      const task = state.tasks.find((entry) => entry.id === taskId)
      if (task === undefined) return
      actions.toggleDone(taskId)
      announce(task.done ? `${task.title} marked not done.` : `${task.title} done.`)
    },
    unschedule(taskId) {
      actions.schedule(taskId, null)
      announce(`${titleOf(taskId)} moved back to the inventory.`)
    },
    startFocus(taskId) {
      const resuming = state.focus?.taskId === taskId && state.focus.status === "paused"
      actions.focusStart(taskId)
      announce(resuming ? `Focus resumed on ${titleOf(taskId)}.` : `Focus started on ${titleOf(taskId)}.`)
      setScreen("focus")
    },
    pauseFocus() {
      if (state.focus === null) return
      actions.focusPause()
      announce(`Focus paused on ${titleOf(state.focus.taskId)}.`)
    },
    resumeFocus() {
      if (state.focus === null) return
      actions.focusResume()
      announce(`Focus resumed on ${titleOf(state.focus.taskId)}.`)
    },
    stopFocus() {
      const focus = state.focus
      if (focus === null) return
      const minutes = sessionElapsedMs(focus, Date.now()) / 60_000
      actions.focusStop()
      announce(`Focus stopped. ${formatDurationLong(minutes)} banked on ${titleOf(focus.taskId)}.`)
    },
    announce,
    showScreen: setScreen,
  }

  const focus = state.focus
  const nowMinute = now === null ? null : Math.floor(minuteOfDay(now))
  const clock = nowMinute === null ? null : isoClock(nowMinute)
  const elapsed = sessionElapsedMs(focus, now)

  return (
    <PocketContext value={ui}>
      <div className={`${s.device} ${fontClassName}`}>
        <header className={s.top}>
          <Link href="/" className={s.home}>
            <PixelIcon name="back" />
            <span>Home</span>
          </Link>
          <h1 className={s.brand}>
            <span className={s.brandName}>Tide</span> <span className={s.brandModel}>Pocket</span>
          </h1>
          <div className={s.status}>
            <span className={s.led} data-state={focus?.status ?? "off"} aria-hidden="true" />
            <p className={s.clock}>
              <span className={s.date}>{now === null ? "Today" : formatLongDate(new Date(now))}</span>
              {clock === null ? (
                <span className={s.time} aria-hidden="true">
                  --<span className={s.colon}>:</span>--
                </span>
              ) : (
                <time className={s.time} dateTime={clock}>
                  {clock.slice(0, 2)}
                  <span className={s.colon}>:</span>
                  {clock.slice(3)}
                </time>
              )}
            </p>
          </div>
        </header>

        <main className={s.screens}>
          <DayScreen active={screen === "day"} />
          <FocusScreen active={screen === "focus"} />
          <WeekScreen active={screen === "week"} />
        </main>

        <nav className={s.bar} aria-label="Screens">
          {SCREENS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={s.barButton}
              aria-pressed={screen === entry.id}
              onClick={() => setScreen(entry.id)}
            >
              <span className={s.barCap}>
                <PixelIcon name={entry.icon} />
                {entry.id === "focus" && (
                  <span className={s.barLed} data-state={focus?.status ?? "off"} aria-hidden="true" />
                )}
              </span>
              <span className={s.barLabel}>
                {entry.label}
                {entry.id === "focus" && focus !== null && (
                  <span className={s.barTimer} aria-hidden="true">
                    {formatTimer(elapsed)}
                  </span>
                )}
              </span>
            </button>
          ))}
        </nav>

        <TaskDialog
          key={editor.serial}
          open={editor.open}
          taskId={editor.taskId}
          onOpenChange={(open) => setEditor((previous) => ({ ...previous, open }))}
        />

        <Toast.Portal container={portal}>
          <Toast.Viewport className={s.toasts}>
            <ToastList />
          </Toast.Viewport>
        </Toast.Portal>

        <LiveRegion message={status} />
        <div ref={portal} className={s.portal} />
      </div>
    </PocketContext>
  )
}

function ToastList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={s.toast}>
      <Toast.Content className={s.toastContent}>
        <span className={s.toastIcon}>
          <PixelIcon name="trash" />
        </span>
        <div className={s.toastText}>
          <Toast.Title className={s.toastTitle} />
          <Toast.Description className={s.toastDescription} />
        </div>
        <Toast.Action className={s.toastAction} />
        <Toast.Close className={s.toastClose} aria-label="Dismiss">
          <PixelIcon name="close" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}
