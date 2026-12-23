"use client"

import { Switch } from "@base-ui/react/switch"
import { Toast } from "@base-ui/react/toast"
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react"
import type { KeyboardEvent, ReactNode } from "react"

import { DAY_END, DAY_START, SLOT } from "./data"
import { clock, length, span } from "./time"
import type { Placing } from "./use-placement"
import type { Planner } from "./use-planner"

import styles from "./parts.module.css"

/** The CSS module of a vision: the shared parts are bare and wear its class names. */
export type Look = Readonly<Record<string, string | undefined>>

/** Gives a vision its toasts, drawn with the vision's own class names. */
export function WithToasts({
  look,
  children,
}: {
  readonly look: Look
  readonly children: ReactNode
}) {
  return (
    <Toast.Provider limit={2}>
      {children}
      <Toast.Portal>
        <Toast.Viewport className={look.toasts}>
          <ToastList look={look} />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}

function ToastList({ look }: { readonly look: Look }) {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={look.toast}>
      <Toast.Title render={<p />} />
      <Toast.Action className={look.toastAction} />
    </Toast.Root>
  ))
}

/** Says what the planner did, for a screen reader only. */
export function Announcer({ planner }: { readonly planner: Planner }) {
  return <output className={styles["hidden"]}>{planner.message}</output>
}

/** Text for a screen reader only. */
export function Hidden({ children }: { readonly children: ReactNode }) {
  return <span className={styles["hidden"]}>{children}</span>
}

const focusOnce = (element: HTMLInputElement | null) => element?.focus({ preventScroll: true })

/**
 * The controls that place a task without dragging: a slider for its start, with buttons for a
 * finger. The preview on the timeline follows it.
 */
export function Placer({ placing, look }: { readonly placing: Placing; readonly look: Look }) {
  const { placement } = placing
  if (placement === null || placement.via !== "keys") return null
  const { task, start, blocker } = placement
  const range = span(start, task.duration)

  const keys = (event: KeyboardEvent) => {
    const steps: Readonly<Record<string, number>> = {
      ArrowDown: SLOT,
      ArrowRight: SLOT,
      ArrowUp: -SLOT,
      ArrowLeft: -SLOT,
      PageDown: 60,
      PageUp: -60,
    }
    const step = steps[event.key]
    if (step !== undefined) placing.nudge(step)
    else if (event.key === "Home") placing.moveTo(DAY_START)
    else if (event.key === "End") placing.moveTo(DAY_END)
    else if (event.key === "Enter" || event.key === " ") placing.confirm()
    else return
    event.preventDefault()
  }

  return (
    <fieldset aria-label={`Place ${task.title}`} className={look.placer}>
      <p className={look.placerTitle}>{task.title}</p>
      <button
        type="button"
        className={look.placerStep}
        aria-label="Earlier"
        onClick={() => placing.nudge(-SLOT)}
      >
        <IconChevronLeft size={20} aria-hidden="true" />
      </button>
      <span className={look.placerTime}>
        <span aria-hidden="true">{range}</span>
        <input
          type="range"
          className={styles["cover"]}
          ref={focusOnce}
          aria-label="Start time"
          aria-valuetext={blocker === null ? range : `${range}, taken: ${blocker}`}
          min={DAY_START}
          max={DAY_END - task.duration}
          step={SLOT}
          value={start}
          onChange={(event) => placing.moveTo(event.currentTarget.valueAsNumber)}
          onKeyDown={keys}
        />
      </span>
      <button
        type="button"
        className={look.placerStep}
        aria-label="Later"
        onClick={() => placing.nudge(SLOT)}
      >
        <IconChevronRight size={20} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={look.placerPut}
        aria-disabled={blocker !== null}
        onClick={placing.confirm}
      >
        Place here
      </button>
      <button type="button" className={look.placerCancel} onClick={placing.cancel}>
        Cancel
      </button>
      <p className={look.placerNote} data-blocked={blocker !== null || undefined}>
        {blocker === null
          ? `${length(task.duration)}, use the arrow keys or press the timeline`
          : `“${blocker}” is in the way`}
      </p>
    </fieldset>
  )
}

/** Runs a session sixty times faster, so a whole one can be watched in about a minute. */
export function FastSwitch({ planner, look }: { readonly planner: Planner; readonly look: Look }) {
  return (
    // The switch is labelled by the text it stands in.
    // eslint-disable-next-line jsx-a11y/label-has-associated-control
    <label className={look.fast}>
      <Switch.Root
        className={look.fastTrack}
        checked={planner.fast}
        onCheckedChange={planner.setFast}
      >
        <Switch.Thumb className={look.fastThumb} />
      </Switch.Root>
      Preview at 60× speed
    </label>
  )
}

/** The time of day, as a machine-readable element. */
export function Now({
  planner,
  className,
}: {
  readonly planner: Planner
  readonly className?: string | undefined
}) {
  return (
    <time className={className} dateTime={clock(planner.minute)}>
      {clock(planner.minute)}
    </time>
  )
}
