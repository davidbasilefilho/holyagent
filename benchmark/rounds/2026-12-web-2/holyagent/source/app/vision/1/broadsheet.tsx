"use client"

/**
 * Vision 1, the Broadsheet: Tide set as a daily newspaper. The masthead carries the focus
 * timer, "Today" is a ruled ledger with a margin of unscheduled tasks, and "The Week" is the
 * weekly review set as a spread.
 */

import { Tabs } from "@base-ui/react/tabs"
import { Tooltip } from "@base-ui/react/tooltip"
import { useEffect, useRef, useState } from "react"

import { useAnnouncer } from "../../_tide/drag"
import { useNow } from "../../_tide/hooks"
import { useTide } from "../../_tide/store"
import styles from "./broadsheet.module.css"
import { Masthead } from "./masthead"
import { Review } from "./review"
import { RemoveDialog, TaskDialog, type Editor, type TaskValues } from "./task-dialog"
import { TimerStrip } from "./timer-strip"
import { TodayView } from "./today"
import { PortalContext } from "./ui"

type Section = "today" | "week"

export function Broadsheet() {
  const tide = useTide()
  const now = useNow()
  const { message, announce } = useAnnouncer()
  const rootRef = useRef<HTMLDivElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const focusGripRef = useRef<string | null>(null)
  const restoreRef = useRef<string | null>(null)
  const pendingRemoveRef = useRef<string | null>(null)
  const editorCount = useRef(0)

  const [section, setSection] = useState<Section>("today")
  const [editor, setEditor] = useState<Editor | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [removeId, setRemoveId] = useState<string | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [settled, setSettled] = useState(false)

  // The load reveal staggers the first entries; once it is over, later entries appear at once.
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 1400)
    return () => clearTimeout(timer)
  }, [])

  const openEditor = (taskId: string | null) => {
    editorCount.current += 1
    restoreRef.current = taskId
    setEditor({ key: editorCount.current, taskId })
    setEditorOpen(true)
  }

  const submit = (values: TaskValues) => {
    const title = values.title.trim()
    const patch = {
      title,
      notes: values.notes.trim(),
      tag: values.tag,
      durationMin: values.durationMin,
      start: values.start,
    }
    if (editor?.taskId == null) {
      restoreRef.current = tide.addTask(patch)
      announce(
        values.start === null ? `Added ${title} to the margin.` : `Added ${title} to the ledger.`,
      )
    } else {
      tide.updateTask(editor.taskId, patch)
      announce(`Saved ${title}.`)
    }
    setEditorOpen(false)
  }

  const askRemove = (taskId: string) => {
    setRemoveId(taskId)
    setRemoveOpen(true)
  }

  const finalFocus = () => {
    const id = restoreRef.current
    restoreRef.current = null
    const grip =
      id === null ? null : rootRef.current?.querySelector<HTMLElement>(`[data-grip-for="${id}"]`)
    return grip ?? addRef.current
  }

  const editing = editor?.taskId == null ? undefined : tide.tasks.find((task) => task.id === editor.taskId)
  const removing = removeId === null ? undefined : tide.tasks.find((task) => task.id === removeId)

  return (
    <div ref={rootRef} className={styles.root} data-settled={settled ? "" : undefined}>
      <PortalContext.Provider value={rootRef}>
        <Tooltip.Provider delay={450} closeDelay={0}>
          <a className={styles.skip} href="#plan">
            Skip to the plan
          </a>
          <Tabs.Root
            className={styles.page}
            value={section}
            onValueChange={(value) => {
              if (value === "today" || value === "week") setSection(value)
            }}
          >
            <Masthead now={now} />
            <TimerStrip tide={tide} now={now} announce={announce} />
            <main id="plan" className={styles.main} tabIndex={-1}>
              <div className={styles.panels}>
                <Tabs.Panel value="today" className={styles.panel}>
                  <TodayView
                    tide={tide}
                    now={now}
                    announce={announce}
                    onAdd={() => openEditor(null)}
                    addRef={addRef}
                    onEdit={openEditor}
                    onRemove={askRemove}
                    focusGripRef={focusGripRef}
                  />
                </Tabs.Panel>
                <Tabs.Panel value="week" className={styles.panel}>
                  <Review now={now} />
                </Tabs.Panel>
              </div>
            </main>
          </Tabs.Root>

          <TaskDialog
            open={editorOpen}
            editor={editor}
            task={editing}
            onClose={() => setEditorOpen(false)}
            onSubmit={submit}
            onRemove={(taskId) => {
              pendingRemoveRef.current = taskId
              setEditorOpen(false)
            }}
            onClosed={() => {
              const pending = pendingRemoveRef.current
              pendingRemoveRef.current = null
              if (pending !== null) askRemove(pending)
            }}
            finalFocus={finalFocus}
          />
          <RemoveDialog
            task={removing}
            open={removeOpen}
            onClose={() => setRemoveOpen(false)}
            onConfirm={(taskId) => {
              const task = tide.tasks.find((candidate) => candidate.id === taskId)
              tide.removeTask(taskId)
              if (task !== undefined) announce(`Removed ${task.title}.`)
              setRemoveOpen(false)
            }}
            finalFocus={() => addRef.current}
          />

          <output className={styles.srOnly} aria-live="polite" aria-atomic="true">
            {message}
          </output>
        </Tooltip.Provider>
      </PortalContext.Provider>
    </div>
  )
}
