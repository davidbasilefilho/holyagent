"use client"

import { Button } from "@base-ui/react/button"
import { IconMinus, IconPlus } from "@tabler/icons-react"
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
} from "react"

import { STEP } from "./data"
import { clock, spokenSpan } from "./time"
import { type Grip, isOver, useDrag } from "./use-drag"
import { placementStep, type Tide } from "./use-tide"

/** What stands at the place a task is being moved to, in words. */
export const placingText = (tide: Tide) => {
  const { placement, placing, blocker } = tide
  if (placement === null || placing === null) return ""
  const when = spokenSpan(placement.start, placing.minutes)
  return blocker === null ? `${when}, free` : `${when}, taken by ${blocker.title}`
}

interface HandleProps {
  readonly tide: Tide
  readonly orientation: "horizontal" | "vertical"
  readonly className: string | undefined
  readonly style?: CSSProperties
  /** How many minutes the up and down keys move, where the hours lie in rows. */
  readonly rowStep?: number
  readonly children: ReactNode
}

/**
 * The preview of a task that is placed by keys: a slider over the hours of the day. It takes the
 * focus as it appears and keeps itself in view as it moves.
 */
export const PlacingHandle = ({
  tide,
  orientation,
  className,
  style,
  rowStep = STEP,
  children,
}: HandleProps) => {
  const handle = useRef<HTMLDivElement>(null)
  const start = tide.placement?.start ?? tide.dayStart
  const { placing } = tide

  useEffect(() => {
    handle.current?.focus({ preventScroll: true })
  }, [placing?.id])

  useEffect(() => {
    handle.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [start])

  const onKeyDown = (event: KeyboardEvent) => {
    const step = placementStep(event.key, rowStep)
    if (step !== undefined) tide.movePlacement(start + step)
    else if (event.key === "Home") tide.movePlacement(tide.dayStart)
    else if (event.key === "End") tide.movePlacement(tide.dayEnd)
    else if (event.key === "Enter" || event.key === " ") tide.drop()
    else if (event.key === "Escape") tide.cancelPlacement()
    else return
    event.preventDefault()
  }

  return (
    <div
      ref={handle}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a range input cannot hold the preview
      role="slider"
      tabIndex={0}
      aria-label={`Start of ${placing?.title ?? "the task"}. Arrow keys move it, Enter places it`}
      aria-orientation={orientation}
      aria-valuemin={tide.dayStart}
      aria-valuemax={tide.dayEnd - (placing?.minutes ?? 0)}
      aria-valuenow={start}
      aria-valuetext={placingText(tide)}
      className={className}
      style={style}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  )
}

/** The buttons that move and place the preview, for a finger or a mouse. */
export const PlacingBar = ({
  tide,
  place,
  className,
  step,
  plain,
  primary,
}: {
  readonly tide: Tide
  /** What the button that puts the task down says. */
  readonly place: string
  readonly className: string | undefined
  readonly step: string | undefined
  readonly plain: string | undefined
  readonly primary: string | undefined
}) => {
  const start = tide.placement?.start ?? tide.dayStart
  return (
    <fieldset className={className} aria-label={`Move ${tide.placing?.title ?? "the task"}`}>
      <Button
        className={step}
        aria-label={`${STEP} minutes earlier`}
        onClick={() => tide.movePlacement(start - STEP)}
      >
        <IconMinus size={18} aria-hidden="true" />
      </Button>
      <span>{clock(start)}</span>
      <Button
        className={step}
        aria-label={`${STEP} minutes later`}
        onClick={() => tide.movePlacement(start + STEP)}
      >
        <IconPlus size={18} aria-hidden="true" />
      </Button>
      <Button className={plain} onClick={tide.cancelPlacement}>
        Cancel
      </Button>
      <Button className={primary} onClick={tide.drop}>
        {place}
      </Button>
    </fieldset>
  )
}

interface Zones {
  readonly day: RefObject<HTMLElement | null>
  readonly waiting: RefObject<HTMLElement | null>
  readonly focus: RefObject<HTMLElement | null>
}

/**
 * Dragging as every vision means it: a task let go over the day is set to its hour, over the
 * waiting list it waits again, and over the focus timer its focus starts.
 */
export const useTaskDrag = (
  tide: Tide,
  zones: Zones,
  {
    startAt,
    reach,
    scrolls = true,
    ghost = "beside",
    onStart,
  }: {
    /** The minute of the day a task of `minutes` would start at for where the pointer is. */
    readonly startAt: (grip: Grip, minutes: number) => number
    readonly reach?: number
    readonly scrolls?: boolean
    readonly ghost?: "beside" | "under"
    readonly onStart?: (id: string) => void
  },
) =>
  useDrag({
    ghost,
    ...(onStart ? { onStart } : {}),
    ...(scrolls ? { scroller: () => zones.day.current } : {}),
    over: (id, grip) => {
      const { x, y } = grip
      if (isOver(zones.focus.current, x, y) && !tide.byId(id)?.done) {
        if (tide.placement) tide.cancelPlacement()
        return "focus"
      }
      if (isOver(zones.day.current, x, y)) {
        tide.hover(id, startAt(grip, tide.byId(id)?.minutes ?? 0), reach)
        return "day"
      }
      if (tide.placement) tide.cancelPlacement()
      return grip.fromDay && isOver(zones.waiting.current, x, y) ? "waiting" : null
    },
    onDrop: (id, zone) => {
      if (zone === "day") tide.drop()
      else if (zone === "waiting") tide.unschedule(id)
      else if (zone === "focus") {
        tide.cancelPlacement()
        tide.start(id)
      } else tide.cancelPlacement()
    },
  })
