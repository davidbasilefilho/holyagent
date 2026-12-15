"use client"

import "@fontsource-variable/archivo/wdth.css"

import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import {
  IconArrowLeft,
  IconMaximize,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"
import Link from "next/link"
import { useState } from "react"

import {
  TideProvider,
  type Task,
  formatTimer,
  speakTimer,
  taskRemainingMs,
  useNow,
  useTide,
} from "../../../lib/tide"
import { Day } from "./day"
import { type Editing, Editor } from "./editor"
import { Focus } from "./focus"
import s from "./poster.module.css"
import { cx } from "./shared"
import { Week } from "./week"

type View = "day" | "focus" | "week"

const VIEWS: readonly { value: View; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "focus", label: "Focus" },
  { value: "week", label: "Week" },
]

/** Vision 4 of Tide: the planner as a Swiss poster. */
export function Poster() {
  return (
    <TideProvider>
      <Toast.Provider>
        <PosterApp />
        <Toast.Portal>
          <Toast.Viewport className={s.toastViewport}>
            <ToastList />
          </Toast.Viewport>
        </Toast.Portal>
      </Toast.Provider>
    </TideProvider>
  )
}

function PosterApp() {
  const tide = useTide()
  const toasts = Toast.useToastManager()
  const now = useNow(1000)
  const [view, setView] = useState<View>("day")
  const [editing, setEditing] = useState<Editing>(null)

  const remove = (task: Task) => {
    tide.removeTask(task.id)
    tide.announce(`${task.title} deleted.`)
    const toastId = toasts.add({
      title: "Deleted",
      description: task.title,
      timeout: 6000,
      actionProps: {
        children: "Undo",
        onClick() {
          toasts.close(toastId)
          const id = tide.addTask({
            title: task.title,
            notes: task.notes,
            tag: task.tag,
            durationMin: task.durationMin,
            startMin: task.startMin,
          })
          tide.updateTask(id, { done: task.done, focusedMs: task.focusedMs, startMin: task.startMin })
          tide.announce(`${task.title} restored.`)
        },
      },
    })
  }

  const dateLabel =
    now === null
      ? "Today"
      : new Date(now).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })

  return (
    <div className={s.root}>
      <header className={s.masthead}>
        <Link href="/" prefetch={false} className={s.back}>
          <IconArrowLeft size={16} stroke={3} aria-hidden="true" />
          Index
        </Link>
        <p className={s.brand}>
          Tide<span className={s.brandNo}>Nº 4</span>
        </p>
        <p className={s.date}>{dateLabel}</p>
      </header>
      <h1 className={s.srOnly}>Tide, a day planner</h1>

      <Tabs.Root value={view} onValueChange={(value) => setView(value as View)} className={s.tabsRoot}>
        <Tabs.List className={s.tabs} aria-label="Views">
          {VIEWS.map((v) => (
            <Tabs.Tab key={v.value} value={v.value} className={s.tab}>
              <span className={s.tabWord}>{v.label}</span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel value="day" className={s.panel}>
          <Day now={now} onEdit={(id) => setEditing({ mode: "edit", id })} onNew={() => setEditing({ mode: "new" })} />
        </Tabs.Panel>
        <Tabs.Panel value="focus" className={s.panel}>
          <Focus now={now} />
        </Tabs.Panel>
        <Tabs.Panel value="week" className={s.panel}>
          <Week />
        </Tabs.Panel>
      </Tabs.Root>

      <FocusStrip now={now} showOpen={view !== "focus"} onOpen={() => setView("focus")} />

      <Editor editing={editing} onClose={() => setEditing(null)} onRemove={remove} />
    </div>
  )
}

/** The slim yellow strip that follows you while a timer runs. */
function FocusStrip({ now, showOpen, onOpen }: { readonly now: number | null; readonly showOpen: boolean; readonly onOpen: () => void }) {
  const tide = useTide()
  const focus = tide.focus
  const task = focus ? tide.getTask(focus.taskId) : undefined
  if (!focus || !task) return null
  const remaining = taskRemainingMs(task, focus, now)
  const running = focus.status === "running"
  return (
    <aside className={cx(s.strip, !running && s.stripPaused)} aria-label="Focus timer">
      <span className={s.stripDot} aria-hidden="true" />
      <span className={s.stripState}>{running ? "Focus" : "Paused"}</span>
      <span className={s.stripName}>{task.title}</span>
      <span className={s.stripTime} aria-hidden="true">
        {now === null ? "--:--" : formatTimer(remaining)}
      </span>
      <span className={s.srOnly}>{now === null ? "" : `${speakTimer(remaining)} ${remaining < 0 ? "over" : "left"}`}</span>
      <span className={s.stripTools}>
        <button
          type="button"
          className={s.stripBtn}
          aria-label={running ? "Pause focus" : "Resume focus"}
          onClick={() => {
            if (running) {
              tide.pauseFocus()
              tide.announce("Focus paused.")
            } else {
              tide.resumeFocus()
              tide.announce("Focus resumed.")
            }
          }}
        >
          {running ? <IconPlayerPauseFilled size={18} aria-hidden="true" /> : <IconPlayerPlayFilled size={18} aria-hidden="true" />}
        </button>
        <button
          type="button"
          className={s.stripBtn}
          aria-label="Stop focus"
          onClick={() => {
            tide.stopFocus()
            tide.announce(`Stopped. Time banked on ${task.title}.`)
          }}
        >
          <IconPlayerStopFilled size={18} aria-hidden="true" />
        </button>
        {showOpen ? (
          <button type="button" className={s.stripBtn} aria-label="Open the focus poster" onClick={onOpen}>
            <IconMaximize size={18} stroke={2.5} aria-hidden="true" />
          </button>
        ) : null}
      </span>
    </aside>
  )
}

function ToastList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={s.toast}>
      <Toast.Content className={s.toastContent}>
        <Toast.Title className={s.toastTitle} />
        <Toast.Description className={s.toastDesc} />
        <Toast.Action className={s.toastAction} />
      </Toast.Content>
    </Toast.Root>
  ))
}
