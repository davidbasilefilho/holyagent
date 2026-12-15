/**
 * The geometry of the Moonpool dial: the day window wraps around a circle, with a small gap at
 * the top where the end of the day meets its start. Angles are degrees clockwise from the top.
 */

import { DAY_END_MIN, DAY_START_MIN, type TaskTag } from "../../_tide/data"
import { clamp } from "../../_tide/time"

/** Tag colors, validated as a categorical set on the deep ocean ground. */
export const TAG_COLOR: Readonly<Record<TaskTag, string>> = {
  deep: "#22a8c8",
  meeting: "#c4961c",
  admin: "#9887ef",
  personal: "#22b27a",
  learning: "#4a86e8",
}

/** The coral that marks the task the focus timer is on. */
export const ACTIVE_COLOR = "#ff7f6e"

export const VIEW = 600
export const CENTER = VIEW / 2

/** Radii of the dial's rings, in view units. */
export const RADIUS = {
  hourLabel: 277,
  tickOuter: 266,
  tickInner: 257,
  sweep: 246,
  tasks: 212,
  trail: 176,
  handInner: 166,
} as const

/** The thickness of the task band. */
export const BAND = 30
export const LANE_GAP = 3

const GAP_DEG = 14
export const START_DEG = GAP_DEG / 2
export const END_DEG = 360 - GAP_DEG / 2
const SPAN_DEG = END_DEG - START_DEG
export const WINDOW_MIN = DAY_END_MIN - DAY_START_MIN

export function minuteToDeg(minute: number): number {
  const within = clamp(minute, DAY_START_MIN, DAY_END_MIN)
  return START_DEG + ((within - DAY_START_MIN) / WINDOW_MIN) * SPAN_DEG
}

/** The minute at an angle. The gap at the top belongs to whichever end of the day is nearer. */
export function degToMinute(deg: number): number {
  const wrapped = ((deg % 360) + 360) % 360
  if (wrapped <= START_DEG) return DAY_START_MIN
  if (wrapped >= END_DEG) return DAY_END_MIN
  return DAY_START_MIN + ((wrapped - START_DEG) / SPAN_DEG) * WINDOW_MIN
}

export function polar(radius: number, deg: number, center: number = CENTER) {
  const rad = (deg * Math.PI) / 180
  return { x: center + radius * Math.sin(rad), y: center - radius * Math.cos(rad) }
}

/** Where a viewport point sits on a dial, as the minute it points at; null off the dial. */
export function minuteAtPoint(svg: SVGSVGElement, clientX: number, clientY: number): number | null {
  const rect = svg.getBoundingClientRect()
  if (rect.width === 0) return null
  const scale = VIEW / rect.width
  const dx = (clientX - (rect.left + rect.width / 2)) * scale
  const dy = (clientY - (rect.top + rect.height / 2)) * scale
  const distance = Math.hypot(dx, dy)
  if (distance > CENTER + 12 || distance < 40) return null
  const deg = (Math.atan2(dx, -dy) * 180) / Math.PI
  return degToMinute(deg)
}

/** The path `d` of a thin arc along a ring, for tracks and tick paths. */
export function arcPath(radius: number, fromMin: number, toMin: number): string {
  const from = polar(radius, minuteToDeg(fromMin))
  const to = polar(radius, minuteToDeg(toMin))
  const large = minuteToDeg(toMin) - minuteToDeg(fromMin) > 180 ? 1 : 0
  return `M${from.x.toFixed(2)} ${from.y.toFixed(2)}A${radius} ${radius} 0 ${large} 1 ${to.x.toFixed(2)} ${to.y.toFixed(2)}`
}

/**
 * An arc drawn as a dash on a full circle, so it can draw in with `stroke-dashoffset`.
 * The circle is rotated so its path starts `pad` units before the dash, which keeps the round
 * cap of the dash from ever touching the seam of the path.
 */
export interface RingArc {
  readonly rotate: number
  /** The dash length for a full arc. */
  readonly length: number
  /** The gap that follows a dash: two circuits, so the pattern never repeats on the circle. */
  readonly gap: number
  /** The dash offset that hides the arc, and the one that shows it. */
  readonly hidden: number
  readonly shown: number
  /** The length of the arc before the caps are taken off. */
  readonly trueLength: number
  /** What the round caps add on each side. */
  readonly inset: number
}

export function ringArc(
  radius: number,
  fromMin: number,
  toMin: number,
  width: number,
  round: boolean = true,
): RingArc {
  const circumference = 2 * Math.PI * radius
  const unit = circumference / 360
  const startDeg = minuteToDeg(fromMin)
  const endDeg = minuteToDeg(toMin)
  const trueLength = Math.max(0, (endDeg - startDeg) * unit)
  const inset = round ? width / 2 : 0
  const length = Math.max(0.01, trueLength - 2 * inset)
  const pad = width
  const rotate = startDeg + inset / unit - pad / unit - 90
  return {
    rotate,
    length,
    gap: 2 * circumference,
    hidden: length + width,
    shown: -pad,
    trueLength,
    inset,
  }
}

/** The dash that covers `share` (0 to 1) of an arc, measured from its start. */
export function arcShare(arc: RingArc, share: number): number {
  const covered = clamp(share, 0, 1) * arc.trueLength - 2 * arc.inset
  return share <= 0 ? 0 : Math.max(0.01, Math.min(arc.length, covered))
}

/** The lane an overlapping task takes inside the band: the radius and the width of the lane. */
export function laneRing(lane: number, lanes: number): { radius: number; width: number } {
  const width = (BAND - LANE_GAP * (lanes - 1)) / lanes
  const outer = RADIUS.tasks + BAND / 2
  const radius = outer - width / 2 - lane * (width + LANE_GAP)
  return { radius, width }
}

/** Free start for a task of a given length: the first slot at or after `from` that is clear. */
export function firstFreeSlot(
  busy: readonly { readonly start: number; readonly end: number }[],
  durationMin: number,
  from: number,
): number {
  const latest = DAY_END_MIN - durationMin
  const begin = Math.min(latest, Math.max(DAY_START_MIN, Math.ceil(from / 15) * 15))
  for (let start = begin; start <= latest; start += 15) {
    if (busy.every((slot) => start + durationMin <= slot.start || start >= slot.end)) return start
  }
  return begin
}
