"use client"

import { Button } from "@base-ui/react/button"
import { Toolbar } from "@base-ui/react/toolbar"
import { IconArrowDown, IconArrowLeft, IconArrowRight, IconArrowUp } from "@tabler/icons-react"
import { type KeyboardEvent, useEffect, useRef } from "react"

import { STEP, type Task } from "./data"
import { length } from "./plan"
import { type Planner, previewWords } from "./use-planner"

const KEYS: Readonly<Record<string, number>> = {
  ArrowUp: -STEP,
  ArrowLeft: -STEP,
  ArrowDown: STEP,
  ArrowRight: STEP,
  PageUp: -60,
  PageDown: 60,
}

const Bar = ({
  planner,
  task,
  skin,
  vertical,
}: {
  readonly planner: Planner
  readonly task: Task
  readonly skin: string
  readonly vertical: boolean
}) => {
  const place = useRef<HTMLButtonElement | null>(null)
  useEffect(() => place.current?.focus({ preventScroll: true }), [task.id])
  const { preview } = planner
  const words = preview === null ? "" : previewWords(preview)
  const taken = preview?.blocker !== undefined
  const Earlier = vertical ? IconArrowUp : IconArrowLeft
  const Later = vertical ? IconArrowDown : IconArrowRight

  // The arrows move the task, so the bar's buttons are reached with Tab.
  const press = (event: KeyboardEvent) => {
    const step = KEYS[event.key]
    if (step !== undefined) {
      event.preventDefault()
      planner.nudge(step)
    } else if (event.key === "Escape") planner.cancel()
  }

  return (
    <section
      className={`tp-bar ${skin}`}
      aria-label={`Place ${task.title}`}
      data-taken={taken || undefined}
    >
      <div className="tp-text">
        <span className="tp-title">{task.title}</span>
        <output className="tp-where">{words}</output>
      </div>
      <Toolbar.Root className="tp-controls" aria-label="Move and place" onKeyDownCapture={press}>
        <Button
          className="tp-step"
          aria-label="15 minutes earlier"
          onClick={() => planner.nudge(-STEP)}
        >
          <Earlier aria-hidden="true" size={18} />
        </Button>
        <Button
          className="tp-step"
          aria-label="15 minutes later"
          onClick={() => planner.nudge(STEP)}
        >
          <Later aria-hidden="true" size={18} />
        </Button>
        <Button className="tp-cancel" onClick={planner.cancel}>
          Cancel
        </Button>
        <Button
          ref={place}
          className="tp-place"
          disabled={taken}
          focusableWhenDisabled
          aria-description={`${length(task.minutes)}. Arrow keys move it, Escape cancels.`}
          onClick={planner.confirm}
        >
          Place
        </Button>
      </Toolbar.Root>
    </section>
  )
}

/**
 * The bar that places a task without dragging: buttons or arrow keys move the preview along the
 * timeline, and Place puts the task there. It floats, so nothing on the page moves.
 */
export const Placer = ({
  planner,
  skin,
  vertical = true,
}: {
  readonly planner: Planner
  readonly skin: string
  readonly vertical?: boolean
}) =>
  planner.placing === undefined ? null : (
    <Bar planner={planner} task={planner.placing} skin={skin} vertical={vertical} />
  )
