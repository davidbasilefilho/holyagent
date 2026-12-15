"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconCheck,
  IconDots,
  IconInbox,
  IconPencil,
  IconSunrise,
  IconTrash,
} from "@tabler/icons-react"

import {
  DAY_START,
  findFreeSlot,
  formatClock,
  minuteOfDay,
  type Task,
  useTide,
} from "../../../lib/tide"
import { useShore } from "./actions"

import s from "./shoreline.module.css"

/** The "more" menu of a task: edit, move, complete and remove. */
export function TaskMenu({ task }: { readonly task: Task }) {
  const tide = useTide()
  const shore = useShore()

  const placeNext = () => {
    const start = findFreeSlot(
      tide.tasks,
      task.durationMin,
      Math.max(DAY_START, minuteOfDay(Date.now())),
      task.id,
    )
    tide.scheduleTask(task.id, start)
    tide.announce(`${task.title} placed at ${formatClock(start)}.`)
  }

  return (
    <Menu.Root>
      <Menu.Trigger className={s.iconButton} aria-label={`More for ${task.title}`}>
        <IconDots size={20} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className={s.menuPositioner} sideOffset={6} align="end">
          <Menu.Popup className={s.menuPopup}>
            <Menu.Item className={s.menuItem} onClick={() => shore.openEditor(task.id)}>
              <IconPencil size={18} aria-hidden="true" /> Edit
            </Menu.Item>
            <Menu.Item
              className={s.menuItem}
              onClick={() => {
                tide.toggleDone(task.id)
                tide.announce(task.done ? `${task.title} reopened.` : `${task.title} done.`)
              }}
            >
              <IconCheck size={18} aria-hidden="true" /> {task.done ? "Mark not done" : "Mark done"}
            </Menu.Item>
            {task.startMin === null ? (
              <Menu.Item className={s.menuItem} onClick={placeNext}>
                <IconSunrise size={18} aria-hidden="true" /> Place in the next open water
              </Menu.Item>
            ) : (
              <Menu.Item
                className={s.menuItem}
                onClick={() => {
                  tide.unscheduleTask(task.id)
                  tide.announce(`${task.title} moved back to the tide pool.`)
                }}
              >
                <IconInbox size={18} aria-hidden="true" /> Back to the tide pool
              </Menu.Item>
            )}
            <Menu.Separator className={s.menuSeparator} />
            <Menu.Item
              className={s.menuItem}
              data-danger=""
              onClick={() => shore.removeTask(task.id)}
            >
              <IconTrash size={18} aria-hidden="true" /> Remove
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
