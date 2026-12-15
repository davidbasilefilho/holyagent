"use client"

/**
 * Tide vision 2, "Moonpool": the day as a circular tide clock at night. This is the client
 * root: it owns the shared state and the dialogs, and switches between Today and the week.
 */

import { Tabs } from "@base-ui/react/tabs"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconMoonStars, IconPlus } from "@tabler/icons-react"
import { useState } from "react"

import type { Task } from "../../_tide/data"
import { useAnnouncer } from "../../_tide/drag"
import { useNow } from "../../_tide/hooks"
import { taskRemainingSec, useTide } from "../../_tide/store"
import { formatClock, formatTimer } from "../../_tide/time"
import styles from "./moonpool.module.css"
import {
  RemoveDialog,
  TaskDialog,
  type TaskDialogMode,
  type TaskValues,
} from "./task-dialogs"
import { Today } from "./today"
import { Week } from "./week"

type View = "today" | "week"

export function Moonpool() {
  const tide = useTide()
  const now = useNow()
  const { message, announce } = useAnnouncer()
  const [view, setView] = useState<View>("today")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<{ open: boolean; mode: TaskDialogMode }>({
    open: false,
    mode: { kind: "add" },
  })
  const [removal, setRemoval] = useState<{ open: boolean; task: Task | null }>({
    open: false,
    task: null,
  })
  const byId = (id: string) => tide.tasks.find((task) => task.id === id)

  const openAdd = () => setDialog({ open: true, mode: { kind: "add" } })
  const openEdit = (id: string) => {
    const task = byId(id)
    if (task !== undefined) setDialog({ open: true, mode: { kind: "edit", task } })
  }
  const openRemove = (task: Task) => {
    setDialog((current) => ({ ...current, open: false }))
    setRemoval({ open: true, task })
  }

  const submit = (values: TaskValues) => {
    const { mode } = dialog
    if (mode.kind === "add") {
      const id = tide.addTask(values)
      setSelectedId(id)
      announce(
        values.start === null
          ? `Added ${values.title} to the shore.`
          : `Added ${values.title} to the dial at ${formatClock(values.start)}.`,
      )
    } else {
      tide.updateTask(mode.task.id, values)
      announce(`Saved ${values.title}.`)
    }
    setDialog((current) => ({ ...current, open: false }))
  }

  const confirmRemove = (task: Task) => {
    tide.removeTask(task.id)
    if (selectedId === task.id) setSelectedId(null)
    announce(`Removed ${task.title}.`)
  }

  const addButton = () => document.querySelector<HTMLElement>("[data-add-task]")
  const focusAfterEdit = () => {
    const { mode } = dialog
    if (mode.kind === "edit") {
      // The row in the agenda or on the shore: Base UI only returns focus to HTML elements.
      const row = document.querySelector<HTMLElement>(`[data-row="${mode.task.id}"]`)
      if (row !== null) return row
    }
    return addButton()
  }

  const running = tide.activeTask !== null && tide.timer.status === "running" ? tide.activeTask : null

  return (
    <Tooltip.Provider delay={350} closeDelay={80}>
      <Tabs.Root
        className={`${styles.theme} ${styles.root}`}
        value={view}
        onValueChange={(value) => setView(value as View)}
      >
        <a className={styles.skip} href="#mp-main">
          Skip to the dial
        </a>
        <header className={styles.header}>
          <div className={styles.brand}>
            <IconMoonStars className={styles.brandMoon} size={26} stroke={1.4} aria-hidden="true" />
            <h1 className={styles.wordmark}>Moonpool</h1>
          </div>
          <Tabs.List className={styles.tabs} aria-label="View">
            <Tabs.Tab className={styles.tab} value="today">
              Today
            </Tabs.Tab>
            <Tabs.Tab className={styles.tab} value="week">
              Week
            </Tabs.Tab>
            <Tabs.Indicator className={styles.tabIndicator} />
          </Tabs.List>
          <div className={styles.headerEnd}>
            {running !== null && view === "week" ? (
              <button type="button" className={styles.runningChip} onClick={() => setView("today")}>
                <span className={styles.runningDot} aria-hidden="true" />
                <span className={styles.runningTitle}>{running.title}</span>
                <span className={styles.runningTime}>
                  {formatTimer(taskRemainingSec(running, tide.timer, now))}
                </span>
                <span className={styles.srOnly}>, focus running. Go to Today.</span>
              </button>
            ) : null}
            <button type="button" className={styles.addButton} data-add-task="" onClick={openAdd}>
              <IconPlus size={18} stroke={1.8} aria-hidden="true" />
              Add task
            </button>
          </div>
        </header>
        <main id="mp-main" className={styles.main} tabIndex={-1}>
          <Tabs.Panel className={styles.panel} value="today" tabIndex={-1}>
            <Today
              tide={tide}
              now={now}
              announce={announce}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onEdit={openEdit}
              onRemove={(id) => {
                const task = byId(id)
                if (task !== undefined) openRemove(task)
              }}
            />
          </Tabs.Panel>
          <Tabs.Panel className={styles.panel} value="week" tabIndex={-1}>
            <Week />
          </Tabs.Panel>
        </main>
        <output className={styles.srOnly} aria-live="polite" aria-atomic="true">
          {message}
        </output>
        <TaskDialog
          open={dialog.open}
          mode={dialog.mode}
          onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
          onSubmit={submit}
          onRemove={openRemove}
          restoreFocus={focusAfterEdit}
        />
        <RemoveDialog
          open={removal.open}
          task={removal.task}
          onOpenChange={(open) => setRemoval((current) => ({ ...current, open }))}
          onConfirm={confirmRemove}
          restoreFocus={addButton}
        />
      </Tabs.Root>
    </Tooltip.Provider>
  )
}
