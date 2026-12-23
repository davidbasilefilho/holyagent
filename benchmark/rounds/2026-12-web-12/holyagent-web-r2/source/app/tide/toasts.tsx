"use client"

import { Toast } from "@base-ui/react/toast"
import { useState } from "react"

import type { Notice } from "./use-tide"

import "./controls.css"

/** A toast manager and the function the planner tells its news to. */
export const useToasts = () =>
  useState(() => {
    const manager = Toast.createToastManager()
    return {
      manager,
      notify: ({ text, undo }: Notice) => {
        const id = manager.add({
          title: text,
          timeout: undo === undefined ? 4000 : 7000,
          ...(undo === undefined
            ? {}
            : {
                actionProps: {
                  children: "Undo",
                  onClick: () => {
                    undo()
                    manager.close(id)
                  },
                },
              }),
        })
      },
    }
  })[0]

export type Toasts = ReturnType<typeof useToasts>

const List = () => {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
      toast={toast}
      className="tt-toast"
      swipeDirection={["down", "right"]}
    >
      <Toast.Content className="tt-content">
        <Toast.Title className="tt-text" render={<p />} />
        <Toast.Action className="tt-undo" />
      </Toast.Content>
    </Toast.Root>
  ))
}

/** Shows the latest news, one at a time, with Undo when there is a way back. */
export const Toasts = ({ toasts, skin }: { readonly toasts: Toasts; readonly skin: string }) => (
  <Toast.Provider toastManager={toasts.manager} limit={1}>
    <Toast.Portal>
      <Toast.Viewport className={`tt-viewport ${skin}`}>
        <List />
      </Toast.Viewport>
    </Toast.Portal>
  </Toast.Provider>
)
