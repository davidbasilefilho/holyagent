"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBackUp,
  IconCheck,
  IconCornerUpLeft,
  IconDots,
  IconPencil,
  IconPlayerPlay,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"

import type { Task } from "../../../lib/tide/data"
import { arrive, boardNow, removeService, reopen, scheduleAt, toPlatform } from "./actions"
import styles from "./departures.module.css"
import { barlow } from "./fonts"

interface RowMenuProps {
  readonly task: Task
  readonly onEdit: (id: string) => void
  /** The next free start for an awaiting service, or null when there is none. */
  readonly nextFree?: number | null
}

/** The actions of one service, behind a single button at the end of its row. */
export function RowMenu({ task, onEdit, nextFree }: RowMenuProps) {
  const waiting = task.start === null
  return (
    <Menu.Root>
      <Menu.Trigger className={styles.iconButton} aria-label={`Actions for ${task.title}`}>
        <IconDots aria-hidden="true" size="1.1em" stroke={2.25} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className={`${styles.menuPositioner} ${barlow.variable}`} side="bottom" align="end" sideOffset={4}>
          <Menu.Popup className={styles.menu}>
            <Menu.Item className={styles.menuItem} onClick={() => boardNow(task)}>
              <IconPlayerPlay aria-hidden="true" size="1em" stroke={2.25} />
              Board now
            </Menu.Item>
            {waiting && nextFree !== undefined && nextFree !== null ? (
              <Menu.Item className={styles.menuItem} onClick={() => scheduleAt(task, nextFree)}>
                <IconPlus aria-hidden="true" size="1em" stroke={2.25} />
                Next free slot
              </Menu.Item>
            ) : null}
            {!waiting ? (
              task.done ? (
                <Menu.Item className={styles.menuItem} onClick={() => reopen(task)}>
                  <IconArrowBackUp aria-hidden="true" size="1em" stroke={2.25} />
                  Reopen
                </Menu.Item>
              ) : (
                <Menu.Item className={styles.menuItem} onClick={() => arrive(task)}>
                  <IconCheck aria-hidden="true" size="1em" stroke={2.25} />
                  Mark arrived
                </Menu.Item>
              )
            ) : null}
            <Menu.Item className={styles.menuItem} onClick={() => onEdit(task.id)}>
              <IconPencil aria-hidden="true" size="1em" stroke={2.25} />
              Edit
            </Menu.Item>
            {!waiting ? (
              <Menu.Item className={styles.menuItem} onClick={() => toPlatform(task)}>
                <IconCornerUpLeft aria-hidden="true" size="1em" stroke={2.25} />
                Back to platform
              </Menu.Item>
            ) : null}
            <Menu.Separator className={styles.menuSeparator} />
            <Menu.Item className={styles.menuItem} data-danger="" onClick={() => removeService(task)}>
              <IconTrash aria-hidden="true" size="1em" stroke={2.25} />
              Remove
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
