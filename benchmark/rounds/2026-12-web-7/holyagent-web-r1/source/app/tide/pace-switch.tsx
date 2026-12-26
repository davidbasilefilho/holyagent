"use client"

import { Switch } from "@base-ui/react/switch"
import { useId } from "react"

import { FAST_PACE, type Planner } from "./use-planner"

import styles from "./tide.module.css"

/** Lets a minute of the day pass each second while the timer runs, to watch it cross the timeline. */
export function PaceSwitch({
  planner,
  className,
}: {
  readonly planner: Planner
  readonly className: string | undefined
}) {
  const id = useId()
  return (
    <label htmlFor={id} className={`${styles.pace} ${className}`}>
      <Switch.Root
        id={id}
        checked={planner.pace !== 1}
        onCheckedChange={(fast) => planner.setPace(fast ? FAST_PACE : 1)}
        data-part="switch"
      >
        <Switch.Thumb data-part="thumb" />
      </Switch.Root>
      Demo speed: 1 min a second
    </label>
  )
}
