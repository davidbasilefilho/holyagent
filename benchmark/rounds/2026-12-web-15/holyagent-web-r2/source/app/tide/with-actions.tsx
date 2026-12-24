"use client"

import { Popover } from "@base-ui/react/popover"
import { type ReactNode, useRef, useState } from "react"

import type { Task } from "./data"
import { focusSoon, taskSelector } from "./hooks"
import type { Styles, TaskAction } from "./parts"

import base from "./base.module.css"

/** A task that opens its actions where it is: a panel that grows from it, over what lies beneath. */
export const WithActions = ({
  task,
  actions,
  className,
  styles,
  onOpen,
  children,
}: {
  readonly task: Task
  readonly actions: ReadonlyArray<TaskAction>
  readonly className: string | undefined
  readonly styles: Styles
  readonly onOpen?: () => void
  readonly children: ReactNode
}) => {
  const [open, setOpen] = useState(false)
  const acted = useRef(false)
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          acted.current = false
          onOpen?.()
        }
        setOpen(next)
      }}
    >
      <Popover.Trigger data-task={task.id} className={className}>
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className={base.layer} sideOffset={10} collisionPadding={16}>
          <Popover.Popup
            className={styles["actions"]}
            aria-label={`Actions for ${task.title}`}
            finalFocus={() => !acted.current}
          >
            {actions.map(({ name, icon: Icon, run }) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  acted.current = true
                  // The task takes the focus first, so a form that opens gives it back there.
                  document.querySelector<HTMLElement>(taskSelector(task.id))?.focus()
                  setOpen(false)
                  run()
                  if (name === "Mark done" || name === "Reopen") focusSoon(taskSelector(task.id))
                }}
              >
                <Icon size={18} stroke={1.75} aria-hidden="true" />
                {name}
              </button>
            ))}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
