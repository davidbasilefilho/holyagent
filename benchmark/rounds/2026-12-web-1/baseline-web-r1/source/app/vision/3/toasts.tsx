"use client"

import { Toast } from "@base-ui/react/toast"
import { IconX } from "@tabler/icons-react"

import styles from "./ebb.module.css"

/** Toasts float up from the bottom like glass on the swell. */
export function Toasts() {
  const { toasts } = Toast.useToastManager()
  return (
    <Toast.Portal>
      <Toast.Viewport className={styles.toastViewport}>
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} className={styles.toast}>
            <Toast.Content className={styles.toastContent}>
              <div className={styles.toastText}>
                <Toast.Title className={styles.toastTitle} />
                <Toast.Description className={styles.toastDescription} />
              </div>
              <Toast.Action className={styles.toastAction} />
              <Toast.Close className={styles.toastClose} aria-label="Dismiss">
                <IconX aria-hidden="true" size={16} stroke={1.5} />
              </Toast.Close>
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  )
}
