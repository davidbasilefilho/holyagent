"use client"

import { Switch } from "@base-ui/react/switch"
import { IconCheck, IconX } from "@tabler/icons-react"
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react"

import { clashWith, clock, countdown, countdownWords, DAY_END, DAY_START, span } from "./model"
import { PLACING_STEPS } from "./store"
import { useTaskActions, useTide, useTideStore } from "./tide"

import parts from "./parts.module.css"

/** Text for screen readers only, where the page says the same thing with a shape or a place. */
export function Hidden({ children }: { readonly children: ReactNode }) {
  return <span className={parts["hidden"]}>{children}</span>
}

/** The time left on the timer. Its digits keep their width, so nothing moves as they change. */
export function Countdown({
  seconds,
  className = "",
}: {
  readonly seconds: number
  readonly className?: string
}) {
  const text = countdown(seconds)
  return (
    <div role="timer" className={className} style={{ "--chars": text.length }}>
      <span aria-hidden="true">
        {text.split("").map((character, index) => (
          // The characters only ever change in place, so their index is their identity.
          // oxlint-disable-next-line react/no-array-index-key
          <span
            key={index}
            className={parts["digit"]}
            data-digit={character === ":" ? "colon" : ""}
          >
            {character}
          </span>
        ))}
      </span>
      <Hidden>{countdownWords(seconds)}</Hidden>
    </div>
  )
}

/** Runs the example day's clock sixty times faster. */
export function FastClock({ className = "" }: { readonly className?: string }) {
  const tide = useTideStore()
  const fast = useTide((state) => state.fast)
  return (
    // The switch inside is a control the rule does not know.
    // oxlint-disable-next-line jsx-a11y/label-has-associated-control
    <label className={`${parts["fast"]} ${className}`} data-part="fast">
      <Switch.Root checked={fast} onCheckedChange={tide.setFast} className={parts["switch"]}>
        <Switch.Thumb className={parts["thumb"]} />
      </Switch.Root>
      <span>
        Fast clock, <span className={parts["quiet"]}>a minute each second</span>
      </span>
    </label>
  )
}

interface PlacingBarProps {
  readonly earlier: ReactNode
  readonly later: ReactNode
  readonly className?: string | undefined
  /** Runs before the keyboard goes back to the task, for example to show its list on a phone. */
  readonly onCancel?: (() => void) | undefined
}

/**
 * The way to place a task without dragging: arrow keys or buttons move it along the day, Enter
 * puts it down and Escape leaves it where it was. It shows only while a task is being placed.
 */
export function PlacingBar(props: PlacingBarProps) {
  const id = useTide((state) => (state.placing?.by === "keys" ? state.placing.id : null))
  return id === null ? null : <PlacingControls key={id} {...props} />
}

function PlacingControls({ earlier, later, className = "", onCancel }: PlacingBarProps) {
  const tide = useTideStore()
  const actions = useTaskActions()
  const placing = useTide((state) => state.placing)
  const tasks = useTide((state) => state.tasks)
  const sliderRef = useRef<HTMLDivElement>(null)
  const task = tasks.find((other) => other.id === placing?.id)
  const start = placing?.start ?? null

  useEffect(() => {
    sliderRef.current?.focus({ preventScroll: true })
  }, [])

  const cancel = () => {
    onCancel?.()
    actions.cancelPlacing()
  }
  useEffect(() => {
    const leave = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") cancel()
    }
    window.addEventListener("keydown", leave)
    return () => window.removeEventListener("keydown", leave)
  })

  if (task === undefined || start === null) return null
  const clash = clashWith(tasks, task.id, start, task.minutes)
  const when = span(start, task.minutes)
  const state = clash === undefined ? "Free" : `Overlaps ${clash.title}`

  const press = (event: KeyboardEvent<HTMLElement>) => {
    const { small, large } = PLACING_STEPS
    const moves: Record<string, number> = {
      ArrowUp: start - small,
      ArrowLeft: start - small,
      ArrowDown: start + small,
      ArrowRight: start + small,
      PageUp: start - large,
      PageDown: start + large,
      Home: DAY_START,
      End: DAY_END,
    }
    const to = moves[event.key]
    if (to !== undefined) tide.movePlacing(to)
    else if (event.key === "Enter" || event.key === " ") actions.confirmPlacing()
    else return
    event.preventDefault()
  }

  return (
    <fieldset
      aria-label={`Choose a time for ${task.title}`}
      className={`${parts["placing"]} ${className}`}
      data-part="placing"
    >
      <button
        type="button"
        className={parts["placingStep"]}
        data-part="secondary"
        aria-label="Earlier"
        disabled={start <= DAY_START}
        onClick={() => tide.movePlacing(start - PLACING_STEPS.small)}
      >
        {earlier}
      </button>
      <div
        ref={sliderRef}
        // A range input cannot show the time and what it overlaps as its own text.
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="slider"
        tabIndex={0}
        aria-label={`Start of ${task.title}`}
        aria-valuemin={DAY_START}
        aria-valuemax={DAY_END - task.minutes}
        aria-valuenow={start}
        aria-valuetext={`${when}. ${state}`}
        className={parts["placingTime"]}
        data-part="placing-time"
        data-clash={clash === undefined ? undefined : ""}
        onKeyDown={press}
      >
        <strong>{when}</strong>
        <span>{state}</span>
      </div>
      <button
        type="button"
        className={parts["placingStep"]}
        data-part="secondary"
        aria-label="Later"
        disabled={start + task.minutes >= DAY_END}
        onClick={() => tide.movePlacing(start + PLACING_STEPS.small)}
      >
        {later}
      </button>
      <button
        type="button"
        className={parts["placingDone"]}
        data-part="primary"
        aria-label={`Place at ${clock(start)}`}
        onClick={actions.confirmPlacing}
      >
        <IconCheck size={18} aria-hidden="true" />
        Place
      </button>
      <button
        type="button"
        className={parts["placingStep"]}
        data-part="secondary"
        aria-label="Cancel"
        onClick={cancel}
      >
        <IconX size={18} aria-hidden="true" />
      </button>
    </fieldset>
  )
}
