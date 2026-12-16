"use client"

import "@fontsource-variable/bricolage-grotesque"
import { Tabs } from "@base-ui/react/tabs"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconCalendarEvent, IconChartBar, IconGlassFull } from "@tabler/icons-react"
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react"

import { formatDuration, formatTimer, type Task } from "../../tide/data"
import { useAnnouncer, useFocusProgress, useTide } from "../../tide/use-tide"
import { PebbleContext, usePebble, type Flash, type PebbleApi } from "./context"
import { Focus } from "./focus"
import { PEBBLE_HINT_ID } from "./meta"
import { RemoveDialog, TaskDialog, type EditorState, type Origin } from "./task-dialog"
import { Today } from "./today"
import { Week } from "./week"

import styles from "./pebble-app.module.css"
import ui from "./ui.module.css"

interface RemoveTarget {
  readonly task: Task
  readonly origin: Origin | null
}

function originOf(element: HTMLElement | null): Origin | null {
  if (element === null) return null
  const rect = element.getBoundingClientRect()
  return {
    dx: rect.left + rect.width / 2 - window.innerWidth / 2,
    dy: rect.top + rect.height / 2 - window.innerHeight / 2,
  }
}

const TABBAR_ID = "pebble-tabbar"

function tabbar(): HTMLElement | null {
  return document.getElementById(TABBAR_ID)
}

function subscribeWide(onChange: () => void): () => void {
  const bar = tabbar()
  if (bar === null) return () => undefined
  // The tab bar is hidden exactly when the panes sit side by side, so its box appearing or
  // disappearing is the signal, whatever made the layout switch.
  const observer = new ResizeObserver(onChange)
  observer.observe(bar)
  return () => observer.disconnect()
}

/** Whether the panes sit side by side. Only roles depend on it; the layout itself is CSS. */
function useWide(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => {
      const bar = tabbar()
      return bar !== null && getComputedStyle(bar).display === "none"
    },
    () => false,
  )
}

/** The label of the Focus tab: a live countdown while a session is on. */
function FocusTabLabel() {
  const { tide } = usePebble()
  const { timer, activeTask } = tide
  const progress = useFocusProgress(activeTask, timer)
  const on = timer.status !== "idle" && activeTask !== null
  return (
    <>
      <IconGlassFull size={26} stroke={2.2} aria-hidden="true" />
      <span className={styles.tabText}>
        <span className={on ? ui.sr : undefined}>Focus</span>
        {on ? (
          <>
            <span className={ui.sr}>
              , {timer.status === "running" ? "timer running" : "paused"}
            </span>
            <span className={styles.tabClock} aria-hidden="true">
              {formatTimer(progress.remainingMs)}
            </span>
          </>
        ) : null}
      </span>
    </>
  )
}

/** Vision 5 of Tide: Pebble, a tactile planner with a stream, a jar and a stack of days. */
export function PebbleApp() {
  const tide = useTide()
  const wide = useWide()
  const { message, announce } = useAnnouncer()
  const rootRef = useRef<HTMLElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const [tab, setTab] = useState("today")
  const [flash, setFlash] = useState<Flash | null>(null)
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [removal, setRemoval] = useState<RemoveTarget | null>(null)
  const [removalOpen, setRemovalOpen] = useState(false)
  const spoken = useRef<string | null>(null)
  const nextRemoval = useRef<RemoveTarget | null>(null)
  const removed = useRef(false)
  const milestones = useRef(new Set<string>())

  const running = tide.timer.status === "running"

  // Halfway and time-up announcements while a session runs.
  const checkMilestones = useEffectEvent(() => {
    const task = tide.activeTask
    const since = tide.timer.runningSince
    if (task === null || since === null) return
    const spent = task.focusedMs + (Date.now() - since)
    const planned = task.minutes * 60_000
    const marks: [string, number, string][] = [
      ["half", planned / 2, `Halfway through ${task.title}.`],
      ["done", planned, `Planned time is up for ${task.title}. Keep going or stop the timer.`],
    ]
    for (const [key, at, text] of marks) {
      const id = `${task.id}:${key}`
      if (spent < at || milestones.current.has(id)) continue
      milestones.current.add(id)
      // Reaching a mark while the page was away is not news.
      if (spent - at < 3000) announce(text)
    }
  })
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => checkMilestones(), 1000)
    return () => window.clearInterval(id)
  }, [running])

  const api: PebbleApi = {
    tide,
    announce,
    portal: rootRef,
    flash,
    setFlash,
    openEditor: (task, element) => {
      setEditor({ task, origin: originOf(element) })
      setEditorOpen(true)
    },
    askRemove: (task, element) => {
      removed.current = false
      setRemoval({ task, origin: originOf(element) })
      setRemovalOpen(true)
    },
    toggleDone: (task) => {
      tide.toggleDone(task.id)
      announce(task.done ? `${task.title} marked as not done.` : `${task.title} done.`)
    },
    startFocus: (task) => {
      const other = tide.timer.status !== "idle" && tide.timer.taskId !== task.id
      const from = other ? tide.activeTask?.title : null
      tide.startTimer(task.id)
      announce(
        from
          ? `Focus moved from ${from} to ${task.title}.`
          : `Focus started on ${task.title}, ${formatDuration(task.minutes)} planned.`,
      )
    },
    pauseFocus: () => {
      tide.pauseTimer()
      announce(`Focus paused on ${tide.activeTask?.title ?? "the pebble"}.`)
    },
    resumeFocus: () => {
      tide.resumeTimer()
      announce(`Focus resumed on ${tide.activeTask?.title ?? "the pebble"}.`)
    },
    stopFocus: () => {
      const task = tide.activeTask
      const since = tide.timer.runningSince
      tide.stopTimer()
      if (task !== null) {
        const spent = task.focusedMs + (since === null ? 0 : Date.now() - since)
        announce(
          `Focus stopped. ${task.title} has ${formatDuration(Math.round(spent / 60_000))} focused so far.`,
        )
      }
    },
    unschedule: (task) => {
      tide.unschedule(task.id)
      setFlash({ id: task.id, kind: "settle" })
      announce(`${task.title} is back in the pile.`)
    },
  }

  function closeEditor(message: string) {
    spoken.current = message
    setEditorOpen(false)
  }

  // Dialogs hide the page from screen readers while they close, so what happened is announced
  // once they are gone.
  function dialogGone() {
    if (spoken.current !== null) {
      announce(spoken.current)
      spoken.current = null
    }
  }

  function paneProps(name: string) {
    return {
      id: `pane-${name}`,
      "data-active": tab === name || undefined,
      role: wide ? undefined : "tabpanel",
      "aria-labelledby": wide ? undefined : `tab-${name}`,
    }
  }

  return (
    <PebbleContext value={api}>
      <Tooltip.Provider delay={350} closeDelay={80}>
        <main ref={rootRef} className={styles.root}>
          <Tabs.Root
            value={tab}
            onValueChange={(value) => setTab(String(value))}
            className={styles.shell}
          >
            {/* The panes are plain elements, not Tabs.Panel: Base UI makes inactive panels inert,
                and from 720 px all three are on screen and must stay usable. The tab bar only
                shows on a phone, where the same panes become tab panels. */}
            <div {...paneProps("today")} className={`${styles.pane} ${styles.today}`}>
              <Today addButtonRef={addRef} />
            </div>
            <div className={styles.rail}>
              <div {...paneProps("focus")} className={`${styles.pane} ${styles.focus}`}>
                <Focus />
              </div>
              <div {...paneProps("week")} className={`${styles.pane} ${styles.week}`}>
                <Week />
              </div>
            </div>
            <Tabs.List id={TABBAR_ID} className={styles.tabbar} aria-label="Sections">
              <Tabs.Indicator className={styles.indicator} />
              <Tabs.Tab
                value="today"
                id="tab-today"
                aria-controls="pane-today"
                className={styles.tab}
              >
                <IconCalendarEvent size={26} stroke={2.2} aria-hidden="true" />
                <span className={styles.tabText}>Today</span>
              </Tabs.Tab>
              <Tabs.Tab
                value="focus"
                id="tab-focus"
                aria-controls="pane-focus"
                className={styles.tab}
              >
                <FocusTabLabel />
              </Tabs.Tab>
              <Tabs.Tab value="week" id="tab-week" aria-controls="pane-week" className={styles.tab}>
                <IconChartBar size={26} stroke={2.2} aria-hidden="true" />
                <span className={styles.tabText}>Week</span>
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.Root>

          <TaskDialog
            editor={editor}
            open={editorOpen}
            onOpenChange={(open) => {
              if (!open) spoken.current = null
              setEditorOpen(open)
            }}
            onOpenChangeComplete={(open) => {
              if (open) return
              dialogGone()
              setEditor(null)
              const next = nextRemoval.current
              if (next !== null) {
                nextRemoval.current = null
                removed.current = false
                setRemoval(next)
                setRemovalOpen(true)
              }
            }}
            onSaved={closeEditor}
            onRemove={(task) => {
              nextRemoval.current = { task, origin: editor?.origin ?? null }
              setEditorOpen(false)
            }}
          />
          <RemoveDialog
            target={removal}
            open={removalOpen}
            onOpenChange={setRemovalOpen}
            onOpenChangeComplete={(open) => {
              if (open) return
              dialogGone()
              setRemoval(null)
            }}
            onConfirm={(task) => {
              removed.current = true
              tide.remove(task.id)
              spoken.current = `Removed ${task.title}.`
            }}
            finalFocus={() => (removed.current ? addRef.current : true)}
          />

          <p id={PEBBLE_HINT_ID} className={ui.sr}>
            Press Space to pick this pebble up, then use the arrow keys to move it and Enter to
            place it. Press Enter to edit it.
          </p>
          <output className={ui.sr} aria-live="polite" aria-atomic="true">
            {message}
          </output>
        </main>
      </Tooltip.Provider>
    </PebbleContext>
  )
}
