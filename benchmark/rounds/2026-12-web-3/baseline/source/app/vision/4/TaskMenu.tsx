"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconCalendarPlus,
  IconCalendarX,
  IconCheck,
  IconDots,
  IconPencil,
  IconPlayerPlay,
  IconRipple,
  IconRotate,
  IconTrash,
} from "@tabler/icons-react"

import type { Task } from "../../../lib/tide"
import styles from "./menu.module.css"

export interface TaskMenuHandlers {
  readonly onEdit: (id: string) => void
  readonly onFocus: (id: string, origin: Element | null) => void
  readonly onToggleDone: (id: string) => void
  readonly onSchedule: (id: string) => void
  readonly onUnschedule: (id: string) => void
  readonly onRemove: (id: string) => void
}

interface TaskMenuProps extends TaskMenuHandlers {
  readonly task: Task
  /** Whether the focus timer runs on this task. */
  readonly timed: boolean
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  /** The element the focus water grows out of. */
  readonly origin: () => Element | null
  readonly triggerClassName: string | undefined
}

/** Per-task actions: Edit, Start focus, Done, Schedule or Unschedule, Remove. */
export function TaskMenu(props: TaskMenuProps) {
  const { task, timed } = props
  return (
    <Menu.Root open={props.open} onOpenChange={(open) => props.onOpenChange(open)}>
      <Menu.Trigger className={props.triggerClassName} aria-label={`Actions for ${task.title}`}>
        <IconDots size={18} stroke={2} aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className={styles.positioner} side="bottom" align="end" sideOffset={6} collisionPadding={12}>
          <Menu.Popup className={styles.popup}>
            <Menu.Item className={styles.item} onClick={() => props.onEdit(task.id)}>
              <IconPencil size={18} aria-hidden />
              Edit
            </Menu.Item>
            <Menu.Item className={styles.item} onClick={() => props.onFocus(task.id, props.origin())}>
              {timed ? <IconRipple size={18} aria-hidden /> : <IconPlayerPlay size={18} aria-hidden />}
              {timed ? "Open focus" : "Start focus"}
            </Menu.Item>
            <Menu.Item className={styles.item} onClick={() => props.onToggleDone(task.id)}>
              {task.done ? <IconRotate size={18} aria-hidden /> : <IconCheck size={18} aria-hidden />}
              {task.done ? "Mark as not done" : "Mark as done"}
            </Menu.Item>
            {task.start === null ? (
              <Menu.Item className={styles.item} onClick={() => props.onSchedule(task.id)}>
                <IconCalendarPlus size={18} aria-hidden />
                Schedule in the next free slot
              </Menu.Item>
            ) : (
              <Menu.Item className={styles.item} onClick={() => props.onUnschedule(task.id)}>
                <IconCalendarX size={18} aria-hidden />
                Unschedule
              </Menu.Item>
            )}
            <Menu.Separator className={styles.separator} />
            <Menu.Item className={`${styles.item} ${styles.danger}`} onClick={() => props.onRemove(task.id)}>
              <IconTrash size={18} aria-hidden />
              Remove
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
