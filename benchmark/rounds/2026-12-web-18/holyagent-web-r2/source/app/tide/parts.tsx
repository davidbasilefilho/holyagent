"use client"

import { Menu } from "@base-ui/react/menu"
import { Meter } from "@base-ui/react/meter"
import { Switch } from "@base-ui/react/switch"
import { Toast } from "@base-ui/react/toast"
import {
  IconArrowBackUp,
  IconCalendarPlus,
  IconCheck,
  IconMinus,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconRotate,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import {
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import type { Task } from "./data"
import { TIME_LAPSE } from "./state"
import { focusBlock, messages, prefersStill, type Tide, useHost, useTide } from "./store"
import { length, span } from "./time"

const never = () => () => undefined

/**
 * Shows a vision once it runs in the browser. The pages are generated ahead of the visit, so the
 * day, the hour and the width are only known here.
 */
export function Boot({
  className,
  children,
}: {
  readonly className: string
  readonly children: ReactNode
}) {
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  )
  if (ready) return children
  return (
    <main className={className} aria-busy="true">
      <h1 className="sr-only">Tide</h1>
    </main>
  )
}

/** Whether a media query holds, kept up to date. */
export const useMedia = (query: string) =>
  useSyncExternalStore(
    (changed) => {
      const list = matchMedia(query)
      list.addEventListener("change", changed)
      return () => list.removeEventListener("change", changed)
    },
    () => matchMedia(query).matches,
    () => false,
  )

export interface TaskAction {
  readonly key: string
  readonly label: string
  readonly icon: typeof IconCheck
  readonly run: () => void
}

/** What can be done with a task now, in the order every vision offers it. */
export const actionsFor = (tide: Tide, task: Task, words?: { back?: string; place?: string }) => {
  const live = tide.timer?.taskId === task.id && tide.running
  const paused = tide.timer?.taskId === task.id && tide.timer.status === "paused"
  const list: Array<TaskAction> = []
  if (!task.done)
    list.push(
      live
        ? { key: "pause", label: "Pause focus", icon: IconPlayerPause, run: tide.pause }
        : {
            key: "start",
            label: paused ? "Resume focus" : "Start focus",
            icon: IconPlayerPlay,
            run: () => tide.start(task.id),
          },
    )
  list.push({
    key: "done",
    label: task.done ? "Reopen" : "Mark done",
    icon: task.done ? IconRotate : IconCheck,
    run: () => tide.toggle(task.id),
  })
  list.push({
    key: "place",
    label: task.start === null ? (words?.place ?? "Schedule") : "Move",
    icon: IconCalendarPlus,
    run: () => tide.place(task.id),
  })
  if (task.start !== null)
    list.push({
      key: "back",
      label: words?.back ?? "Back to inbox",
      icon: IconArrowBackUp,
      run: () => tide.unschedule(task.id),
    })
  list.push(
    { key: "edit", label: "Edit", icon: IconPencil, run: () => tide.openEditor(task.id) },
    { key: "remove", label: "Remove", icon: IconTrash, run: () => tide.remove(task.id) },
  )
  return list
}

interface MenuState {
  readonly id: string
  readonly anchor: Element | { readonly getBoundingClientRect: () => DOMRect }
}

/**
 * The menu of a task's actions, opened by a press on the task or, at the pointer, by a secondary
 * press. One menu serves every task of a vision.
 */
export const useTaskMenu = () => {
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [open, setOpen] = useState(false)
  return {
    menu,
    open,
    openId: open ? menu?.id : undefined,
    close: () => setOpen(false),
    openAt: (id: string, anchor: Element) => {
      setMenu({ id, anchor })
      setOpen(true)
    },
    onContextMenu: (id: string) => (event: ReactMouseEvent) => {
      event.preventDefault()
      const box = new DOMRect(event.clientX, event.clientY, 0, 0)
      setMenu({ id, anchor: { getBoundingClientRect: () => box } })
      setOpen(true)
    },
  }
}

export function TaskMenu({
  control,
  words,
  side = "bottom",
}: {
  readonly control: ReturnType<typeof useTaskMenu>
  readonly words?: { readonly back?: string; readonly place?: string }
  readonly side?: "bottom" | "right"
}) {
  const tide = useTide()
  const host = useHost()
  const chosen = useRef<string | null>(null)
  const task = tide.taskOf(control.menu?.id)
  // The list keeps the words it opened with while it fades out.
  const [shown, setShown] = useState<{ title: string; list: ReadonlyArray<TaskAction> } | null>(
    null,
  )
  const actions = task === undefined ? [] : actionsFor(tide, task, words)
  const view = control.open || shown === null ? { title: task?.title ?? "", list: actions } : shown
  return (
    <Menu.Root
      open={control.open && task !== undefined}
      onOpenChange={(open) => {
        if (open) return
        setShown(view)
        control.close()
      }}
      onOpenChangeComplete={(open) => {
        if (!open) setShown(null)
      }}
    >
      <Menu.Portal container={host}>
        <Menu.Positioner
          className="tide-positioner"
          anchor={control.menu?.anchor ?? null}
          side={side}
          align="start"
          sideOffset={6}
          collisionPadding={12}
        >
          <Menu.Popup
            className="tide-menu"
            aria-label={view.title}
            finalFocus={() => {
              const key = chosen.current
              chosen.current = null
              // Placing and editing move the focus themselves.
              if (key !== "place" && key !== "edit" && control.menu) focusBlock(control.menu.id)
              return false
            }}
          >
            {view.list.map(({ key, label, icon: Icon, run }) => (
              <Menu.Item
                key={key}
                className="tide-item"
                data-action={key}
                onClick={() => {
                  chosen.current = key
                  run()
                }}
              >
                <Icon aria-hidden="true" size={18} stroke={1.75} />
                {label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/**
 * The bar that places a task without dragging: arrow keys or its buttons move the slot, Enter or
 * Place puts the task down, Escape gives up. It holds the focus while it is open.
 */
export function Placer({ className = "" }: { readonly className?: string }) {
  const { preview } = useTide()
  if (preview?.via !== "keys") return null
  return <PlacerBar key={preview.id} className={className} />
}

function PlacerBar({ className }: { readonly className: string }) {
  const tide = useTide()
  const slot = useRef<HTMLInputElement>(null)
  const { preview } = tide
  const task = tide.taskOf(preview?.id)

  useEffect(() => {
    // A menu that is still closing would take the focus back in this frame.
    const frame = requestAnimationFrame(() => slot.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [])
  // Escape gives up from anywhere, also when the focus is on the timeline.
  const escape = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key === "Escape") tide.cancelPlacing()
  })
  useEffect(() => {
    const listen = (event: globalThis.KeyboardEvent) => escape(event)
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [])
  const start = preview?.start
  useEffect(() => {
    document.querySelector("[data-ghost]")?.scrollIntoView({
      // The middle, since the bar itself lies over the edge of a small screen.
      block: "center",
      inline: "center",
      behavior: prefersStill() ? "auto" : "smooth",
    })
  }, [start])

  if (preview === null || task === undefined) return null
  const text = `${span(preview.start, task.minutes)}${preview.clash === null ? "" : `, taken by ${preview.clash}`}`

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") tide.placeNow()
    else if (event.key === "ArrowDown" || event.key === "ArrowRight") tide.nudge(1)
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") tide.nudge(-1)
    else if (event.key === "PageDown") tide.nudge(4)
    else if (event.key === "PageUp") tide.nudge(-4)
    else return
    event.preventDefault()
  }

  return (
    <fieldset className={`tide-placer ${className}`} aria-label={`Place ${task.title}`}>
      <p className="tide-placer-title">{task.title}</p>
      <div className="tide-placer-row">
        <button
          type="button"
          className="tide-round"
          aria-label="Earlier"
          onClick={() => tide.nudge(-1)}
        >
          <IconMinus aria-hidden="true" size={18} />
        </button>
        <input
          ref={slot}
          className="tide-placer-slot"
          role="spinbutton"
          readOnly
          value={span(preview.start, task.minutes)}
          aria-label="Time. Arrow keys move it, Enter places the task, Escape cancels"
          aria-valuenow={preview.start}
          aria-valuetext={text}
          data-clash={preview.clash === null ? undefined : ""}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          className="tide-round"
          aria-label="Later"
          onClick={() => tide.nudge(1)}
        >
          <IconPlus aria-hidden="true" size={18} />
        </button>
        <button type="button" className="te-button" onClick={tide.cancelPlacing}>
          Cancel
        </button>
        <button type="button" className="te-button te-primary" onClick={tide.placeNow}>
          Place
        </button>
      </div>
    </fieldset>
  )
}

function MessageList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className="tide-toast">
      <Toast.Content className="tide-toast-content">
        <Toast.Title className="tide-toast-text" render={<p />} />
        <Toast.Action className="te-button" />
        <Toast.Close className="tide-round" aria-label="Dismiss">
          <IconX aria-hidden="true" size={18} />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}

/** Short messages with an undo or a reason, one at a time, in a corner nothing else uses. */
export function Messages() {
  const host = useHost()
  return (
    <Toast.Provider toastManager={messages} limit={1}>
      <Toast.Portal container={host}>
        <Toast.Viewport className="tide-toasts">
          <MessageList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}

/** How much of a task's plan is focused, for a screen reader; what it holds is how it looks. */
export function FocusMeter({
  task,
  className,
  live,
  children,
}: {
  readonly task: Task
  readonly className?: string | undefined
  readonly live: boolean
  readonly children: ReactNode
}) {
  const focused = Math.floor(task.focused / 60)
  return (
    <Meter.Root
      className={className}
      value={focused}
      max={task.minutes}
      aria-label={`Focused on ${task.title}`}
      getAriaValueText={() => `${length(focused)} of ${length(task.minutes)}`}
      data-live={live || undefined}
    >
      {children}
    </Meter.Root>
  )
}

/** Runs the planner's clock a minute a second, to watch an hour of focus go by. */
export function TimeLapse() {
  const tide = useTide()
  return (
    // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- the switch is the control
    <label className="tide-lapse">
      <Switch.Root
        className="tide-switch"
        checked={tide.speed !== 1}
        onCheckedChange={(on) => tide.setSpeed(on ? TIME_LAPSE : 1)}
      >
        <Switch.Thumb className="tide-thumb" />
      </Switch.Root>
      Time-lapse, a minute a second
    </label>
  )
}
