"use client"

import { Button } from "@base-ui/react/button"
import {
  IconGauge,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"

import type { Task } from "./data"
import { remaining } from "./plan"
import { FAST, mainAction, type Tide } from "./use-tide"

/**
 * Start, pause or resume, and stop, for one task. Both buttons stay in place through every state,
 * so the keyboard never loses them.
 */
export const FocusButtons = ({
  tide,
  task,
  main,
  stop,
}: {
  readonly tide: Tide
  readonly task: Task
  readonly main: string
  readonly stop: string
}) => {
  const action = mainAction(tide, task)
  const Icon = action.state === "running" ? IconPlayerPauseFilled : IconPlayerPlayFilled
  return (
    <>
      <Button
        className={main}
        data-state={action.state}
        disabled={remaining(task) <= 0}
        focusableWhenDisabled
        onClick={action.run}
      >
        <Icon aria-hidden="true" size={18} />
        {remaining(task) <= 0 ? "No time left" : action.label}
      </Button>
      <Button
        className={stop}
        disabled={action.state === "idle"}
        focusableWhenDisabled
        onClick={tide.stop}
      >
        <IconPlayerStopFilled aria-hidden="true" size={18} />
        Stop
      </Button>
    </>
  )
}

/** Runs the example clock faster, so an afternoon can be watched in a few minutes. */
export const SpeedButton = ({
  tide,
  className,
}: {
  readonly tide: Tide
  readonly className: string
}) => (
  <Button
    className={className}
    aria-pressed={tide.fast}
    aria-description={`Runs the clock ${FAST} times faster, to preview the day.`}
    title="Preview: run the clock faster"
    onClick={tide.toggleFast}
  >
    <IconGauge aria-hidden="true" size={16} />
    Speed {tide.fast ? FAST : 1}×
  </Button>
)
