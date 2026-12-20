"use client"

import { Menu } from "@base-ui/react/menu"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconDots } from "@tabler/icons-react"
import type { ReactElement, ReactNode } from "react"

import type { Task } from "../../tide/data"
import type { Focus } from "../../tide/store"
import type { DialActions } from "./types"

import styles from "./dial.module.css"

/** A hover and focus label for an icon-only control; `children` is the control itself. */
export function Tip({
  label,
  children,
}: {
  readonly label: string
  readonly children: ReactElement
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} className={styles.tipPositioner}>
          <Tooltip.Popup className={`${styles.tip} ${styles.tokens}`}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

interface IconButtonProps {
  readonly label: string
  readonly onClick: () => void
  readonly children: ReactNode
  readonly variant?: "primary" | "quiet"
}

/** A round icon button with its name as both accessible label and tooltip. */
export function IconButton({ label, onClick, children, variant = "quiet" }: IconButtonProps) {
  return (
    <Tip label={label}>
      <button
        type="button"
        aria-label={label}
        className={variant === "primary" ? styles.roundPrimary : styles.roundQuiet}
        onClick={onClick}
      >
        {children}
      </button>
    </Tip>
  )
}

interface TaskMenuProps {
  readonly task: Task
  readonly focus: Focus | null
  readonly actions: DialActions
  readonly size?: "small" | "round"
}

/** Every action on one task, in one menu: focus, done, edit, place or unplace, remove. */
export function TaskMenu({ task, focus, actions, size = "small" }: TaskMenuProps) {
  const focused = focus?.taskId === task.id
  const running = focused && focus?.status === "running"
  const label = `actions for ${task.title}`
  return (
    <Menu.Root>
      <Tip label="actions">
        <Menu.Trigger
          aria-label={label}
          className={size === "round" ? styles.roundQuiet : styles.rowIcon}
        >
          <IconDots aria-hidden="true" size={18} stroke={1.5} />
        </Menu.Trigger>
      </Tip>
      <Menu.Portal>
        <Menu.Positioner className={styles.menuPositioner} sideOffset={6} align="end">
          <Menu.Popup className={`${styles.menu} ${styles.tokens}`}>
            {running ? (
              <Menu.Item className={styles.menuItem} onClick={actions.pauseFocus}>
                pause focus
              </Menu.Item>
            ) : (
              <Menu.Item className={styles.menuItem} onClick={() => actions.startFocus(task.id)}>
                {focused ? "resume focus" : "start focus"}
              </Menu.Item>
            )}
            {focused ? (
              <Menu.Item className={styles.menuItem} onClick={actions.stopFocus}>
                stop focus
              </Menu.Item>
            ) : null}
            <Menu.Item className={styles.menuItem} onClick={() => actions.toggleDone(task.id)}>
              {task.done ? "mark not done" : "mark done"}
            </Menu.Item>
            <Menu.Item className={styles.menuItem} onClick={() => actions.openEditor(task.id)}>
              edit…
            </Menu.Item>
            {task.start === null ? (
              <Menu.Item className={styles.menuItem} onClick={() => actions.placeNext(task.id)}>
                place in the next free slot
              </Menu.Item>
            ) : (
              <Menu.Item className={styles.menuItem} onClick={() => actions.unschedule(task.id)}>
                take off the dial
              </Menu.Item>
            )}
            <Menu.Separator className={styles.menuRule} />
            <Menu.Item className={styles.menuItem} onClick={() => actions.askRemove(task.id)}>
              remove…
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
