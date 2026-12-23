/** The geometry of the ring: the waking hours once around, starting at the top. */
import { DAY_END, DAY_START } from "@/lib/tide/plan"

/** The middle of the band the tasks sit on, in the units of the drawing. */
export const RADIUS = 256
export const BAND = 56

const SPAN = DAY_END - DAY_START

/** The angle of a time of day, clockwise from the start of the day. */
export const angleOf = (minutes: number) => ((minutes - DAY_START) / SPAN) * 360

/** The time of day at an angle. */
export const minutesOf = (angle: number) => DAY_START + ((((angle % 360) + 360) % 360) / 360) * SPAN

/** The shortest way round from one angle to another. */
export const shortest = (angle: number) => ((((angle + 180) % 360) + 360) % 360) - 180

const point = (angle: number, radius: number) => {
  const radians = ((angle - 90) * Math.PI) / 180
  return `${(Math.cos(radians) * radius).toFixed(2)} ${(Math.sin(radians) * radius).toFixed(2)}`
}

/** An arc from one time to another, with a small gap left at each end. */
export const arcPath = (start: number, duration: number, radius = RADIUS, gap = 0.5) => {
  const from = angleOf(start) + gap
  const to = angleOf(start + duration) - gap
  return `M${point(from, radius)} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(to, radius)}`
}
