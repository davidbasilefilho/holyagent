"use client"

import { Tooltip } from "@base-ui/react/tooltip"
import type { ReactElement } from "react"

import { usePebble } from "./context"

import styles from "./tip.module.css"

/** A tooltip on hover and keyboard focus for an icon-only control, which keeps its own aria-label. */
export function Tip({
  label,
  children,
}: {
  readonly label: string
  readonly children: ReactElement
}) {
  const api = usePebble()
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal container={api.portal}>
        <Tooltip.Positioner className={styles.positioner} sideOffset={8} collisionPadding={8}>
          <Tooltip.Popup className={styles.popup}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
