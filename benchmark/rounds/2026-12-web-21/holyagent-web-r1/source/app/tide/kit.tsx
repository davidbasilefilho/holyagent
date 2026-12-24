"use client"

import { Menu } from "@base-ui/react/menu"
import { Toast } from "@base-ui/react/toast"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowBackUp,
  IconCalendarTime,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCircleDashed,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"

import type { Task } from "./content"
import { cx } from "./cx"
import { focusLabel, useReading } from "./focus"
import { type Look, TaskDialog } from "./task-dialog"
import { clock, span, useInBrowser } from "./time"
import type { Placing, Tide } from "./use-tide"

import styles from "./kit.module.css"

export type { Look } from "./task-dialog"

/** A button that shows only an icon, with its name for a screen reader and in a tooltip. */
export function IconButton({
  label,
  hint = label,
  tokens,
  children,
  ...props
}: {
  readonly label: string
  /** The shorter words of the tooltip, when the name says which task it is for. */
  readonly hint?: string
  readonly tokens: string
  readonly children: ReactNode
} & Omit<ComponentProps<"button">, "children">) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger type="button" aria-label={label} {...props}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner className={cx(tokens, styles.over)} sideOffset={8}>
          <Tooltip.Popup className={styles.tooltip}>{hint}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

const ICON = { "aria-hidden": true, size: 18 } as const

/** Every action of a task, as the menus and the rows of actions list them. */
export const taskActions = (tide: Tide, task: Task) => {
  const isRunning = tide.focus?.taskId === task.id && tide.running
  return [
    {
      id: "focus",
      label: focusLabel(tide, task),
      icon: isRunning ? <IconPlayerPause {...ICON} /> : <IconPlayerPlay {...ICON} />,
      run: () => tide.toggleFocus(task.id),
      moves: false,
    },
    {
      id: "done",
      label: task.done ? "Mark as not done" : "Mark as done",
      icon: task.done ? <IconCircleDashed {...ICON} /> : <IconCheck {...ICON} />,
      run: () => tide.setDone(task.id, !task.done),
      moves: false,
    },
    {
      id: "place",
      label: task.start === null ? "Schedule" : "Move",
      icon: <IconCalendarTime {...ICON} />,
      run: () => tide.beginPlacing(task.id),
      moves: true,
    },
    ...(task.start === null
      ? []
      : [
          {
            id: "shelve",
            label: `Back to the ${tide.shelf}`,
            icon: <IconArrowBackUp {...ICON} />,
            run: () => tide.shelve(task.id),
            moves: false,
          },
        ]),
    {
      id: "edit",
      label: "Edit",
      icon: <IconPencil {...ICON} />,
      run: () => tide.openEdit(task.id, tide.menu?.opener ?? document.activeElement),
      moves: true,
    },
    {
      id: "remove",
      label: "Remove",
      icon: <IconTrash {...ICON} />,
      run: () => tide.remove(task.id),
      moves: true,
    },
  ] as const
}

/** The actions of the task that was pressed, opening from it or from the pointer. */
function TaskMenu({ tide, look }: { readonly tide: Tide; readonly look: Look }) {
  const { menu } = tide
  const moved = useRef(false)
  if (menu === null) return null
  const task = tide.taskOf(menu.id) ?? menu.task
  return (
    <Menu.Root
      open={menu.open}
      onOpenChange={(open) => {
        if (!open) tide.closeMenu()
      }}
    >
      <Menu.Portal>
        <Menu.Positioner
          className={cx(look.tokens, styles.over)}
          anchor={menu.at === null ? menu.opener : { getBoundingClientRect: () => menu.at! }}
          align="start"
          sideOffset={6}
          collisionPadding={12}
        >
          <Menu.Popup
            className={cx(styles.popup, styles.menu)}
            aria-label={`Actions for ${task.title}`}
            finalFocus={() => {
              const leave = moved.current
              moved.current = false
              return leave ? false : menu.opener
            }}
          >
            {taskActions(tide, task).map(({ id, label, icon, run, moves }) => (
              <Menu.Item
                key={id}
                className={styles.option}
                onClick={() => {
                  moved.current = moves
                  run()
                }}
              >
                {icon}
                {label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function ToastList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
      toast={toast}
      swipeDirection={["down", "right"]}
      className={styles.toast}
    >
      <Toast.Content className={styles.toastContent}>
        <Toast.Title render={<p />} className={styles.toastTitle} />
        <Toast.Action className={cx(styles.button, styles.plain)} />
        <Toast.Close className={styles.toastClose} aria-label="Dismiss">
          <IconX aria-hidden="true" size={18} />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}

const STEPS: Readonly<Record<string, number>> = {
  ArrowRight: 15,
  ArrowDown: 15,
  ArrowLeft: -15,
  ArrowUp: -15,
  PageDown: 60,
  PageUp: -60,
}

/**
 * The way to schedule a task without dragging: a slider over the free times of the day, moved with
 * the arrow keys or its buttons, while the vision shows where the task would land.
 */
function PlacingBar({ tide, look }: { readonly tide: Tide; readonly look: Look }) {
  const { placing, range } = tide
  const [last, setLast] = useState<Placing | null>(placing)
  if (placing !== null && placing !== last) setLast(placing)
  const slider = useRef<HTMLInputElement>(null)
  const id = placing?.id
  const start = placing?.start
  const leave = useEffectEvent(() => tide.endPlacing(false))
  useEffect(() => {
    if (id === undefined) return
    slider.current?.focus({ preventScroll: true })
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") leave()
    }
    document.addEventListener("keydown", onEscape)
    return () => document.removeEventListener("keydown", onEscape)
  }, [id])
  useEffect(() => {
    if (start === undefined) return
    for (const preview of document.querySelectorAll("[data-preview]"))
      if (preview.checkVisibility()) preview.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [start])

  const task = tide.taskOf(last?.id)
  const open = placing !== null && task !== null
  const onKeyDown = (event: KeyboardEvent) => {
    if (placing === null) return
    const step = STEPS[event.key]
    if (step !== undefined) tide.movePlacing(placing.start + step)
    else if (event.key === "Home") tide.movePlacing(range.from - 1)
    else if (event.key === "End") tide.movePlacing(range.to + 1)
    else if (event.key === "Enter" || event.key === " ") tide.endPlacing(true)
    else return
    event.preventDefault()
  }

  return (
    <fieldset
      className={cx(look.tokens, styles.placing)}
      data-open={open || undefined}
      inert={!open}
      aria-label="Schedule a task"
    >
      {task === null || last === null ? null : (
        <>
          <div className={styles.placingValue}>
            <span className={styles.placingTitle}>{task.title}</span>
            <span className={styles.placingTime}>
              {clock(last.start)} to {clock(last.start + task.minutes)}
            </span>
            <input
              ref={slider}
              type="range"
              className={styles.placingRange}
              min={range.from}
              max={range.to - task.minutes}
              step={15}
              value={last.start}
              aria-label={`Start time for ${task.title}. Enter places it, Escape cancels.`}
              aria-valuetext={span(last.start, task.minutes)}
              onChange={(event) => tide.movePlacing(event.currentTarget.valueAsNumber)}
              onKeyDown={onKeyDown}
            />
          </div>
          <button
            type="button"
            className={styles.step}
            aria-label="Earlier"
            onClick={() => tide.movePlacing(last.start - 15)}
          >
            <IconChevronLeft aria-hidden="true" size={20} />
          </button>
          <button
            type="button"
            className={styles.step}
            aria-label="Later"
            onClick={() => tide.movePlacing(last.start + 15)}
          >
            <IconChevronRight aria-hidden="true" size={20} />
          </button>
          <button
            type="button"
            className={cx(styles.button, styles.plain)}
            onClick={() => tide.endPlacing(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className={cx(styles.button, styles.primary)}
            onClick={() => tide.endPlacing(true)}
          >
            Place
          </button>
        </>
      )}
    </fieldset>
  )
}

/** Says so once when the planned time of the running task is used up. */
function TimeWatch({ tide }: { readonly tide: Tide }) {
  const { running, current } = tide
  const { remaining } = useReading(current, tide.focus)
  const over = running && remaining <= 0
  const ring = useEffectEvent(() => {
    if (current === null) return
    tide.tell(`Time is up for ${current.title}. The timer counts on until you stop it.`, {
      label: "Mark as done",
      run: () => tide.setDone(current.id, true),
    })
  })
  useEffect(() => {
    if (over) ring()
  }, [over])
  return null
}

/** The parts every vision shares, dressed by its look: dialog, menu, messages and placing bar. */
export function Kit({
  tide,
  look,
  children,
}: {
  readonly tide: Tide
  readonly look: Look
  readonly children: ReactNode
}) {
  return (
    <Tooltip.Provider delay={500}>
      <Toast.Provider toastManager={tide.toasts} limit={1}>
        {children}
        <PlacingBar tide={tide} look={look} />
        <TaskMenu tide={tide} look={look} />
        <TaskDialog tide={tide} look={look} />
        <TimeWatch tide={tide} />
        <output className={styles.hidden}>
          <span key={tide.said.turn}>{tide.said.text}</span>
        </output>
        <Toast.Portal>
          <Toast.Viewport className={cx(look.tokens, styles.toasts)}>
            <ToastList />
          </Toast.Viewport>
        </Toast.Portal>
      </Toast.Provider>
    </Tooltip.Provider>
  )
}

/**
 * Shows a vision once the page runs in the browser. The exported page cannot know the time of the
 * visit, so it holds only the ground the day then appears on.
 */
export function InBrowser({
  className,
  children,
}: {
  readonly className: string
  readonly children: ReactNode
}) {
  const ready = useInBrowser()
  if (ready) return children
  return (
    <main className={className}>
      <h1 className={styles.hidden}>Tide, your day</h1>
    </main>
  )
}

export const hidden = styles.hidden
