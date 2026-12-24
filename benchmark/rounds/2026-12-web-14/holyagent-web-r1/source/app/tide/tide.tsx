"use client"

import { Toast } from "@base-ui/react/toast"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  createContext,
  type ReactElement,
  type ReactNode,
  use,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react"

import { type CategoryId, isScheduled, remaining, share, type Task } from "./model"
import { focusTask, forgetOrigin, neighbourOf, rememberOrigin } from "./motion"
import { createTide, type Tide, type TideState } from "./store"
import { TaskDialog } from "./task-dialog"

import parts from "./parts.module.css"

const TideContext = createContext<Tide | null>(null)
/** The element of the vision, so what opens over it keeps its fonts and colours. */
const RootContext = createContext<HTMLElement | null>(null)

export const useTideStore = () => {
  const tide = use(TideContext)
  if (tide === null) throw new Error("useTideStore needs a TideShell around it")
  return tide
}

export const useRoot = () => use(RootContext)

/** Reads one part of the state; the component draws again only when that part changes. */
export const useTide = <Part,>(select: (state: TideState) => Part) => {
  const tide = useTideStore()
  return useSyncExternalStore(
    tide.subscribe,
    () => select(tide.get()),
    () => select(tide.get()),
  )
}

const POLL_MS = 100
const FAST = 60

/** Runs the day's clock: once a second, or ten times a second when it runs fast. */
const useClock = (tide: Tide) => {
  const fast = useSyncExternalStore(
    tide.subscribe,
    () => tide.get().fast,
    () => tide.get().fast,
  )
  useEffect(() => {
    let last = performance.now()
    let kept = 0
    const id = window.setInterval(() => {
      const time = performance.now()
      kept += ((time - last) / 1000) * (fast ? FAST : 1)
      last = time
      const whole = Math.floor(kept)
      if (whole < 1) return
      kept -= whole
      tide.tick(whole)
    }, POLL_MS)
    return () => window.clearInterval(id)
  }, [tide, fast])
  return fast
}

function Toasts() {
  const { toasts } = Toast.useToastManager()
  const root = useRoot()
  return (
    <Toast.Portal container={root}>
      <Toast.Viewport className={parts["toasts"]} data-part="toasts">
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} className={parts["toast"]} data-part="toast">
            <Toast.Content className={parts["toastContent"]}>
              <Toast.Title render={<p />} className={parts["toastTitle"]} />
              <Toast.Action className={parts["toastAction"]} data-part="toast-action" />
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  )
}

/**
 * Everything a vision stands on: the state, the clock, the messages, the tooltips and the task
 * form. `className` carries the vision's own fonts and colours down to all of it.
 */
export function TideShell({
  children,
  className,
  mark,
}: {
  readonly children: ReactNode
  readonly className: string
  readonly mark: (category: CategoryId) => ReactNode
}) {
  const [tide] = useState(createTide)
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const fast = useClock(tide)
  return (
    <TideContext value={tide}>
      <RootContext value={root}>
        <Tooltip.Provider delay={350} closeDelay={60}>
          <Toast.Provider toastManager={tide.toasts} limit={1}>
            <div
              ref={setRoot}
              className={`${parts["shell"]} ${className}`}
              style={{ "--tick": fast ? "120ms" : "1000ms" }}
            >
              {children}
              <TaskDialog mark={mark} />
              <Toasts />
            </div>
          </Toast.Provider>
        </Tooltip.Provider>
      </RootContext>
    </TideContext>
  )
}

/** Names an icon button on hover and focus. */
export function Tip({
  label,
  children,
  side = "top",
}: {
  readonly label: string
  readonly children: ReactElement<Record<string, unknown>>
  readonly side?: "top" | "bottom" | "left" | "right"
}) {
  const root = useRoot()
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal container={root}>
        <Tooltip.Positioner side={side} sideOffset={8} className={parts["tipPlace"]}>
          <Tooltip.Popup className={parts["tip"]} data-part="tip">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** The clock in whole minutes, so what only shows minutes draws once a minute. */
export const useMinute = () => useTide((state) => Math.floor(state.now / 60))

export type FocusStatus = "idle" | "running" | "paused"

/** The task the timer is about: the one it runs on, or else the selected one. */
export const useFocus = () => {
  const timer = useTide((state) => state.timer)
  const task = useTide((state) =>
    state.tasks.find((other) => other.id === (state.timer?.taskId ?? state.selected)),
  )
  const focused = useTide((state) => (task === undefined ? 0 : (state.focus[task.id] ?? 0)))
  const status: FocusStatus = timer === null ? "idle" : timer.running ? "running" : "paused"
  return {
    task,
    status,
    focused,
    left: task === undefined ? 0 : remaining(task, focused),
    ratio: task === undefined ? 0 : share(task, focused),
  }
}

export const useSelected = () =>
  useTide((state) => state.tasks.find((task) => task.id === state.selected))

/** Whether the pointer is carrying this task, so its place in the page can step back. */
export const useLifted = (id: string) =>
  useTide((state) => state.placing?.by === "pointer" && state.placing.id === id)

/** Moves the keyboard to the start button once Stop or Done took the pressed one away. */
const focusStart = () =>
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const start = [...document.querySelectorAll<HTMLElement>("[data-start]")].find(
        (element) => element.offsetParent !== null,
      )
      start?.focus()
    }),
  )

/** What a person does to a task, with the movement and the keyboard following along. */
export const useTaskActions = () => {
  const tide = useTideStore()
  return {
    toggleFocus: (id: string) => {
      const { timer, tasks } = tide.get()
      if (timer?.taskId === id && timer.running) return tide.pause()
      if (tasks.some((task) => task.id === id && !isScheduled(task))) rememberOrigin(id)
      tide.start(id)
    },
    stop: () => {
      tide.stop()
      focusStart()
    },
    complete: (task: Task) => tide.complete(task.id, !task.done),
    shelve: (id: string) => {
      rememberOrigin(id)
      tide.unschedule(id)
      focusTask(id)
    },
    remove: (id: string) => {
      const next = neighbourOf(id)
      tide.remove(id)
      focusTask(next)
    },
    edit: (id: string) => tide.openEditor(id),
    beginPlacing: (id: string) => tide.beginPlacing(id),
    confirmPlacing: () => {
      const id = tide.get().placing?.id
      if (id === undefined) return false
      rememberOrigin(id)
      const placed = tide.confirmPlacing()
      if (placed) focusTask(id)
      else forgetOrigin(id)
      return placed
    },
    cancelPlacing: () => {
      const id = tide.get().placing?.id
      tide.cancelPlacing()
      focusTask(id)
    },
  }
}
