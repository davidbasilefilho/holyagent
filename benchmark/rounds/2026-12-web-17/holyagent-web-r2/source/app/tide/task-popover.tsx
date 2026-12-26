import { Popover } from "@base-ui/react/popover"
import { type ReactNode, useRef, useState } from "react"

import { type TaskActionOptions, taskActions, timerActions } from "./actions"
import type { Task } from "./data"
import type { Styles } from "./parts"
import { remaining, type Tide } from "./store"
import { duration, span } from "./time"

/** The actions that take the keyboard focus elsewhere, so it does not go back to the task. */
const LEAVES = new Set(["move", "shelve", "edit", "remove"])

interface TaskPopoverProps {
  readonly tide: Tide
  readonly task: Task
  readonly options: TaskActionOptions
  readonly className: string | undefined
  /** Runs before the timer starts on a waiting task, which moves to the timeline by itself. */
  readonly onStart: (task: Task) => void
  /** The vision's class names, with the ones that load its fonts as `fonts`. */
  readonly styles: Styles
  readonly children: ReactNode
}

/** What stands for a task on the page: pressed, it opens the task's actions over the page. */
export const TaskPopover = ({
  tide,
  task,
  options,
  className,
  onStart,
  styles,
  children,
}: TaskPopoverProps) => {
  const [isOpen, setIsOpen] = useState(false)
  const leaves = useRef(false)
  const show = (open: boolean) => {
    leaves.current = false
    setIsOpen(open)
    if (open) tide.select(task.id)
  }
  const isTimed = !task.done && remaining(task) > 0
  const actions = [
    ...(isTimed ? timerActions(tide, task) : []),
    ...taskActions(tide, task, options),
  ]
  return (
    <Popover.Root open={isOpen} onOpenChange={show}>
      <Popover.Trigger
        className={className}
        onContextMenu={(event) => {
          event.preventDefault()
          show(true)
        }}
      >
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className={styles["positioner"]} sideOffset={10} collisionPadding={12}>
          <Popover.Popup
            className={`${styles["popover"]} ${styles["fonts"]}`}
            finalFocus={() => !leaves.current}
          >
            <Popover.Title className={styles["popoverTitle"]}>
              {task.title}
              <span>
                {task.start === null ? duration(task.minutes) : span(task.start, task.minutes)}
              </span>
            </Popover.Title>
            <div className={styles["popoverActions"]}>
              {actions.map(({ key, label, Icon, run }) => (
                <button
                  key={key}
                  type="button"
                  data-main={key === "run" || undefined}
                  onClick={() => {
                    leaves.current = LEAVES.has(key)
                    setIsOpen(false)
                    if (key === "run" && tide.focus?.taskId !== task.id) onStart(task)
                    run()
                  }}
                >
                  <Icon aria-hidden="true" size={20} stroke={1.75} />
                  {label}
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
