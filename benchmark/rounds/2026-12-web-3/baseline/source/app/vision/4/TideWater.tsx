"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import { IconCalendarEvent, IconChartAreaLine, IconPlus, IconRipple, IconX } from "@tabler/icons-react"
import { useRef, useState } from "react"

import {
  type TaskDraft,
  findTask,
  formatClock,
  nextFreeSlot,
  nowMinute,
  remainingMs,
  sessionMs,
  speakTimer,
  useAnnouncer,
  usePrefersReducedMotion,
  useTide,
  visuallyHidden,
} from "../../../lib/tide"
import { FocusView, type TimerControls } from "./FocusView"
import { type View, plainDuration, useMediaQuery } from "./shared"
import { type EditorState, TaskEditor } from "./TaskEditor"
import type { TaskMenuHandlers } from "./TaskMenu"
import { Today } from "./Today"
import { WeekView } from "./WeekView"
import styles from "./shell.module.css"

/** Vision 4 of Tide: the day as a column of water. */
export function TideWater({ fontClass }: { readonly fontClass: string }) {
  return (
    <Toast.Provider limit={3}>
      <App fontClass={fontClass} />
    </Toast.Provider>
  )
}

function App({ fontClass }: { readonly fontClass: string }) {
  const [state, actions] = useTide()
  const [message, announce] = useAnnouncer()
  const [view, setView] = useState<View>("today")
  const [editor, setEditor] = useState<EditorState>({ open: false, task: null, key: 0 })
  const originRef = useRef<DOMRect | null>(null)
  const wide = useMediaQuery("(min-width: 960px)")
  const reduced = usePrefersReducedMotion()
  const toasts = Toast.useToastManager()

  const timedId = state.timer.taskId

  /** Remembers where the focus water should grow from, then shows the focus view. */
  const openFocus = (origin: Element | null) => {
    originRef.current = origin ? origin.getBoundingClientRect() : null
    setView("focus")
  }

  const findOrigin = (id: string | null): Element | null => {
    if (id === null) return null
    // Prefer the last one on screen: the focus card's glass on wide screens, else the block.
    let found: Element | null = null
    for (const element of document.querySelectorAll(`[data-water-origin="${id}"]`)) {
      const rect = element.getBoundingClientRect()
      if (rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight) found = element
    }
    return found
  }

  const handlers: TaskMenuHandlers = {
    onEdit: (id) => {
      const task = findTask(state, id)
      if (task) setEditor((previous) => ({ open: true, task, key: previous.key + 1 }))
    },
    onFocus: (id, origin) => {
      const task = findTask(state, id)
      if (!task) return
      if (timedId !== id) {
        actions.startTimer(id)
        announce(
          `Focus started on ${task.title}. ${speakTimer(remainingMs(task, state.timer, Date.now()))} planned.`,
        )
      }
      openFocus(origin ?? findOrigin(id))
    },
    onToggleDone: (id) => {
      const task = findTask(state, id)
      if (!task) return
      actions.toggleDone(id)
      announce(task.done ? `${task.title} is open again.` : `${task.title} is done.`)
    },
    onSchedule: (id) => {
      const task = findTask(state, id)
      if (!task) return
      const start = nextFreeSlot(state.tasks, task.duration, nowMinute())
      actions.schedule(id, start)
      announce(`${task.title} scheduled at ${formatClock(start)}.`)
    },
    onUnschedule: (id) => {
      const task = findTask(state, id)
      if (!task) return
      actions.schedule(id, null)
      announce(`${task.title} moved to the unscheduled list.`)
    },
    onRemove: (id) => {
      const removed = actions.remove(id)
      if (!removed) return
      setEditor((previous) => ({ ...previous, open: false }))
      const title = removed.task.title
      const toastId = toasts.add({
        title: `Removed “${title}”`,
        timeout: 8000,
        actionProps: {
          children: "Undo",
          onClick: () => {
            actions.restore(removed)
            toasts.close(toastId)
            announce(`Restored ${title}.`)
          },
        },
      })
    },
  }

  const controls: TimerControls = {
    pause: () => {
      const task = findTask(state, timedId)
      actions.pauseTimer()
      if (task) announce(`Paused. ${speakTimer(remainingMs(task, state.timer, Date.now()))} left on ${task.title}.`)
    },
    resume: () => {
      const task = findTask(state, timedId)
      actions.resumeTimer()
      if (task) announce(`Resumed ${task.title}.`)
    },
    stop: () => {
      const task = findTask(state, timedId)
      const minutes = Math.round(sessionMs(state.timer, Date.now()) / 60_000)
      actions.stopTimer()
      if (task) announce(`Stopped. ${plainDuration(minutes)} of focus on ${task.title} saved to the timeline.`)
    },
  }

  const save = (draft: TaskDraft, id: string | null) => {
    if (id) {
      actions.update(id, draft)
      announce(`Saved ${draft.title.trim()}.`)
    } else {
      actions.add(draft)
      toasts.add({
        title:
          draft.start == null
            ? `Added “${draft.title.trim()}” to the unscheduled list`
            : `Added “${draft.title.trim()}” at ${formatClock(draft.start)}`,
        timeout: 4000,
      })
    }
    setEditor((previous) => ({ ...previous, open: false }))
  }

  const openAdd = () => setEditor((previous) => ({ open: true, task: null, key: previous.key + 1 }))

  const changeView = (next: View) => {
    if (next === "focus") openFocus(view === "today" ? findOrigin(timedId) : null)
    else setView(next)
  }

  return (
    <div className={`${styles.root} ${fontClass}`} data-view={view}>
      <Tabs.Root
        className={styles.shell}
        value={view}
        onValueChange={(value) => changeView(value as View)}
        orientation={wide ? "vertical" : "horizontal"}
      >
        <aside className={styles.rail}>
          <p className={styles.brand}>
            <svg className={styles.brandMark} viewBox="0 0 28 28" aria-hidden>
              <rect x="1" y="1" width="26" height="26" rx="9" className={styles.brandGlass} />
              <path
                d="M1 15.5c3 0 4-2 6.5-2s3.5 2 6.5 2 4-2 6.5-2 3.5 2 6.5 2V18a9 9 0 0 1-9 9H10a9 9 0 0 1-9-9z"
                className={styles.brandWater}
              />
            </svg>
            Tide
          </p>
          <Tabs.List className={styles.tabs} aria-label="Views">
            <Tabs.Tab className={styles.tab} value="today">
              <IconCalendarEvent size={24} stroke={1.75} aria-hidden />
              <span>Today</span>
            </Tabs.Tab>
            <Tabs.Tab className={styles.tab} value="focus">
              <span className={styles.tabIcon}>
                <IconRipple size={24} stroke={1.75} aria-hidden />
                {state.timer.status === "running" ? <span className={styles.live} aria-hidden /> : null}
              </span>
              <span>Focus</span>
              {state.timer.status !== "idle" ? (
                <span style={visuallyHidden}>{state.timer.status === "running" ? ", running" : ", paused"}</span>
              ) : null}
            </Tabs.Tab>
            <Tabs.Tab className={styles.tab} value="week">
              <IconChartAreaLine size={24} stroke={1.75} aria-hidden />
              <span>Week</span>
            </Tabs.Tab>
            <Tabs.Indicator className={styles.indicator} />
          </Tabs.List>
          <button type="button" className={styles.railAdd} onClick={openAdd}>
            <IconPlus size={20} stroke={2.25} aria-hidden />
            Add task
          </button>
        </aside>

        <main className={styles.main}>
          <Tabs.Panel className={styles.panel} value="today" keepMounted>
            <Today
              state={state}
              actions={actions}
              handlers={handlers}
              announce={announce}
              wide={wide}
              reduced={reduced}
              onAdd={openAdd}
              controls={controls}
            />
          </Tabs.Panel>
          <Tabs.Panel className={`${styles.panel} ${styles.focusPanel}`} value="focus">
            <FocusView
              state={state}
              originRef={originRef}
              onBack={() => setView("today")}
              onStart={(id, origin) => handlers.onFocus(id, origin)}
              onDone={(id) => handlers.onToggleDone(id)}
              controls={controls}
            />
          </Tabs.Panel>
          <Tabs.Panel className={`${styles.panel} ${styles.weekPanel}`} value="week">
            <WeekView />
          </Tabs.Panel>
        </main>
      </Tabs.Root>

      <TaskEditor
        editor={editor}
        side={wide}
        onOpenChange={(open) => setEditor((previous) => ({ ...previous, open }))}
        onSave={save}
        onRemove={handlers.onRemove}
        announce={announce}
      />

      <Toast.Portal>
        <Toast.Viewport className={styles.toasts}>
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>

      <output aria-live="polite" style={visuallyHidden}>
        {message}
      </output>
    </div>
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
          <IconX size={18} aria-hidden />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}
