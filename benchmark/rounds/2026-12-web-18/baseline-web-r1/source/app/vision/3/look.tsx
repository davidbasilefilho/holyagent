import { IconBulb, IconHome, IconInbox, IconRun, IconUsers } from "@tabler/icons-react"
import localFont from "next/font/local"

import { type CategoryId, DAY_END, DAY_START } from "../../tide/data"

import styles from "./vision.module.css"

const geometric = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  variable: "--font-geometric",
  weight: "100 900",
})

/** The class names of this vision, with its typeface on every themed root. */
export const c: Readonly<Record<string, string>> = {
  ...styles,
  theme: `${styles["theme"]} ${geometric.variable}`,
}

const ICONS = {
  deep: IconBulb,
  meet: IconUsers,
  admin: IconInbox,
  move: IconRun,
  home: IconHome,
} as const

export const mark = (category: CategoryId, size = 18) => {
  const Icon = ICONS[category]
  return (
    <Icon className={c["icon"]} data-tone={category} aria-hidden="true" size={size} stroke={1.8} />
  )
}

// The geometry of the ring, in the units of its drawing

/** The drawing is a square of this side, with the ring around its middle. */
export const SIDE = 640
export const CENTER = SIDE / 2
export const OUTER = 262
export const INNER = 214
export const MIDDLE = (OUTER + INNER) / 2

/** The waking hours take all of the ring but a gap for the night. */
const SWEEP = 330

/** The angle of a minute of the day, clockwise from the top, before the ring is turned. */
export const angleOf = (minute: number) =>
  ((minute - DAY_START) / (DAY_END - DAY_START) - 0.5) * SWEEP

/** The minute under an angle; an angle in the gap gives the end of the day it is nearer to. */
export const minuteOf = (angle: number) => {
  const turned = ((((angle + 180) % 360) + 360) % 360) - 180
  const minute = (turned / SWEEP + 0.5) * (DAY_END - DAY_START) + DAY_START
  return Math.min(DAY_END, Math.max(DAY_START, minute))
}

/** Rounded, so the server and the browser write the same drawing. */
export const round = (value: number) => Math.round(value * 100) / 100

const point = (radius: number, angle: number) => {
  const radians = ((angle - 90) * Math.PI) / 180
  return `${round(CENTER + radius * Math.cos(radians))},${round(CENTER + radius * Math.sin(radians))}`
}

/** A piece of the ring between two angles, with its corners softened. */
export const sector = (from: number, to: number, inner = INNER, outer = OUTER) => {
  const span = Math.max(0.01, to - from)
  const corner = Math.min(9, ((span * Math.PI) / 180) * inner * 0.45)
  const inset = (radius: number) => ((corner / radius) * 180) / Math.PI
  const large = span > 180 ? 1 : 0
  const [out, inn] = [inset(outer), inset(inner)]
  return [
    `M${point(outer, from + out)}`,
    `A${outer},${outer} 0 ${large} 1 ${point(outer, to - out)}`,
    `Q${point(outer, to)} ${point(outer - corner, to)}`,
    `L${point(inner + corner, to)}`,
    `Q${point(inner, to)} ${point(inner, to - inn)}`,
    `A${inner},${inner} 0 ${large} 0 ${point(inner, from + inn)}`,
    `Q${point(inner, from)} ${point(inner + corner, from)}`,
    `L${point(outer - corner, from)}`,
    `Q${point(outer, from)} ${point(outer, from + out)}`,
    "Z",
  ].join(" ")
}
