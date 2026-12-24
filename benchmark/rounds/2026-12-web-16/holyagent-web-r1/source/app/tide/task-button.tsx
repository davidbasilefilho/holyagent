"use client"

import { Button } from "@base-ui/react/button"
import { Popover } from "@base-ui/react/popover"
import { type ComponentProps, useRef, useState } from "react"

import type { TaskAction } from "./actions"
import { CATEGORY_LABEL, type Task } from "./data"
import { clockSpan, length } from "./time"
import type { Looks } from "./ui"

interface TaskButtonProps extends ComponentProps<"button"> {
  readonly task: Task
  readonly actions: ReadonlyArray<TaskAction>
  readonly theme: string
  readonly looks: Looks
  /** Called when the popover opens, so the vision can follow which task is chosen. */
  readonly onChoose: () => void
  /** Where a task without a time is, such as "In the inbox". */
  readonly waiting: string
}

/** A task's button, with the actions for the task in a popover that opens from it. */
export function TaskButton({
  task,
  actions,
  theme,
  looks,
  waiting,
  onChoose,
  children,
  ...button
}: TaskButtonProps) {
  const [open, setOpen] = useState(false)
  const moved = useRef(false)
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        moved.current = false
        setOpen(next)
        if (next) onChoose()
      }}
    >
      <Popover.Trigger data-task={task.id} {...button}>
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className={`${theme} ${looks["layer"]}`}
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={12}
        >
          <Popover.Popup className={looks["menu"]} finalFocus={() => !moved.current}>
            <Popover.Title className={looks["menuTitle"]}>{task.title}</Popover.Title>
            <Popover.Description className={looks["menuText"]}>
              {task.start === null ? waiting : clockSpan(task.start, task.minutes)},{" "}
              {CATEGORY_LABEL[task.category].toLowerCase()}, {length(task.focused / 60)} of{" "}
              {length(task.minutes)} focused
            </Popover.Description>
            <div className={looks["menuActions"]}>
              {actions.map(({ key, label, Icon, run, movesFocus }) => (
                <Button
                  key={key}
                  onClick={() => {
                    moved.current = movesFocus
                    setOpen(false)
                    run()
                  }}
                >
                  <Icon size={18} aria-hidden="true" />
                  {label}
                </Button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
