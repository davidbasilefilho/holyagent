"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconCalendarOff,
  IconCalendarPlus,
  IconCheck,
  IconDots,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconTrash,
} from "@tabler/icons-react"

import { useTide, type Task } from "../../../lib/tide"
import { focusHandleSoon, useEbb } from "./context"
import styles from "./ebb.module.css"

/** The quieter actions of a task, behind a small round button. */
export function TaskMenu({ task, fallbackFocusId }: { readonly task: Task; readonly fallbackFocusId: string }) {
  const { state, actions } = useTide()
  const ui = useEbb()
  const focus = state.focus?.taskId === task.id ? state.focus : null

  return (
    <Menu.Root>
      <Menu.Trigger className={styles.iconButton} aria-label={`More for ${task.title}`}>
        <IconDots aria-hidden="true" size={18} stroke={1.5} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className={styles.menuPositioner} sideOffset={6} align="end">
          <Menu.Popup className={styles.menu}>
            <Menu.Item className={styles.menuItem} onClick={() => ui.openEditor(task.id)}>
              <IconPencil aria-hidden="true" size={16} stroke={1.5} />
              Edit…
            </Menu.Item>
            {focus?.status === "running" ? (
              <Menu.Item className={styles.menuItem} onClick={ui.pauseFocus}>
                <IconPlayerPause aria-hidden="true" size={16} stroke={1.5} />
                Pause focus
              </Menu.Item>
            ) : (
              <Menu.Item className={styles.menuItem} onClick={() => ui.startFocus(task)}>
                <IconPlayerPlay aria-hidden="true" size={16} stroke={1.5} />
                {focus === null ? "Start focus" : "Resume focus"}
              </Menu.Item>
            )}
            <Menu.Item className={styles.menuItem} onClick={() => ui.toggleDone(task)}>
              <IconCheck aria-hidden="true" size={16} stroke={1.5} />
              {task.done ? "Mark not done" : "Mark done"}
            </Menu.Item>
            {task.start === null ? (
              <Menu.Item className={styles.menuItem} onClick={() => ui.scheduleNext(task)}>
                <IconCalendarPlus aria-hidden="true" size={16} stroke={1.5} />
                Schedule next
              </Menu.Item>
            ) : (
              <Menu.Item
                className={styles.menuItem}
                onClick={() => {
                  actions.schedule(task.id, null)
                  ui.announce(`${task.title} moved back to unscheduled.`)
                  focusHandleSoon(task.id)
                }}
              >
                <IconCalendarOff aria-hidden="true" size={16} stroke={1.5} />
                Unschedule
              </Menu.Item>
            )}
            <Menu.Separator className={styles.menuSeparator} />
            <Menu.Item
              className={styles.menuItem}
              data-danger=""
              onClick={() => ui.removeWithUndo(task.id, fallbackFocusId)}
            >
              <IconTrash aria-hidden="true" size={16} stroke={1.5} />
              Remove
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
