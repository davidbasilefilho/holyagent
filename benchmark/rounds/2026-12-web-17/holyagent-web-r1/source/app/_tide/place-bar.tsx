"use client"

import type { KeyboardEvent, ReactNode } from "react"

import type { Tide } from "./use-tide"

const STEPS: Readonly<Record<string, number>> = {
  ArrowUp: -1,
  ArrowLeft: -1,
  ArrowDown: 1,
  ArrowRight: 1,
  PageUp: -4,
  PageDown: 4,
}

// One function for every render, so the focus moves here when the bar opens and never again.
const focusOnce = (element: HTMLButtonElement | null) => element?.focus({ preventScroll: true })

/**
 * The controls that place a task without dragging it: the arrow keys move the preview by a quarter
 * of an hour, Page Up and Page Down by an hour, Enter sets it down and Escape leaves it. The same
 * steps are buttons for a finger.
 */
export function PlaceBar({
  tide,
  className,
  earlier,
  later,
  children,
}: {
  readonly tide: Tide
  readonly className: string | undefined
  readonly earlier: ReactNode
  readonly later: ReactNode
  /** What is being placed, and where. */
  readonly children: ReactNode
}) {
  const { placing } = tide
  if (placing === null || placing.via !== "keys") return null
  const onKeyDown = (event: KeyboardEvent) => {
    const steps = STEPS[event.key]
    if (event.key === "Escape") {
      event.preventDefault()
      tide.cancelPlacing()
    } else if (steps !== undefined) {
      event.preventDefault()
      tide.step(steps)
    }
  }
  return (
    <fieldset aria-label={`Place ${placing.task.title}`} className={className}>
      <p>{children}</p>
      <div>
        <button type="button" onKeyDown={onKeyDown} onClick={() => tide.step(-1)}>
          {earlier}
        </button>
        <button type="button" onKeyDown={onKeyDown} onClick={() => tide.step(1)}>
          {later}
        </button>
        <button type="button" onKeyDown={onKeyDown} onClick={tide.cancelPlacing}>
          Cancel
        </button>
        <button
          type="button"
          data-primary=""
          aria-disabled={placing.clash !== null}
          ref={focusOnce}
          onKeyDown={onKeyDown}
          onClick={tide.place}
        >
          Place here
        </button>
      </div>
    </fieldset>
  )
}
