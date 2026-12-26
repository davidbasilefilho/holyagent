"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBarToRight,
  IconDots,
  IconInbox,
  IconPencil,
  IconPlayerPlay,
  IconTrash,
} from "@tabler/icons-react"

import type { Task } from "../../lib/data"
import type { Placement } from "../../lib/placement"
import type { Planner } from "../../lib/planner"

import ui from "../../ui/ui.module.css"
import styles from "./grid.module.css"

interface Props {
  readonly task: Task
  readonly planner: Planner
  readonly placement: Placement
  readonly onEdit: (id: string) => void
  readonly onStart: (id: string) => void
}

/** Everything else a task can do, behind one button at the end of its row. */
export function TaskMenu({ task, planner, placement, onEdit, onStart }: Props) {
  return (
    <Menu.Root>
      <Menu.Trigger className={styles["more"]} aria-label={`More for ${task.title}`} data-nodrag="">
        <IconDots size={18} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          className={`${styles["theme"]} ${ui["positioner"]}`}
          align="end"
          sideOffset={4}
        >
          <Menu.Popup
            className={`${ui["popup"]} ${styles["menu"]}`}
            // Placing takes the focus to its own bar.
            finalFocus={() => document.querySelector<HTMLElement>("[data-confirm]") ?? true}
          >
            {!task.done && (
              <Menu.Item className={ui["item"]} onClick={() => onStart(task.id)}>
                <IconPlayerPlay size={16} aria-hidden="true" /> Start focus
              </Menu.Item>
            )}
            <Menu.Item className={ui["item"]} onClick={() => placement.pickUp(task)}>
              <IconArrowBarToRight size={16} aria-hidden="true" />
              {task.start === null ? "Place on the timeline" : "Move on the timeline"}
            </Menu.Item>
            {task.start !== null && (
              <Menu.Item className={ui["item"]} onClick={() => placement.shelve(task.id)}>
                <IconInbox size={16} aria-hidden="true" /> Back to the inbox
              </Menu.Item>
            )}
            <Menu.Item className={ui["item"]} onClick={() => onEdit(task.id)}>
              <IconPencil size={16} aria-hidden="true" /> Edit
            </Menu.Item>
            <Menu.Item className={ui["item"]} onClick={() => planner.remove(task.id)}>
              <IconTrash size={16} aria-hidden="true" /> Remove
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
