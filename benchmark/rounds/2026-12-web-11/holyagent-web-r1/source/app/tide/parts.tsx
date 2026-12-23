"use client"

import { Button } from "@base-ui/react/button"
import { Switch } from "@base-ui/react/switch"
import { IconCheck, IconChevronLeft, IconChevronRight, IconX } from "@tabler/icons-react"
import { type ReactNode, useId } from "react"

import { span, taken } from "./model"
import type { Day } from "./use-day"
import type { Planner } from "./use-planner"

import styles from "./parts.module.css"

// Parts whose behaviour every vision shares. They carry structure and semantics only: each vision
// gives them its own look through its class names and the custom properties of its theme.

/** Says what just happened, on screen and to a screen reader, with the way back when there is one. */
export function NoticeLine({
  day,
  planner,
  className,
  idle,
}: {
  readonly day: Day
  readonly planner: Planner
  readonly className: string | undefined
  /** What the line shows before anything has happened. */
  readonly idle?: ReactNode
}) {
  const { notice } = day
  return (
    <div className={className} data-empty={notice.text === "" || undefined}>
      <output>
        <span key={notice.id}>{notice.text}</span>
      </output>
      {notice.text === "" && idle}
      {notice.undo !== undefined && (
        <Button data-focus="undo" onClick={planner.undo}>
          Undo
        </Button>
      )}
    </div>
  )
}

/** The controls that place a task without dragging, beside the preview they move. */
export function PlacingBar({
  planner,
  className,
}: {
  readonly planner: Planner
  readonly className: string | undefined
}) {
  const { placing, preview } = planner
  if (placing === null || preview === null) return null
  return (
    <section className={className} aria-label={`Place ${placing.task.title}`}>
      <p>
        <strong>{placing.task.title}</strong>
        <span>
          {preview.blocker === null
            ? span(preview.start, placing.task.minutes)
            : `Taken. ${taken(preview.blocker)}`}
        </span>
      </p>
      <Button aria-label="Earlier" onClick={() => planner.shift(-15)}>
        <IconChevronLeft aria-hidden="true" />
      </Button>
      <Button aria-label="Later" onClick={() => planner.shift(15)}>
        <IconChevronRight aria-hidden="true" />
      </Button>
      <Button data-confirm="" onClick={planner.confirm}>
        <IconCheck aria-hidden="true" />
        Place here
      </Button>
      <Button aria-label="Cancel" onClick={planner.cancelPlacing}>
        <IconX aria-hidden="true" />
      </Button>
    </section>
  )
}

/** Runs the example day faster, so an hour of focus can be watched in a minute. */
export function FastClock({
  day,
  className,
}: {
  readonly day: Day
  readonly className: string | undefined
}) {
  const id = useId()
  return (
    <label htmlFor={id} className={`${styles.fast} ${className}`}>
      <Switch.Root
        id={id}
        checked={day.fast}
        onCheckedChange={day.setFast}
        className={styles.switch}
      >
        <Switch.Thumb className={styles.thumb} />
      </Switch.Root>
      Fast clock, a minute a second
    </label>
  )
}
