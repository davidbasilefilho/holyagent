"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBackUp,
  IconCalendarPlus,
  IconCheck,
  IconDots,
  IconPencil,
  IconPlayerPlay,
  IconPlayerStop,
  IconTrash,
} from "@tabler/icons-react"

import type { Task } from "../../../lib/tide"
import styles from "./signal.module.css"

export interface TaskMenuHandlers {
  readonly onEdit: (task: Task) => void
  readonly onStartFocus: (task: Task) => void
  readonly onStopFocus: () => void
  readonly onToggleDone: (task: Task) => void
  readonly onBackToBoard: (task: Task) => void
  readonly onScheduleNext: (task: Task) => void
  readonly onRemove: (task: Task) => void
}

interface TaskMenuProps extends TaskMenuHandlers {
  readonly task: Task
  readonly timed: boolean
  readonly triggerClassName: string | undefined
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
  /** Data attribute value used to find the trigger for focus handling. */
  readonly focusKey?: string
}

/** The actions for one task: edit, start focus, done, back to the board or onto it, remove. */
export function TaskMenu(props: TaskMenuProps) {
  const { task, timed } = props
  const scheduled = task.start !== null
  return (
    <Menu.Root modal={false} open={props.open} onOpenChange={(open) => props.onOpenChange?.(open)}>
      <Menu.Trigger
        className={props.triggerClassName}
        aria-label={`Actions for ${task.title}`}
        data-focus-key={props.focusKey}
      >
        <IconDots aria-hidden="true" size={18} stroke={2.25} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className={styles.menuPositioner} sideOffset={6} align="end">
          <Menu.Popup className={styles.menuPopup}>
            <Menu.Item className={styles.menuItem} onClick={() => props.onEdit(task)}>
              <IconPencil aria-hidden="true" size={18} />
              Edit
            </Menu.Item>
            {timed ? (
              <Menu.Item className={styles.menuItem} onClick={() => props.onStopFocus()}>
                <IconPlayerStop aria-hidden="true" size={18} />
                Stop focus
              </Menu.Item>
            ) : (
              <Menu.Item className={styles.menuItem} onClick={() => props.onStartFocus(task)}>
                <IconPlayerPlay aria-hidden="true" size={18} />
                Start focus
              </Menu.Item>
            )}
            <Menu.Item className={styles.menuItem} onClick={() => props.onToggleDone(task)}>
              <IconCheck aria-hidden="true" size={18} />
              {task.done ? "Mark not done" : "Mark done"}
            </Menu.Item>
            {scheduled ? (
              <Menu.Item className={styles.menuItem} onClick={() => props.onBackToBoard(task)}>
                <IconArrowBackUp aria-hidden="true" size={18} />
                Back to board
              </Menu.Item>
            ) : (
              <Menu.Item className={styles.menuItem} onClick={() => props.onScheduleNext(task)}>
                <IconCalendarPlus aria-hidden="true" size={18} />
                Schedule next free slot
              </Menu.Item>
            )}
            <Menu.Separator className={styles.menuSeparator} />
            <Menu.Item className={styles.menuItem} data-danger="" onClick={() => props.onRemove(task)}>
              <IconTrash aria-hidden="true" size={18} />
              Remove
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
