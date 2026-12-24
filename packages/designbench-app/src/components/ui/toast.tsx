/** @jsxImportSource react */
import { Toast } from "@base-ui/react/toast"
import { IconAlertTriangle, IconX } from "@tabler/icons-react"
import type { ReactNode } from "react"

import { Button } from "./button.tsx"

/**
 * Shows what the site tells the person in passing, such as a write the server refused: each toast
 * rises from the bottom edge and leaves to the right, on a translucent red when it is an error.
 */
function ToastList() {
  const { toasts } = Toast.useToastManager()
  return (
    <Toast.Viewport className="fixed right-3 bottom-3 left-3 z-[90] flex flex-col items-end gap-2 sm:left-auto sm:w-96">
      {toasts.map((toast) => (
        <Toast.Root
          key={toast.id}
          toast={toast}
          className="toast-item flex w-full items-start gap-3 rounded-xl bg-surface p-3.5 shadow-panel">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-fail/12">
            <IconAlertTriangle aria-hidden size={18} className="text-fail" />
          </span>
          <div className="min-w-0 flex-1">
            <Toast.Title className="t-body font-semibold" />
            <Toast.Description className="t-body text-ink-2" />
          </div>
          <Toast.Close render={<Button variant="ghost" size="icon-sm" aria-label="Dismiss" />}>
            <IconX aria-hidden size={16} />
          </Toast.Close>
        </Toast.Root>
      ))}
    </Toast.Viewport>
  )
}

/** Provides toasts to the app and renders them. */
export function Toasts({ children }: { readonly children: ReactNode }) {
  return (
    <Toast.Provider timeout={7000}>
      {children}
      <Toast.Portal>
        <ToastList />
      </Toast.Portal>
    </Toast.Provider>
  )
}

/** Reads the toast manager: `add({ title, description })` raises one. */
export const useToasts = Toast.useToastManager
