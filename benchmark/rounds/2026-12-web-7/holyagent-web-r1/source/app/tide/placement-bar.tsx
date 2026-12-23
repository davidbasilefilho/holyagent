"use client"

import {
  IconArrowBackUp,
  IconArrowDown,
  IconArrowLeft,
  IconArrowRight,
  IconArrowUp,
  IconCheck,
} from "@tabler/icons-react"
import type { KeyboardEvent } from "react"

import { STEP } from "./data"
import { span, spokenSpan } from "./time"
import type { PlacementControls } from "./use-placement"

import styles from "./tide.module.css"

const MOVES: Readonly<Record<string, number>> = {
  ArrowUp: -STEP,
  ArrowLeft: -STEP,
  ArrowDown: STEP,
  ArrowRight: STEP,
  PageUp: -60,
  PageDown: 60,
}

/**
 * Moves a picked-up task without dragging: the arrow keys step a quarter of an hour, Page Up and
 * Page Down an hour, Enter puts it down and Escape leaves it where it was. The same steps are
 * buttons, for a finger or a switch. It floats over the page, so nothing moves when it opens.
 */
export function PlacementBar({
  controls,
  className,
  axis = "vertical",
}: {
  readonly controls: PlacementControls
  readonly className: string | undefined
  readonly axis?: "vertical" | "horizontal"
}) {
  const { placement, nudge, putDown, cancel } = controls
  const open = placement?.source === "keyboard" && placement.start !== null
  const Earlier = axis === "vertical" ? IconArrowUp : IconArrowLeft
  const Later = axis === "vertical" ? IconArrowDown : IconArrowRight

  const press = (event: KeyboardEvent) => {
    const move = MOVES[event.key]
    if (move !== undefined) {
      event.preventDefault()
      nudge(move)
    } else if (event.key === "Escape") {
      event.preventDefault()
      cancel()
    }
  }

  return (
    <>
      <output className="sr-only">
        {open && placement.start !== null
          ? `${placement.task.title}, ${spokenSpan(placement.start, placement.task.minutes)}. ${placement.problem ?? ""}`
          : placement?.source === "pointer" && placement.problem !== null
            ? placement.problem
            : ""}
      </output>
      {open && placement.start !== null && (
        <fieldset
          aria-label={`Move ${placement.task.title}`}
          className={`${styles.bar} ${className}`}
        >
          <p data-part="where">
            <strong>{placement.task.title}</strong>
            <span>{placement.problem ?? span(placement.start, placement.task.minutes)}</span>
          </p>
          <div className={styles.barActions}>
            <button type="button" data-part="step" onKeyDown={press} onClick={() => nudge(-STEP)}>
              <Earlier aria-hidden="true" size={18} /> Earlier
            </button>
            <button type="button" data-part="step" onKeyDown={press} onClick={() => nudge(STEP)}>
              <Later aria-hidden="true" size={18} /> Later
            </button>
            <button type="button" data-part="step" onKeyDown={press} onClick={cancel}>
              <IconArrowBackUp aria-hidden="true" size={18} /> Cancel
            </button>
            <button
              type="button"
              data-part="primary"
              onKeyDown={press}
              ref={(element) => element?.focus({ preventScroll: true })}
              aria-disabled={placement.problem !== null}
              onClick={putDown}
            >
              <IconCheck aria-hidden="true" size={18} /> Put here
            </button>
          </div>
        </fieldset>
      )}
    </>
  )
}
