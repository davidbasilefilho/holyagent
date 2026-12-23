"use client"

import { IconCheck } from "@tabler/icons-react"
import type { PointerEvent, RefObject } from "react"

import { DAY_END, DAY_START } from "../../tide/data"
import { CategoryIcon, vars } from "../../tide/parts"
import { progress, scheduledOf } from "../../tide/plan"
import type { Placement } from "../../tide/use-placement"
import type { Tide } from "../../tide/use-tide"

import s from "./nocturne.module.css"

/** The waking hours fill the ring but for a small gap at the foot, where the night is. */
const SWEEP = 340
const FIRST = -SWEEP / 2
const RADIUS = 286
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START + i * 60)

/** The angle of a minute of the day, in degrees clockwise from the top of an unturned ring. */
export const angleOf = (minute: number) =>
  FIRST + ((minute - DAY_START) / (DAY_END - DAY_START)) * SWEEP

/** The minute of the day at an angle, held to the nearer end inside the gap. */
export const minuteOf = (angle: number) => {
  const turned = ((((angle + 180) % 360) + 360) % 360) - 180
  const held = Math.min(SWEEP / 2, Math.max(FIRST, turned))
  return DAY_START + ((held - FIRST) / SWEEP) * (DAY_END - DAY_START)
}

const point = (radius: number, angle: number) => {
  const turn = (angle * Math.PI) / 180
  return [radius * Math.sin(turn), -radius * Math.cos(turn)] as const
}

const round = (value: number) => Math.round(value * 100) / 100

/** An arc of the ring between two angles, clockwise. */
export const arc = (radius: number, from: number, to: number) => {
  const [x0, y0] = point(radius, from)
  const [x1, y1] = point(radius, to)
  return `M${round(x0)},${round(y0)} A${radius},${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${round(x1)},${round(y1)}`
}

/**
 * The day as a ring. It is a picture: everything on it is also in the agenda beside it, where a
 * keyboard and a screen reader reach it.
 */
export function Ring({
  tide,
  placement,
  turn,
  opening,
  ringRef,
  onChoose,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly turn: number
  readonly opening: boolean
  readonly ringRef: RefObject<SVGSVGElement | null>
  readonly onChoose: (id: string) => void
}) {
  const { landing } = placement
  const landingTask = tide.find(landing?.id)
  const nowAngle = angleOf(tide.nowMinute)
  const upright = (radius: number, angle: number) => {
    const [x, y] = point(radius, angle)
    return { transform: `translate(${round(x)}px, ${round(y)}px) rotate(${-turn}deg)` }
  }
  const choose = (event: PointerEvent<SVGSVGElement>) => {
    const id = (event.target as Element).closest("[data-arc]")?.getAttribute("data-arc")
    const task = tide.find(id)
    if (task === undefined) return
    placement.grab(task, event)
  }
  return (
    <svg
      ref={ringRef}
      className={s.ring}
      viewBox="-360 -360 720 720"
      aria-hidden="true"
      data-opening={opening}
      data-fast={tide.fast}
      onPointerDown={choose}
      onPointerUp={(event) => {
        // A drag that has lifted a task ends in the placement, not in a choice.
        if (placement.ghost !== null) return
        const id = (event.target as Element).closest("[data-arc]")?.getAttribute("data-arc")
        if (id) onChoose(id)
      }}
    >
      <g className={s.turning} style={{ transform: `rotate(${turn}deg)` }}>
        <path className={s.face} d={arc(RADIUS, FIRST - 1.2, -FIRST + 1.2)} />
        {HOURS.map((hour) => {
          const major = hour % 180 === 0
          const [x0, y0] = point(RADIUS + 34, angleOf(hour))
          const [x1, y1] = point(RADIUS + (major ? 44 : 39), angleOf(hour))
          return (
            <g key={hour} className={s.hour} data-major={major}>
              <path d={`M${round(x0)},${round(y0)} L${round(x1)},${round(y1)}`} />
              <text style={upright(RADIUS + 60, angleOf(hour))} dy="0.35em">
                {hour / 60}
              </text>
            </g>
          )
        })}

        {scheduledOf(tide.tasks).map((task, index) => {
          const from = angleOf(task.start) + 0.35
          const to = angleOf(task.start + task.minutes) - 0.35
          const held = placement.held === task.id || placement.placing?.id === task.id
          return (
            <g
              key={task.id}
              className={s.arc}
              data-arc={task.id}
              data-category={task.category}
              data-selected={tide.selected?.id === task.id}
              data-held={held}
              style={vars({ "--index": index })}
            >
              <path className={s.halo} d={arc(RADIUS, from, to)} pathLength={1} />
              <path className={s.planned} d={arc(RADIUS, from, to)} pathLength={1} />
              {task.focused === 0 ? null : (
                <path
                  className={s.focused}
                  d={arc(RADIUS, from, to)}
                  pathLength={1}
                  strokeDasharray={`${progress(task)} 2`}
                />
              )}
              <g style={upright(RADIUS, (from + to) / 2)}>
                <g className={s.pin} data-done={task.done}>
                  <circle r="15" />
                  <g transform="translate(-9 -9)">
                    {task.done ? (
                      <IconCheck size={18} stroke={2.5} />
                    ) : (
                      <CategoryIcon category={task.category} />
                    )}
                  </g>
                </g>
              </g>
            </g>
          )
        })}

        {landing !== null && landing.start !== null && landingTask !== undefined ? (
          <path
            className={s.landing}
            data-blocked={landing.reason !== null}
            d={outline(angleOf(landing.start), angleOf(landing.start + landingTask.minutes))}
          />
        ) : null}

        <g className={s.sweeping} style={{ transform: `rotate(${nowAngle}deg)` }}>
          <path className={s.tick} d={`M0,${-RADIUS + 34} V${-RADIUS - 34}`} />
          <g className={s.hand} data-on={tide.running}>
            <path d={`M0,${-RADIUS + 34} V-196`} />
            <circle cy="-192" r="5" />
          </g>
        </g>
      </g>
    </svg>
  )
}

/** The outline of a piece of the ring, for the place a task would take. */
const outline = (from: number, to: number) => {
  const inner = RADIUS - 28
  const outer = RADIUS + 28
  const [x0, y0] = point(outer, from)
  const [x1, y1] = point(outer, to)
  const [x2, y2] = point(inner, to)
  const [x3, y3] = point(inner, from)
  const large = to - from > 180 ? 1 : 0
  return `M${round(x0)},${round(y0)} A${outer},${outer} 0 ${large} 1 ${round(x1)},${round(y1)} L${round(x2)},${round(y2)} A${inner},${inner} 0 ${large} 0 ${round(x3)},${round(y3)} Z`
}
