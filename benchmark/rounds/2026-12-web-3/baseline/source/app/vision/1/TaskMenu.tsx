"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBarToLeft,
  IconCalendarPlus,
  IconCheck,
  IconDots,
  IconEraser,
  IconPencil,
  IconPlayerPlay,
  IconRotate,
} from "@tabler/icons-react"

import type { Task } from "../../../lib/tide"
import type { PlannerCommands } from "./GraphPaper"
import styles from "./vision1.module.css"

/** Per-task actions: edit, focus, complete, move and remove. */
export function TaskMenu({
  task,
  timed,
  commands,
  className,
}: {
  readonly task: Task
  readonly timed: boolean
  readonly commands: PlannerCommands
  readonly className?: string
}) {
  return (
    <Menu.Root>
      <Menu.Trigger className={`${styles.menuTrigger} ${className ?? ""}`} aria-label={`Actions for ${task.title}`}>
        <IconDots aria-hidden="true" size={18} stroke={1.75} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className={styles.menuPositioner} sideOffset={4} align="end">
          <Menu.Popup className={styles.menuPopup}>
            <Menu.Item className={styles.menuItem} onClick={() => commands.openEdit(task.id)}>
              <IconPencil aria-hidden="true" size={17} stroke={1.6} />
              Edit
            </Menu.Item>
            <Menu.Item className={styles.menuItem} disabled={timed} onClick={() => commands.startFocus(task.id)}>
              <IconPlayerPlay aria-hidden="true" size={17} stroke={1.6} />
              {timed ? "Focus is on this task" : "Start focus"}
            </Menu.Item>
            <Menu.Item className={styles.menuItem} onClick={() => commands.toggleDone(task.id)}>
              {task.done ? (
                <IconRotate aria-hidden="true" size={17} stroke={1.6} />
              ) : (
                <IconCheck aria-hidden="true" size={17} stroke={1.6} />
              )}
              {task.done ? "Mark as not done" : "Mark as done"}
            </Menu.Item>
            {task.start === null ? (
              <Menu.Item className={styles.menuItem} onClick={() => commands.placeNext(task.id)}>
                <IconCalendarPlus aria-hidden="true" size={17} stroke={1.6} />
                Place at the next free time
              </Menu.Item>
            ) : (
              <Menu.Item className={styles.menuItem} onClick={() => commands.unschedule(task.id)}>
                <IconArrowBarToLeft aria-hidden="true" size={17} stroke={1.6} />
                Move to unscheduled
              </Menu.Item>
            )}
            <Menu.Separator className={styles.menuSeparator} />
            <Menu.Item
              className={`${styles.menuItem} ${styles.menuDanger}`}
              onClick={() => commands.remove(task.id)}
            >
              <IconEraser aria-hidden="true" size={17} stroke={1.6} />
              Remove
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
