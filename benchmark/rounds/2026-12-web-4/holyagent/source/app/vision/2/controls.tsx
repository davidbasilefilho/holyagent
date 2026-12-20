"use client"

import { Menu } from "@base-ui/react/menu"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconDots, IconGripVertical, type Icon } from "@tabler/icons-react"
import type { ComponentProps, ReactElement } from "react"

import { cx } from "./format"

import styles from "./departures.module.css"
import overlay from "./overlays.module.css"

/** A tooltip on an icon-only control; `trigger` is the control itself. */
export function Tip({
  label,
  trigger,
  disabled = false,
}: {
  readonly label: string
  readonly trigger: ReactElement
  readonly disabled?: boolean
}) {
  return (
    <Tooltip.Root disabled={disabled}>
      <Tooltip.Trigger render={trigger} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6} className={overlay.positioner}>
          <Tooltip.Popup className={cx(styles.theme, overlay.tooltip)}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

export interface MenuAction {
  readonly label: string
  readonly icon: Icon
  readonly onSelect: () => void
  readonly danger?: boolean
}

/** The actions of one task, behind a single icon button. */
export function TaskMenu({
  title,
  actions,
}: {
  readonly title: string
  readonly actions: readonly MenuAction[]
}) {
  const label = `Actions for ${title}`
  return (
    <Menu.Root>
      <Tip
        label="Actions"
        trigger={
          <Menu.Trigger className={styles.iconButton} aria-label={label}>
            <IconDots aria-hidden="true" size={20} stroke={2} />
          </Menu.Trigger>
        }
      />
      <Menu.Portal>
        <Menu.Positioner className={overlay.positioner} sideOffset={4} align="end">
          <Menu.Popup className={cx(styles.theme, overlay.menu)}>
            {actions.map((action) => (
              <Menu.Item
                key={action.label}
                className={overlay.menuItem}
                data-danger={action.danger ? "" : undefined}
                onClick={action.onSelect}
              >
                <action.icon aria-hidden="true" size={18} stroke={2} />
                {action.label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** The grip a task is dragged by, or picked up with Space or Enter. */
export function Handle({
  title,
  where,
  carried,
  busy,
  ...props
}: ComponentProps<"button"> & {
  readonly title: string
  readonly where: string
  /** This task is the one being moved. */
  readonly carried: boolean
  /** Some task is being moved, so the hint stays out of the way. */
  readonly busy: boolean
}) {
  return (
    <Tip
      disabled={busy}
      label="Drag, or press Space to move"
      trigger={
        <button
          type="button"
          className={styles.handle}
          aria-label={`Move ${title}, ${where}`}
          aria-pressed={carried}
          {...props}
        >
          <IconGripVertical aria-hidden="true" size={20} stroke={2} />
        </button>
      }
    />
  )
}
