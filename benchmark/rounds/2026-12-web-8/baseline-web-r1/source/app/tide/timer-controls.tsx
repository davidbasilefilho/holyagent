"use client"

import { Toggle } from "@base-ui/react/toggle"
import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"

import type { Task } from "./data"
import { FAST_RATE, type Tide } from "./use-tide"

/**
 * The buttons of the focus timer. The first one changes with the timer but stays the same element,
 * so the keyboard focus and the layout hold still while it goes from start to pause to resume.
 */
export function TimerControls({
  tide,
  task,
  className,
}: {
  readonly tide: Tide
  readonly task: Task | null
  readonly className: string | undefined
}) {
  const status = tide.timer !== null && tide.timer.taskId === task?.id ? tide.timer.status : "idle"
  const main = {
    idle: {
      label: task?.done === true ? "Focus again" : "Start",
      Icon: IconPlayerPlayFilled,
      act: () => (task === null ? undefined : tide.start(task.id)),
    },
    running: { label: "Pause", Icon: IconPlayerPauseFilled, act: tide.pause },
    paused: { label: "Resume", Icon: IconPlayerPlayFilled, act: tide.resume },
    over: {
      label: "Add 15 min",
      Icon: IconPlus,
      act: () => (task === null ? undefined : tide.extend(task.id)),
    },
  }[status]
  return (
    <div className={className} data-part="controls" data-status={status}>
      <button
        type="button"
        data-part="main"
        aria-disabled={task === null ? true : undefined}
        onClick={main.act}
      >
        <main.Icon size={18} aria-hidden="true" />
        <span>{main.label}</span>
      </button>
      <button
        type="button"
        data-part="stop"
        aria-disabled={status === "idle" ? true : undefined}
        onClick={tide.stop}
      >
        <IconPlayerStopFilled size={18} aria-hidden="true" />
        <span>Stop</span>
      </button>
      <Toggle data-part="speed" pressed={tide.fast} onPressedChange={tide.setFast}>
        Run at {FAST_RATE}×
      </Toggle>
    </div>
  )
}
