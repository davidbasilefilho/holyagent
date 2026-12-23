"use client"

import { Popover } from "@base-ui/react/popover"
import {
  IconArrowBackUp,
  IconCheck,
  IconDroplet,
  IconPencil,
  IconPlayerPlayFilled,
  IconTrash,
} from "@tabler/icons-react"
import type { CSSProperties, PointerEvent } from "react"

import { CATEGORY_NAMES, type Task } from "../../lib/data"
import { length, span } from "../../lib/format"
import type { Placement } from "../../lib/placement"
import { type Planner, remainingOf } from "../../lib/planner"
import { CATEGORY_ICONS } from "../../ui/categories"
import { breadthOf } from "./course"

import ui from "../../ui/ui.module.css"
import styles from "./pebbles.module.css"

/** A few uneven outlines, so no two neighbours are the same stone. */
const OUTLINES = [
  "54% 46% 50% 50% / 48% 54% 46% 52%",
  "47% 53% 56% 44% / 55% 46% 54% 45%",
  "52% 48% 44% 56% / 46% 52% 48% 54%",
  "45% 55% 51% 49% / 53% 49% 51% 47%",
]

/** The stone of a task, drawn at its size. */
export function Stone({ task }: { readonly task: Task }) {
  const breadth = breadthOf(task.duration)
  const Icon = task.done ? IconCheck : CATEGORY_ICONS[task.category]
  return (
    <span
      className={styles["stone"]}
      data-category={task.category}
      data-done={task.done || undefined}
      style={
        {
          "--breadth": Math.round(breadth * 10) / 10,
          borderRadius: OUTLINES[(task.title.length + task.duration) % OUTLINES.length],
        } as CSSProperties
      }
    >
      <Icon stroke={2} aria-hidden="true" />
    </span>
  )
}

interface Props {
  readonly task: Task
  readonly planner: Planner
  readonly placement: Placement
  readonly theme: string
  readonly style?: CSSProperties | undefined
  /** Whether there is room for the name under the stone; its card has it either way. */
  readonly named: boolean
  readonly onEdit: (id: string) => void
  readonly onFocus: (id: string) => void
}

/** A task as a pebble: drag it, or press it for a card with everything else it can do. */
export function Pebble({ task, planner, placement, theme, style, named, onEdit, onFocus }: Props) {
  const lifted = placement.target?.id === task.id
  return (
    <li
      className={styles["pebble"]}
      style={style}
      data-task={task.id}
      data-lifted={lifted || undefined}
      data-live={planner.focus?.task.id === task.id || undefined}
      onPointerDown={(event: PointerEvent<Element>) => placement.grab(event, task)}
    >
      <Popover.Root>
        <Popover.Trigger className={styles["pebbleButton"]} data-main="">
          <Stone task={task} />
          <span className={named ? styles["tag"] : styles["hidden"]}>{task.title}</span>
          <span className={styles["hidden"]}>
            {CATEGORY_NAMES[task.category]},{" "}
            {task.start === null ? length(task.duration) : span(task.start, task.duration)}
            {task.done ? ", done" : ""}
          </span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner className={`${theme} ${ui["positioner"]}`} sideOffset={8}>
            <Popover.Popup
              className={`${ui["popup"]} ${styles["cardlet"]}`}
              finalFocus={() => document.querySelector<HTMLElement>("[data-confirm]") ?? true}
            >
              <Popover.Title className={styles["cardletTitle"]}>{task.title}</Popover.Title>
              <Popover.Description className={styles["cardletText"]}>
                {CATEGORY_NAMES[task.category]},{" "}
                {task.start === null ? length(task.duration) : span(task.start, task.duration)}
              </Popover.Description>
              <div className={styles["cardletActions"]}>
                {!task.done && remainingOf(task) > 0 && (
                  <Popover.Close onClick={() => onFocus(task.id)}>
                    <IconPlayerPlayFilled size={18} aria-hidden="true" /> Focus
                  </Popover.Close>
                )}
                <Popover.Close onClick={() => planner.toggleDone(task.id)}>
                  <IconCheck size={18} aria-hidden="true" /> {task.done ? "Not done" : "Done"}
                </Popover.Close>
                <Popover.Close onClick={() => placement.pickUp(task)}>
                  <IconDroplet size={18} aria-hidden="true" />{" "}
                  {task.start === null ? "Drop in stream" : "Move"}
                </Popover.Close>
                {task.start !== null && (
                  <Popover.Close onClick={() => placement.shelve(task.id)}>
                    <IconArrowBackUp size={18} aria-hidden="true" /> To the pile
                  </Popover.Close>
                )}
                <Popover.Close onClick={() => onEdit(task.id)}>
                  <IconPencil size={18} aria-hidden="true" /> Edit
                </Popover.Close>
                <Popover.Close onClick={() => planner.remove(task.id)}>
                  <IconTrash size={18} aria-hidden="true" /> Remove
                </Popover.Close>
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </li>
  )
}
