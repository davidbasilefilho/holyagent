"use client"

import "@fontsource-variable/oswald"
import { Tabs } from "@base-ui/react/tabs"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowBackUp,
  IconCalendarTime,
  IconCheck,
  IconInbox,
  IconPencil,
  IconPlayerPlay,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import { minutesOfDay, useNow, useReducedMotion } from "../../tide/clock"
import { DAY_END, DAY_START, type Task } from "../../tide/data"
import { remainingMs, spentMs, useTide } from "../../tide/store"
import { findFreeSlot, formatClockPadded, speakDuration } from "../../tide/time"
import { Board, type Gone } from "./board"
import { BoardingBand } from "./boarding"
import type { MenuAction } from "./controls"
import { Flaps } from "./flaps"
import { boardDate, clampStart, cx, durationCode, lastStart, slotOver } from "./format"
import { OperatorsLog } from "./log"
import { Platform } from "./platform"
import { RemoveDialog, TaskDialog, type TaskDraft } from "./task-dialog"
import { handleSelector, useCarry } from "./use-carry"
import { useFocusLater } from "./use-focus-later"

import styles from "./departures.module.css"

const LIFT_MS = 220

/** The header clock, a board-style "14:05" that turns over once a minute. */
function Clock() {
  const now = useNow(1000)
  const time = now === null ? "--:--" : formatClockPadded(Math.floor(minutesOfDay(now)))
  return (
    <p className={styles.clock}>
      <span className={styles.clockDate}>{now === null ? "" : boardDate(now)}</span>
      <Flaps text={time} tiles className={styles.mono} label={now === null ? "" : `Time ${time}`} />
    </p>
  )
}

/**
 * Tide as a station departures board. Today is a board of services leaving at their times; calling
 * a task to board starts its focus timer in the band at the top; the operator's log reviews last
 * week. Owns the shared state, the live announcements and the dialogs.
 */
export function Departures() {
  const tide = useTide()
  const reduced = useReducedMotion()
  const now = useNow(15_000)
  const nowMinutes = now === null ? null : minutesOfDay(now)
  // The minute the board has caught up to. It follows the clock, but a row whose slot just ended
  // lifts off first (LIFT_MS) and only then leaves the board. It stays null until the clock is
  // known, so the first clock-driven state is drawn in place and never animates.
  const [boardMinutes, setBoardMinutes] = useState<number | null>(null)
  const [view, setView] = useState("board")
  const [message, setMessage] = useState({ text: "", count: 0 })
  const [lifting, setLifting] = useState<readonly string[]>([])
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const platformRef = useRef<HTMLElement>(null)
  const focusLater = useFocusLater()

  const announce = (text: string) => setMessage((last) => ({ text, count: last.count + 1 }))

  const { carry, handleProps, attachGhost } = useCarry({
    tasks: tide.tasks,
    schedule: tide.schedule,
    announce,
    focusLater,
    listRef,
    platformRef,
    nowMinutes,
  })

  const boardingId = tide.focus?.taskId ?? null
  const open = tide.scheduled.filter((task) => !task.done && task.id !== boardingId)
  // Rows whose slot ended since the board last caught up with the clock: still shown, lifting off.
  const rows = open.filter((task) => !slotOver(task, boardMinutes))
  const ending = boardMinutes === null ? [] : rows.filter((task) => slotOver(task, nowMinutes))
  const waiting = tide.unscheduled.filter((task) => !task.done && task.id !== boardingId)
  const departed: Gone[] = tide.tasks
    .filter(
      (task) =>
        task.done ||
        (task.id !== boardingId && task.start !== null && slotOver(task, boardMinutes)),
    )
    .map((task) => ({ task, missed: !task.done }))
    .toSorted((a, b) => (a.task.start ?? Infinity) - (b.task.start ?? Infinity))
  const next = rows[0] ?? null
  const lifters = [...lifting, ...ending.map((task) => task.id)]
  const lift = ending.length > 0 && !reduced

  useEffect(() => {
    if (nowMinutes === null) return
    const timer = window.setTimeout(() => setBoardMinutes(nowMinutes), lift ? LIFT_MS : 0)
    return () => window.clearTimeout(timer)
  }, [nowMinutes, lift])

  const find = (id: string) => tide.tasks.find((task) => task.id === id)
  /** Left the board without being finished: its slot is over. */
  const isMissed = (task: Task) =>
    !task.done && task.id !== boardingId && slotOver(task, boardMinutes)

  /** After a row leaves, focus the row that takes its place, or the board itself. */
  const focusAfterLeaving = (id: string) => {
    const list = [...rows, ...waiting]
    const index = list.findIndex((task) => task.id === id)
    const neighbour = list[index + 1] ?? list[index - 1]
    focusLater(neighbour === undefined ? "#departures-heading" : handleSelector(neighbour.id))
  }

  const call = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    tide.startFocus(id)
    const left = Math.ceil(remainingMs(task, null, Date.now()) / 60_000)
    announce(`Now boarding ${task.title}. ${speakDuration(left)} of focus left.`)
    focusLater("[data-band-primary]")
  }

  const pause = () => {
    const task = tide.focusTask
    if (task === null) return
    tide.pauseFocus()
    const left = Math.ceil(remainingMs(task, tide.focus, Date.now()) / 60_000)
    announce(`Boarding held for ${task.title}. ${speakDuration(left)} left.`)
  }

  const resume = () => {
    const task = tide.focusTask
    if (task === null) return
    tide.resumeFocus()
    announce(`Boarding resumed for ${task.title}.`)
  }

  const stop = () => {
    const task = tide.focusTask
    if (task === null) return
    const focused = Math.floor(spentMs(task, tide.focus, Date.now()) / 60_000)
    tide.stopFocus()
    const over = slotOver(task, nowMinutes)
    const where = task.start === null ? "on the awaiting platform" : "on the board"
    announce(
      `Boarding stopped for ${task.title}. ${speakDuration(focused)} of ${speakDuration(task.minutes)} focused. ` +
        (over && !task.done
          ? "Its slot has passed, so it is listed as missed."
          : `It is back ${where}.`),
    )
    focusLater(over && !task.done ? "#departures-heading" : handleSelector(task.id))
  }

  /** The next free slot from now for a task, or null when nothing is left that has not passed. */
  const nextSlot = (task: Task) => {
    const from = Math.max(DAY_START, Math.ceil((nowMinutes ?? DAY_START) / 15) * 15)
    const slot = clampStart(
      findFreeSlot(
        tide.tasks,
        task.minutes,
        Math.min(from, lastStart(task.minutes)),
        DAY_END,
        task.id,
      ),
      task.minutes,
    )
    return slotOver({ ...task, start: slot }, nowMinutes) ? null : slot
  }

  /** Brings a task back: where it was when its slot is still ahead, else at the next free slot. */
  const reinstate = (task: Task) => {
    if (task.done) tide.toggleDone(task.id)
    if (!slotOver(task, nowMinutes)) {
      announce(`${task.title} reinstated on the ${task.start === null ? "platform" : "board"}.`)
    } else {
      const slot = nextSlot(task)
      tide.schedule(task.id, slot)
      announce(
        slot === null
          ? `${task.title} reinstated on the awaiting platform. No slot is left today.`
          : `${task.title} reinstated, departs ${formatClockPadded(slot)}.`,
      )
    }
    focusLater(handleSelector(task.id))
  }

  const toggleDone = (id: string) => {
    const task = find(id)
    if (task === undefined || lifting.includes(id) || ending.some((item) => item.id === id)) return
    if (task.done) {
      reinstate(task)
      return
    }
    announce(`${task.title} departed.`)
    if (isMissed(task)) {
      // Already listed under Departed: only its word changes, so nothing lifts and focus stays.
      tide.toggleDone(id)
      return
    }
    if (task.id === boardingId) focusLater("[data-band-primary]")
    else focusAfterLeaving(id)
    if (reduced || task.id === boardingId || task.start === null) {
      tide.toggleDone(id)
      return
    }
    setLifting((list) => [...list, id])
    window.setTimeout(() => {
      tide.toggleDone(id)
      setLifting((list) => list.filter((item) => item !== id))
    }, LIFT_MS)
  }

  const scheduleNext = (task: Task) => {
    const slot = nextSlot(task)
    if (slot === null) {
      announce(`No slot is left today for ${task.title}. It stays on the awaiting platform.`)
      return
    }
    tide.schedule(task.id, slot)
    announce(`${task.title} departs ${formatClockPadded(slot)}.`)
    focusLater(handleSelector(task.id))
  }

  const unschedule = (task: Task) => {
    tide.schedule(task.id, null)
    announce(`${task.title} waits on the awaiting platform.`)
    // The boarding task has no handle; the menu returns focus to its own button.
    if (task.id !== boardingId) focusLater(handleSelector(task.id))
  }

  const openEditor = (id: string | null) => {
    setEditing(id)
    setEditorOpen(true)
  }

  const save = (draft: TaskDraft) => {
    setEditorOpen(false)
    const where =
      draft.start === null ? "on the awaiting platform" : `at ${formatClockPadded(draft.start)}`
    if (editing === null) {
      tide.add(draft)
      announce(`${draft.title} added ${where}.`)
      return
    }
    tide.edit(editing, draft)
    announce(`${draft.title} saved, ${where}.`)
  }

  const confirmRemove = (id: string) => {
    const task = find(id)
    setRemoveOpen(false)
    if (task === undefined) return
    if (id === boardingId) focusLater("[data-band-primary]")
    else if (isMissed(task)) focusLater("#departures-heading")
    else focusAfterLeaving(id)
    tide.remove(id)
    announce(`${task.title} removed.`)
  }

  const editAndRemove = (task: Task): MenuAction[] => [
    { label: "Edit", icon: IconPencil, onSelect: () => openEditor(task.id) },
    {
      label: "Remove",
      icon: IconTrash,
      danger: true,
      onSelect: () => {
        setRemoving(task.id)
        setRemoveOpen(true)
      },
    },
  ]

  const actionsFor = (task: Task): MenuAction[] => {
    const actions: MenuAction[] = []
    if (task.done) {
      actions.push({
        label: "Reinstate",
        icon: IconArrowBackUp,
        onSelect: () => toggleDone(task.id),
      })
    } else if (isMissed(task)) {
      actions.push(
        { label: "Reinstate", icon: IconArrowBackUp, onSelect: () => reinstate(task) },
        { label: "Mark departed", icon: IconCheck, onSelect: () => toggleDone(task.id) },
      )
    } else {
      actions.push(
        { label: "Call to board", icon: IconPlayerPlay, onSelect: () => call(task.id) },
        { label: "Mark departed", icon: IconCheck, onSelect: () => toggleDone(task.id) },
      )
      actions.push(
        task.start === null
          ? {
              label: "Schedule next free slot",
              icon: IconCalendarTime,
              onSelect: () => scheduleNext(task),
            }
          : { label: "Return to platform", icon: IconInbox, onSelect: () => unschedule(task) },
      )
    }
    return [...actions, ...editAndRemove(task)]
  }

  /** The boarding task's menu in the band: it is not on the board, so no handle and no schedule. */
  const boardingActions = (task: Task): MenuAction[] => [
    ...(task.start === null
      ? []
      : [{ label: "Unschedule", icon: IconInbox, onSelect: () => unschedule(task) }]),
    ...editAndRemove(task),
  ]

  const carried = carry === null ? undefined : find(carry.id)

  return (
    <Tooltip.Provider delay={500}>
      <div className={cx(styles.theme, styles.root)} data-carrying={carry?.mode}>
        <header className={styles.header}>
          <h1 className={styles.brand}>
            Tide <span className={styles.brandSub}>departures</span>
          </h1>
          <Clock />
        </header>
        <main className={styles.main}>
          <Tabs.Root
            value={view}
            onValueChange={(value) => setView(String(value))}
            className={styles.views}
          >
            <div className={styles.tabBar}>
              <Tabs.List className={styles.tabList} aria-label="Views">
                <Tabs.Tab value="board" className={styles.tab}>
                  Board
                </Tabs.Tab>
                <Tabs.Tab value="log" className={styles.tab}>
                  Operator&apos;s log
                </Tabs.Tab>
              </Tabs.List>
              <button type="button" className={styles.button} onClick={() => openEditor(null)}>
                <IconPlus aria-hidden="true" size={18} stroke={2.5} />
                Add <span className={styles.wideWord}>task</span>
              </button>
            </div>
            <Tabs.Panel value="board" keepMounted className={styles.boardPanel}>
              <BoardingBand
                focus={tide.focus}
                focusTask={tide.focusTask}
                next={next}
                onCall={call}
                onPause={pause}
                onResume={resume}
                onStop={stop}
                onDepart={toggleDone}
                onAdd={() => openEditor(null)}
                actions={tide.focusTask === null ? [] : boardingActions(tide.focusTask)}
              />
              <div className={styles.station}>
                <Platform
                  tasks={waiting}
                  carry={carry}
                  handleProps={handleProps}
                  actionsFor={actionsFor}
                  panelRef={platformRef}
                />
                <Board
                  rows={rows}
                  departed={departed}
                  tasks={tide.tasks}
                  focus={tide.focus}
                  nowMinutes={boardMinutes}
                  carry={carry}
                  handleProps={handleProps}
                  actionsFor={actionsFor}
                  lifting={lifters}
                  reduced={reduced}
                  listRef={listRef}
                />
              </div>
            </Tabs.Panel>
            <Tabs.Panel value="log" className={styles.logPanel}>
              <OperatorsLog />
            </Tabs.Panel>
          </Tabs.Root>
        </main>

        {carry !== null && carry.mode === "pointer" && carried !== undefined ? (
          <div
            ref={attachGhost}
            className={styles.ghost}
            data-void={carry.target.kind === "none" ? "" : undefined}
            aria-hidden="true"
          >
            <span className={styles.ghostName}>{carried.title}</span>
            <span className={cx(styles.ghostWhere, styles.mono)}>
              {carry.target.kind === "board"
                ? `${formatClockPadded(carry.target.time)}  ${durationCode(carried.minutes)}`
                : carry.target.kind === "platform"
                  ? "Platform"
                  : "Not a drop zone"}
            </span>
          </div>
        ) : null}

        {carry !== null && carry.mode === "keyboard" ? (
          <p className={styles.keys} aria-hidden="true">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> 15 min
            </span>
            <span>
              <kbd>Shift</kbd> 1 h
            </span>
            <span>
              <kbd>→</kbd> Platform
            </span>
            <span>
              <kbd>←</kbd> Board
            </span>
            <span>
              <kbd>Enter</kbd> Drop
            </span>
            <span>
              <kbd>Esc</kbd> Cancel
            </span>
          </p>
        ) : null}

        <div className={styles.sr} aria-live="polite" aria-atomic="true">
          <p key={message.count}>{message.text}</p>
        </div>

        <TaskDialog
          open={editorOpen}
          onOpenChange={setEditorOpen}
          task={editing === null ? null : (find(editing) ?? null)}
          onSave={save}
        />
        <RemoveDialog
          open={removeOpen}
          onOpenChange={setRemoveOpen}
          task={removing === null ? null : (find(removing) ?? null)}
          onConfirm={confirmRemove}
        />
      </div>
    </Tooltip.Provider>
  )
}
