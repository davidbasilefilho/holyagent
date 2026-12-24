"use client"

import { Toast } from "@base-ui/react/toast"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconX } from "@tabler/icons-react"
import { type ReactElement, type ReactNode, useSyncExternalStore } from "react"

import base from "./tide.module.css"

/** The class names of a vision: its theme, and what it changes on the shared parts. */
export type Skin = Readonly<Record<string, string>>

export const cx = (...names: ReadonlyArray<string | false | null | undefined>) =>
  names.filter(Boolean).join(" ")

const never = () => () => undefined

function Messages({ skin }: { readonly skin: Skin }) {
  const { toasts } = Toast.useToastManager()
  return (
    <Toast.Portal>
      <Toast.Viewport className={cx(skin["theme"], base["toasts"], skin["toasts"])}>
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} className={cx(base["toast"], skin["toast"])}>
            <Toast.Content className={base["toastContent"]}>
              <Toast.Title render={<p />} className={base["toastTitle"]} />
              <Toast.Action className={cx(base["toastAction"], skin["toastAction"])} />
              <Toast.Close className={base["toastClose"]} aria-label="Close message">
                <IconX size={18} aria-hidden="true" />
              </Toast.Close>
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  )
}

/**
 * The frame of a vision. The page is built ahead of its visit, and the day depends on the clock of
 * the person who opens it, so the vision itself is drawn only in the browser.
 */
export function Shell({ skin, children }: { readonly skin: Skin; readonly children: ReactNode }) {
  const inBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  )
  if (!inBrowser)
    return (
      <main className={cx(skin["theme"], skin["root"], base["opening"])}>
        <h1>Tide</h1>
        <p>Opening your day</p>
      </main>
    )
  return (
    <Toast.Provider limit={1} timeout={6000}>
      <Tooltip.Provider delay={350}>
        {children}
        <Messages skin={skin} />
      </Tooltip.Provider>
    </Toast.Provider>
  )
}

/** Says a change to a screen reader. */
export const Spoken = ({ children }: { readonly children: string }) => (
  <output className={base["hidden"]}>{children}</output>
)

/** Text for a screen reader only. */
export const Hidden = ({ children }: { readonly children: ReactNode }) => (
  <span className={base["hidden"]}>{children}</span>
)

/** Names an icon-only control when a pointer or the focus rests on it. */
export function Tip({
  label,
  skin,
  side = "top",
  children,
}: {
  readonly label: string
  readonly skin: Skin
  readonly side?: "top" | "bottom" | "left" | "right"
  readonly children: ReactElement
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={8} className={base["over"]}>
          <Tooltip.Popup className={cx(skin["theme"], base["tip"], skin["tip"])}>
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
