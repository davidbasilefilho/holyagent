"use client"

import { Switch } from "@base-ui/react/switch"

import type { Planner } from "../lib/planner"

import styles from "./ui.module.css"

interface Props {
  readonly planner: Planner
  readonly className?: string | undefined
}

/** Runs the example day's clock at a minute a second, so a focus session can be watched passing. */
export function PaceSwitch({ planner, className }: Props) {
  return (
    // The switch brings its own input, which the label holds.
    // eslint-disable-next-line jsx-a11y/label-has-associated-control
    <label className={`${styles["pace"]} ${className ?? ""}`}>
      <Switch.Root
        className={styles["switch"]}
        checked={planner.fast}
        onCheckedChange={planner.setFast}
      >
        <Switch.Thumb className={styles["thumb"]} />
      </Switch.Root>
      Fast clock, a minute a second
    </label>
  )
}
