/** @jsxImportSource react */
import { Tooltip } from "@base-ui/react/tooltip"
import type { ReactElement } from "react"

/**
 * Names an icon control on hover and focus; the control still carries its own `aria-label`. The tip
 * fades in from the control and back into it.
 */
export function Hint({
  label,
  children,
  side = "top",
  offset = 8,
}: {
  readonly label: string
  readonly children: ReactElement
  readonly side?: "top" | "bottom" | "left" | "right"
  /**
   * The gap in pixels between the control and the tip; raise it to clear an edge beside the
   * control.
   */
  readonly offset?: number
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={offset} side={side} className="z-[80]">
          <Tooltip.Popup className="tip rounded-md bg-ink px-2 py-1 text-[0.75rem] font-semibold text-bg shadow-panel">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** Wraps the app once so tooltips share their open delay. */
export const HintProvider = Tooltip.Provider
