import type { Task } from "../../tide/data"
import { clamp, DAY_LENGTH, DAY_START, dayShare } from "../../tide/time"

// The geometry of the ring, in the units of its drawing. Angles are degrees clockwise from the top.

export const SIZE = 640
export const CENTER = SIZE / 2
export const RADIUS = 236
export const THICKNESS = 50

/** The day takes most of the ring; the gap at the bottom is the night. */
const SWEEP = 330
const DAWN = 180 + (360 - SWEEP) / 2

export const angleOf = (minute: number) => DAWN + dayShare(minute) * SWEEP

export const pointAt = (angle: number, radius: number) => {
  const turn = (angle * Math.PI) / 180
  return { x: CENTER + radius * Math.sin(turn), y: CENTER - radius * Math.cos(turn) }
}

const at = (angle: number, radius: number) => {
  const { x, y } = pointAt(angle, radius)
  return `${x.toFixed(2)},${y.toFixed(2)}`
}

/** An arc from one angle to another, for a stroke. */
export const arcPath = (from: number, to: number, radius: number) =>
  `M${at(from, radius)} A${radius},${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to, radius)}`

/** The outline of a stretch of the ring. */
export const slotPath = (from: number, to: number) => {
  const outer = RADIUS + THICKNESS / 2
  const inner = RADIUS - THICKNESS / 2
  const large = to - from > 180 ? 1 : 0
  return `M${at(from, outer)} A${outer},${outer} 0 ${large} 1 ${at(to, outer)} L${at(to, inner)} A${inner},${inner} 0 ${large} 0 ${at(from, inner)} Z`
}

/** The angles a task takes, with a hair of space to its neighbors. */
export const anglesOf = (start: number, minutes: number) => ({
  from: angleOf(start) + 0.35,
  to: angleOf(start + minutes) - 0.35,
})

/** The turn that brings a task to the top, by the shortest way from the present turn. */
export const turnTo = (task: Pick<Task, "start" | "minutes"> | undefined, present: number) => {
  if (task === undefined || task.start === null) return present
  const wanted = -angleOf(task.start + task.minutes / 2)
  return wanted + Math.round((present - wanted) / 360) * 360
}

/** The minute under a point of the screen, or undefined inside or outside of the ring. */
export const minuteAt = (box: DOMRect, x: number, y: number, turn: number, anywhere = false) => {
  const dx = x - (box.left + box.width / 2)
  const dy = y - (box.top + box.height / 2)
  const radius = (Math.hypot(dx, dy) / box.width) * SIZE
  if (!anywhere && (radius < 150 || radius > CENTER + 12)) return undefined
  const angle = (Math.atan2(dx, -dy) * 180) / Math.PI - turn - DAWN
  const along = ((angle % 360) + 360) % 360
  // The gap belongs to the end of the day that is closer.
  const share = along > SWEEP ? (along < (SWEEP + 360) / 2 ? 1 : 0) : along / SWEEP
  return DAY_START + clamp(share, 0, 1) * DAY_LENGTH
}
