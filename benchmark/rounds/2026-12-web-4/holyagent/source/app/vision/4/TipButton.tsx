"use client"

import { Tooltip } from "@base-ui/react/tooltip"
import type { ReactNode } from "react"

import styles from "./mosaic.module.css"

interface TipButtonProps {
  readonly label: string
  readonly className: string | undefined
  readonly onClick: () => void
  readonly children: ReactNode
}

/** An icon button whose name shows as a tooltip on hover and keyboard focus. */
export function TipButton({ label, className, onClick, children }: TipButtonProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger type="button" className={className} aria-label={label} onClick={onClick}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} className={styles.tipPositioner}>
          <Tooltip.Popup className={styles.tooltip}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
