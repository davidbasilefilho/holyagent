"use client"

import { ContextMenu } from "@base-ui/react/context-menu"
import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconDots,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconTrash,
  type TablerIcon,
} from "@tabler/icons-react"
import type { ComponentProps, ReactElement } from "react"

import type { Task } from "./data"
import type { Placer } from "./use-placing"
import { focusOn, keepFocus, type Tide } from "./use-tide"

export interface TaskAction {
  readonly id: "focus" | "done" | "place" | "back" | "edit" | "remove"
  readonly label: string
  readonly Icon: TablerIcon
  readonly run: () => void
}

/** What a vision calls the steps that move a task. */
export interface MoveWords {
  readonly place: string
  readonly move: string
  readonly back: string
}

/** Everything a person can do to a task right now, in the order of use. */
export const taskActions = ({
  tide,
  placer,
  task,
  words,
  onEdit,
}: {
  readonly tide: Tide
  readonly placer: Placer
  readonly task: Task
  readonly words: MoveWords
  readonly onEdit: (task: Task) => void
}): ReadonlyArray<TaskAction> => {
  const active = tide.state.activeId === task.id
  const running = active && tide.state.running
  const here = `[data-task="${task.id}"]`
  const focus: TaskAction = {
    id: "focus",
    label: running ? "Pause" : active ? "Resume" : "Start focus",
    Icon: running ? IconPlayerPause : IconPlayerPlay,
    run: () => {
      if (running) tide.pause()
      else tide.start(task.id)
      keepFocus(here)
    },
  }
  const done: TaskAction = {
    id: "done",
    label: task.done ? "Reopen" : "Done",
    Icon: task.done ? IconArrowBackUp : IconCheck,
    run: () => {
      if (placer.current?.id === task.id) placer.cancel()
      tide.setDone(task, !task.done)
      keepFocus(here)
    },
  }
  const place: TaskAction = {
    id: "place",
    label: task.start === null ? words.place : words.move,
    Icon: IconArrowsMove,
    run: () => placer.begin(task),
  }
  const back: TaskAction = {
    id: "back",
    label: words.back,
    Icon: IconArrowBackUp,
    run: () => {
      if (placer.current?.id === task.id) placer.cancel()
      tide.unplace(task)
      keepFocus(here, "[data-fallback]")
    },
  }
  const rest: ReadonlyArray<TaskAction> = [
    { id: "edit", label: "Edit", Icon: IconPencil, run: () => onEdit(task) },
    {
      id: "remove",
      label: "Remove",
      Icon: IconTrash,
      run: () => {
        if (placer.current?.id === task.id) placer.cancel()
        tide.remove(task)
        // Never onto the next task's Remove: a second press would remove that one too.
        focusOn("[data-fallback]")
      },
    },
  ]
  if (task.done) return [done, ...(task.start === null ? [] : [back]), ...rest]
  return [focus, done, place, ...(task.start === null ? [] : [back]), ...rest]
}

export interface MenuClasses {
  readonly menu?: string
  readonly menuItem?: string
}

/** The menu button of a task. */
export function ActionMenu({
  task,
  actions,
  classes,
  ...props
}: Omit<ComponentProps<typeof Menu.Trigger>, "children"> & {
  readonly task: Task
  readonly actions: ReadonlyArray<TaskAction>
  readonly classes: MenuClasses
}) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger aria-label={`Actions for ${task.title}`} data-no-drag="" {...props}>
        <IconDots size={18} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} style={{ zIndex: 50 }}>
          <Menu.Popup className={classes.menu}>
            {actions.map(({ id, label, Icon, run }) => (
              <Menu.Item key={id} className={classes.menuItem} onClick={run}>
                <Icon size={18} aria-hidden="true" />
                {label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** Opens the same actions at the pointer on a secondary press of the task. */
export function ActionContext({
  actions,
  classes,
  children,
}: {
  readonly actions: ReadonlyArray<TaskAction>
  readonly classes: MenuClasses
  /** The element that shows the task. */
  readonly children: ReactElement
}) {
  return (
    <ContextMenu.Root>
      {/* On a touch screen a long press lifts the task instead of opening the menu. */}
      <ContextMenu.Trigger
        render={children}
        onTouchStart={(event) => event.preventBaseUIHandler()}
      />
      <ContextMenu.Portal>
        <ContextMenu.Positioner style={{ zIndex: 50 }}>
          <ContextMenu.Popup className={classes.menu}>
            {actions.map(({ id, label, Icon, run }) => (
              <ContextMenu.Item key={id} className={classes.menuItem} onClick={run}>
                <Icon size={18} aria-hidden="true" />
                {label}
              </ContextMenu.Item>
            ))}
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  )
}
