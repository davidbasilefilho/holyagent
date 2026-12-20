"use client"

import "@fontsource-variable/fredoka/wdth.css"
import { Tabs } from "@base-ui/react/tabs"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconCalendarWeek, IconLayoutGrid, IconPlus } from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import { minutesOfDay, useReducedMotion } from "../../tide/clock"
import type { Task } from "../../tide/data"
import { sessionMs, useTide } from "../../tide/store"
import { TaskTiles, vars } from "./Block"
import type { BlockControls } from "./blocks"
import { DayGrid } from "./DayGrid"
import { FocusStrip } from "./FocusStrip"
import { Inspector } from "./Inspector"
import { type DialogTarget, RemoveDialog, TaskDialog, type TaskValues } from "./TaskDialog"
import {
  capitalize,
  firstFreeFrom,
  focusedText,
  lookFrom,
  rangeText,
  segments,
  tileCount,
} from "./tiles"
import { Legend, Tray } from "./Tray"
import { useMover } from "./useMover"
import { WeekReview } from "./WeekReview"

import styles from "./mosaic.module.css"

type Anim = { readonly id: string; readonly kind: "pop" | "ripple" }

const POP: Keyframe[] = [
  { transform: "scale(0.3)", opacity: 0 },
  { transform: "scale(1.14)", opacity: 1, offset: 0.55 },
  { transform: "scale(0.96)", offset: 0.8 },
  { transform: "scale(1)", opacity: 1 },
]
const RIPPLE: Keyframe[] = [
  { transform: "scale(1)" },
  { transform: "scale(1.18) translateY(-2px)", offset: 0.4 },
  { transform: "scale(1)" },
]

/**
 * Keeps `--root-w` at the element's own width, which the tile size is computed from. Unlike 100vw it
 * leaves out a classic scrollbar, so the tiles never run wider than the page.
 */
function observeWidth(element: HTMLElement | null) {
  if (element === null) return
  const apply = () => element.style.setProperty("--root-w", `${element.clientWidth}px`)
  apply()
  const observer = new ResizeObserver(apply)
  observer.observe(element)
  return () => observer.disconnect()
}

/** Vision 4 of Tide: the day as a sheet of quarter-hour tiles. */
export function Mosaic() {
  const tide = useTide()
  const reduced = useReducedMotion()
  const [tab, setTab] = useState<"today" | "week">("today")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [live, setLive] = useState({ text: "", n: 0 })
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogTarget, setDialogTarget] = useState<DialogTarget>({ mode: "add" })
  const [dialogSession, setDialogSession] = useState(0)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [removing, setRemoving] = useState<Task | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const trayRef = useRef<HTMLElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const pendingFocus = useRef<string | null>(null)
  const pendingAnim = useRef<Anim | null>(null)

  const announce = (text: string) => setLive((previous) => ({ text, n: previous.n + 1 }))

  const animate = (id: string, kind: Anim["kind"]) => {
    pendingAnim.current = { id, kind }
  }

  // Focus and animation wait for the render that puts the block in its new place.
  useEffect(() => {
    const focusId = pendingFocus.current
    if (focusId !== null) {
      pendingFocus.current = null
      document.querySelector<HTMLElement>(`[data-block-id="${focusId}"]`)?.focus()
    }
    const anim = pendingAnim.current
    if (anim === null) return
    pendingAnim.current = null
    if (reduced) return
    document
      .querySelectorAll<HTMLElement>(`[data-block-id="${anim.id}"] [data-cell]`)
      .forEach((cell, index) => {
        cell.animate(anim.kind === "pop" ? POP : RIPPLE, {
          duration: anim.kind === "pop" ? 420 : 460,
          delay: index * (anim.kind === "pop" ? 30 : 45),
          easing: "cubic-bezier(0.25, 0.8, 0.35, 1)",
          fill: "backwards",
        })
      })
  })

  const mover = useMover({
    tide,
    gridRef,
    trayRef,
    announce,
    onLaid: (id, viaKeyboard) => {
      animate(id, "pop")
      setSelectedId(id)
      if (viaKeyboard) pendingFocus.current = id
    },
    onTray: (id, viaKeyboard) => {
      setSelectedId(id)
      if (viaKeyboard) pendingFocus.current = id
    },
  })

  const selected = tide.tasks.find((task) => task.id === selectedId) ?? null
  const moving = tide.tasks.find((task) => task.id === mover.move?.id) ?? null

  const controls: BlockControls = {
    selectedId,
    move: mover.move,
    focus: tide.focus,
    hintId: "mosaic-block-hint",
    onPointerDown: mover.onPointerDown,
    onKeyDown: mover.onKeyDown,
    onBlur: mover.onBlur,
    onClick: (task) => {
      if (mover.consumeClick()) return
      setSelectedId(task.id)
    },
    onFocus: (task) => setSelectedId(task.id),
  }

  const startFocus = (task: Task) => {
    const { focus, focusTask } = tide
    // A second start ends the first session; say so, with the time it added.
    const ended =
      focus !== null && focusTask !== null && focusTask.id !== task.id
        ? `Focus on ${focusTask.title} ended, ${focusedText(sessionMs(focus, Date.now()) / 60_000)} added. `
        : ""
    tide.startFocus(task.id)
    setSelectedId(task.id)
    announce(`${ended}Focus started on ${task.title}. Its tiles fill one by one.`)
  }
  const pauseFocus = () => {
    tide.pauseFocus()
    announce(`Focus paused on ${tide.focusTask?.title ?? "the task"}.`)
  }
  const resumeFocus = () => {
    tide.resumeFocus()
    announce(`Focus resumed on ${tide.focusTask?.title ?? "the task"}.`)
  }
  const stopFocus = () => {
    const { focus, focusTask } = tide
    if (focus === null || focusTask === null) return
    const minutes = sessionMs(focus, Date.now()) / 60_000
    tide.stopFocus()
    announce(`Focus stopped. ${capitalize(focusedText(minutes))} added to ${focusTask.title}.`)
  }
  const toggleDone = (task: Task) => {
    tide.toggleDone(task.id)
    if (task.done) {
      announce(`${task.title} is open again.`)
    } else {
      announce(
        tide.focus?.taskId === task.id
          ? `${task.title} done. Focus stopped.`
          : `${task.title} done.`,
      )
      animate(task.id, "ripple")
    }
  }

  const openAdd = () => {
    setDialogTarget({ mode: "add" })
    setDialogSession((n) => n + 1)
    setDialogOpen(true)
  }
  const openEdit = (task: Task) => {
    setDialogTarget({ mode: "edit", task })
    setDialogSession((n) => n + 1)
    setDialogOpen(true)
  }
  const save = (values: TaskValues) => {
    setDialogOpen(false)
    if (dialogTarget.mode === "add") {
      const id = tide.add(values)
      setSelectedId(id)
      if (values.start !== null) animate(id, "pop")
      announce(
        values.start === null
          ? `Added ${values.title} to the tray.`
          : `Added ${values.title} at ${rangeText(values.start, values.minutes)}.`,
      )
    } else {
      const { task } = dialogTarget
      tide.edit(task.id, values)
      if (values.start !== task.start || tileCount(values.minutes) !== tileCount(task.minutes)) {
        if (values.start !== null) animate(task.id, "pop")
      }
      announce(`Saved ${values.title}.`)
    }
  }

  const askRemove = (task: Task) => {
    setRemoving(task)
    setRemoveOpen(true)
  }
  const confirmRemove = (task: Task) => {
    tide.remove(task.id)
    setRemoveOpen(false)
    if (selectedId === task.id) setSelectedId(null)
    announce(`Removed ${task.title}.`)
  }

  const place = (task: Task) => {
    const from = lookFrom(minutesOfDay(Date.now()))
    const start = firstFreeFrom(tide.tasks, task.id, task.minutes, from)
    if (start === null) {
      announce(`There is no free stretch long enough for ${task.title} today.`)
      return
    }
    tide.schedule(task.id, start)
    animate(task.id, "pop")
    announce(`Laid ${task.title} at ${rangeText(start, task.minutes)}.`)
  }
  const unschedule = (task: Task) => {
    tide.schedule(task.id, null)
    announce(`${task.title} is back in the tray.`)
  }

  const ghostTask = mover.move?.mode === "pointer" ? moving : null
  const ghost = mover.move?.ghost ?? null

  return (
    <Tooltip.Provider delay={400}>
      <Tabs.Root
        ref={observeWidth}
        className={styles.root}
        value={tab}
        onValueChange={(value) => setTab(value === "week" ? "week" : "today")}
      >
        <header className={styles.header}>
          <h1 className={styles.brand}>
            <span className={styles.brandMark} aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </span>
            Tide
          </h1>
          <Tabs.List className={styles.tabs} aria-label="View">
            <Tabs.Tab value="today" className={styles.tab}>
              <IconLayoutGrid aria-hidden="true" size={18} stroke={2.25} />
              Today
            </Tabs.Tab>
            <Tabs.Tab value="week" className={styles.tab}>
              <IconCalendarWeek aria-hidden="true" size={18} stroke={2.25} />
              Week
            </Tabs.Tab>
          </Tabs.List>
          <button
            ref={addRef}
            type="button"
            className={`${styles.button} ${styles.primary} ${styles.addButton}`}
            onClick={openAdd}
          >
            <IconPlus aria-hidden="true" size={20} stroke={2.75} />
            <span className={styles.addLabel}>Add task</span>
          </button>
        </header>

        <main className={styles.main}>
          <Tabs.Panel value="today" className={styles.panel}>
            <div className={styles.today}>
              <DayGrid
                scheduled={tide.scheduled}
                controls={controls}
                gridRef={gridRef}
                moving={moving}
              />
              <div className={styles.trayWrap}>
                <Tray unscheduled={tide.unscheduled} controls={controls} trayRef={trayRef} />
                <Legend />
              </div>
              <FocusStrip
                focus={tide.focus}
                focusTask={tide.focusTask}
                selected={selected}
                onStart={startFocus}
                onPause={pauseFocus}
                onResume={resumeFocus}
                onStop={stopFocus}
                onDone={toggleDone}
                announce={announce}
              />
              <Inspector
                task={selected}
                focus={tide.focus}
                onStart={startFocus}
                onPause={pauseFocus}
                onResume={resumeFocus}
                onStop={stopFocus}
                onToggleDone={toggleDone}
                onEdit={openEdit}
                onRemove={askRemove}
                onPlace={place}
                onUnschedule={unschedule}
              />
            </div>
            <p id="mosaic-block-hint" className={styles.srOnly}>
              Press Enter to pick it up and move it with the arrow keys.
            </p>
          </Tabs.Panel>
          <Tabs.Panel value="week" className={styles.panel}>
            <WeekReview />
          </Tabs.Panel>
        </main>

        {ghostTask !== null && ghost !== null ? (
          <div
            ref={mover.ghostRef}
            className={`${styles.ghost} ${styles.block}`}
            data-placement="tray"
            aria-hidden="true"
            style={{
              ...vars({
                "--rows": Math.ceil(tileCount(ghostTask.minutes) / 4),
                "--wide": Math.min(tileCount(ghostTask.minutes), 4),
              }),
              transform: `translate(${ghost.x}px, ${ghost.y}px) rotate(-2deg)`,
            }}
          >
            <TaskTiles
              task={ghostTask}
              segs={segments(0, tileCount(ghostTask.minutes), Number.POSITIVE_INFINITY)}
              focus={tide.focus}
            />
          </div>
        ) : null}

        <output className={styles.srOnly} aria-live="polite">
          {live.text}
          {live.n % 2 === 0 ? "" : "\u00A0"}
        </output>

        <TaskDialog
          open={dialogOpen}
          target={dialogTarget}
          session={dialogSession}
          tasks={tide.tasks}
          onClose={() => setDialogOpen(false)}
          onSave={save}
        />
        <RemoveDialog
          task={removing}
          open={removeOpen}
          onClose={() => setRemoveOpen(false)}
          onConfirm={confirmRemove}
          returnFocus={() =>
            // Kept: Base UI returns to the opener. Removed: its block is gone, so the Add button.
            removing !== null && tide.tasks.some((task) => task.id === removing.id)
              ? null
              : addRef.current
          }
        />
      </Tabs.Root>
    </Tooltip.Provider>
  )
}
