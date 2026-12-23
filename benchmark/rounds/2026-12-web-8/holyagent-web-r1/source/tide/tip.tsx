"use client"

import { Tooltip } from "@base-ui/react/tooltip"
import type { ReactNode } from "react"

interface TipProps {
  /** The name of the button, which its tooltip shows too. */
  readonly label: string
  readonly className?: string | undefined
  readonly popup?: string | undefined
  readonly side?: "top" | "bottom" | "left" | "right"
  readonly onClick: () => void
  readonly disabled?: boolean
  readonly children: ReactNode
}

/** A button that is only an icon, with its name in a tooltip for a pointer or the keyboard. */
export function Tip({ label, className, popup, side = "top", children, ...button }: TipProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger className={className} aria-label={label} delay={350} {...button}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={8}>
          <Tooltip.Popup className={popup}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
