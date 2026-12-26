"use client"

import { Popover } from "@base-ui/react/popover"
import {
  IconCheck,
  IconInbox,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconRipple,
  IconTrash,
} from "@tabler/icons-react"
import { createContext, type ReactNode, use, useRef, useState } from "react"

import { beginDrag, type DragSurface } from "../../tide/drag"
import { categoryName, duration, isScheduled, span, type Task } from "../../tide/model"
import type { Feel } from "../../tide/motion"
import { useRoot, useTaskActions, useTide, useTideStore } from "../../tide/tide"

import s from "./vision.module.css"

/** How a pebble falls into its place: past it, back, and still. */
export const DROP: Feel = {
  duration: 620,
  easing:
    "linear(0, 0.036, 0.137, 0.282, 0.449, 0.617, 0.769, 0.893, 0.985, 1.044, 1.073, 1.079, 1.069, 1.05, 1.029, 1.011, 0.998, 0.99, 0.987, 0.988, 0.991, 0.995, 0.999, 1)",
}

/** Shows the stream, where it is a view of its own, and starts to place a task in it. */
export const PlaceContext = createContext<(id: string) => void>(() => undefined)

/** What can be done with a pebble, in a card that grows out of it. */
function Actions({
  task,
  close,
}: {
  readonly task: Task
  readonly close: (back: boolean) => void
}) {
  const actions = useTaskActions()
  const place = use(PlaceContext)
  const running = useTide((state) => state.timer?.taskId === task.id && state.timer.running)
  const planned = isScheduled(task)
  const list = [
    {
      label: task.done ? "Not done" : "Done",
      icon: IconCheck,
      run: () => {
        actions.complete(task)
        close(true)
      },
    },
    {
      label: planned ? "Move" : "Place",
      icon: IconRipple,
      run: () => {
        close(false)
        place(task.id)
      },
    },
    {
      label: "Edit",
      icon: IconPencil,
      run: () => {
        close(false)
        actions.edit(task.id)
      },
    },
    ...(planned
      ? [
          {
            label: "To the tray",
            icon: IconInbox,
            run: () => {
              close(false)
              actions.shelve(task.id)
            },
          },
        ]
      : []),
    {
      label: "Remove",
      icon: IconTrash,
      run: () => {
        close(false)
        actions.remove(task.id)
      },
    },
  ]
  return (
    <>
      <Popover.Title className={s.popTitle}>{task.title}</Popover.Title>
      <Popover.Description className={s.small}>
        {categoryName(task.category)}, {duration(task.minutes)}
        {task.start === null ? "" : `, ${span(task.start, task.minutes)}`}
      </Popover.Description>
      <div className={s.popActions}>
        <button
          type="button"
          className={s.plum}
          onClick={() => {
            actions.toggleFocus(task.id)
            close(true)
          }}
        >
          {running ? (
            <IconPlayerPause size={20} aria-hidden="true" />
          ) : (
            <IconPlayerPlay size={20} aria-hidden="true" />
          )}
          {running ? "Pause the jar" : "Focus on this"}
        </button>
        {list.map(({ label, icon: Icon, run }) => (
          <button key={label} type="button" className={s.pale} onClick={run}>
            <Icon size={20} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </>
  )
}

/** A pebble that is dragged to a time, or pressed for its actions. */
export function PebbleButton({
  task,
  surface,
  className,
  children,
}: {
  readonly task: Task
  readonly surface: DragSurface
  readonly className: string | undefined
  readonly children: ReactNode
}) {
  const tide = useTideStore()
  const root = useRoot()
  const [open, setOpen] = useState(false)
  /** Whether the keyboard returns to the pebble as its card closes, or has somewhere else to go. */
  const back = useRef(true)
  const selected = useTide((state) => state.selected === task.id)
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        back.current = true
        setOpen(next)
        if (next) tide.select(task.id)
      }}
    >
      <Popover.Trigger
        className={className}
        data-task-button={task.id}
        data-selected={selected ? "" : undefined}
        onPointerDown={(event) =>
          beginDrag(
            event,
            task.id,
            tide,
            surface,
            event.currentTarget.querySelector("[data-task]") ?? undefined,
          )
        }
      >
        {children}
      </Popover.Trigger>
      <Popover.Portal container={root}>
        <Popover.Positioner
          className={s.popPlace}
          side="bottom"
          align="center"
          sideOffset={6}
          collisionPadding={12}
        >
          <Popover.Popup className={s.pop} finalFocus={() => back.current}>
            <Actions
              task={task}
              close={(returns) => {
                back.current = returns
                setOpen(false)
              }}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
