"use client"

import { Switch } from "@base-ui/react/switch"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconMinus,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
  IconX,
} from "@tabler/icons-react"
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useState,
} from "react"

import { countdown, QUARTER, remaining, span } from "./plan"
import { focusSoon, type Placing, type Planner, taskSelector } from "./use-planner"

import styles from "./parts.module.css"

/** Joins class names, leaving out what is not there. */
export const cx = (...names: ReadonlyArray<string | false | undefined>) =>
  names.filter(Boolean).join(" ")

/** Text for a screen reader only. */
export function Hidden({ children }: { readonly children: ReactNode }) {
  return <span className={styles.hidden}>{children}</span>
}

/**
 * A time in digits of one width, so nothing shifts as it counts. The width of a digit is
 * `--digit`, in em, because not every face has tabular figures.
 */
export function Digits({
  value,
  className,
}: {
  readonly value: string
  readonly className?: string
}) {
  return (
    <span className={cx(styles.digits, className)} data-long={value.length > 5 ? "" : undefined}>
      <Hidden>{value}</Hidden>
      <span aria-hidden="true">
        {value.split("").map((character, index) => (
          <span
            // The digits have fixed places: a place is what stays the same as the value changes.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
            className={character === ":" ? styles.colon : styles.digit}
          >
            {character}
          </span>
        ))}
      </span>
    </span>
  )
}

interface IconButtonProps extends Omit<ComponentProps<"button">, "children"> {
  /** What the button does, in a word or two: its tooltip. */
  readonly label: string
  /** What it does it to, added to the name a screen reader gives. */
  readonly subject?: string
  readonly icon: ReactNode
  /** The class of the tooltip. */
  readonly tip: string
}

/** A button that shows only an icon, with its name in a tooltip. */
export function IconButton({ label, subject, icon, tip, ...button }: IconButtonProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        {...button}
        type="button"
        data-no-drag=""
        aria-label={subject === undefined ? label : `${label}: ${subject}`}
      >
        {icon}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} style={{ zIndex: 70 }}>
          <Tooltip.Popup className={tip}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** Lets the tooltips of a page follow each other without a new delay. */
export function TipProvider({ children }: { readonly children: ReactNode }) {
  return (
    <Tooltip.Provider delay={450} closeDelay={0}>
      {children}
    </Tooltip.Provider>
  )
}

/** The switch that lets a minute pass each second of focus, so a session can be watched. */
export function FastSwitch({
  planner,
  className,
}: {
  readonly planner: Planner
  readonly className: string
}) {
  const id = useId()
  return (
    <label className={className} htmlFor={id}>
      <Switch.Root
        id={id}
        data-part="switch"
        checked={planner.state.fast}
        onCheckedChange={(fast) => planner.dispatch({ type: "fast", fast })}
      >
        <Switch.Thumb data-part="thumb" />
      </Switch.Root>
      Fast clock, a minute per second
    </label>
  )
}

interface MiniTimerProps {
  readonly planner: Planner
  /** The timer itself: this copy shows only while that is off the screen. */
  readonly watch: RefObject<HTMLElement | null>
  /** The class of the copy. Its parts are styled through their `data-part`. */
  readonly className: string
}

/** A small copy of a running timer, for when the timer itself is scrolled out of sight. */
export function MiniTimer({ planner, watch, className }: MiniTimerProps) {
  const { state, dispatch } = planner
  const { timer } = state
  const [visible, setVisible] = useState(true)
  const timing = timer !== null
  useEffect(() => {
    if (!timing || watch.current === null) return
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry?.isIntersecting ?? true),
    )
    observer.observe(watch.current)
    return () => observer.disconnect()
  }, [timing, watch])
  const task = state.tasks.find(({ id }) => id === timer?.id)
  if (timer === null || task === undefined) return null
  return (
    <div className={className} inert={visible} data-open={visible ? undefined : ""}>
      <span data-part="time">{countdown(remaining(task))}</span>
      <span data-part="task">{task.title}</span>
      <button
        type="button"
        aria-label={timer.running ? "Pause focus" : "Resume focus"}
        onClick={() => dispatch({ type: timer.running ? "pause" : "resume" })}
      >
        {timer.running ? (
          <IconPlayerPauseFilled aria-hidden="true" size={20} />
        ) : (
          <IconPlayerPlayFilled aria-hidden="true" size={20} />
        )}
      </button>
    </div>
  )
}

const NOTICE_MS = 6000

interface NoticeBarProps {
  readonly planner: Planner
  /** The class of the message. Its parts are styled through their `data-part`. */
  readonly className: string
}

/**
 * The message about the last change, read out as it appears, with a way to put back a removed
 * task. It leaves by itself unless the pointer or the focus rests on it.
 */
export function NoticeBar({ planner, className }: NoticeBarProps) {
  const { notice } = planner.state
  const { dispatch } = planner
  const [held, setHeld] = useState(false)
  // The last message stays in place while the bar fades out.
  const [shown, setShown] = useState(notice)
  if (notice !== null && notice !== shown) setShown(notice)

  const key = notice?.key
  useEffect(() => {
    if (key === undefined || held) return
    const id = setTimeout(() => dispatch({ type: "dismiss", key }), NOTICE_MS)
    return () => clearTimeout(id)
  }, [key, held, dispatch])

  const restore = shown?.restore
  return (
    <>
      <output className={styles.hidden}>{notice?.text}</output>
      {/* The pointer or the focus resting here only keeps the message from leaving. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <section
        aria-label="Message"
        className={className}
        data-open={notice === null ? undefined : ""}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={(event) => setHeld(event.target.matches(":focus-visible"))}
        onBlur={() => setHeld(false)}
        inert={notice === null}
      >
        <span data-part="text">{shown?.text}</span>
        {restore === undefined ? undefined : (
          <button
            type="button"
            data-part="undo"
            onClick={() => {
              setHeld(false)
              dispatch({ type: "restore", task: restore })
              focusSoon(taskSelector(restore.id))
            }}
          >
            Undo
          </button>
        )}
        <button
          type="button"
          data-part="dismiss"
          aria-label="Dismiss message"
          onClick={() => {
            setHeld(false)
            if (notice !== null) dispatch({ type: "dismiss", key: notice.key })
          }}
        >
          <IconX aria-hidden="true" size={16} />
        </button>
      </section>
    </>
  )
}

interface PlaceBarProps {
  readonly planner: Planner
  readonly placing: Placing
  /** The class of the bar. Its parts are styled through their `data-part`. */
  readonly className: string
}

/** The controls that place a task without dragging it, for the keyboard, a switch or a tap. */
export function PlaceBar({ planner, placing, className }: PlaceBarProps) {
  const { placement } = placing
  const task = planner.state.tasks.find(({ id }) => id === placement?.id)
  if (placement === null || placement.mode !== "keys" || task === undefined) return null
  return (
    <fieldset className={className} aria-label={`Place ${task.title}`}>
      <span data-part="where">
        <strong>{task.title}</strong>
        <span data-part={placement.blocker === null ? "when" : "blocker"}>
          {placement.blocker ?? span(placement.start, task.duration)}
        </span>
      </span>
      <span data-part="keys">Arrow keys move it, Enter places it</span>
      <button
        type="button"
        data-part="earlier"
        aria-label="15 minutes earlier"
        onClick={() => placing.moveTo(placement.start - QUARTER)}
      >
        <IconMinus aria-hidden="true" size={18} />
      </button>
      <button
        type="button"
        data-part="later"
        aria-label="15 minutes later"
        onClick={() => placing.moveTo(placement.start + QUARTER)}
      >
        <IconPlus aria-hidden="true" size={18} />
      </button>
      <button type="button" data-part="cancel" onClick={placing.cancel}>
        Cancel
      </button>
      <button
        type="button"
        data-part="confirm"
        disabled={placement.blocker !== null}
        onClick={placing.confirm}
      >
        Place here
      </button>
    </fieldset>
  )
}
