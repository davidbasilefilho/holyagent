import { createContext, useContext } from "react"

import type { TaskTag } from "../../_tide/data"
import { TAG_LABELS } from "../../_tide/data"
import { TAG_CODES, type CssVars } from "./lib"

import styles from "./ui.module.css"

/** The element popups render into, so they inherit the palette and fonts set on the vision's root. */
const PortalRoot = createContext<HTMLElement | null>(null)
export const PortalRootProvider = PortalRoot.Provider

export function usePortalRoot(): HTMLElement | null {
  return useContext(PortalRoot)
}

/** Joins the class names that are set. */
export function cx(...names: readonly (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ")
}

const TAG_CLASS: Readonly<Record<TaskTag, string>> = {
  deep: "tagDeep",
  meeting: "tagMeeting",
  admin: "tagAdmin",
  personal: "tagPersonal",
  learning: "tagLearning",
}

/** The class that draws a tag's fill pattern. */
export function tagClass(tag: TaskTag): string | undefined {
  return styles[TAG_CLASS[tag]]
}

const BAR_CELLS = "░".repeat(200)
const BAR_FILL = "█".repeat(200)

/** A character-block bar as wide as its container; `fraction` runs from 0 to 1. */
export function FluidBar({ fraction }: { readonly fraction: number }) {
  const clamped = Math.min(1, Math.max(0, fraction))
  const style: CssVars = { "--fill": `${clamped * 100}%` }
  return (
    <span className={styles.fluid} aria-hidden="true">
      {BAR_CELLS}
      <span className={styles.fluidFill} style={style} data-full={clamped >= 1 ? "" : undefined}>
        {BAR_FILL}
      </span>
    </span>
  )
}

/** A small square filled with a tag's pattern. */
export function TagSwatch({ tag }: { readonly tag: TaskTag }) {
  return <span aria-hidden="true" className={cx(styles.swatch, tagClass(tag))} />
}

/** A tag's code with its pattern: "▨ MEET". Screen readers get the full name. */
export function TagLabel({ tag }: { readonly tag: TaskTag }) {
  return (
    <>
      <TagSwatch tag={tag} />
      <span aria-hidden="true">{TAG_CODES[tag]}</span>
      <span className={styles.srOnly}>{TAG_LABELS[tag]}</span>
    </>
  )
}
