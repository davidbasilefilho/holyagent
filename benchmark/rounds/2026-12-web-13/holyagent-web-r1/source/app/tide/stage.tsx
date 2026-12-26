"use client"

import { Toast } from "@base-ui/react/toast"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconX } from "@tabler/icons-react"
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useRef,
  useSyncExternalStore,
} from "react"

import type { PlacingApi } from "./placing"
import { span } from "./time"

const Root = createContext<RefObject<HTMLDivElement | null>>({ current: null })

/** The root element of the vision, where its dialogs, menus and hints open so its styles apply. */
export const useRoot = () => use(Root)

const never = () => () => undefined

/** Whether the page runs in the browser: the day depends on the clock, which a build has not. */
const useInBrowser = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  )

const Toasts = () => {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className="toast">
      <Toast.Content className="toast-content">
        <div className="toast-text">
          <Toast.Title className="toast-title" />
          <Toast.Description className="toast-description" />
        </div>
        <Toast.Action className="toast-action" />
        <Toast.Close className="toast-close" aria-label="Dismiss">
          <IconX size={16} aria-hidden="true" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}

/** The ground a vision stands on: its root element, its messages and its hints. */
export function Stage({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const ready = useInBrowser()
  return (
    <Root value={root}>
      <div ref={root} className={`stage ${name}`}>
        {ready ? (
          <Toast.Provider limit={1} timeout={5000}>
            <Tooltip.Provider delay={350}>{children}</Tooltip.Provider>
            <Toast.Viewport className="toasts">
              <Toasts />
            </Toast.Viewport>
          </Toast.Provider>
        ) : (
          <main>
            <h1 className="sr">Tide, today’s plan</h1>
          </main>
        )}
      </div>
    </Root>
  )
}

/** Icon and text of one piece, with the icon out of a screen reader's way. */
export function Sr({ children }: { readonly children: ReactNode }) {
  return <span className="sr">{children}</span>
}

/** A button that is only an icon: its name is a label, and a hint for whoever points at it. */
export function IconButton({
  label,
  children,
  className = "",
  ...rest
}: ComponentProps<"button"> & { readonly label: string }) {
  const root = useRoot()
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        type="button"
        aria-label={label}
        className={`icon-button ${className}`}
        {...rest}
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal container={root}>
        <Tooltip.Positioner sideOffset={6} className="layer">
          <Tooltip.Popup className="tip">{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** The controls for placing a task without dragging it: for taps, and to show the keys at work. */
export function PlacingBar({
  api,
  verb = "Place here",
  earlier,
  later,
}: {
  readonly api: PlacingApi
  readonly verb?: string
  readonly earlier: ReactNode
  readonly later: ReactNode
}) {
  const { placing } = api
  if (placing?.by !== "keys" || placing.start === null) return null
  return (
    <fieldset
      aria-label="Place the task"
      className="placing-bar"
      data-clash={placing.clash ? "" : undefined}
    >
      <p className="placing-what">
        <strong>{placing.task.title}</strong>
        <span className="placing-when">
          {placing.clash
            ? `${placing.clash.title} is there`
            : span(placing.start, placing.task.minutes)}
        </span>
      </p>
      <div className="placing-actions">
        <button type="button" className="button" onClick={() => api.nudge(-1)}>
          {earlier} Earlier
        </button>
        <button type="button" className="button" onClick={() => api.nudge(1)}>
          {later} Later
        </button>
        <button
          type="button"
          className="button primary"
          aria-disabled={placing.clash !== null}
          onClick={api.commit}
        >
          {verb}
        </button>
        <button type="button" className="button" onClick={api.cancel}>
          Cancel
        </button>
      </div>
    </fieldset>
  )
}
