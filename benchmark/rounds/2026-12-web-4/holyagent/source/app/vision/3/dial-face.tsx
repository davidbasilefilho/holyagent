"use client"

import { type PointerEvent, type ReactNode, type RefObject, useLayoutEffect, useRef } from "react"

import { minutesOfDay } from "../../tide/clock"
import type { Task } from "../../tide/data"
import { type Focus, progress } from "../../tide/store"
import {
  angleOf,
  arcPath,
  bands,
  clampStart,
  minutesAtPoint,
  point,
  sectorPath,
  segments,
  sweptSegments,
  WAKE_FROM,
  WAKE_TO,
} from "./geometry"
import type { DialActions, Preview } from "./types"

import styles from "./dial.module.css"

const C = 500
const BANDS = bands(1000)
const INSET = 0.45
/** The shortest arc drawn, in degrees: a five-minute task stays a visible mark. */
const MIN_SPAN = 3.6
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const NUMERAL_R = 480
/** The hand ends inside the numerals: its tip and the numerals never touch. */
const HAND_TIP_R = 446

function edges(band: { readonly mid: number; readonly width: number }) {
  return { inner: band.mid - band.width / 2, outer: band.mid + band.width / 2 }
}
const WAKE_EDGE = edges(BANDS.wake)
const NIGHT_EDGE = edges(BANDS.night)

interface DialFaceProps {
  readonly svgRef: RefObject<SVGSVGElement | null>
  readonly tasks: readonly Task[]
  readonly focus: Focus | null
  readonly focusTask: Task | null
  readonly now: number | null
  readonly reduced: boolean
  readonly preview: Preview | null
  readonly previewTask: Task | null
  readonly previewClash: boolean
  readonly selectedId: string | null
  readonly growing: readonly string[]
  readonly onGrown: (id: string) => void
  readonly actions: DialActions
  readonly children: ReactNode
}

interface ArcDrag {
  readonly id: string
  readonly offset: number
  readonly minutes: number
  readonly x0: number
  readonly y0: number
  moved: boolean
}

/** The day as one 24-hour face: tasks are arcs on the rim, the focus timer is the hand. */
export function DialFace({
  svgRef,
  tasks,
  focus,
  focusTask,
  now,
  reduced,
  preview,
  previewTask,
  previewClash,
  selectedId,
  growing,
  onGrown,
  actions,
  children,
}: DialFaceProps) {
  const dragState = useRef<ArcDrag | null>(null)
  // With motion turned down the hand steps once a minute instead of gliding.
  const stepNow = now === null ? null : reduced ? Math.floor(now / 60_000) * 60_000 : now
  const nowMinutes = stepNow === null ? null : minutesOfDay(stepNow)
  const presentHour = nowMinutes === null ? null : Math.floor(nowMinutes / 60)

  let handMinute = nowMinutes
  if (focus !== null && focusTask !== null && focusTask.start !== null && stepNow !== null) {
    handMinute = Math.min(
      1440,
      focusTask.start + progress(focusTask, focus, stepNow) * focusTask.minutes,
    )
  }

  // The hand turns by transition, so its angle must never jump back by a whole turn: at midnight
  // the face's angle drops from 517.5 to 157.5, and the hand carries on clockwise past it instead.
  const handRef = useRef<SVGGElement>(null)
  const handAngle = useRef<number | null>(null)
  const handTarget = handMinute === null ? null : angleOf(handMinute)
  useLayoutEffect(() => {
    const hand = handRef.current
    if (hand === null || handTarget === null) return
    let angle = handTarget
    const last = handAngle.current
    if (last !== null) while (angle < last - 300) angle += 360
    handAngle.current = angle
    hand.style.transform = `rotate(${angle.toFixed(3)}deg)`
  }, [handTarget])

  const located = (event: PointerEvent<Element>) => {
    const svg = svgRef.current
    return svg === null ? null : minutesAtPoint(svg, event.clientX, event.clientY)
  }

  // Pointer dragging an arc along the rim; a press without movement selects the task.
  const onArcDown = (task: Task) => (event: PointerEvent<SVGGElement>) => {
    if (event.button !== 0 || task.start === null) return
    const at = located(event)
    event.currentTarget.setPointerCapture(event.pointerId)
    dragState.current = {
      id: task.id,
      offset: at === null ? 0 : at - task.start,
      minutes: task.minutes,
      x0: event.clientX,
      y0: event.clientY,
      moved: false,
    }
  }
  const onArcMove = (event: PointerEvent<SVGGElement>) => {
    const drag = dragState.current
    if (drag === null) return
    if (!drag.moved && Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0) < 5) return
    drag.moved = true
    const at = located(event)
    actions.previewPointer(drag.id, at === null ? null : clampStart(at - drag.offset, drag.minutes))
  }
  const onArcUp = (event: PointerEvent<SVGGElement>) => {
    const drag = dragState.current
    dragState.current = null
    if (drag === null) return
    if (!drag.moved) {
      actions.select(drag.id)
      return
    }
    const at = located(event)
    if (at === null) actions.cancelPointer()
    else actions.place(drag.id, clampStart(at - drag.offset, drag.minutes))
  }
  const onArcCancel = () => {
    dragState.current = null
    actions.cancelPointer()
  }

  const placed = tasks.filter((task) => task.start !== null)
  const done = placed.filter((task) => task.done).length
  const label =
    placed.length === 0
      ? "Today's dial, with no tasks placed yet."
      : `Today's dial: ${placed.length} tasks placed, ${done} done. The list called the day reads them in order.`

  const previewSegments =
    preview !== null && preview.start !== null && previewTask !== null
      ? segments(preview.start, preview.start + previewTask.minutes, INSET, MIN_SPAN)
      : []

  return (
    <div className={styles.dial}>
      <svg
        ref={svgRef}
        className={styles.face}
        viewBox="0 0 1000 1000"
        role="img"
        aria-label={label}
      >
        <circle className={styles.faceDisc} cx={C} cy={C} r={WAKE_EDGE.inner - 8} />
        <path
          className={styles.trackWake}
          d={arcPath(C, BANDS.wake.mid, WAKE_FROM, WAKE_TO)}
          strokeWidth={BANDS.wake.width}
        />
        <path
          className={styles.trackNight}
          d={arcPath(C, BANDS.night.mid, WAKE_TO, WAKE_FROM + 360)}
          strokeWidth={BANDS.night.width}
        />
        <g className={styles.edge}>
          <path d={arcPath(C, WAKE_EDGE.outer, WAKE_FROM, WAKE_TO)} />
          <path d={arcPath(C, WAKE_EDGE.inner, WAKE_FROM, WAKE_TO)} />
          <path d={arcPath(C, NIGHT_EDGE.outer, WAKE_TO, WAKE_FROM + 360)} />
          <path d={arcPath(C, NIGHT_EDGE.inner, WAKE_TO, WAKE_FROM + 360)} />
          {[WAKE_FROM, WAKE_TO].map((angle) => {
            const [ax, ay] = point(C, NIGHT_EDGE.outer, angle)
            const [bx, by] = point(C, WAKE_EDGE.outer, angle)
            const [cx, cy] = point(C, WAKE_EDGE.inner, angle)
            const [dx, dy] = point(C, NIGHT_EDGE.inner, angle)
            return (
              <g key={angle}>
                <line x1={ax} y1={ay} x2={bx} y2={by} />
                <line x1={cx} y1={cy} x2={dx} y2={dy} />
              </g>
            )
          })}
        </g>

        <g className={styles.ticks}>
          {HOURS.map((hour) => {
            const angle = angleOf(hour * 60)
            const night = hour < 7 || hour > 23
            const from = night ? NIGHT_EDGE.outer : WAKE_EDGE.outer
            const [x1, y1] = point(C, from + 6, angle)
            const [x2, y2] = point(C, from + (hour % 6 === 0 ? 22 : 14), angle)
            return <line key={hour} x1={x1} y1={y1} x2={x2} y2={y2} />
          })}
        </g>

        <g aria-hidden="true">
          {HOURS.map((hour) => {
            const [x, y] = point(C, NUMERAL_R, angleOf(hour * 60))
            const night = hour < 7 || hour >= 23
            return (
              <text
                key={hour}
                x={x}
                y={y}
                className={styles.numeral}
                data-night={night ? "" : undefined}
                data-present={hour === presentHour ? "" : undefined}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {hour}
              </text>
            )
          })}
        </g>

        {placed.map((task) => {
          const start = task.start ?? 0
          const pieces = segments(start, start + task.minutes, INSET, MIN_SPAN)
          const isFocus = focusTask?.id === task.id
          const share = isFocus
            ? handMinute === null
              ? 0
              : (handMinute - start) / task.minutes
            : progress(task, null, null)
          const swept =
            task.done || share <= 0
              ? []
              : sweptSegments(start, task.minutes, share, INSET, MIN_SPAN)
          const grows = growing.includes(task.id)
          return (
            <g
              key={`${task.id}-${start}`}
              className={styles.arc}
              data-done={task.done ? "" : undefined}
              data-moving={preview?.id === task.id && preview.start !== null ? "" : undefined}
              onPointerDown={onArcDown(task)}
              onPointerMove={onArcMove}
              onPointerUp={onArcUp}
              onPointerCancel={onArcCancel}
            >
              {pieces.map((piece) => {
                const band = BANDS[piece.band]
                return (
                  <path
                    key={piece.a0}
                    className={styles.arcFill}
                    d={arcPath(C, band.mid, piece.a0, piece.a1)}
                    strokeWidth={band.width}
                    pathLength={1}
                    data-grow={grows ? "" : undefined}
                    onAnimationEnd={() => onGrown(task.id)}
                  />
                )
              })}
              {swept.map((piece) => {
                const band = BANDS[piece.band]
                return (
                  <path
                    key={`s${piece.a0}`}
                    className={styles.arcSwept}
                    data-grow={grows ? "" : undefined}
                    d={arcPath(C, band.mid, piece.a0, piece.a1)}
                    strokeWidth={band.width}
                    pathLength={1}
                  />
                )
              })}
              {task.id === selectedId
                ? pieces.map((piece) => {
                    const edge = piece.band === "wake" ? WAKE_EDGE : NIGHT_EDGE
                    return (
                      <path
                        key={`o${piece.a0}`}
                        className={styles.arcOutline}
                        d={sectorPath(C, edge.inner - 7, edge.outer + 7, piece.a0, piece.a1)}
                      />
                    )
                  })
                : null}
            </g>
          )
        })}

        {previewSegments.map((piece) => {
          const edge = piece.band === "wake" ? WAKE_EDGE : NIGHT_EDGE
          return (
            <path
              key={`p${piece.a0}`}
              className={styles.preview}
              data-clash={previewClash ? "" : undefined}
              d={sectorPath(C, edge.inner, edge.outer, piece.a0, piece.a1)}
            />
          )
        })}

        {handMinute === null ? null : (
          <g ref={handRef} className={styles.hand} data-step={reduced ? "" : undefined}>
            <line
              className={styles.handHalo}
              x1={C}
              y1={C - WAKE_EDGE.inner + 14}
              x2={C}
              y2={C - HAND_TIP_R + 6}
            />
            <line
              className={styles.handLine}
              x1={C}
              y1={C - WAKE_EDGE.inner + 14}
              x2={C}
              y2={C - HAND_TIP_R + 6}
            />
            <circle className={styles.handTip} cx={C} cy={C - HAND_TIP_R} r={7} />
          </g>
        )}
      </svg>
      <div className={styles.center}>{children}</div>
    </div>
  )
}
