"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBarToDown,
  IconArrowBarUp,
  IconArrowsHorizontal,
  IconCheck,
  IconDots,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconTrash,
} from "@tabler/icons-react"
import { useRef } from "react"

import type { Task } from "../../tide/data"
import type { Focus } from "../../tide/store"

import css from "./popups.module.css"

/** What a task's menu can ask the vision to do. */
export interface TaskActions {
  readonly start: (task: Task) => void
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
  readonly edit: (task: Task) => void
  readonly toggleDone: (task: Task) => void
  /** Picks the stone up for moving with the arrow keys. */
  readonly move: (task: Task) => void
  /** Sets the stone on the next free stretch of sand. */
  readonly placeNext: (task: Task) => void
  /** Takes the stone off the coast, back above the waterline. */
  readonly lift: (task: Task) => void
  readonly remove: (task: Task) => void
}

type AfterClose = "trigger" | "stone" | "none"

/** The per-task actions, behind a small button beside each stone. */
export function TaskMenu({
  task,
  focus,
  actions,
  className,
}: {
  readonly task: Task
  readonly focus: Focus | null
  readonly actions: TaskActions
  readonly className?: string
}) {
  const afterClose = useRef<AfterClose>("trigger")
  const onThis = focus?.taskId === task.id
  const then = (where: AfterClose, run: () => void) => () => {
    afterClose.current = where
    run()
  }
  const finalFocus = () => {
    const where = afterClose.current
    afterClose.current = "trigger"
    if (where === "none") return false
    if (where === "stone") {
      return document.querySelector<HTMLElement>(`[data-stone-id="${task.id}"]`) ?? true
    }
    return true
  }

  return (
    <Menu.Root>
      <Menu.Trigger
        className={`${css.menuTrigger} ${className ?? ""}`}
        aria-label={`More for ${task.title}`}
        data-menu-for={task.id}
      >
        <IconDots aria-hidden="true" size={18} stroke={1.75} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className={css.positioner} sideOffset={6} align="start">
          <Menu.Popup className={css.menu} finalFocus={finalFocus}>
            {onThis && focus?.status === "running" ? (
              <Menu.Item className={css.item} onClick={then("trigger", actions.pause)}>
                <IconPlayerPause aria-hidden="true" size={18} stroke={1.75} />
                Pause the tide
              </Menu.Item>
            ) : null}
            {onThis && focus?.status === "paused" ? (
              <Menu.Item className={css.item} onClick={then("trigger", actions.resume)}>
                <IconPlayerPlay aria-hidden="true" size={18} stroke={1.75} />
                Resume the tide
              </Menu.Item>
            ) : null}
            {onThis ? (
              <Menu.Item className={css.item} onClick={then("trigger", actions.stop)}>
                <IconPlayerStop aria-hidden="true" size={18} stroke={1.75} />
                Stop the tide
              </Menu.Item>
            ) : (
              <Menu.Item className={css.item} onClick={then("trigger", () => actions.start(task))}>
                <IconPlayerPlay aria-hidden="true" size={18} stroke={1.75} />
                Start the tide here
              </Menu.Item>
            )}
            <Menu.Item className={css.item} onClick={then("none", () => actions.edit(task))}>
              <IconPencil aria-hidden="true" size={18} stroke={1.75} />
              Edit…
            </Menu.Item>
            <Menu.Item
              className={css.item}
              onClick={then("trigger", () => actions.toggleDone(task))}
            >
              <IconCheck aria-hidden="true" size={18} stroke={1.75} />
              {task.done ? "Mark as not done" : "Mark as done"}
            </Menu.Item>
            <Menu.Separator className={css.separator} />
            <Menu.Item className={css.item} onClick={then("stone", () => actions.move(task))}>
              <IconArrowsHorizontal aria-hidden="true" size={18} stroke={1.75} />
              Move with arrow keys
            </Menu.Item>
            {task.start === null ? (
              <Menu.Item className={css.item} onClick={then("none", () => actions.placeNext(task))}>
                <IconArrowBarToDown aria-hidden="true" size={18} stroke={1.75} />
                Set on the next free slot
              </Menu.Item>
            ) : (
              <Menu.Item className={css.item} onClick={then("none", () => actions.lift(task))}>
                <IconArrowBarUp aria-hidden="true" size={18} stroke={1.75} />
                Lift above the waterline
              </Menu.Item>
            )}
            <Menu.Separator className={css.separator} />
            <Menu.Item className={css.item} onClick={then("none", () => actions.remove(task))}>
              <IconTrash aria-hidden="true" size={18} stroke={1.75} />
              Remove…
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
