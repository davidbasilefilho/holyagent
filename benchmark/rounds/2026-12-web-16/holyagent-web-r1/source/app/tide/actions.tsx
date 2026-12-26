"use client"

import { Button } from "@base-ui/react/button"
import {
  IconArrowBarToRight,
  IconArrowsMove,
  IconCheck,
  IconHome,
  IconInbox,
  IconMail,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconRotate2,
  IconSwimming,
  IconTrash,
  IconUsers,
  IconWaveSine,
  type TablerIcon,
} from "@tabler/icons-react"

import type { CategoryId, Task } from "./data"
import { focusOn, type Placement, taskSelector } from "./placement"
import type { Planner } from "./planner"
import type { Editor, Looks } from "./ui"

/** The icon of each category, for the visions that mark categories with icons. */
export const CATEGORY_ICON: Readonly<Record<CategoryId, TablerIcon>> = {
  deep: IconWaveSine,
  people: IconUsers,
  admin: IconMail,
  home: IconHome,
  health: IconSwimming,
}

export interface TaskAction {
  readonly key: "focus" | "done" | "place" | "wait" | "edit" | "remove"
  readonly label: string
  readonly Icon: TablerIcon
  readonly run: () => void
  /** Whether the action moves the focus itself, so a closing popover must not take it back. */
  readonly movesFocus: boolean
}

interface Words {
  readonly place: string
  readonly wait: string
}

/** Everything that can be done to a task, in one order, for each vision to draw its own way. */
export const taskActions = (
  task: Task,
  planner: Planner,
  placement: Pick<Placement, "begin">,
  editor: Pick<Editor, "edit">,
  words: Words,
): ReadonlyArray<TaskAction> => {
  const isRunning = planner.running && planner.timed?.id === task.id
  const actions: Array<TaskAction> = [
    isRunning
      ? {
          key: "focus",
          label: "Pause focus",
          Icon: IconPlayerPause,
          run: planner.pause,
          movesFocus: false,
        }
      : {
          key: "focus",
          label: "Start focus",
          Icon: IconPlayerPlay,
          run: () => planner.start(task.id),
          movesFocus: false,
        },
    {
      key: "done",
      label: task.done ? "Not done" : "Done",
      Icon: task.done ? IconRotate2 : IconCheck,
      run: () => planner.toggleDone(task.id),
      movesFocus: false,
    },
    {
      key: "place",
      label: task.start === null ? words.place : "Move",
      Icon: task.start === null ? IconArrowBarToRight : IconArrowsMove,
      run: () => placement.begin(task.id),
      movesFocus: true,
    },
  ]
  if (task.start !== null)
    actions.push({
      key: "wait",
      label: words.wait,
      Icon: IconInbox,
      run: () => {
        planner.unplace(task.id)
        focusOn(taskSelector(task.id), "[data-list]")
      },
      movesFocus: true,
    })
  actions.push(
    {
      key: "edit",
      label: "Edit",
      Icon: IconPencil,
      run: () => editor.edit(task),
      movesFocus: true,
    },
    {
      key: "remove",
      label: "Remove",
      Icon: IconTrash,
      run: () => {
        planner.remove(task.id)
        focusOn("[data-list] [data-task]", "[data-task]", "[data-list]")
      },
      movesFocus: true,
    },
  )
  return actions
}

/** The task the focus timer is about: the one it runs on, else the selected one, else the next. */
export const focusTaskOf = (planner: Planner) => planner.timed ?? planner.selected

/** Start, pause and stop. The first button stays the same one, so the focus never gets lost. */
export function FocusControls({
  planner,
  task,
  looks,
  iconSize = 18,
}: {
  readonly planner: Planner
  readonly task: Task
  readonly looks: Looks
  readonly iconSize?: number
}) {
  const isTimed = planner.timed?.id === task.id
  const isRunning = isTimed && planner.running
  return (
    <div className={looks["focusControls"]}>
      <Button
        className={looks["primary"]}
        data-focus-main=""
        onClick={() => (isRunning ? planner.pause() : planner.start(task.id))}
      >
        {isRunning ? (
          <IconPlayerPause size={iconSize} aria-hidden="true" />
        ) : (
          <IconPlayerPlay size={iconSize} aria-hidden="true" />
        )}
        {isRunning ? "Pause" : isTimed ? "Resume" : "Start focus"}
      </Button>
      <Button
        className={looks["button"]}
        disabled={!isTimed}
        onClick={() => {
          planner.stop()
          focusOn("[data-focus-main]")
        }}
      >
        <IconPlayerStop size={iconSize} aria-hidden="true" />
        Stop
      </Button>
    </div>
  )
}
