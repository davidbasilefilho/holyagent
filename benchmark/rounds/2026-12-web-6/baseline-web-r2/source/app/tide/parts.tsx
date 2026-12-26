"use client"

import { Switch } from "@base-ui/react/switch"
import { IconX } from "@tabler/icons-react"
import Link from "next/link"
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from "react"

import type { Styles } from "./styles"
import { clock, span, spokenSpan } from "./time"
import type { PlacementControls } from "./use-placement"
import type { Tide } from "./use-tide"

const NOTICE_MS = 5000
/** Long enough to read, decide and reach Undo. */
const UNDO_MS = 12_000

/** The message about what just happened, with a way to undo a removal. */
export function NoticeBar({ tide, styles }: { readonly tide: Tide; readonly styles: Styles }) {
  const { notice, dismiss } = tide
  const key = notice?.key
  const removed = notice?.removed
  const lasts = removed ? UNDO_MS : NOTICE_MS
  const dismissRef = useRef(dismiss)
  useEffect(() => {
    dismissRef.current = dismiss
  })
  useEffect(() => {
    if (key === undefined) return
    const id = setTimeout(() => dismissRef.current(), lasts)
    return () => clearTimeout(id)
  }, [key, lasts])
  return (
    <output className={styles["noticeRegion"]}>
      {notice ? (
        <span className={styles["notice"]} key={notice.key}>
          <span>{notice.text}</span>
          {removed ? (
            <button
              type="button"
              className={styles["noticeUndo"]}
              onClick={() => tide.restore(removed)}
            >
              Undo
            </button>
          ) : null}
          <button
            type="button"
            className={styles["noticeClose"]}
            aria-label="Close message"
            onClick={dismiss}
          >
            <IconX size={16} aria-hidden="true" />
          </button>
        </span>
      ) : null}
    </output>
  )
}

export interface PlacementBarProps {
  readonly controls: PlacementControls
  readonly styles: Styles
}

/**
 * Moves a task along the day without dragging: with its buttons, or with the arrow keys while it
 * has focus. Enter puts the task down and Escape leaves it where it was.
 */
export function PlacementBar({ controls, styles }: PlacementBarProps) {
  const { placement } = controls
  if (placement?.by !== "keys" || placement.start === null) return null
  return <Bar key={placement.task.id} {...{ controls, styles }} />
}

function Bar({ controls, styles }: PlacementBarProps) {
  const { placement, nudge, putDown, cancel } = controls
  const putDownRef = useRef<HTMLButtonElement>(null)
  const id = useId()
  useEffect(() => putDownRef.current?.focus({ preventScroll: true }), [])
  if (!placement || placement.start === null) return null
  const { task, start, blocker } = placement

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 60 : 15
    const moves: Readonly<Record<string, () => void>> = {
      ArrowUp: () => nudge(-1, step),
      ArrowLeft: () => nudge(-1, step),
      ArrowDown: () => nudge(1, step),
      ArrowRight: () => nudge(1, step),
      PageUp: () => nudge(-1, 60),
      PageDown: () => nudge(1, 60),
      Escape: cancel,
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    event.stopPropagation()
    move()
  }

  return (
    <div
      className={styles["placer"]}
      role="toolbar"
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-help`}
      onKeyDown={onKeyDown}
    >
      <p className={styles["placerText"]}>
        <span id={`${id}-title`}>Place “{task.title}”</span>
        <strong aria-hidden="true">{span(start, task.minutes)}</strong>
        <output className="visually-hidden">
          {spokenSpan(start, task.minutes)}
          {blocker ? `, overlaps ${blocker.title}` : ""}
        </output>
        {blocker ? (
          <span className={styles["placerBlocked"]} aria-hidden="true">
            Overlaps “{blocker.title}”
          </span>
        ) : null}
      </p>
      <div className={styles["placerButtons"]}>
        <button type="button" className={styles["secondary"]} onClick={() => nudge(-1)}>
          Earlier
        </button>
        <button type="button" className={styles["secondary"]} onClick={() => nudge(1)}>
          Later
        </button>
        <button type="button" ref={putDownRef} className={styles["primary"]} onClick={putDown}>
          Put it here
        </button>
        <button type="button" className={styles["secondary"]} onClick={cancel}>
          Cancel
        </button>
      </div>
      <p className="visually-hidden" id={`${id}-help`}>
        Use the arrow keys to move by a quarter of an hour, with Shift by an hour. Enter puts it
        down, Escape cancels.
      </p>
    </div>
  )
}

/** Says that this is an example day, and lets its clock run faster to see the timer at work. */
export function ExampleDay({
  tide,
  styles,
  children,
}: {
  readonly tide: Tide
  readonly styles: Styles
  readonly children?: ReactNode
}) {
  const id = useId()
  return (
    <footer className={styles["footer"]}>
      <p>
        This is an example day. Its clock opened at 10:24 and now says{" "}
        <time>{clock(tide.now / 60)}</time>.
      </p>
      <label className={styles["speed"]} htmlFor={`${id}-switch`}>
        <Switch.Root
          id={`${id}-switch`}
          className={styles["switch"]}
          checked={tide.fast}
          onCheckedChange={(fast) => tide.setFast(fast)}
          aria-labelledby={id}
        >
          <Switch.Thumb className={styles["switchThumb"]} />
        </Switch.Root>
        <span id={id}>Run the clock 60 times faster</span>
      </label>
      {children}
      <Link className={styles["homeLink"]} href="/" prefetch={false}>
        All five visions
      </Link>
    </footer>
  )
}
