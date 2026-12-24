"use client"

import {
  IconArrowBackUp,
  IconArrowsMove,
  IconBarbell,
  IconBulb,
  IconCalendarPlus,
  IconCheck,
  IconClipboardText,
  IconHome,
  IconInbox,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconTrash,
  IconUsers,
} from "@tabler/icons-react"
import type { ComponentType } from "react"

import type { CategoryId, Task } from "./data"
import type { Placing } from "./placing"
import { cx, type Skin } from "./shell"
import { focusOn, type Tide } from "./store"
import { span } from "./time"

import base from "./tide.module.css"

export const CATEGORY_ICONS: Readonly<Record<CategoryId, typeof IconBulb>> = {
  deep: IconBulb,
  meeting: IconUsers,
  admin: IconClipboardText,
  home: IconHome,
  health: IconBarbell,
}

export interface TaskAction {
  readonly key: "done" | "focus" | "place" | "list" | "edit" | "remove"
  readonly label: string
  readonly Icon: ComponentType<{ size?: number; "aria-hidden"?: "true" }>
  readonly run: () => void
}

/**
 * Everything that can be done to a task, in one order. `list` is what a vision calls the place of
 * the waiting tasks, for the label of the way back to it.
 */
export const actionsOf = (
  tide: Tide,
  task: Task,
  { placing, edit, list }: { placing: Placing; edit: (task: Task) => void; list: string },
): ReadonlyArray<TaskAction> => {
  const running = tide.isRunning(task.id)
  const focus: TaskAction = {
    key: "focus",
    label: running ? "Pause" : tide.isTimed(task.id) ? "Resume" : "Start focus",
    Icon: running ? IconPlayerPause : IconPlayerPlay,
    run: () => (running ? tide.pause() : tide.start(task)),
  }
  const back: TaskAction = {
    key: "list",
    label: `Back to ${list}`,
    Icon: IconInbox,
    run: () => {
      tide.unschedule(task)
      focusOn(`task-${task.id}`)
    },
  }
  return [
    {
      key: "done",
      label: task.done ? "Not done" : "Done",
      Icon: task.done ? IconArrowBackUp : IconCheck,
      run: () => tide.toggleDone(task),
    },
    ...(task.done ? [] : [focus]),
    {
      key: "place",
      label: task.start === null ? "Schedule" : "Move",
      Icon: task.start === null ? IconCalendarPlus : IconArrowsMove,
      run: () => placing.begin(task),
    },
    ...(task.start === null ? [] : [back]),
    { key: "edit", label: "Edit", Icon: IconPencil, run: () => edit(task) },
    {
      key: "remove",
      label: "Remove",
      Icon: IconTrash,
      run: () => {
        const siblings = task.start === null ? tide.waiting : tide.scheduled
        const index = siblings.indexOf(task)
        const next = siblings[index + 1] ?? siblings[index - 1]
        tide.remove(task)
        focusOn(...(next === undefined ? [] : [`task-${next.id}`]), "add-task")
      },
    },
  ]
}

/** The control that starts, pauses and stops the timer. It stays in place while its label changes. */
export function FocusControls({
  tide,
  skin,
  iconSize = 20,
}: {
  readonly tide: Tide
  readonly skin: Skin
  readonly iconSize?: number
}) {
  const { focusTask: task, phase } = tide
  if (task === undefined) return null
  const main = {
    idle: { label: "Start focus", Icon: IconPlayerPlay, run: () => tide.start(task) },
    running: { label: "Pause", Icon: IconPlayerPause, run: tide.pause },
    paused: { label: "Resume", Icon: IconPlayerPlay, run: () => tide.start(task) },
    finished: { label: "Mark done", Icon: IconCheck, run: () => tide.toggleDone(task) },
  }[phase]
  return (
    <div className={cx(base["controls"], skin["controls"])}>
      <button
        id="focus-main"
        type="button"
        className={cx(base["button"], base["primary"], skin["button"], skin["primary"])}
        onClick={main.run}
      >
        <main.Icon size={iconSize} aria-hidden="true" />
        {main.label}
      </button>
      {phase === "finished" && (
        <button
          type="button"
          className={cx(base["button"], skin["button"], skin["secondary"])}
          onClick={() => {
            tide.extend(task)
            focusOn("focus-main")
          }}
        >
          <IconPlus size={iconSize} aria-hidden="true" />
          15 minutes
        </button>
      )}
      {phase !== "idle" && (
        <button
          type="button"
          className={cx(base["button"], skin["button"], skin["secondary"])}
          onClick={() => {
            tide.stop()
            focusOn("focus-main")
          }}
        >
          <IconPlayerStop size={iconSize} aria-hidden="true" />
          Stop
        </button>
      )}
    </div>
  )
}

/** The bar that shows while a task is being placed: where it would go, and the same moves. */
export function PlacingBar({
  placing,
  skin,
  children,
}: {
  readonly placing: Placing
  readonly skin: Skin
  readonly children?: string
}) {
  const { active } = placing
  if (active === null) return null
  const button = cx(base["button"], skin["button"], skin["secondary"])
  return (
    <section className={cx(base["placing"], skin["placing"])} aria-label="Place the task">
      <p className={cx(base["placingText"], skin["placingText"])}>
        <strong>{active.task.title}</strong>
        <span>
          {active.clash === undefined
            ? (children ?? span(active.start, active.task.minutes))
            : `Overlaps ${active.clash.title}`}
        </span>
      </p>
      <button type="button" className={button} onClick={() => placing.moveBy(-15)}>
        Earlier
      </button>
      <button type="button" className={button} onClick={() => placing.moveBy(15)}>
        Later
      </button>
      <button type="button" className={button} onClick={placing.cancel}>
        Cancel
      </button>
      <button
        type="button"
        className={cx(base["button"], base["primary"], skin["button"], skin["primary"])}
        onClick={placing.commit}
      >
        Place here
      </button>
    </section>
  )
}
