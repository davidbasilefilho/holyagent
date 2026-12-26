"use client"

import { Tooltip } from "@base-ui/react/tooltip"
import type { ReactElement, ReactNode } from "react"

import s from "./daybook.module.css"
import o from "./overlay.module.css"

interface TipButtonProps {
  /** The accessible name; it says which task the button acts on. */
  readonly label: string
  /** The short text the tooltip shows, when it differs from the label. */
  readonly tip?: string
  readonly onClick?: () => void
  readonly className?: string
  /** Renders another trigger (such as a menu trigger) in place of the plain button. */
  readonly render?: ReactElement
  readonly children: ReactNode
}

/** An icon button with a tooltip on hover and keyboard focus. */
export function TipButton({ label, tip, onClick, className, render, children }: TipButtonProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        className={className ?? s.iconButton}
        aria-label={label}
        onClick={onClick}
        render={render}
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6} className={o.tipPositioner}>
          <Tooltip.Popup className={`${s.theme} ${o.tip}`}>{tip ?? label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
