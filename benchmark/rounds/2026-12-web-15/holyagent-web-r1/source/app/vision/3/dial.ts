import { DAY_LENGTH, DAY_START, type Minute, type Task } from "../../tide/data"

/** The dial is drawn on a square of this size with its middle at 0, 0. */
export const SIZE = 640
export const RING = { inner: 204, outer: 266, middle: 235 }

/** The night between midnight and six takes a narrow gap at the top of the unturned ring. */
const NIGHT = 12
const WAKING = 360 - NIGHT

/** The angle of a moment on the ring, in degrees clockwise from the top. */
export const angleOf = (minute: Minute) => NIGHT / 2 + ((minute - DAY_START) / DAY_LENGTH) * WAKING

/** The moment under a point given from the middle of the ring that is turned by `turn` degrees. */
export const minuteOf = (x: number, y: number, turn: number) => {
  const angle = (Math.atan2(x, -y) * 180) / Math.PI - turn
  const share = ((((angle % 360) + 360) % 360) - NIGHT / 2) / WAKING
  return DAY_START + Math.min(1, Math.max(0, share)) * DAY_LENGTH
}

const point = (radius: number, angle: number) => {
  const radians = (angle * Math.PI) / 180
  return `${(radius * Math.sin(radians)).toFixed(2)} ${(-radius * Math.cos(radians)).toFixed(2)}`
}

/** An arc along a circle, clockwise. */
export const arc = (radius: number, from: number, to: number) =>
  `M${point(radius, from)}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(radius, to)}`

/** The outline of a piece of the ring. */
export const sector = (from: number, to: number, inner = RING.inner, outer = RING.outer) => {
  const large = to - from > 180 ? 1 : 0
  return `M${point(outer, from)}A${outer} ${outer} 0 ${large} 1 ${point(outer, to)}L${point(inner, to)}A${inner} ${inner} 0 ${large} 0 ${point(inner, from)}Z`
}

/** The turn nearest to the present one that points the same way as `goal`. */
export const nearestTurn = (present: number, goal: number) => {
  const difference = ((((goal - present) % 360) + 540) % 360) - 180
  return Math.abs(difference) < 0.01 ? present : present + difference
}

/** The turn that brings the middle of a scheduled task to the top. */
export const turnTo = ({ start, duration }: Task) => -angleOf((start ?? DAY_START) + duration / 2)
