"use client"

import { Field } from "@base-ui/react/field"
import { Switch } from "@base-ui/react/switch"

import type { Tide } from "./use-tide"

interface FastClockProps {
  readonly tide: Tide
  readonly styles: Readonly<Record<string, string>>
}

/** The switch that lets a minute of the day pass each second, to watch a focus session run. */
export const FastClock = ({ tide, styles }: FastClockProps) => (
  <Field.Root className={styles["speed"]}>
    <Field.Label className={styles["speedLabel"]} title="One second passes as one minute">
      <Switch.Root
        className={styles["switch"]}
        checked={tide.fast}
        onCheckedChange={(checked) => tide.setFast(checked)}
      >
        <Switch.Thumb className={styles["thumb"]} />
      </Switch.Root>
      Fast clock
    </Field.Label>
  </Field.Root>
)
