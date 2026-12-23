"use client"

import { Tooltip } from "@base-ui/react/tooltip"
import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { categoryName, DAY_END, DAY_START, HOURS } from "../../tide/data"
import { progress, type Scheduled, span } from "../../tide/plan"
import type { Planner } from "../../tide/use-planner"
import type { Tide } from "../../tide/use-tide"

import s from "./vision.module.css"

export const vars = (values: Readonly<Record<`--${string}`, string | number>>) =>
  values as CSSProperties

const SIZE = 640
const CENTRE = SIZE / 2
/** The radius the arcs run at. */
const RADIUS = 246
const DAY = DAY_END - DAY_START

/** The angle of a time on the ring, in degrees clockwise from the first hour. */
export const angleOf = (minutes: number) => ((minutes - DAY_START) / DAY) * 360

const on = (radius: number, degrees: number) => {
  const angle = ((degrees - 90) * Math.PI) / 180
  // Rounded, so the server and the browser write the same path.
  return [
    (CENTRE + Math.cos(angle) * radius).toFixed(2),
    (CENTRE + Math.sin(angle) * radius).toFixed(2),
  ] as const
}

/** An arc of the ring from one time to another, with a hair of space at each end. */
const arc = (start: number, minutes: number, gap = 0.5) => {
  const from = angleOf(start) + gap
  const to = angleOf(start + minutes) - gap
  const [x1, y1] = on(RADIUS, from)
  const [x2, y2] = on(RADIUS, to)
  return `M${x1} ${y1}A${RADIUS} ${RADIUS} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`
}

/** The time under a point of the screen, or null when it is off the ring. */
export const timeAt = (x: number, y: number) => {
  const face = document.querySelector<HTMLElement>("[data-timeline]")
  if (face === null) return null
  const box = face.getBoundingClientRect()
  const dx = x - box.left - box.width / 2
  const dy = y - box.top - box.height / 2
  const reach = Math.hypot(dx, dy) / box.width
  if (reach < 0.2 || reach > 0.56) return null
  const turn = Number(face.dataset["turn"])
  const degrees = (Math.atan2(dy, dx) * 180) / Math.PI + 90 - turn
  return DAY_START + ((((degrees % 360) + 360) % 360) / 360) * DAY
}

const middle = (task: Scheduled) => task.start + task.minutes / 2

/**
 * Which way each task's badge steps off the middle of the ring, so the badges of short tasks that
 * follow each other closely do not cover one another: 0 stays, 1 steps out, -1 steps in.
 */
const lanesOf = (tasks: ReadonlyArray<Scheduled>) => {
  const close = (a: Scheduled | undefined, b: Scheduled | undefined) =>
    a !== undefined && b !== undefined && Math.abs(middle(b) - middle(a)) < 30
  let last = -1
  return tasks.map((task, index) => {
    if (!close(tasks[index - 1], task) && !close(task, tasks[index + 1])) return 0
    last = -last
    return last
  })
}

const Task = ({
  task,
  tide,
  planner,
  turn,
  lane,
}: {
  readonly task: Scheduled
  readonly tide: Tide
  readonly planner: Planner
  readonly turn: number
  readonly lane: number
}) => (
  <Tooltip.Root>
    <Tooltip.Trigger
      className={s.node}
      data-focus={task.id}
      data-flip={task.id}
      data-kind={task.category}
      data-done={task.done || undefined}
      aria-label={`${task.title}, ${span(task.start, task.minutes)}, ${categoryName(task.category)}${task.done ? ", done" : ""}`}
      aria-pressed={tide.selected?.id === task.id}
      style={vars({
        "--angle": `${angleOf(middle(task))}deg`,
        "--turn": `${turn}deg`,
        "--lane": lane,
      })}
      onClick={() => tide.select(task.id)}
      {...planner.grip(task)}
    >
      <span>
        {task.done ? (
          <IconCheck aria-hidden="true" size={18} />
        ) : (
          <CategoryIcon category={task.category} />
        )}
      </span>
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Positioner sideOffset={8} className={`${s.above} ${s.skin}`}>
        <Tooltip.Popup className={s.tip}>
          {task.title} <span>{span(task.start, task.minutes)}</span>
        </Tooltip.Popup>
      </Tooltip.Positioner>
    </Tooltip.Portal>
  </Tooltip.Root>
)

/**
 * The day as a ring: the hours around it, an arc for each task, the present as a bright tick and
 * the hand of the focus timer. The drawing turns as one, and the words on it stay upright.
 */
export const Ring = ({
  tide,
  planner,
  turn,
}: {
  readonly tide: Tide
  readonly planner: Planner
  readonly turn: number
}) => {
  const { active, selected, timer } = tide
  const { preview } = planner
  const lanes = lanesOf(tide.scheduled)
  return (
    <div className={s.ring} data-timeline data-turn={turn}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <circle className={s.track} cx={CENTRE} cy={CENTRE} r={RADIUS} />
        <g className={s.turning} style={vars({ "--turn": `${turn}deg` })}>
          {HOURS.map((hour) => {
            const [x1, y1] = on(RADIUS + 27, angleOf(hour * 60))
            const [x2, y2] = on(RADIUS + (hour % 3 === 0 ? 40 : 34), angleOf(hour * 60))
            return <line key={hour} className={s.notch} x1={x1} y1={y1} x2={x2} y2={y2} />
          })}
          {tide.scheduled.map((task) => (
            <g key={task.id} data-kind={task.category} className={s.arc}>
              {selected?.id === task.id && (
                <path className={s.halo} d={arc(task.start, task.minutes, -0.25)} />
              )}
              <path
                className={s.base}
                d={arc(task.start, task.minutes)}
                pathLength={1}
                data-lifted={preview?.task.id === task.id || undefined}
              />
              {task.focused > 0 && (
                <path
                  className={s.spent}
                  d={arc(task.start, task.minutes)}
                  pathLength={1}
                  style={vars({ "--share": progress(task) })}
                />
              )}
            </g>
          ))}
          {preview !== null && (
            <path
              className={s.preview}
              data-taken={preview.blocker !== undefined || undefined}
              d={arc(preview.start, preview.task.minutes)}
            />
          )}
          <line
            className={s.now}
            x1={CENTRE}
            x2={CENTRE}
            y1={CENTRE - RADIUS - 36}
            y2={CENTRE - RADIUS + 34}
            style={vars({ "--angle": `${angleOf(tide.now)}deg` })}
          />
          {active !== undefined && active.start !== null && (
            <g
              className={s.hand}
              data-kind={active.category}
              style={vars({ "--angle": `${angleOf(active.start + active.focused / 60)}deg` })}
            >
              <line x1={CENTRE} x2={CENTRE} y1={CENTRE - RADIUS - 30} y2={CENTRE - RADIUS + 58} />
              <circle cx={CENTRE} cy={CENTRE - RADIUS + 62} r="5" />
            </g>
          )}
        </g>
        <circle className={s.dial} cx={CENTRE} cy={CENTRE} r={RADIUS - 62} />
        {active !== undefined && (
          <g
            className={s.second}
            data-kind={active.category}
            data-still={!timer?.running || undefined}
            style={vars({ "--angle": `${active.focused * 6}deg` })}
          >
            <circle cx={CENTRE} cy={CENTRE} r={RADIUS - 62} pathLength={360} />
            <circle cx={CENTRE} cy={CENTRE - RADIUS + 62} r="7" />
          </g>
        )}
      </svg>
      {HOURS.map((hour) => (
        <span
          key={hour}
          className={s.hour}
          aria-hidden="true"
          style={vars({ "--angle": `${angleOf(hour * 60)}deg`, "--turn": `${turn}deg` })}
        >
          <span>{String(hour).padStart(2, "0")}</span>
        </span>
      ))}
      <Tooltip.Provider delay={300}>
        {tide.scheduled.map((task, index) => (
          <Task
            key={task.id}
            task={task}
            tide={tide}
            planner={planner}
            turn={turn}
            lane={lanes[index] ?? 0}
          />
        ))}
      </Tooltip.Provider>
    </div>
  )
}
