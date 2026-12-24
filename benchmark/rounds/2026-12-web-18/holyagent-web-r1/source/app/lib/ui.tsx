"use client"

import { Toast } from "@base-ui/react/toast"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconX } from "@tabler/icons-react"
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  use,
  useState,
  useSyncExternalStore,
} from "react"

import { useClock } from "./clock"

import styles from "./ui.module.css"

const PortalContext = createContext<HTMLElement | null>(null)

/** Where popups are drawn: inside the vision, so they take its colors and type. */
export const usePortal = () => use(PortalContext)

/**
 * The frame of a vision. The page is built ahead of the visit, so the design waits for the
 * browser's clock and then fades in whole, with nothing that jumps from one time to another.
 */
export const VisionRoot = ({
  className,
  children,
}: {
  readonly className: string
  readonly children: (now: number) => ReactNode
}) => {
  const now = useClock()
  const [host, setHost] = useState<HTMLElement | null>(null)
  return (
    <div className={className}>
      <PortalContext value={host}>
        <Toast.Provider timeout={7000} limit={2}>
          <Tooltip.Provider delay={350}>
            {now === null ? (
              <main aria-busy="true">
                <h1 className={styles["hidden"]}>Tide, loading today’s plan</h1>
              </main>
            ) : (
              children(now)
            )}
            <Toasts />
          </Tooltip.Provider>
        </Toast.Provider>
      </PortalContext>
      <div ref={setHost} />
    </div>
  )
}

const Toasts = () => {
  const { toasts } = Toast.useToastManager()
  return (
    <Toast.Viewport className={styles["toasts"]} data-ui="toasts">
      {toasts.map((toast) => (
        <Toast.Root key={toast.id} toast={toast} className={styles["toast"]} data-ui="toast">
          <Toast.Content className={styles["toastContent"]}>
            <div className={styles["toastText"]}>
              <Toast.Title render={<p />} data-ui="toast-title" />
              <Toast.Description />
            </div>
            <Toast.Action data-ui="toast-action" />
            <Toast.Close aria-label="Dismiss" data-ui="toast-close">
              <IconX aria-hidden="true" size={18} />
            </Toast.Close>
          </Toast.Content>
        </Toast.Root>
      ))}
    </Toast.Viewport>
  )
}

/** Says what just happened to a screen reader; what is seen already shows it. */
export const Announcer = ({ message }: { readonly message: string }) => (
  <output className={styles["hidden"]}>{message}</output>
)

/** Text for screen readers only. */
export const Hidden = ({ children }: { readonly children: ReactNode }) => (
  <span className={styles["hidden"]}>{children}</span>
)

/** A button that shows an icon alone: its label is its name and its tooltip. */
export const IconButton = ({
  label,
  children,
  ...props
}: Omit<ComponentProps<"button">, "aria-label"> & { readonly label: string }) => {
  const host = usePortal()
  return (
    <Tooltip.Root>
      <Tooltip.Trigger {...props} aria-label={label}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal container={host}>
        <Tooltip.Positioner sideOffset={8} className={styles["over"]}>
          <Tooltip.Popup className={styles["tip"]} data-ui="tip">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

const VIEW_EVENT = "tide:view"

/** The open view, kept in the address so a reload or a copied link returns to it. */
export const useView = <View extends string>(views: ReadonlyArray<View>, first: View) => {
  const read = () => new URLSearchParams(window.location.search).get("view")
  const value = useSyncExternalStore(
    (listener) => {
      window.addEventListener(VIEW_EVENT, listener)
      window.addEventListener("popstate", listener)
      return () => {
        window.removeEventListener(VIEW_EVENT, listener)
        window.removeEventListener("popstate", listener)
      }
    },
    read,
    () => null,
  )
  const view = views.find((candidate) => candidate === value) ?? first
  const setView = (next: View) => {
    const address = new URL(window.location.href)
    if (next === first) address.searchParams.delete("view")
    else address.searchParams.set("view", next)
    window.history.replaceState(window.history.state, "", address)
    window.dispatchEvent(new Event(VIEW_EVENT))
  }
  return [view, setView] as const
}

/** Whether a media query holds, followed as the window changes. */
export const useMedia = (query: string) =>
  useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(query)
      media.addEventListener("change", listener)
      return () => media.removeEventListener("change", listener)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
