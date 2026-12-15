"use client"

/**
 * The Today section: the ledger across eight columns and the margin beside it. It owns the
 * drag and keyboard placement that move tasks between them.
 */

import { useEffect, useRef, useState, type RefObject } from "react"

import { DAY_END_MIN, DAY_START_MIN } from "../../_tide/data"
import { usePointerDrag, useKeyboardPlacement, type PointerDrag } from "../../_tide/drag"
import type { Tide } from "../../_tide/store"
import { formatClock, minuteOfDay, placeStart } from "../../_tide/time"
import { DeskContext, type Desk } from "./desk"
import { Ledger } from "./ledger"
import { PX_PER_MIN, type CssVars } from "./lib"
import { Margin } from "./margin"
import styles from "./today.module.css"

interface TodayProps {
  readonly tide: Tide
  readonly now: number | null
  readonly announce: (message: string) => void
  readonly onAdd: () => void
  readonly addRef: RefObject<HTMLButtonElement | null>
  readonly onEdit: (taskId: string) => void
  readonly onRemove: (taskId: string) => void
  /** A task whose grip should take focus once it has moved between the margin and the ledger. */
  readonly focusGripRef: RefObject<string | null>
}

/** How close to a viewport edge a drag starts scrolling the page, in pixels. */
const SCROLL_EDGE = 72
/** The scroll speed at the very edge, in pixels per second. */
const SCROLL_SPEED = 900

/** How far down the sticky focus strip reaches, so the top scroll zone starts below it. */
function stickyTop(): number {
  const strip = document.querySelector<HTMLElement>("[data-focus-strip]")
  if (strip === null || getComputedStyle(strip).position !== "sticky") return 0
  const rect = strip.getBoundingClientRect()
  // Only a strip that has stuck to the top of the window covers the content beneath it.
  return rect.top <= 1 ? rect.bottom : 0
}

export function TodayView({
  tide,
  now,
  announce,
  onAdd,
  addRef,
  onEdit,
  onRemove,
  focusGripRef,
}: TodayProps) {
  const frameRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLDivElement>(null)
  const marginRef = useRef<HTMLElement>(null)
  const sectionRef = useRef<HTMLDivElement>(null)
  const [overMargin, setOverMargin] = useState(false)
  const overMarginRef = useRef(false)
  const pointerIdRef = useRef(0)

  const taskOf = (id: string) => tide.tasks.find((task) => task.id === id)
  const describe = (id: string, minute: number) => {
    const task = taskOf(id)
    if (task === undefined) return "task"
    return `${task.title}, ${formatClock(minute)} to ${formatClock(minute + task.durationMin)}`
  }

  const { drag, dragHandleProps } = usePointerDrag({
    resolve: ({ taskId, x, y, grabY }) => {
      const task = taskOf(taskId)
      const frame = frameRef.current?.getBoundingClientRect()
      const field = fieldRef.current?.getBoundingClientRect()
      const margin = marginRef.current?.getBoundingClientRect()
      const inMargin =
        margin !== undefined &&
        x >= margin.left &&
        x <= margin.right &&
        y >= margin.top &&
        y <= margin.bottom
      overMarginRef.current = inMargin
      setOverMargin(inMargin)
      if (
        task === undefined ||
        frame === undefined ||
        field === undefined ||
        x < frame.left ||
        x > frame.right ||
        y < frame.top - 24 ||
        y > frame.bottom + 24
      ) {
        return null
      }
      // A ledger entry follows the point it was grabbed by; a notice lands under the pointer.
      const grab = task.start === null ? 12 : grabY
      const raw = DAY_START_MIN + (y - grab - field.top) / PX_PER_MIN
      return placeStart(raw, task.durationMin)
    },
    onDrop: (taskId, minute) => {
      const task = taskOf(taskId)
      setOverMargin(false)
      if (task === undefined) return
      if (minute !== null) {
        tide.schedule(taskId, minute)
        announce(`Placed ${describe(taskId, minute)}.`)
      } else if (overMarginRef.current && task.start !== null) {
        tide.unschedule(taskId)
        announce(`${task.title} returned to the margin.`)
        focusGripRef.current = taskId
      }
    },
  })

  const keyboard = useKeyboardPlacement({
    durationOf: (id) => taskOf(id)?.durationMin ?? 30,
    onCommit: (id, minute) => {
      tide.schedule(id, minute)
      focusGripRef.current = id
    },
    announce,
    describe,
  })

  // A pointer drag near the top or bottom of the window scrolls the page, so a notice in the
  // margin below the ledger can still reach it on a phone.
  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    // Where the real pointer is, read straight from its events (the drag state lags a render
    // behind, and the synthetic moves below must not feed their own position back in).
    let point: { x: number; y: number } | null = null
    const track = (event: PointerEvent) => {
      if (event.isTrusted) point = { x: event.clientX, y: event.clientY }
    }
    window.addEventListener("pointermove", track, true)
    let frame = 0
    let last = performance.now()
    let carry = 0
    const step = (time: number) => {
      const elapsed = Math.min(time - last, 100)
      last = time
      const current = point
      if (current !== null) {
        const edge = Math.min(current.y - stickyTop(), window.innerHeight - current.y)
        if (edge < SCROLL_EDGE) {
          // Pixels per second grow as the pointer nears the edge, so the speed does not
          // depend on the frame rate; the fraction a frame cannot scroll carries over.
          const speed =
            ((SCROLL_EDGE - Math.max(edge, 0)) / SCROLL_EDGE) * SCROLL_SPEED * (elapsed / 1000)
          carry += current.y < window.innerHeight / 2 ? -speed : speed
          const whole = Math.trunc(carry)
          carry -= whole
          const before = window.scrollY
          window.scrollBy(0, whole)
          if (window.scrollY !== before) {
            // The page moved under a still pointer: have the drag re-resolve where it is.
            window.dispatchEvent(
              new PointerEvent("pointermove", {
                pointerId: pointerIdRef.current,
                clientX: current.x,
                clientY: current.y,
                isPrimary: true,
                bubbles: true,
                cancelable: true,
              }),
            )
          }
        } else {
          carry = 0
        }
      }
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => {
      window.removeEventListener("pointermove", track, true)
      cancelAnimationFrame(frame)
    }
  }, [dragging])

  // After a task moves between the margin and the ledger its old controls are gone, so give
  // the keyboard its place back on the new grip.
  useEffect(() => {
    const id = focusGripRef.current
    if (id === null) return
    const grip = sectionRef.current?.querySelector<HTMLElement>(`[data-grip-for="${id}"]`)
    if (grip !== null && grip !== undefined) {
      grip.focus()
      focusGripRef.current = null
    }
  })

  const nowMin = now === null ? null : minuteOfDay(now)
  const defaultMinute =
    nowMin !== null && nowMin >= DAY_START_MIN && nowMin < DAY_END_MIN
      ? Math.floor(nowMin / 15) * 15
      : 9 * 60

  const desk: Desk = {
    tide,
    now,
    announce,
    draggingId: drag?.taskId ?? null,
    placement: keyboard.placement,
    dragProps: (taskId) => {
      const props = dragHandleProps(taskId)
      return {
        onPointerDown: (event) => {
          pointerIdRef.current = event.pointerId
          props.onPointerDown(event)
        },
      }
    },
    beginPlacement: keyboard.begin,
    placementKeyDown: keyboard.onKeyDown,
    cancelPlacement: keyboard.cancel,
    toggleFocus: (taskId) => {
      const task = taskOf(taskId)
      const { timer } = tide
      if (task === undefined) return
      if (timer.status === "running" && timer.taskId === taskId) {
        tide.pauseFocus()
        announce(`Paused focus on ${task.title}.`)
      } else if (timer.status === "paused" && timer.taskId === taskId) {
        tide.resumeFocus()
        announce(`Resumed focus on ${task.title}.`)
      } else {
        tide.startFocus(taskId)
        announce(`Focus started on ${task.title}.`)
      }
    },
    onEdit,
    onRemove,
    returnToMargin: (taskId) => {
      const task = taskOf(taskId)
      tide.unschedule(taskId)
      focusGripRef.current = taskId
      if (task !== undefined) announce(`${task.title} returned to the margin.`)
    },
    defaultMinute,
  }

  const dragged = drag === null ? undefined : taskOf(drag.taskId)
  const previewMinute = drag?.minute ?? keyboard.placement?.minute ?? null
  const previewTaskId = drag?.taskId ?? keyboard.placement?.taskId ?? null

  return (
    <DeskContext.Provider value={desk}>
      <div className={styles.today} ref={sectionRef} data-dragging={dragging ? "" : undefined}>
        <Ledger
          frameRef={frameRef}
          fieldRef={fieldRef}
          preview={
            previewMinute !== null && previewTaskId !== null
              ? { taskId: previewTaskId, minute: previewMinute, keyboard: drag === null }
              : null
          }
        />
        <Margin
          marginRef={marginRef}
          receiving={overMargin && dragged !== undefined && dragged.start !== null}
          onAdd={onAdd}
          addRef={addRef}
        />
        {drag !== null && dragged !== undefined ? <Ghost drag={drag} title={dragged.title} start={dragged.start} height={dragged.durationMin * PX_PER_MIN} /> : null}
      </div>
    </DeskContext.Provider>
  )
}

/** The notice or entry that follows the pointer during a drag. */
function Ghost({
  drag,
  title,
  start,
  height,
}: {
  readonly drag: PointerDrag
  readonly title: string
  readonly start: number | null
  readonly height: number
}) {
  // A ledger entry keeps its own shape and grab point; a notice shrinks to the length it will have.
  const fromLedger = start !== null
  const width = fromLedger ? drag.width : Math.min(drag.width, 280)
  const left = fromLedger ? drag.x - drag.grabX : drag.x - 24
  const top = fromLedger ? drag.y - drag.grabY : drag.y - 12
  return (
    <div
      className={styles.ghost}
      aria-hidden="true"
      style={
        {
          "--x": `${left}px`,
          "--y": `${top}px`,
          "--w": `${width}px`,
          "--h": `${fromLedger ? drag.height : Math.max(height, 28)}px`,
        } as CssVars
      }
    >
      <span className={styles.ghostTitle}>{title}</span>
      {drag.minute === null ? null : (
        <span className={styles.ghostTime}>{formatClock(drag.minute)}</span>
      )}
    </div>
  )
}
