import localFont from "next/font/local"

import { type CategoryId, DAY_START, STEP } from "../../tide/data"

import styles from "./vision.module.css"

const wide = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
  variable: "--font-wide",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
})

const tight = localFont({
  src: "../../../node_modules/@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2",
  variable: "--font-tight",
  weight: "1 1000",
})

const typed = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2",
      weight: "700",
    },
  ],
  variable: "--font-typed",
})

/** The class names of this vision, with its typefaces on every themed root. */
export const c: Readonly<Record<string, string>> = {
  ...styles,
  theme: `${styles["theme"]} ${wide.variable} ${tight.variable} ${typed.variable}`,
}

const SHAPES = {
  deep: <circle cx="8" cy="8" r="7" />,
  meet: <rect x="1.5" y="1.5" width="13" height="13" />,
  admin: <path d="M8 1 15.5 14.5H.5Z" />,
  move: <path d="M8 0 16 8 8 16 0 8Z" />,
  home: <path d="M5 1h6v4h4v6h-4v4H5v-4H1V5h4Z" />,
} as const

/** A small black shape for a category, told apart by its outline alone. */
export const mark = (category: CategoryId) => (
  <svg className={c["shape"]} viewBox="0 0 16 16" aria-hidden="true">
    {SHAPES[category]}
  </svg>
)

/** Slots of a quarter of an hour. */
export const slotsOf = (minutes: number) => Math.round(minutes / STEP)
export const punchedOf = (minutes: number) => Math.floor(minutes / STEP + 0.001)

/** A run of slots within one hour, in the terms of the card: a row, a first column and a count. */
export interface Segment {
  readonly row: number
  readonly column: number
  readonly count: number
  /** How many slots of the run come before this piece. */
  readonly before: number
}

/** Cuts a run of slots at the end of each row of the card. */
export const segments = (start: number, minutes: number) => {
  const first = Math.round((start - DAY_START) / STEP)
  const total = slotsOf(minutes)
  const pieces: Array<Segment> = []
  for (let before = 0; before < total;) {
    const slot = first + before
    const column = slot % 4
    const count = Math.min(4 - column, total - before)
    pieces.push({ row: Math.floor(slot / 4), column, count, before })
    before += count
  }
  return pieces
}
