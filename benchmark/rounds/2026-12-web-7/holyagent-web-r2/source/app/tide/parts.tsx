"use client"

import { Switch } from "@base-ui/react/switch"
import {
  IconArrowLeft,
  IconArrowRight,
  IconBook2,
  IconBriefcase2,
  IconCheck,
  IconHome,
  IconMail,
  IconRun,
  IconX,
  type TablerIcon,
} from "@tabler/icons-react"
import { type ReactNode, useEffect, useRef, useState } from "react"

import type { CategoryId } from "./data"
import type { Tide } from "./store"
import { span } from "./time"
import type { Mover } from "./use-move"

import styles from "./parts.module.css"

/** The icon of each category, for the visions that pair a tint with an icon. */
export const CATEGORY_ICONS: Readonly<Record<CategoryId, TablerIcon>> = {
  work: IconBriefcase2,
  admin: IconMail,
  study: IconBook2,
  health: IconRun,
  home: IconHome,
}

const SHOWN_MS = 5000
const SHOWN_WITH_UNDO_MS = 9000
const LEAVING_MS = 200

/** Shows the latest message for a few seconds, with its undo, and reads it and other lines out. */
export const Notice = ({
  tide,
  className,
}: {
  readonly tide: Tide
  readonly className: string | undefined
}) => {
  const { message, dismiss } = tide
  const [held, setHeld] = useState(false)
  const [leavingId, setLeavingId] = useState<number | null>(null)
  const id = message?.id ?? null
  const time = message?.undo ? SHOWN_WITH_UNDO_MS : SHOWN_MS
  const latest = useRef(dismiss)

  useEffect(() => {
    latest.current = dismiss
  })

  useEffect(() => {
    if (id === null || held) return
    const leave = setTimeout(() => setLeavingId(id), time)
    const gone = setTimeout(() => latest.current(), time + LEAVING_MS)
    return () => {
      clearTimeout(leave)
      clearTimeout(gone)
    }
  }, [id, held, time])

  return (
    <>
      <output className={`${styles.region} ${className ?? ""}`}>
        {message !== null && (
          <span
            key={message.id}
            className={styles.notice}
            data-part="notice"
            data-leaving={leavingId === message.id ? "" : undefined}
            onPointerEnter={() => setHeld(true)}
            onPointerLeave={() => setHeld(false)}
          >
            <span className={styles.noticeText}>{message.text}</span>
            {message.undo !== null && (
              <button type="button" data-part="notice-action" onClick={tide.undo}>
                Undo
              </button>
            )}
            <button
              type="button"
              data-part="notice-close"
              aria-label="Dismiss message"
              onClick={() => {
                setHeld(false)
                dismiss()
              }}
            >
              <IconX aria-hidden="true" size={18} />
            </button>
          </span>
        )}
      </output>
      <p className="sr-only" aria-live="assertive">
        {tide.spoken}
      </p>
    </>
  )
}

/**
 * The bar shown while a task is carried without dragging: where it would land, and buttons for the
 * same steps as the arrow keys, so a tap or a switch can do what a drag does.
 */
export const CarryBar = ({
  mover,
  className,
}: {
  readonly mover: Mover
  readonly className: string | undefined
}) => {
  const { move, step, putDown, cancel } = mover
  const down = useRef<HTMLButtonElement>(null)
  const carried = move?.by === "keys" ? move : null
  const id = carried?.task.id

  useEffect(() => {
    if (id !== undefined) down.current?.focus({ preventScroll: true })
  }, [id])

  if (carried === null || carried.start === null) return null
  const { task, start, clash } = carried
  return (
    <section
      className={`${styles.carry} ${className ?? ""}`}
      data-carry=""
      aria-label={`Move ${task.title}`}
    >
      <p className={styles.carryText}>
        <strong>{task.title}</strong>
        <span>
          {span(start, task.minutes)}
          {clash !== null && `, taken by ${clash.title}`}
        </span>
      </p>
      <div className={styles.carryButtons}>
        <button type="button" aria-label="Earlier" onClick={() => step(-15)}>
          <IconArrowLeft aria-hidden="true" size={20} />
        </button>
        <button type="button" aria-label="Later" onClick={() => step(15)}>
          <IconArrowRight aria-hidden="true" size={20} />
        </button>
        <button ref={down} type="button" data-main="" onClick={putDown}>
          <IconCheck aria-hidden="true" size={20} /> Put down
        </button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </section>
  )
}

/** The switch that runs the example day's clock a minute a second. */
export const FastClock = ({
  tide,
  className,
  children = "Fast clock, a minute a second",
}: {
  readonly tide: Tide
  readonly className: string | undefined
  readonly children?: ReactNode
}) => (
  <label className={`${styles.fast} ${className ?? ""}`}>
    <Switch.Root
      className={styles.switch}
      data-part="switch"
      checked={tide.fast}
      onCheckedChange={tide.setFast}
    >
      <Switch.Thumb className={styles.switchThumb} data-part="switch-thumb" />
    </Switch.Root>
    {children}
  </label>
)
