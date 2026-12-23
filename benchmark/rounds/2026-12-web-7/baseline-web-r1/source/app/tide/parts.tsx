"use client"

import { Toast } from "@base-ui/react/toast"
import { IconBulb, IconFileText, IconHeartbeat, IconHome, IconUsers } from "@tabler/icons-react"
import { type CSSProperties, type KeyboardEvent, type ReactNode, useEffect, useRef } from "react"

import type { Category } from "./data"
import { clock, span } from "./plan"
import type { Placement } from "./use-placement"
import type { Tide } from "./use-tide"

import shared from "./parts.module.css"

/** Custom properties for a `style`, which React's own types do not know. */
export const vars = (values: Readonly<Record<`--${string}`, string | number>>) =>
  values as CSSProperties

const ICONS = {
  deep: IconBulb,
  people: IconUsers,
  admin: IconFileText,
  health: IconHeartbeat,
  home: IconHome,
} as const

/** The icon of a category, for the visions that pair their tints with one. */
export function CategoryIcon({
  category,
  size = 18,
}: {
  readonly category: Category
  readonly size?: number
}) {
  const Icon = ICONS[category]
  return <Icon size={size} stroke={1.75} aria-hidden="true" />
}

/** Text for screen readers only. */
export function Hidden({ children }: { readonly children: ReactNode }) {
  return <span className={shared.hidden}>{children}</span>
}

function Notices({ className }: { readonly className: string }) {
  const { toasts } = Toast.useToastManager()
  return (
    <Toast.Portal>
      <Toast.Viewport className={`${shared.viewport} ${className}`} data-part="notices">
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} className={shared.toast} data-part="notice">
            <Toast.Content className={shared.toastContent}>
              <Toast.Title render={<p />} />
              {toast.actionProps === undefined ? null : <Toast.Action data-part="notice-action" />}
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  )
}

/** Wraps a vision so it can show notices; `className` carries the vision's look into them. */
export function WithNotices({
  className,
  children,
}: {
  readonly className: string
  readonly children: ReactNode
}) {
  return (
    <Toast.Provider limit={1}>
      {children}
      <Notices className={className} />
    </Toast.Provider>
  )
}

/** Tells a screen reader when the timer changes state, without reading out every second. */
export function TimerStatus({ tide }: { readonly tide: Tide }) {
  const title = tide.find(tide.timer?.taskId)?.title
  const words = { running: "Focus running on", paused: "Focus paused on", over: "Time is up for" }
  return (
    <output className={shared.hidden}>
      {tide.timer === null || title === undefined ? "" : `${words[tide.timer.status]} ${title}`}
    </output>
  )
}

/**
 * The keyboard, tap and screen-reader way to put a task on the timeline: it says where the outline
 * is, and its buttons (or the arrow keys) step it from free slot to free slot.
 */
export function PlacementBar({
  placement,
  className,
  wording = "Place here",
}: {
  readonly placement: Placement
  readonly className: string
  readonly wording?: string
}) {
  const { landing, placing } = placement
  if (placing === null || landing === null || landing.start === null) return null
  return (
    <OpenBar
      key={placing.id}
      placement={placement}
      className={className}
      wording={wording}
      title={placing.title}
      start={landing.start}
      minutes={placing.minutes}
    />
  )
}

function OpenBar({
  placement,
  className,
  wording,
  title,
  start,
  minutes,
}: {
  readonly placement: Placement
  readonly className: string
  readonly wording: string
  readonly title: string
  readonly start: number
  readonly minutes: number
}) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => first.current?.focus({ preventScroll: true }), [])
  const onKeyDown = (event: KeyboardEvent) => {
    const direction = {
      ArrowUp: -1,
      ArrowLeft: -1,
      ArrowDown: 1,
      ArrowRight: 1,
    }[event.key] as 1 | -1 | undefined
    if (direction !== undefined) {
      event.preventDefault()
      placement.nudge(direction)
    } else if (event.key === "Escape") {
      event.preventDefault()
      placement.cancel()
    }
  }
  return (
    <section
      aria-label={`Place ${title}. Arrow keys move it, Escape cancels.`}
      className={`${shared.bar} ${className}`}
      data-part="placement"
    >
      <p>
        <span data-part="placement-title">{title}</span>
        <output data-part="placement-time">
          <Hidden>{span(start, minutes)}</Hidden>
          <span aria-hidden="true">
            {clock(start)}–{clock(start + minutes)}
          </span>
        </output>
      </p>
      <div>
        <button type="button" onKeyDown={onKeyDown} onClick={() => placement.nudge(-1)}>
          Earlier
        </button>
        <button type="button" onKeyDown={onKeyDown} onClick={() => placement.nudge(1)}>
          Later
        </button>
        <button type="button" onKeyDown={onKeyDown} onClick={placement.cancel}>
          Cancel
        </button>
        <button
          type="button"
          ref={first}
          data-primary=""
          onKeyDown={onKeyDown}
          onClick={placement.commit}
        >
          {wording}
        </button>
      </div>
    </section>
  )
}
