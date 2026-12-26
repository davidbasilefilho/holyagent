import {
  IconFeather,
  IconHome,
  IconMailOpened,
  IconMessages,
  IconSwimming,
} from "@tabler/icons-react"
import localFont from "next/font/local"

import type { CategoryId } from "../../tide/data"

import styles from "./vision.module.css"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  variable: "--font-serif",
  weight: "200 900",
})

const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/cabin/files/cabin-latin-wght-normal.woff2",
  variable: "--font-humanist",
  weight: "400 700",
})

/** The class names of this vision, with its typefaces on every themed root. */
export const c: Readonly<Record<string, string>> = {
  ...styles,
  theme: `${styles["theme"]} ${serif.variable} ${sans.variable}`,
}

const ICONS = {
  deep: IconFeather,
  meet: IconMessages,
  admin: IconMailOpened,
  move: IconSwimming,
  home: IconHome,
} as const

export const mark = (category: CategoryId) => {
  const Icon = ICONS[category]
  return (
    <Icon
      className={c["icon"]}
      data-category={category}
      aria-hidden="true"
      size={18}
      stroke={1.6}
    />
  )
}
