import {
  IconBallVolleyball,
  IconBubbleText,
  IconBulb,
  IconCheck,
  IconMail,
  IconToolsKitchen2,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import type { CSSProperties } from "react"

import type { CategoryId } from "../../tide/data"

import styles from "./vision.module.css"

const rounded = localFont({
  src: "../../../node_modules/@fontsource-variable/baloo-2/files/baloo-2-latin-wght-normal.woff2",
  variable: "--font-rounded",
  weight: "400 800",
})

/** The class names of this vision, with its typeface on every themed root. */
export const c: Readonly<Record<string, string>> = {
  ...styles,
  theme: `${styles["theme"]} ${rounded.variable}`,
}

const ICONS = {
  deep: IconBulb,
  meet: IconBubbleText,
  admin: IconMail,
  move: IconBallVolleyball,
  home: IconToolsKitchen2,
} as const

export const symbol = (category: CategoryId, size: number) => {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={2.2} />
}

/** How wide a pebble is, in pixels: twice the time is twice the area, not twice the width. */
export const widthOf = (minutes: number) => Math.round(20 + Math.sqrt(minutes) * 7.6)

export const HEIGHT_RATIO = 0.82

/** No two pebbles are quite alike, but each keeps its own shape. */
const SHAPES = [
  "56% 44% 48% 52% / 58% 54% 46% 42%",
  "46% 54% 55% 45% / 52% 60% 40% 48%",
  "52% 48% 42% 58% / 46% 52% 48% 54%",
  "60% 40% 52% 48% / 54% 46% 54% 46%",
] as const

const shapeOf = (seed: string) => {
  let sum = 0
  for (const letter of seed) sum += letter.codePointAt(0) ?? 0
  return SHAPES[sum % SHAPES.length] ?? SHAPES[0]
}

export function Pebble({
  category,
  minutes,
  seed,
  done = false,
  scale = 1,
  className = "",
}: {
  readonly category: CategoryId
  readonly minutes: number
  readonly seed: string
  readonly done?: boolean
  readonly scale?: number
  readonly className?: string | undefined
}) {
  const width = Math.round(widthOf(minutes) * scale)
  const style: CSSProperties = {
    width,
    height: Math.round(width * HEIGHT_RATIO),
    borderRadius: shapeOf(seed),
  }
  return (
    <span className={`${c["pebble"]} ${className}`} data-category={category} style={style}>
      {symbol(category, Math.round(Math.min(30, width * 0.38)))}
      {done ? (
        <span className={c["pebbleDone"]}>
          <IconCheck aria-hidden="true" size={13} stroke={4} />
        </span>
      ) : null}
    </span>
  )
}

/** The small pebble that marks a category in the form. */
export const mark = (category: CategoryId) => (
  <span className={`${c["pebble"]} ${c["markPebble"]}`} data-category={category}>
    {symbol(category, 15)}
  </span>
)
