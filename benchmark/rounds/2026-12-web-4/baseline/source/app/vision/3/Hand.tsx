"use client"

import { useEffect, useRef } from "react"

import { useNow } from "../../../lib/tide/store"
import { DAY_MINUTES } from "../../../lib/tide/data"
import { angleOf, sectorPath, DAY_BAND } from "./geometry"
import styles from "./dial.module.css"

/** The focus session the hand sweeps, or null when it rests at the present. */
export interface Sweep {
  readonly start: number
  readonly duration: number
  /** Focused time banked before the running session, in milliseconds. */
  readonly bankedMs: number
  /** Epoch start of the running session, or null while paused. */
  readonly startedAt: number | null
}

const SEAM = 0.35
const TRAVEL_MS = 1100
const HAND_INNER = 300
const HAND_OUTER = DAY_BAND.outer + 22

function targetMinute(sweep: Sweep | null, dayStart: number, now: number): number {
  if (!sweep) return Math.min(DAY_MINUTES, Math.max(0, (now - dayStart) / 60_000))
  const running = sweep.startedAt === null ? 0 : Math.max(0, now - sweep.startedAt)
  const focused = Math.min(sweep.duration * 60_000, sweep.bankedMs + running)
  return sweep.start + focused / 60_000
}

function shadowPath(sweep: Sweep, minute: number): string {
  const a0 = angleOf(sweep.start) + SEAM
  const end = angleOf(sweep.start + sweep.duration) - SEAM
  const a1 = Math.min(end, angleOf(Math.max(sweep.start, minute)))
  return a1 - a0 > 0.05 ? sectorPath(a0, a1, { inset: 2 }) : ""
}

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}

/**
 * The hand: it rests at the present moment, and when focus runs on a task it sweeps a shadow over
 * that task's arc from its start. It moves continuously on animation frames, or steps once a
 * minute when motion is reduced.
 */
export function Hand({
  sweep,
  dayStart,
  reduced,
}: {
  readonly sweep: Sweep | null
  readonly dayStart: number
  readonly reduced: boolean
}) {
  const handRef = useRef<SVGGElement>(null)
  const shadowRef = useRef<SVGPathElement>(null)
  const latest = useRef({ sweep, dayStart })
  const minuteNow = useNow(60_000)

  useEffect(() => {
    latest.current = { sweep, dayStart }
  })

  useEffect(() => {
    if (reduced) return
    let frame = 0
    let key = ""
    let shown: number | null = null
    let from = 0
    let began = 0
    let settled = true
    const loop = (time: number) => {
      const { sweep: current, dayStart: start } = latest.current
      const target = targetMinute(current, start, Date.now())
      const nextKey = current ? `${current.start}:${current.duration}` : "now"
      if (nextKey !== key) {
        key = nextKey
        settled = shown === null
        from = shown ?? target
        began = time
      }
      let minute = target
      let swept = target
      if (!settled) {
        const elapsed = time - began
        if (!current) {
          // Back to the present.
          const t = Math.min(1, elapsed / TRAVEL_MS)
          minute = from + (target - from) * easeInOut(t)
          settled = t >= 1
        } else if (elapsed < TRAVEL_MS) {
          // First to the beginning of the task's arc, with nothing swept yet…
          minute = from + (current.start - from) * easeInOut(elapsed / TRAVEL_MS)
          swept = current.start
        } else {
          // …then across the part already focused, the shadow following the hand.
          const share = (target - current.start) / Math.max(1, current.duration)
          const span = 250 + share * 900
          const t = Math.min(1, (elapsed - TRAVEL_MS) / span)
          minute = current.start + (target - current.start) * (1 - (1 - t) ** 3)
          swept = minute
          settled = t >= 1
        }
      }
      shown = minute
      handRef.current?.setAttribute("transform", `rotate(${angleOf(minute).toFixed(3)})`)
      const shadow = shadowRef.current
      if (shadow && current) shadow.setAttribute("d", shadowPath(current, swept))
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [reduced])

  // With motion reduced, the hand is drawn where it stood at the turn of the minute.
  const stepped =
    reduced && minuteNow !== null
      ? Math.floor(targetMinute(sweep, dayStart, Math.floor(minuteNow / 60_000) * 60_000))
      : null
  const steppedSweep =
    reduced && sweep && minuteNow !== null
      ? Math.floor(targetMinute(sweep, dayStart, minuteNow))
      : null

  return (
    <g aria-hidden="true" className={styles.handLayer}>
      {sweep ? (
        <path
          ref={shadowRef}
          className={styles.shadow}
          d={steppedSweep !== null ? shadowPath(sweep, steppedSweep) : undefined}
        />
      ) : null}
      <g
        ref={handRef}
        className={styles.hand}
        transform={
          steppedSweep !== null
            ? `rotate(${angleOf(steppedSweep)})`
            : stepped !== null
              ? `rotate(${angleOf(stepped)})`
              : undefined
        }
      >
        <line x1={0} y1={-HAND_INNER} x2={0} y2={-HAND_OUTER} />
        <circle cx={0} cy={-HAND_INNER} r={5.5} />
      </g>
    </g>
  )
}
