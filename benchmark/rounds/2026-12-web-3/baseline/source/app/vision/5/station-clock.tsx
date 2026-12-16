"use client"

import { useEffect, useRef } from "react"

import { formatClock, minuteOfDay, useNow, usePrefersReducedMotion } from "../../../lib/tide"
import styles from "./signal.module.css"

const HOUR_MARKS = Array.from({ length: 12 }, (_, index) => index * 30)
const MINUTE_MARKS = Array.from({ length: 60 }, (_, index) => index * 6).filter((angle) => angle % 30 !== 0)

/**
 * A railway station clock. The minute hand jumps once a minute; the red second hand sweeps round in
 * 58.5 seconds and rests at twelve until the minute turns, as station clocks do. With reduced motion
 * it ticks once a second instead.
 */
export function StationClock({ className }: { readonly className?: string }) {
  const now = useNow("minute")
  const reduced = usePrefersReducedMotion()
  const secondRef = useRef<SVGGElement>(null)

  useEffect(() => {
    const hand = secondRef.current
    if (!hand) return
    let frame = 0
    let interval: ReturnType<typeof setInterval> | undefined
    const draw = () => {
      const date = new Date()
      const ms = date.getSeconds() * 1000 + date.getMilliseconds()
      const angle = reduced ? date.getSeconds() * 6 : Math.min(ms / 58_500, 1) * 360
      hand.setAttribute("transform", `rotate(${angle.toFixed(2)} 50 50)`)
      hand.style.visibility = "visible"
    }
    if (reduced) {
      draw()
      interval = setInterval(draw, 200)
    } else {
      const loop = () => {
        draw()
        frame = requestAnimationFrame(loop)
      }
      frame = requestAnimationFrame(loop)
    }
    return () => {
      cancelAnimationFrame(frame)
      if (interval !== undefined) clearInterval(interval)
    }
  }, [reduced])

  const minute = now === null ? null : minuteOfDay(now)
  const hourAngle = minute === null ? 0 : ((Math.floor(minute) % 720) / 720) * 360
  const minuteAngle = minute === null ? 0 : (Math.floor(minute) % 60) * 6

  return (
    <svg
      className={`${styles.clock} ${className ?? ""}`}
      viewBox="0 0 100 100"
      role="img"
      aria-label={minute === null ? "Station clock" : `Station clock, ${formatClock(minute)}`}
    >
      <circle cx="50" cy="50" r="48.5" className={styles.clockRim} />
      <circle cx="50" cy="50" r="45" className={styles.clockFace} />
      {MINUTE_MARKS.map((angle) => (
        <rect key={angle} x="49.4" y="7" width="1.2" height="4" className={styles.clockMark} transform={`rotate(${angle} 50 50)`} />
      ))}
      {HOUR_MARKS.map((angle) => (
        <rect key={angle} x="48.2" y="7" width="3.6" height="12" className={styles.clockMark} transform={`rotate(${angle} 50 50)`} />
      ))}
      <g className={styles.clockHands} data-ready={minute === null ? undefined : ""}>
        <rect x="46.8" y="24" width="6.4" height="35" className={styles.clockHand} transform={`rotate(${hourAngle} 50 50)`} />
        <rect x="47.7" y="9" width="4.6" height="50" className={styles.clockHand} transform={`rotate(${minuteAngle} 50 50)`} />
      </g>
      <g ref={secondRef} className={styles.clockSecond}>
        <rect x="49.25" y="20" width="1.5" height="46" />
        <circle cx="50" cy="20" r="5.6" />
      </g>
      <circle cx="50" cy="50" r="1.6" className={styles.clockPin} />
    </svg>
  )
}
