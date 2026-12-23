import {
  IconClipboardText,
  IconHome,
  IconPencil,
  type IconProps,
  IconRun,
  IconUsers,
} from "@tabler/icons-react"
import type { ComponentType } from "react"

import type { Carrying } from "./carry"
import type { Category, Task } from "./data"
import { type Editing, editingOf } from "./parts"
import type { Tide } from "./planner"

/** The icon that goes with each category where a vision uses icons. */
export const CATEGORY_ICON: Readonly<Record<Category, ComponentType<IconProps>>> = {
  deep: IconPencil,
  people: IconUsers,
  admin: IconClipboardText,
  health: IconRun,
  home: IconHome,
}

type ActionKey = "focus" | "done" | "place" | "shelve" | "edit" | "remove"

/** One thing that can be done to a task, named as it is right now. */
export interface TaskAction {
  readonly key: ActionKey
  readonly label: string
  readonly disabled: boolean
  readonly run: () => void
}

/** Everything that can be done to `task`, in the order every vision offers it. */
export const actionsFor = (
  task: Task,
  {
    tide,
    carrying,
    edit,
    placeName,
    shelveName,
  }: {
    readonly tide: Tide
    readonly carrying: Carrying
    readonly edit: (editing: Editing) => void
    /** What placing a waiting task is called. */
    readonly placeName: string
    /** What taking a task off the day is called. */
    readonly shelveName: string
  },
): ReadonlyArray<TaskAction> => {
  const mine = tide.focus?.id === task.id
  const running = mine && tide.running
  return [
    {
      key: "focus",
      label: running ? "Pause focus" : mine ? "Resume focus" : "Start focus",
      disabled: task.done,
      run: () => (running ? tide.pause() : tide.start(task.id)),
    },
    {
      key: "done",
      label: task.done ? "Reopen" : "Mark done",
      disabled: false,
      run: () => tide.toggleDone(task.id),
    },
    {
      key: "place",
      label: task.start === null ? placeName : "Move",
      disabled: false,
      run: () => carrying.begin(task),
    },
    {
      key: "shelve",
      label: shelveName,
      disabled: task.start === null,
      run: () => tide.shelve(task.id),
    },
    { key: "edit", label: "Edit", disabled: false, run: () => edit(editingOf(task)) },
    { key: "remove", label: "Remove", disabled: false, run: () => tide.remove(task.id) },
  ]
}
