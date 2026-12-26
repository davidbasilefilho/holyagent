"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBackUp,
  IconCheck,
  IconClockPlay,
  IconDots,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconTrash,
  type TablerIcon,
} from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import type { Task } from "./data"
import { usePortalRoot } from "./stage"
import type { Tide } from "./use-tide"

import styles from "./overlay.module.css"

export interface TaskAction {
  readonly key: string
  readonly label: string
  readonly icon: TablerIcon
  readonly run: () => void
}

/** The words a vision uses for its waiting list and its timeline. */
export interface Places {
  readonly schedule: string
  readonly waiting: string
}

/** What can be done with a task as it stands now, in the order every vision offers it. */
export const actionsOf = (
  task: Task,
  tide: Tide,
  { schedule, waiting }: Places,
): ReadonlyArray<TaskAction> => {
  const running = tide.running && tide.timer?.taskId === task.id
  const timed = tide.timer?.taskId === task.id
  const actions: Array<TaskAction> = []
  if (running)
    actions.push({ key: "pause", label: "Pause focus", icon: IconPlayerPause, run: tide.pause })
  else if (!task.done)
    actions.push({
      key: "start",
      label: timed ? "Resume focus" : "Start focus",
      icon: IconPlayerPlay,
      run: () => tide.start(task.id),
    })
  if (timed)
    actions.push({ key: "stop", label: "Stop focus", icon: IconPlayerStop, run: tide.stop })
  actions.push(
    {
      key: "done",
      label: task.done ? "Mark as open" : "Mark as done",
      icon: IconCheck,
      run: () => tide.toggleDone(task.id),
    },
    {
      key: "move",
      label: task.start === null ? schedule : "Move",
      icon: IconClockPlay,
      run: () => tide.beginPlacement(task.id),
    },
  )
  if (task.start !== null)
    actions.push({
      key: "wait",
      label: waiting,
      icon: IconArrowBackUp,
      run: () => tide.unschedule(task.id),
    })
  actions.push(
    { key: "edit", label: "Edit", icon: IconPencil, run: () => tide.openEdit(task.id) },
    { key: "remove", label: "Remove", icon: IconTrash, run: () => tide.remove(task.id) },
  )
  return actions
}

/**
 * The menu of a task, behind its button. A secondary press anywhere on the element that carries
 * the task's `data-task` opens the same menu at the pointer.
 */
export const TaskMenu = ({
  task,
  tide,
  places,
  className,
  onOpen,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly places: Places
  readonly className: string | undefined
  readonly onOpen?: () => void
}) => {
  const root = usePortalRoot()
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [point, setPoint] = useState<{ readonly x: number; readonly y: number } | null>(null)

  useEffect(() => {
    const area = trigger.current?.closest<HTMLElement>("[data-task]")
    if (!area) return undefined
    const show = (event: MouseEvent) => {
      event.preventDefault()
      setPoint({ x: event.clientX, y: event.clientY })
      setOpen(true)
    }
    area.addEventListener("contextmenu", show)
    return () => area.removeEventListener("contextmenu", show)
  }, [])

  const anchor =
    point === null
      ? undefined
      : { getBoundingClientRect: () => new DOMRect(point.x, point.y, 0, 0) }

  return (
    <Menu.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setPoint(null)
          onOpen?.()
        }
        setOpen(next)
      }}
    >
      <Menu.Trigger
        ref={trigger}
        className={className}
        aria-label={`Actions for ${task.title}`}
        data-no-drag=""
      >
        <IconDots size={18} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal container={root}>
        <Menu.Positioner
          anchor={anchor}
          align={point === null ? "end" : "start"}
          sideOffset={point === null ? 6 : 2}
          style={{ zIndex: 45 }}
        >
          <Menu.Popup className={styles["menu"]}>
            {actionsOf(task, tide, places).map(({ key, label, icon: Icon, run }) => (
              <Menu.Item key={key} className={styles["item"]} onClick={run}>
                <Icon size={18} aria-hidden="true" />
                {label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
