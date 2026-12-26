import { IconArrowLeft, IconArrowRight, IconCheck, IconX } from "@tabler/icons-react"
import { type RefObject, useEffect, useRef, useState } from "react"

import { focusTask, type Placing, placementText } from "./placing"
import type { Tide } from "./store"

const NOTICE_MS = 6000

/**
 * What just happened, said out loud to a screen reader and shown for a few seconds, with a way
 * back when there is one. Hovering it or focusing it keeps it.
 */
export function NoticeBar({
  tide,
  className,
}: {
  readonly tide: Tide
  readonly className: string | undefined
}) {
  const { notice, dismiss } = tide
  const [held, setHeld] = useState(false)
  const undo = useRef<HTMLButtonElement>(null)
  const id = notice?.id
  const open = notice !== null && notice.closed !== true
  const removed = notice?.undo !== undefined && notice.text.startsWith("Removed")

  useEffect(() => {
    if (id === undefined || held) return
    const timeout = setTimeout(() => dismiss(id), NOTICE_MS)
    return () => clearTimeout(timeout)
    // oxlint-disable-next-line react/exhaustive-deps -- `dismiss` is stable in what it does
  }, [id, held])

  // Removing a task takes the focused control with it: offer the way back instead of the page top.
  useEffect(() => {
    if (!removed) return
    // Now, or once the menu it was removed from has closed.
    const timeouts = [30, 300].map((wait) =>
      setTimeout(() => {
        if (document.activeElement === document.body) undo.current?.focus({ preventScroll: true })
      }, wait),
    )
    return () => timeouts.forEach((timeout) => clearTimeout(timeout))
  }, [id, removed])

  return (
    <>
      <output className="tide-hidden">
        {notice === null ? null : <span key={id}>{notice.text}</span>}
      </output>
      <div
        className={className}
        data-open={open ? "" : undefined}
        data-tone={notice?.tone}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        <p aria-hidden="true">{notice === null ? null : <span key={id}>{notice.text}</span>}</p>
        {notice?.undo !== undefined ? (
          <button
            ref={undo}
            type="button"
            disabled={!open}
            onClick={() => {
              const id = notice.undo?.task.id
              tide.undo()
              if (id !== undefined) focusTask(id)
            }}
          >
            Undo
          </button>
        ) : null}
      </div>
    </>
  )
}

/** Turns the example day's clock up, so an hour of focus can be watched in a minute. */
export function SpeedToggle({
  tide,
  className,
}: {
  readonly tide: Tide
  readonly className: string | undefined
}) {
  return (
    <button
      type="button"
      className={className}
      data-fast={tide.speed === 1 ? undefined : ""}
      title="Runs the example clock 60 times faster: a minute passes every second"
      onClick={tide.toggleSpeed}
    >
      {tide.speed === 1 ? "Clock 1×" : "Clock 60×"}
      <span className="tide-hidden">, run 60 times faster</span>
    </button>
  )
}

/** The controls beside a preview that is placed without dragging, for a finger or a mouse. */
export function PlaceBar({
  placing,
  className,
}: {
  readonly placing: Placing
  readonly className: string | undefined
}) {
  const { placement } = placing
  if (placement === null || placement.mode !== "keys") return null
  return (
    <fieldset
      className={className}
      aria-label={`Place ${placement.task.title}`}
      data-conflict={placement.conflict === undefined ? undefined : ""}
    >
      <p>
        <strong>{placement.task.title}</strong> <span>{placementText(placement)}</span>
      </p>
      <button type="button" aria-label="15 minutes earlier" onClick={() => placing.nudge(-15)}>
        <IconArrowLeft aria-hidden="true" size={20} />
      </button>
      <button type="button" aria-label="15 minutes later" onClick={() => placing.nudge(15)}>
        <IconArrowRight aria-hidden="true" size={20} />
      </button>
      <button type="button" data-primary="" onClick={placing.commit}>
        <IconCheck aria-hidden="true" size={20} /> Place
      </button>
      <button type="button" aria-label="Cancel placing" onClick={placing.cancel}>
        <IconX aria-hidden="true" size={20} />
      </button>
    </fieldset>
  )
}

/** Whether an element is in view; true until it was measured. */
export const useInView = (element: RefObject<HTMLElement | null>) => {
  const [inView, setInView] = useState(true)
  useEffect(() => {
    if (element.current === null) return
    const observer = new IntersectionObserver(([entry]) => setInView(entry?.isIntersecting ?? true))
    observer.observe(element.current)
    return () => observer.disconnect()
  }, [element])
  return inView
}
