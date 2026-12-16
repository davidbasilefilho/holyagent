"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Menu } from "@base-ui/react/menu"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconCheck, IconDots, IconInbox, IconPencil, IconTrash } from "@tabler/icons-react"
import type { ComponentPropsWithoutRef, ReactNode } from "react"

import { categoryLabel, type Category, type Task } from "../../tide/data"
import type { Origin, TaskActions } from "./model"

import shared from "./shared.module.css"

/** A small solid square in the category's color. The label always sits beside it. */
export function Mark({ category }: { readonly category: Category }) {
  return <span className={shared.mark} data-category={category} aria-hidden="true" />
}

/** A mark followed by the category name. */
export function CategoryTag({ category, className }: { category: Category; className?: string }) {
  return (
    <span className={className} data-category-tag="">
      <Mark category={category} />
      <span>{categoryLabel(category)}</span>
    </span>
  )
}

interface IconButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "children"> {
  /** The accessible name, also shown as a tooltip on hover and focus. */
  readonly label: string
  readonly small?: boolean
  readonly children: ReactNode
}

/** An icon-only button with a tooltip. */
export function IconButton({ label, small, className, children, ...rest }: IconButtonProps) {
  const classes = [shared.iconBtn, small ? shared.iconBtnSm : "", className ?? ""].join(" ")
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={<button type="button" className={classes} aria-label={label} {...rest} />}
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6} className={shared.positioner}>
          <Tooltip.Popup className={`${shared.tokens} ${shared.tooltip}`}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** The completion checkbox of a task. */
export function DoneCheck({ task, actions }: { task: Task; actions: TaskActions }) {
  return (
    <Checkbox.Root
      className={shared.check}
      checked={task.done}
      onCheckedChange={() => actions.toggleDone(task)}
      aria-label={`Mark ${task.title} as done`}
    >
      <Checkbox.Indicator className={shared.checkIndicator}>
        <IconCheck size={12} stroke={3.5} aria-hidden="true" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}

function originOf(element: Element): Origin {
  const rect = element.getBoundingClientRect()
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

/** Edit, return to the inbox and remove, behind one menu button. */
export function TaskMenu({
  task,
  actions,
  small,
}: {
  readonly task: Task
  readonly actions: TaskActions
  readonly small?: boolean
}) {
  const label = `More actions for ${task.title}`
  const classes = [shared.iconBtn, small ? shared.iconBtnSm : ""].join(" ")
  return (
    <Menu.Root>
      <Tooltip.Root>
        <Tooltip.Trigger
          render={
            <Menu.Trigger
              className={classes}
              aria-label={label}
              data-task-menu={task.id}
              type="button"
            />
          }
        >
          <IconDots size={18} stroke={1.75} aria-hidden="true" />
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner sideOffset={6} className={shared.positioner}>
            <Tooltip.Popup className={`${shared.tokens} ${shared.tooltip}`}>
              More actions
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className={shared.positioner}>
          <Menu.Popup className={`${shared.tokens} ${shared.menu}`}>
            <Menu.Item
              className={shared.menuItem}
              onClick={(event) => actions.edit(task, originOf(event.currentTarget))}
            >
              <IconPencil size={16} stroke={1.75} aria-hidden="true" />
              Edit task
            </Menu.Item>
            {task.start !== null ? (
              <Menu.Item className={shared.menuItem} onClick={() => actions.unschedule(task)}>
                <IconInbox size={16} stroke={1.75} aria-hidden="true" />
                Return to inbox
              </Menu.Item>
            ) : null}
            <Menu.Item
              className={shared.menuItem}
              onClick={(event) => actions.remove(task, originOf(event.currentTarget))}
            >
              <IconTrash size={16} stroke={1.75} aria-hidden="true" />
              Remove task
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
