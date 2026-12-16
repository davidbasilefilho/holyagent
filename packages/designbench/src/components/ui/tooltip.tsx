/** @jsxImportSource react */
import { Tooltip } from "@base-ui/react/tooltip"
import type { ReactElement } from "react"

/** Gives an icon control its name on hover and focus; the control still needs its own `aria-label`. */
export function Hint({
  label,
  children,
}: {
  readonly label: string
  readonly children: ReactElement
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8}>
          <Tooltip.Popup className="popup z-50 rounded-md bg-ink px-2.5 py-1.5 text-xs font-medium text-bg">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** Wraps the app once so tooltips share their open delay. */
export const HintProvider = Tooltip.Provider
