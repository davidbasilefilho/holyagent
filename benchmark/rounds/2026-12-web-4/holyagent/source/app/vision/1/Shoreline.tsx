"use client"

import "@fontsource-variable/figtree"
import { Tabs } from "@base-ui/react/tabs"
import { useState } from "react"

import { useNow, useReducedMotion } from "../../tide/clock"
import type { Task } from "../../tide/data"
import { remainingMs, sessionMs, useTide } from "../../tide/store"
import { formatClock, speakDuration } from "../../tide/time"
import { Coast, type CoastActions } from "./Coast"
import { Review } from "./Review"
import { RemoveDialog, type TaskDraft, TaskDialog } from "./TaskDialog"
import { TidePanel, TideReadout } from "./TidePanel"

import css from "./shoreline.module.css"

type View = "today" | "week"

const DATE = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" })

const minutesLeft = (ms: number) => speakDuration(Math.ceil(ms / 60_000))

/** Vision 1, Shoreline: the day as a stretch of coast, with focus as the rising tide. */
export function Shoreline() {
  const tide = useTide()
  const now = useNow(1000)
  const reduced = useReducedMotion()
  const [view, setView] = useState<View>("today")
  const [editor, setEditor] = useState<{ readonly open: boolean; readonly task: Task | null }>({
    open: false,
    task: null,
  })
  const [removal, setRemoval] = useState<{ readonly open: boolean; readonly task: Task | null }>({
    open: false,
    task: null,
  })
  const [message, setMessage] = useState("")
  // Whether the large remaining-time figure is on screen; the small readout takes over when not.
  const [figureSeen, setFigureSeen] = useState(true)

  // Repeating a message must still be heard, so a repeat gets an invisible change.
  const announce = (text: string) =>
    setMessage((previous) => (previous === text ? `${text}\u00a0` : text))

  const find = (id: string) => tide.tasks.find((task) => task.id === id)

  const schedule = (task: Task, start: number | null) => {
    tide.schedule(task.id, start)
    announce(
      start === null
        ? `${task.title} lifted above the waterline.`
        : `${task.title} set at ${formatClock(start)}, until ${formatClock(start + task.minutes)}.`,
    )
  }

  const start = (task: Task) => {
    tide.startFocus(task.id)
    const left = remainingMs(task, null, Date.now())
    announce(`The tide is rising on ${task.title}. ${minutesLeft(left)} left.`)
  }

  const pause = () => {
    const task = tide.focusTask
    tide.pauseFocus()
    if (task !== null) {
      announce(
        `Paused on ${task.title}, ${minutesLeft(remainingMs(task, tide.focus, Date.now()))} left.`,
      )
    }
  }

  const resume = () => {
    const task = tide.focusTask
    tide.resumeFocus()
    if (task !== null) announce(`The tide is rising again on ${task.title}.`)
  }

  const stop = () => {
    const task = tide.focusTask
    const session = tide.focus === null ? 0 : sessionMs(tide.focus, Date.now())
    tide.stopFocus()
    if (task !== null) {
      announce(`Stopped. ${speakDuration(Math.floor(session / 60_000))} added to ${task.title}.`)
    }
  }

  const toggleDone = (task: Task) => {
    tide.toggleDone(task.id)
    announce(task.done ? `${task.title} is open again.` : `${task.title} is done.`)
  }

  const actions: CoastActions = {
    start,
    pause,
    resume,
    stop,
    edit: (task) => setEditor({ open: true, task }),
    toggleDone,
    remove: (task) => setRemoval({ open: true, task }),
  }

  const save = (draft: TaskDraft) => {
    const editing = editor.task === null ? undefined : find(editor.task.id)
    if (editing === undefined) {
      tide.add(draft)
      announce(
        `${draft.title} added ${draft.start === null ? "above the waterline" : `at ${formatClock(draft.start)}`}.`,
      )
    } else {
      tide.edit(editing.id, draft)
      announce(`Saved ${draft.title}.`)
    }
    setEditor((previous) => ({ ...previous, open: false }))
  }

  const confirmRemove = (task: Task) => {
    tide.remove(task.id)
    announce(`${task.title} washed away.`)
    setRemoval((previous) => ({ ...previous, open: false }))
  }

  return (
    <div className={css.root}>
      <Tabs.Root
        className={css.frame}
        value={view}
        onValueChange={(value) => setView(value === "week" ? "week" : "today")}
      >
        <header className={css.header}>
          <div className={css.brand}>
            <h1 className={css.title}>Tide</h1>
            <p className={css.date}>{now === null ? "\u00a0" : DATE.format(now)}</p>
          </div>
          <nav aria-label="Views">
            <Tabs.List className={css.tabs}>
              <Tabs.Tab className={css.tab} value="today">
                Today
              </Tabs.Tab>
              <Tabs.Tab className={css.tab} value="week">
                Last week
              </Tabs.Tab>
            </Tabs.List>
          </nav>
        </header>

        <main className={css.main}>
          <Tabs.Panel className={css.panel} value="today">
            <Coast
              tasks={tide.tasks}
              scheduled={tide.scheduled}
              unscheduled={tide.unscheduled}
              focus={tide.focus}
              now={now}
              reduced={reduced}
              actions={actions}
              onSchedule={schedule}
              onOpen={(task) => setEditor({ open: true, task })}
              onAdd={() => setEditor({ open: true, task: null })}
              announce={announce}
            />
            <TidePanel
              tasks={tide.tasks}
              scheduled={tide.scheduled}
              focus={tide.focus}
              focusTask={tide.focusTask}
              now={now}
              reduced={reduced}
              onStart={start}
              onPause={pause}
              onResume={resume}
              onStop={stop}
              onDone={toggleDone}
              onFigureSeen={setFigureSeen}
              announce={announce}
            />
          </Tabs.Panel>
          <Tabs.Panel className={css.panel} value="week">
            <Review />
          </Tabs.Panel>
        </main>
      </Tabs.Root>

      {view === "week" || !figureSeen ? (
        <TideReadout focus={tide.focus} focusTask={tide.focusTask} now={now} />
      ) : null}

      <TaskDialog
        open={editor.open}
        task={editor.task}
        onClose={() => setEditor((previous) => ({ ...previous, open: false }))}
        onSave={save}
      />
      <RemoveDialog
        open={removal.open}
        task={removal.task}
        onCancel={() => setRemoval((previous) => ({ ...previous, open: false }))}
        onConfirm={confirmRemove}
      />

      <output className={css.srOnly} aria-live="polite">
        {message}
      </output>
    </div>
  )
}
