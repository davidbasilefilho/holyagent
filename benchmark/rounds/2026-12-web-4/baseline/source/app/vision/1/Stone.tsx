"use client"

import { IconCheck } from "@tabler/icons-react"
import {
  useEffect,
  useEffectEvent,
  useRef,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react"

import type { Task } from "../../../lib/tide/data"
import { cx, hm, pebbleRadius, pebbleTilt } from "./util"

import s from "./shoreline.module.css"

/** The pointer handlers `usePointerDrag().bind()` returns. */
export interface DragBindings {
  onPointerDown(event: PointerEvent<HTMLElement>): void
  onPointerMove(event: PointerEvent<HTMLElement>): void
  onPointerUp(event: PointerEvent<HTMLElement>): void
  onPointerCancel(event: PointerEvent<HTMLElement>): void
  onClickCapture(event: MouseEvent<HTMLElement>): void
}

interface Common {
  readonly task: Task
  readonly label: string
  readonly describedBy: string
  readonly selected: boolean
  readonly moving: boolean
  readonly dragging: boolean
  readonly reduced: boolean
  /** Delay of the first settle, or null once the day has settled in. */
  readonly enterDelay: number | null
  readonly drag: DragBindings
  readonly register: (id: string, element: HTMLButtonElement | null) => void
  readonly onSelect: (id: string) => void
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, task: Task) => void
  readonly onBlur: (event: FocusEvent<HTMLButtonElement>, task: Task) => void
}

const SETTLE: Keyframe[] = [
  { transform: "translateY(-14px) scale(1.035)", opacity: 0 },
  { transform: "translateY(2px) scale(0.995)", opacity: 1, offset: 0.7 },
  { transform: "none", opacity: 1 },
]

/** Plays the short settling motion on an element when `key` changes (and on mount). */
function useSettle(
  ref: RefObject<HTMLElement | null>,
  key: number | null,
  reduced: boolean,
  enterDelay: number | null,
) {
  const delay = useEffectEvent(() => enterDelay ?? 0)
  useEffect(() => {
    const element = ref.current
    if (!element || reduced) return
    const animation = element.animate(SETTLE, {
      duration: 620,
      delay: delay(),
      easing: "cubic-bezier(0.22, 0.8, 0.3, 1)",
      fill: "backwards",
    })
    return () => animation.cancel()
  }, [ref, key, reduced])
}

interface StoneProps extends Common {
  readonly left: number
  readonly width: number
  readonly height: number
  readonly share: number
  readonly rising: boolean
  readonly outside: { readonly lane: number; readonly maxWidth: number } | null
  /** The time shown above the stone while it is being moved. */
  readonly time: string | null
}

/** A task set on the shore: a pebble whose width is its duration, with the tide rising over it. */
export function Stone(props: StoneProps) {
  const { task, left, width, height, share, rising, outside, reduced, enterDelay } = props
  const slot = useRef<HTMLLIElement>(null)
  useSettle(slot, task.start, reduced, enterDelay)
  const clamped = Math.min(1, Math.max(0, share))

  const content = (
    <>
      {task.done ? <IconCheck aria-hidden size={16} stroke={2} className={s.stoneCheck} /> : null}
      {outside ? null : <span className={s.stoneTitle}>{task.title}</span>}
    </>
  )

  return (
    <li
      ref={slot}
      className={cx(
        s.stoneSlot,
        props.moving && s.isMoving,
        props.dragging && s.isDragging,
        props.selected && s.isSelected,
      )}
      style={{ left, width }}
    >
      <button
        ref={(element) => props.register(task.id, element)}
        type="button"
        className={cx(s.stone, task.done && s.stoneDone, rising && s.stoneRising)}
        style={{ borderRadius: pebbleRadius(task.id, height) }}
        aria-label={props.label}
        aria-describedby={props.describedBy}
        aria-pressed={props.selected}
        {...props.drag}
        onClick={() => props.onSelect(task.id)}
        onKeyDown={(event) => props.onKeyDown(event, task)}
        onBlur={(event) => props.onBlur(event, task)}
      >
        <span className={s.stoneDry}>{content}</span>
        <span
          aria-hidden
          className={cx(s.sheet, rising && s.sheetRising)}
          style={{ transform: `translateX(${(clamped - 1) * 100}%)` }}
        >
          <span
            className={s.sheetInner}
            style={{ transform: `translateX(${(1 - clamped) * 100}%)` }}
          >
            <span className={s.stoneWet}>{content}</span>
          </span>
        </span>
      </button>
      {props.time ? (
        <span aria-hidden className={s.movingTime}>
          {props.time}
        </span>
      ) : null}
      {outside ? (
        <span
          aria-hidden
          className={cx(s.outLabel, task.done && s.outLabelDone)}
          style={{
            maxWidth: outside.maxWidth,
            transform: `translateY(${outside.lane * 100}%)`,
          }}
        >
          {task.title}
        </span>
      ) : null}
    </li>
  )
}

/** A task still waiting above the waterline: a small pebble lying loose on the dry sand. */
export function Pebble(props: Common) {
  const { task, reduced, enterDelay } = props
  const item = useRef<HTMLLIElement>(null)
  useSettle(item, 0, reduced, enterDelay)

  return (
    <li ref={item} className={s.pebbleItem}>
      <button
        ref={(element) => props.register(task.id, element)}
        type="button"
        className={cx(
          s.pebble,
          props.moving && s.isMoving,
          props.dragging && s.isDragging,
          props.selected && s.isSelected,
        )}
        style={{
          borderRadius: pebbleRadius(task.id, 44),
          rotate: `${pebbleTilt(task.id)}deg`,
        }}
        aria-label={props.label}
        aria-describedby={props.describedBy}
        aria-pressed={props.selected}
        {...props.drag}
        onClick={() => props.onSelect(task.id)}
        onKeyDown={(event) => props.onKeyDown(event, task)}
        onBlur={(event) => props.onBlur(event, task)}
      >
        <span className={s.pebbleTitle}>{task.title}</span>
        <span className={s.pebbleMeta}>{hm(task.duration)}</span>
      </button>
    </li>
  )
}
