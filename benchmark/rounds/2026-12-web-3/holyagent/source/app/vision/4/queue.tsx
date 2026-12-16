"use client"

import { Menu } from "@base-ui/react/menu"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconDots, IconGripVertical } from "@tabler/icons-react"
import { useState } from "react"
import type { KeyboardEvent, PointerEvent, RefObject } from "react"

import { categoryLabel, formatDuration, type Task } from "../../tide/data"
import { COMMAND_LIST } from "./model"
import { Check, Glyph, THEME, cx } from "./ui"

import styles from "./queue.module.css"
import ui from "./ui.module.css"

export type QueueAction = "place" | "start" | "edit" | "done" | "remove"

interface QueueProps {
  readonly tasks: readonly Task[]
  readonly selectedId: string | null
  /** Id of the task being dragged out of the queue. */
  readonly draggingId: string | null
  /** A scheduled task is being dragged: the queue is a drop target. */
  readonly accepting: boolean
  readonly overQueue: boolean
  readonly panelRef: RefObject<HTMLElement | null>
  readonly onSelect: (id: string) => void
  readonly onToggleDone: (id: string) => void
  readonly onPickUp: (task: Task, button: HTMLElement) => void
  readonly onPointerDown: (event: PointerEvent, task: Task) => void
  readonly onAction: (action: QueueAction, task: Task) => void
}

/** The tasks that wait for a place on the card. */
export function Queue(props: QueueProps) {
  return (
    <section
      ref={props.panelRef}
      className={styles.queue}
      aria-labelledby="punch-queue-title"
      data-accepting={props.accepting || undefined}
      data-over={props.overQueue || undefined}
    >
      <header className={styles.head}>
        <h2 id="punch-queue-title" className={styles.title}>
          Queue
        </h2>
        <p className={styles.count}>{props.tasks.length} waiting</p>
      </header>
      <p className={styles.hint}>
        Drag a task onto the card, or pick it up with its grip and the arrow keys.
      </p>

      {props.tasks.length === 0 ? (
        <p className={styles.empty}>
          Nothing waiting. Press n to add a task, or type add in the command bar.
        </p>
      ) : (
        <ul className={styles.list}>
          {props.tasks.map((task) => (
            <li
              key={task.id}
              className={styles.row}
              data-selected={task.id === props.selectedId || undefined}
              data-dragging={task.id === props.draggingId || undefined}
              data-done={task.done || undefined}
            >
              <Check
                checked={task.done}
                onCheckedChange={() => props.onToggleDone(task.id)}
                label={`${task.title}, done`}
              />
              <Tooltip.Root>
                <Tooltip.Trigger
                  render={
                    <button
                      type="button"
                      className={styles.grip}
                      aria-label={`Pick up ${task.title}, ${formatDuration(task.minutes)}, to place it on the card`}
                      onPointerDown={(event) => props.onPointerDown(event, task)}
                      onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault()
                          props.onPickUp(task, event.currentTarget)
                        }
                      }}
                    />
                  }
                >
                  <IconGripVertical size={20} stroke={2.5} aria-hidden="true" />
                </Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Positioner sideOffset={6}>
                    <Tooltip.Popup className={cx(THEME, ui.tip)}>Pick up</Tooltip.Popup>
                  </Tooltip.Positioner>
                </Tooltip.Portal>
              </Tooltip.Root>
              <button
                type="button"
                className={styles.body}
                aria-pressed={task.id === props.selectedId}
                onClick={() => props.onSelect(task.id)}
                onPointerDown={(event) => props.onPointerDown(event, task)}
              >
                <span className={styles.name}>{task.title}</span>
                <span className={styles.meta}>
                  <Glyph category={task.category} size={11} />
                  <span>{categoryLabel(task.category)}</span>
                  <span className={styles.length}>{formatDuration(task.minutes)}</span>
                </span>
              </button>
              <RowMenu task={task} onAction={props.onAction} />
            </li>
          ))}
        </ul>
      )}

      <p className={styles.drop} aria-hidden="true">
        Drop here to unschedule
      </p>
    </section>
  )
}

function RowMenu({
  task,
  onAction,
}: {
  readonly task: Task
  readonly onAction: (action: QueueAction, task: Task) => void
}) {
  return (
    <Menu.Root>
      <Tooltip.Root>
        <Tooltip.Trigger
          render={
            <Menu.Trigger
              aria-label={`Actions for ${task.title}`}
              className={cx(ui.iconButton, ui.compact)}
            />
          }
        >
          <IconDots size={20} stroke={2.5} aria-hidden="true" />
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner sideOffset={6}>
            <Tooltip.Popup className={cx(THEME, ui.tip)}>Actions</Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
      <Menu.Portal>
        <Menu.Positioner sideOffset={4} align="end">
          <Menu.Popup className={cx(THEME, ui.menuPopup)} aria-label={`Actions for ${task.title}`}>
            <Menu.Item className={ui.menuItem} onClick={() => onAction("place", task)}>
              Place in the next free slot
            </Menu.Item>
            <Menu.Item className={ui.menuItem} onClick={() => onAction("start", task)}>
              Start focus
            </Menu.Item>
            <Menu.Item className={ui.menuItem} onClick={() => onAction("edit", task)}>
              Edit&hellip;
            </Menu.Item>
            <Menu.Item className={ui.menuItem} onClick={() => onAction("done", task)}>
              {task.done ? "Mark not done" : "Mark done"}
            </Menu.Item>
            <Menu.Separator className={ui.menuRule} />
            <Menu.Item className={ui.menuItem} onClick={() => onAction("remove", task)}>
              Remove&hellip;
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** The typed commands, with a line of syntax for the one being typed or pointed at. */
export function CommandList({
  command,
  onPick,
}: {
  /** What is typed in the command bar now. */
  readonly command: string
  readonly onPick: (verb: string) => void
}) {
  const [peek, setPeek] = useState<string | null>(null)
  const typed = command.trim().split(/\s+/)[0]?.toLowerCase() ?? ""
  const shown =
    COMMAND_LIST.find((item) => item.verb === (peek ?? typed)) ??
    COMMAND_LIST.find((item) => typed !== "" && item.verb.startsWith(typed)) ??
    COMMAND_LIST[0]!

  return (
    <section className={styles.commands} aria-labelledby="punch-commands-title">
      <h2 id="punch-commands-title" className={styles.title}>
        Commands
      </h2>
      <ul className={styles.chips}>
        {COMMAND_LIST.map((item) => (
          <li key={item.verb}>
            <button
              type="button"
              className={styles.chip}
              data-active={item.verb === shown.verb || undefined}
              onClick={() => onPick(item.verb)}
              onPointerEnter={() => setPeek(item.verb)}
              onPointerLeave={() => setPeek(null)}
              onFocus={() => setPeek(item.verb)}
              onBlur={() => setPeek(null)}
            >
              {item.verb}
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.syntax}>
        <code className={styles.example}>{shown.example}</code>
        <span className={styles.gloss}>{shown.gloss}</span>
      </p>
    </section>
  )
}
