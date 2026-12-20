"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconPlus } from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import { minutesOfDay, useNow, useReducedMotion } from "../../tide/clock"
import { DAY_START, type Task } from "../../tide/data"
import { remainingMs, sessionMs, useTide } from "../../tide/store"
import { findFreeSlot, formatClock, overlaps, speakDuration } from "../../tide/time"
import { DialFace } from "./dial-face"
import { formatRange as range, speakSession } from "./format"
import { clampStart, latestStart } from "./geometry"
import { RemoveDialog, TaskDialog, type TaskValues } from "./task-dialog"
import { DayList, WaitingList } from "./task-lists"
import { FaceCenter, FocusBar } from "./timer"
import type { DialActions, Lift, Preview } from "./types"
import { WeekReview } from "./week-review"

import styles from "./dial.module.css"

type View = "today" | "week"

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
]

function minutesLeft(ms: number): string {
  return speakDuration(Math.ceil(ms / 60_000))
}

/** Tide as one 24-hour dial: the client root of vision 3. */
export function DialApp() {
  const tide = useTide()
  const now = useNow(1000)
  const reduced = useReducedMotion()
  const [view, setView] = useState<View>("today")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [lifted, setLifted] = useState<Lift | null>(null)
  const [growing, setGrowing] = useState<readonly string[]>([])
  const [message, setMessage] = useState({ text: "", n: 0 })
  const [editor, setEditor] = useState<{ open: boolean; id: string | null; n: number }>({
    open: false,
    id: null,
    n: 0,
  })
  // The title stays after closing, so the dialog's exit transition keeps reading the same words.
  const [removal, setRemoval] = useState<{ open: boolean; id: string | null; title: string }>({
    open: false,
    id: null,
    title: "",
  })
  const [dialInView, setDialInView] = useState(true)
  const dialRef = useRef<SVGSVGElement>(null)
  const dialWrapRef = useRef<HTMLDivElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)

  const { tasks, scheduled, unscheduled, focus, focusTask } = tide
  const find = (id: string | null) => tasks.find((task) => task.id === id)

  const say = (text: string) => setMessage((m) => ({ text, n: m.n + 1 }))

  const handleOf = (id: string | null) =>
    id === null ? null : document.querySelector<HTMLElement>(`[data-grab="${CSS.escape(id)}"]`)

  /** Moves keyboard focus to a task's handle once it has rendered in its new list. */
  const focusHandle = (id: string) => {
    requestAnimationFrame(() => handleOf(id)?.focus())
  }

  /**
   * Where focus goes when a dialog closes: the task's handle, or the add button when the task is
   * gone. The menu item that opened the dialog has unmounted by then, so it cannot take focus back.
   */
  const returnFocusTo = (id: string | null) => () => handleOf(id) ?? addRef.current

  const clashes = (id: string, start: number, minutes: number) =>
    scheduled.filter(
      (task) =>
        task.id !== id && task.start !== null && overlaps(start, minutes, task.start, task.minutes),
    )

  const clashNote = (id: string, start: number, minutes: number) => {
    const hit = clashes(id, start, minutes)
    return hit.length === 0 ? "" : `, overlaps ${hit.map((task) => task.title).join(" and ")}`
  }

  const nextSlot = (task: Task) => {
    const from = now === null ? DAY_START : Math.ceil(minutesOfDay(now) / 15) * 15
    return clampStart(findFreeSlot(tasks, task.minutes, from, 1440, task.id), task.minutes)
  }

  /** The focus time of the running session, for sentences that end it. */
  const sessionText = () => (focus === null ? "" : speakSession(sessionMs(focus, Date.now())))

  const grow = (id: string) => {
    if (!reduced) setGrowing((list) => (list.includes(id) ? list : [...list, id]))
  }

  const actions: DialActions = {
    select: (id) => setSelectedId(id),
    place: (id, start) => {
      const task = find(id)
      setPreview(null)
      if (task === undefined) return
      tide.schedule(id, start)
      grow(id)
      say(
        `${task.title} placed at ${range(start, task.minutes)}${clashNote(id, start, task.minutes)}.`,
      )
    },
    placeNext: (id) => {
      const task = find(id)
      if (task === undefined) return
      actions.place(id, nextSlot(task))
      focusHandle(id)
    },
    unschedule: (id) => {
      const task = find(id)
      if (task === undefined) return
      tide.schedule(id, null)
      say(`${task.title} taken off the dial and back in waiting.`)
      focusHandle(id)
    },
    toggleDone: (id) => {
      const task = find(id)
      if (task === undefined) return
      // Marking the task in focus done ends its session.
      const ended = focus?.taskId === id ? ` Its focus ended, ${sessionText()} added.` : ""
      tide.toggleDone(id)
      say(`${task.title} marked ${task.done ? "not done" : "done"}.${ended}`)
    },
    startFocus: (id) => {
      const task = find(id)
      if (task === undefined) return
      if (focus?.taskId === id) {
        actions.resumeFocus()
        return
      }
      // A second start replaces the running session; say what happened to the first.
      const replaced =
        focusTask === null ? "" : `Focus on ${focusTask.title} ended, ${sessionText()} added. `
      // A waiting task is placed at the next free slot from now, so the hand has an arc to sweep.
      const slot = task.start === null ? nextSlot(task) : null
      if (slot !== null) {
        tide.schedule(id, slot)
        grow(id)
        focusHandle(id)
      }
      tide.startFocus(id)
      setSelectedId(null)
      const where = slot === null ? "" : `, placed at ${range(slot, task.minutes)}`
      say(
        `${replaced}Focus started on ${task.title}${where}, ` +
          `${minutesLeft(task.minutes * 60_000 - task.focusedMs)} left.`,
      )
    },
    pauseFocus: () => {
      if (focusTask === null) return
      tide.pauseFocus()
      say(`Focus paused, ${minutesLeft(remainingMs(focusTask, focus, Date.now()))} left.`)
    },
    resumeFocus: () => {
      if (focusTask === null) return
      tide.resumeFocus()
      setSelectedId(null)
      say(
        `Focus resumed on ${focusTask.title}, ${minutesLeft(remainingMs(focusTask, focus, Date.now()))} left.`,
      )
    },
    stopFocus: () => {
      if (focus === null || focusTask === null) return
      const spent = sessionText()
      tide.stopFocus()
      say(`Focus stopped, ${spent} added to ${focusTask.title}.`)
    },
    openEditor: (id) => setEditor((e) => ({ open: true, id, n: e.n + 1 })),
    askRemove: (id) => setRemoval({ open: true, id, title: find(id)?.title ?? "" }),
    previewPointer: (id, start) => setPreview({ id, start, mode: "pointer" }),
    cancelPointer: () => setPreview(null),
    lift: (lift) => setLifted(lift),
    pickUp: (id) => {
      const task = find(id)
      if (task === undefined) return
      const start = task.start ?? nextSlot(task)
      setPreview({ id, start, mode: "keys" })
      dialRef.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" })
      say(
        `Picked up ${task.title}, ${range(start, task.minutes)}${clashNote(id, start, task.minutes)}. ` +
          "Arrow keys move it by 15 minutes, Page Up and Page Down by an hour, Enter places it, Escape cancels.",
      )
    },
    moveCarry: (delta) => {
      if (preview === null || preview.mode !== "keys" || preview.start === null) return
      const task = find(preview.id)
      if (task === undefined) return
      const start = clampStart(preview.start + delta, task.minutes)
      setPreview({ ...preview, start })
      say(`${range(start, task.minutes)}${clashNote(task.id, start, task.minutes)}`)
    },
    dropCarry: () => {
      if (preview === null || preview.start === null) return
      actions.place(preview.id, preview.start)
      // The row moves (into the day list, or to its new place in it), so focus follows it.
      focusHandle(preview.id)
    },
    cancelCarry: () => {
      if (preview === null) return
      const task = find(preview.id)
      setPreview(null)
      if (task === undefined) return
      say(
        task.start === null
          ? `Cancelled. ${task.title} stays in waiting.`
          : `Cancelled. ${task.title} stays at ${formatClock(task.start)}.`,
      )
    },
  }

  const saveTask = (entered: TaskValues) => {
    // A start typed in the form still has to leave room to finish by 24:00.
    const values = {
      ...entered,
      start: entered.start === null ? null : Math.min(entered.start, latestStart(entered.minutes)),
    }
    if (editor.id === null) {
      const id = tide.add(values)
      if (values.start !== null) grow(id)
      say(
        values.start === null
          ? `${values.title} added to waiting.`
          : `${values.title} added at ${range(values.start, values.minutes)}.`,
      )
    } else {
      const before = find(editor.id)
      tide.edit(editor.id, values)
      if (before !== undefined && before.start !== values.start && values.start !== null)
        grow(editor.id)
      say("Changes saved.")
    }
    setEditor((e) => ({ ...e, open: false }))
  }

  const confirmRemove = () => {
    const task = find(removal.id)
    setRemoval((r) => ({ ...r, open: false }))
    if (task === undefined) return
    tide.remove(task.id)
    if (selectedId === task.id) setSelectedId(null)
    say(`${task.title} removed.`)
  }

  // Spoken once, by its own live region, when a running session reaches its estimate.
  const timeUpTitle =
    focus?.status === "running" &&
    focusTask !== null &&
    now !== null &&
    remainingMs(focusTask, focus, now) === 0
      ? focusTask.title
      : null

  // The slim timer bar shows only while the dial (and its timer) is out of view.
  useEffect(() => {
    const element = dialWrapRef.current
    if (element === null) return
    const observer = new IntersectionObserver(
      ([entry]) => setDialInView(entry?.isIntersecting ?? true),
      { threshold: 0.3 },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [view])

  const nowMinutes = now === null ? null : minutesOfDay(now)
  const selected = find(selectedId) ?? null
  const upcoming =
    scheduled.find(
      (task) =>
        !task.done && (nowMinutes === null || (task.start ?? 0) + task.minutes > nowMinutes),
    ) ?? null
  const shown = selected ?? focusTask ?? upcoming
  const shownRole =
    shown === null
      ? "empty"
      : shown.id === focusTask?.id
        ? focus?.status === "paused"
          ? "paused"
          : "focus"
        : shown === selected
          ? "selected"
          : "next"
  const previewTask = preview === null ? undefined : find(preview.id)
  const previewClash =
    preview !== null && preview.start !== null && previewTask !== undefined
      ? clashes(preview.id, preview.start, previewTask.minutes)
      : []
  const date = now === null ? null : new Date(now)

  return (
    <Tooltip.Provider delay={500}>
      <Tabs.Root
        className={`${styles.root} ${styles.tokens}`}
        data-bar={focus !== null && (view === "week" || !dialInView) ? "" : undefined}
        value={view}
        onValueChange={(value) => {
          setPreview(null)
          setLifted(null)
          setView(value === "week" ? "week" : "today")
        }}
      >
        <header className={styles.header}>
          <div className={styles.brand}>
            <h1 className={styles.title}>tide</h1>
            <p className={styles.date}>
              {date === null
                ? ""
                : `${WEEKDAYS[date.getDay()] ?? ""} ${date.getDate()} ${MONTHS[date.getMonth()] ?? ""}`}
            </p>
          </div>
          <Tabs.List className={styles.viewList} aria-label="view">
            <Tabs.Tab className={styles.viewTab} value="today">
              today
            </Tabs.Tab>
            <Tabs.Tab className={styles.viewTab} value="week">
              week
            </Tabs.Tab>
          </Tabs.List>
          <button
            ref={addRef}
            type="button"
            className={styles.addButton}
            onClick={() => actions.openEditor(null)}
          >
            <IconPlus aria-hidden="true" size={18} stroke={1.5} />
            <span className={styles.addText}>add task</span>
          </button>
        </header>

        <main className={styles.main}>
          <Tabs.Panel value="today" className={styles.today}>
            <div className={styles.dialArea} ref={dialWrapRef}>
              <DialFace
                svgRef={dialRef}
                tasks={scheduled}
                focus={focus}
                focusTask={focusTask}
                now={now}
                reduced={reduced}
                preview={preview}
                previewTask={previewTask ?? null}
                previewClash={previewClash.length > 0}
                selectedId={shown?.id ?? null}
                growing={growing}
                onGrown={(id) => setGrowing((list) => list.filter((item) => item !== id))}
                actions={actions}
              >
                <FaceCenter
                  task={shown}
                  role={shownRole}
                  focus={focus}
                  now={now}
                  preview={preview}
                  previewTask={previewTask ?? null}
                  previewClash={previewClash}
                  actions={actions}
                />
              </DialFace>
            </div>
            <WaitingList
              tasks={unscheduled}
              focus={focus}
              preview={preview}
              lifted={lifted}
              dialRef={dialRef}
              actions={actions}
            />
            <DayList
              tasks={scheduled}
              focus={focus}
              selectedId={selected?.id ?? null}
              preview={preview}
              lifted={lifted}
              dialRef={dialRef}
              actions={actions}
            />
          </Tabs.Panel>
          <Tabs.Panel value="week" className={styles.week}>
            <WeekReview />
          </Tabs.Panel>
        </main>

        {focus !== null && focusTask !== null && (view === "week" || !dialInView) ? (
          <FocusBar task={focusTask} focus={focus} now={now} actions={actions} />
        ) : null}

        <p className={styles.srOnly} aria-live="polite" aria-atomic="true">
          {message.text}
          {message.n % 2 === 1 ? "\u00a0" : ""}
        </p>
        <p className={styles.srOnly} aria-live="polite">
          {timeUpTitle === null ? "" : `Time is up on ${timeUpTitle}.`}
        </p>

        <TaskDialog
          formKey={editor.n}
          open={editor.open}
          task={editor.id === null ? null : (find(editor.id) ?? null)}
          finalFocus={returnFocusTo(editor.id)}
          onOpenChange={(open) => setEditor((e) => ({ ...e, open }))}
          onSave={saveTask}
        />
        <RemoveDialog
          open={removal.open}
          title={removal.title}
          finalFocus={returnFocusTo(removal.id)}
          onOpenChange={(open) => setRemoval((r) => ({ ...r, open }))}
          onConfirm={confirmRemove}
        />
      </Tabs.Root>
    </Tooltip.Provider>
  )
}
