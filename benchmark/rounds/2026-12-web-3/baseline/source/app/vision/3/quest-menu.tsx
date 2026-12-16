"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBackUp,
  IconCheck,
  IconDots,
  IconPencil,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconRotate,
  IconRoute,
  IconTrash,
} from "@tabler/icons-react"
import type { RefObject } from "react"

import type { Task } from "../../../lib/tide"
import { useQuest } from "./context"
import s from "./quest.module.css"

/** The per-quest actions: Edit, Start focus, Complete, Back to board, Remove. */
export function QuestMenu({
  task,
  anchor,
  triggerClassName,
}: {
  readonly task: Task
  readonly anchor?: RefObject<HTMLElement | null>
  readonly triggerClassName: string | undefined
}) {
  const quest = useQuest()
  const open = quest.menuFor === task.id
  const timed = quest.state.timer.taskId === task.id

  return (
    <Menu.Root open={open} onOpenChange={(next) => quest.setMenuFor(next ? task.id : null)}>
      <Menu.Trigger className={triggerClassName} aria-label={`Actions for ${task.title}`}>
        <IconDots aria-hidden="true" size={18} stroke={2.75} />
      </Menu.Trigger>
      <Menu.Portal container={quest.portalRef}>
        <Menu.Positioner
          className={s.menuPositioner}
          anchor={anchor}
          side="bottom"
          align="start"
          sideOffset={8}
          collisionPadding={12}
        >
          <Menu.Popup className={s.menu} data-kind={task.tag}>
            <p className={s.menuTitle}>{task.title}</p>
            <Menu.Item className={s.menuItem} onClick={() => quest.edit(task.id)}>
              <IconPencil aria-hidden="true" size={18} stroke={2.25} />
              Edit
            </Menu.Item>
            {task.done ? null : timed ? (
              <Menu.Item className={s.menuItem} onClick={quest.stop}>
                <IconPlayerStopFilled aria-hidden="true" size={18} />
                Stop focus
              </Menu.Item>
            ) : (
              <Menu.Item className={s.menuItem} onClick={() => quest.startFocus(task.id)}>
                <IconPlayerPlayFilled aria-hidden="true" size={18} />
                Start focus
              </Menu.Item>
            )}
            <Menu.Item className={s.menuItem} onClick={() => quest.complete(task.id)}>
              {task.done ? (
                <IconRotate aria-hidden="true" size={18} stroke={2.25} />
              ) : (
                <IconCheck aria-hidden="true" size={18} stroke={3} />
              )}
              {task.done ? "Reopen quest" : `Complete for ${task.duration} XP`}
            </Menu.Item>
            {task.start === null ? (
              <Menu.Item className={s.menuItem} onClick={() => quest.addToTrack(task.id)}>
                <IconRoute aria-hidden="true" size={18} stroke={2.25} />
                Add to the next free slot
              </Menu.Item>
            ) : (
              <Menu.Item className={s.menuItem} onClick={() => quest.backToBoard(task.id)}>
                <IconArrowBackUp aria-hidden="true" size={18} stroke={2.25} />
                Back to board
              </Menu.Item>
            )}
            <Menu.Separator className={s.menuSep} />
            <Menu.Item className={s.menuItem} data-danger="" onClick={() => quest.remove(task.id)}>
              <IconTrash aria-hidden="true" size={18} stroke={2.25} />
              Remove
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
