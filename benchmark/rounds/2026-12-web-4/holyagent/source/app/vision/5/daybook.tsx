"use client"

import "@fontsource-variable/newsreader"
import "@fontsource-variable/newsreader/wght-italic.css"
import { Tabs } from "@base-ui/react/tabs"
import { Tooltip } from "@base-ui/react/tooltip"
import { useRef, useState } from "react"

import { minutesOfDay } from "../../tide/clock"
import { DAY_END, DAY_START, type Task } from "../../tide/data"
import { remainingMs, spentMs, useTide } from "../../tide/store"
import { findFreeSlot, formatClock } from "../../tide/time"
import { lastStart } from "./drag"
import { FocusStatus } from "./focus"
import { Letter } from "./letter"
import { RemoveDialog, TaskDialog, type TaskValues } from "./task-dialog"
import { TodayPage, type Actions } from "./today"
import { speakSpan } from "./words"

import s from "./daybook.module.css"

interface DialogState {
  readonly open: boolean
  readonly taskId: string | null
  readonly serial: number
}

/** Tide as a writer's daybook: today written down a page, and a letter that closes the week. */
export function Daybook() {
  const tide = useTide()
  const [tab, setTab] = useState<string>("today")
  const [said, setSaid] = useState({ text: "", serial: 0 })
  const [placed, setPlaced] = useState<string | null>(null)
  const [editor, setEditor] = useState<DialogState>({ open: false, taskId: null, serial: 0 })
  const [remover, setRemover] = useState({ open: false, taskId: "", title: "" })
  const returnTo = useRef<HTMLElement | null>(null)
  const addButton = useRef<HTMLButtonElement | null>(null)

  const announce = (text: string) => setSaid((last) => ({ text, serial: last.serial + 1 }))
  const quoted = (task: Task) => `“${task.title}”`

  const actions: Actions = {
    announce,
    placed,
    clearPlaced: () => setPlaced(null),
    markPlaced: (id) => setPlaced(id),
    add: (from) => {
      returnTo.current = from
      setEditor((last) => ({ open: true, taskId: null, serial: last.serial + 1 }))
    },
    edit: (task, from) => {
      returnTo.current = from
      setEditor((last) => ({ open: true, taskId: task.id, serial: last.serial + 1 }))
    },
    askRemove: (task, from) => {
      returnTo.current = from
      setRemover({ open: true, taskId: task.id, title: task.title })
    },
    toggleDone: (task) => {
      const wasFocused = tide.focus?.taskId === task.id
      tide.toggleDone(task.id)
      const stopped = wasFocused ? " Focus stopped." : ""
      announce(
        task.done ? `${quoted(task)} restored.` : `${quoted(task)} struck through.${stopped}`,
      )
    },
    start: (task) => {
      const left = remainingMs(task, tide.focus, Date.now())
      tide.startFocus(task.id)
      // Starting a finished task takes the strike off it (the store does), so say so.
      const reopened = task.done ? " It is no longer struck through." : ""
      announce(
        left > 0
          ? `Focus started on ${quoted(task)}, ${speakSpan(left)} to go.${reopened}`
          : `Focus started on ${quoted(task)}; its estimate is already used.${reopened}`,
      )
    },
    pause: () => {
      const task = tide.focusTask
      tide.pauseFocus()
      if (task !== null) {
        const left = remainingMs(task, tide.focus, Date.now())
        announce(
          left > 0
            ? `Focus paused, ${speakSpan(left)} left.`
            : "Focus paused; the estimate is used up.",
        )
      }
    },
    resume: () => {
      tide.resumeFocus()
      announce("Focus resumed.")
    },
    stop: () => {
      const task = tide.focusTask
      const session = task === null ? 0 : spentMs(task, tide.focus, Date.now()) - task.focusedMs
      tide.stopFocus()
      if (task !== null) {
        announce(`Focus stopped; ${speakSpan(session)} spent on ${quoted(task)}.`)
      }
    },
    scheduleNext: (task) => {
      const from = Math.min(Math.max(DAY_START, minutesOfDay(Date.now())), DAY_END)
      let start = findFreeSlot(tide.tasks, task.minutes, from, DAY_END, task.id)
      if (start + task.minutes > DAY_END) {
        start = findFreeSlot(tide.tasks, task.minutes, DAY_START, DAY_END, task.id)
      }
      start = Math.min(start, lastStart(task.minutes))
      tide.schedule(task.id, start)
      setPlaced(task.id)
      announce(`${quoted(task)} written in at ${formatClock(start)}.`)
    },
    unschedule: (task) => {
      tide.schedule(task.id, null)
      setPlaced(task.id)
      announce(`${quoted(task)} moved to the unscheduled list.`)
    },
    schedule: (task, start) => {
      tide.schedule(task.id, start)
      setPlaced(task.id)
    },
  }

  const editing = tide.tasks.find((task) => task.id === editor.taskId) ?? null
  const removing = tide.tasks.find((task) => task.id === remover.taskId) ?? null

  const save = (values: TaskValues) => {
    if (editing === null) {
      const id = tide.add(values)
      setPlaced(id)
      const where =
        values.start === null ? "to the unscheduled list" : `at ${formatClock(values.start)}`
      announce(`Added “${values.title.trim() || "Untitled task"}” ${where}.`)
    } else {
      tide.edit(editing.id, values)
      announce(`Saved changes to “${values.title.trim() || editing.title}”.`)
    }
    setEditor((last) => ({ ...last, open: false }))
  }

  const remove = () => {
    if (removing !== null) {
      tide.remove(removing.id)
      announce(`Removed ${quoted(removing)}.`)
    }
    setRemover((last) => ({ ...last, open: false }))
  }

  const focusBack = () => {
    const target = returnTo.current
    return target !== null && target.isConnected ? target : addButton.current
  }

  return (
    <Tooltip.Provider delay={500}>
      <div className={`${s.theme} ${s.root}`}>
        <header className={s.head}>
          <div className={`${s.page} ${s.headInner}`}>
            <h1 className={s.title}>
              Tide <span className={s.titleSub}>daybook</span>
            </h1>
            <FocusStatus tide={tide} actions={actions} />
          </div>
        </header>
        <Tabs.Root
          value={tab}
          onValueChange={(value) => setTab(String(value))}
          className={s.tabsRoot}
        >
          <nav className={`${s.page} ${s.row}`} aria-label="Views">
            <Tabs.List className={s.tabList}>
              <Tabs.Tab value="today" className={s.tab}>
                Today’s page
              </Tabs.Tab>
              <Tabs.Tab value="week" className={s.tab}>
                The week’s letter
              </Tabs.Tab>
            </Tabs.List>
          </nav>
          <main className={s.page}>
            <Tabs.Panel value="today" className={s.panel}>
              <TodayPage tide={tide} actions={actions} addButton={addButton} />
            </Tabs.Panel>
            <Tabs.Panel value="week" className={s.panel}>
              <Letter />
            </Tabs.Panel>
          </main>
        </Tabs.Root>
        <p className={s.visuallyHidden} aria-live="polite">
          <span key={said.serial}>{said.text}</span>
        </p>
        <TaskDialog
          open={editor.open}
          serial={editor.serial}
          task={editing}
          onClose={() => setEditor((last) => ({ ...last, open: false }))}
          onSave={save}
          finalFocus={focusBack}
        />
        <RemoveDialog
          open={remover.open}
          title={remover.title}
          onClose={() => setRemover((last) => ({ ...last, open: false }))}
          onConfirm={remove}
          finalFocus={focusBack}
        />
      </div>
    </Tooltip.Provider>
  )
}
