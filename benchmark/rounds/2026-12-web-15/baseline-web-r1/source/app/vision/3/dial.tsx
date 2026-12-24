import { IconPlayerPause, IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useState } from "react"

import { DAY_END, DAY_START, HOURS, type Task } from "../../tide/data"
import { LandingControls, LandingHandle } from "../../tide/parts"
import type { Placement } from "../../tide/placement"
import { extend, type Tide } from "../../tide/store"
import { clock, countdown, length, share } from "../../tide/time"
import {
  angleOf,
  c,
  CENTER,
  INNER,
  mark,
  MIDDLE,
  minuteOf,
  OUTER,
  round,
  sector,
  SIDE,
} from "./look"

/** The turn closest to the last one that brings the wanted angle to the top. */
const shortest = (from: number, to: number) =>
  from + ((((to - from + 180) % 360) + 360) % 360) - 180

const turnStyle = (degrees: number): CSSProperties => ({
  transform: `rotate(${round(degrees)}deg)`,
})

/** Something upright on the ring: turned out to its angle, then turned back. */
const upright = (angle: number, turn: number, radius: number): CSSProperties => {
  const degrees = round(angle + turn)
  const out = round((radius / SIDE) * 100)
  return { transform: `rotate(${degrees}deg) translateY(${-out}cqw) rotate(${-degrees}deg)` }
}

/** What the middle of the ring says. */
function Readout({ tide, placement }: { readonly tide: Tide; readonly placement: Placement }) {
  const { placing, task: held, blocker } = placement
  if (placing !== null && held !== undefined) {
    const { start } = placing
    return (
      <div className={c["readout"]} data-blocked={blocker === undefined ? undefined : ""}>
        <p className={c["readoutTitle"]}>{held.title}</p>
        <p className={c["numeral"]} style={{ "--digits": 5 } as CSSProperties}>
          {start === null ? clock(tide.minute) : clock(start)}
        </p>
        <p className={c["readoutNote"]}>
          {start === null
            ? placing.overShelf && held.start !== null
              ? "Let go to unschedule it"
              : "Bring it to the ring"
            : blocker === undefined
              ? `Would end at ${clock(start + held.minutes)}`
              : `Overlaps ${blocker.title}`}
        </p>
      </div>
    )
  }

  const task = tide.focus
  if (task === undefined)
    return (
      <div className={c["readout"]}>
        <p className={c["readoutTitle"]}>All done for today</p>
        <p className={c["numeral"]} style={{ "--digits": 5 } as CSSProperties}>
          {clock(tide.minute)}
        </p>
        <p className={c["readoutNote"]}>Add a task to set another arc</p>
      </div>
    )

  const timed = tide.timed?.id === task.id
  const running = timed && tide.running
  const left = tide.remainingOf(task)
  const digits = countdown(left)
  return (
    <div className={c["readout"]}>
      <p className={c["readoutTitle"]}>{task.title}</p>
      <div
        className={c["numeral"]}
        role="timer"
        aria-label="Time left"
        style={{ "--digits": digits.length } as CSSProperties}
      >
        {digits}
      </div>
      <p className={c["readoutNote"]}>
        {task.done
          ? "Done"
          : left <= 0
            ? "The planned time is up"
            : running
              ? `left, until ${clock((tide.now + left) / 60)}`
              : timed
                ? "left, paused"
                : `left of ${length(task.minutes)}`}
      </p>
      <div className={c["readoutButtons"]}>
        {task.done ? (
          <button type="button" className={c["quiet"]} onClick={() => tide.toggle(task.id)}>
            Reopen
          </button>
        ) : left <= 0 ? (
          <>
            <button type="button" className={c["primary"]} onClick={() => tide.toggle(task.id)}>
              Mark done
            </button>
            <button type="button" className={c["quiet"]} onClick={() => extend(tide, task)}>
              Add 15 min
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={c["primary"]}
              onClick={() => (running ? tide.pause() : tide.start(task.id))}
            >
              {running ? (
                <IconPlayerPause aria-hidden="true" size={18} />
              ) : (
                <IconPlayerPlay aria-hidden="true" size={18} />
              )}
              {running ? "Pause" : timed ? "Resume" : "Start focus"}
            </button>
            {timed ? (
              <button type="button" className={c["quiet"]} onClick={tide.stop}>
                <IconPlayerStop aria-hidden="true" size={18} />
                Stop
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}

/** Puts badges that would touch their neighbour on an inner circle. */
const lanes = (tasks: ReadonlyArray<Task & { start: number }>) => {
  let last = Number.NEGATIVE_INFINITY
  let inner = false
  return tasks.map((task) => {
    const middle = angleOf(task.start + task.minutes / 2)
    inner = middle - last < 10 ? !inner : false
    last = middle
    return { task, middle, inner }
  })
}

/** The waking day as a ring, with the readout in its middle. */
export function Dial({
  tide,
  placement,
  ringRef,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly ringRef: RefObject<HTMLDivElement | null>
}) {
  const { placing, task: held, blocker } = placement
  const chosen = tide.scheduled.find((task) => task.id === (tide.selected ?? tide.focus)?.id)
  const wanted = -angleOf(
    chosen === undefined ? Math.floor(tide.minute / 15) * 15 : chosen.start + chosen.minutes / 2,
  )
  const [turning, setTurning] = useState({ wanted, turn: wanted })
  if (turning.wanted !== wanted && placing === null)
    setTurning({ wanted, turn: shortest(turning.turn, wanted) })
  const { turn } = turning

  const minuteUnder = (x: number, y: number) => {
    const box = ringRef.current?.getBoundingClientRect()
    if (box === undefined) return null
    const across = (x - box.left - box.width / 2) / (box.width / SIDE)
    const down = (y - box.top - box.height / 2) / (box.height / SIDE)
    const radius = Math.hypot(across, down)
    if (radius < INNER - 6 || radius > OUTER + 6) return null
    return minuteOf((Math.atan2(across, -down) * 180) / Math.PI - turn)
  }
  const taskUnder = (x: number, y: number) => {
    const minute = minuteUnder(x, y)
    if (minute === null) return undefined
    return tide.scheduled.find((task) => minute >= task.start && minute < task.start + task.minutes)
  }

  const arc = (start: number, minutes: number) =>
    sector(angleOf(start) + 0.35, angleOf(start + minutes) - 0.35)

  return (
    <div className={c["dial"]}>
      <div
        ref={ringRef}
        className={c["ring"]}
        role="presentation"
        data-turn={round(turn)}
        onPointerDown={(event) => {
          const task = taskUnder(event.clientX, event.clientY)
          if (task !== undefined) placement.lift(task.id)(event)
        }}
        onClick={(event) => {
          const task = taskUnder(event.clientX, event.clientY)
          if (task !== undefined) tide.select(task.id)
        }}
      >
        <svg viewBox={`0 0 ${SIDE} ${SIDE}`} aria-hidden="true">
          <defs>
            <mask id="draw" maskUnits="userSpaceOnUse" x="0" y="0" width={SIDE} height={SIDE}>
              <circle
                className={c["draw"]}
                cx={CENTER}
                cy={CENTER}
                r={MIDDLE}
                pathLength={100}
                transform={`rotate(90 ${CENTER} ${CENTER})`}
              />
            </mask>
          </defs>
          <circle className={c["well"]} cx={CENTER} cy={CENTER} r={INNER - 14} />
          <g className={c["turning"]} style={turnStyle(turn)}>
            <path
              className={c["track"]}
              d={sector(angleOf(DAY_START) - 0.6, angleOf(DAY_END) + 0.6, INNER - 4, OUTER + 4)}
            />
            {HOURS.map((hour) => (
              <line
                key={hour}
                className={c["hourTick"]}
                x1={CENTER}
                x2={CENTER}
                y1={CENTER - OUTER - 6}
                y2={CENTER - OUTER - (hour % 3 === 0 ? 16 : 11)}
                transform={`rotate(${round(angleOf(hour * 60))} ${CENTER} ${CENTER})`}
              />
            ))}
            <g mask="url(#draw)">
              {tide.scheduled.map((task) => {
                const part = share(tide.focusedOf(task) / 60, task.minutes)
                return (
                  <g
                    key={task.id}
                    className={c["arc"]}
                    data-tone={task.category}
                    data-selected={chosen?.id === task.id ? "" : undefined}
                    data-held={placing?.id === task.id ? "" : undefined}
                  >
                    <path className={c["arcPlan"]} d={arc(task.start, task.minutes)} />
                    {part > 0 ? (
                      <path className={c["arcFocus"]} d={arc(task.start, task.minutes * part)} />
                    ) : null}
                  </g>
                )
              })}
            </g>
            {held !== undefined && placing !== null && placing.start !== null ? (
              <path
                className={c["preview"]}
                data-tone={held.category}
                data-blocked={blocker === undefined ? undefined : ""}
                d={arc(placing.start, held.minutes)}
              />
            ) : null}
            <g className={c["nowMark"]} style={turnStyle(angleOf(tide.minute))}>
              <line x1={CENTER} x2={CENTER} y1={CENTER - OUTER - 10} y2={CENTER - INNER + 10} />
            </g>
            <g
              className={c["hand"]}
              data-running={tide.running ? "" : undefined}
              style={turnStyle(angleOf(tide.minute))}
            >
              <line x1={CENTER} x2={CENTER} y1={CENTER - INNER} y2={CENTER - INNER + 26} />
              <circle cx={CENTER} cy={CENTER - INNER + 26} r={5} />
            </g>
          </g>
          <g
            className={c["seconds"]}
            data-running={tide.running ? "" : undefined}
            style={turnStyle(tide.now * 6)}
          >
            <circle cx={CENTER} cy={CENTER - INNER + 14} r={3.5} />
          </g>
        </svg>
        <div className={c["marks"]} aria-hidden="true">
          {HOURS.map((hour) => (
            <span
              key={hour}
              className={c["hour"]}
              data-minor={hour % 3 === 0 ? undefined : ""}
              style={upright(angleOf(hour * 60), turn, 296)}
            >
              {hour}
            </span>
          ))}
          {lanes(tide.scheduled).map(({ task, middle, inner }) => (
            <span
              key={task.id}
              className={c["badge"]}
              data-tone={task.category}
              data-drag=""
              data-selected={chosen?.id === task.id ? "" : undefined}
              data-held={placing?.id === task.id ? "" : undefined}
              data-done={task.done ? "" : undefined}
              style={upright(middle, turn, inner ? INNER - 14 : MIDDLE)}
              title={task.title}
            >
              {mark(task.category, 18)}
            </span>
          ))}
        </div>
        {placing?.via === "keys" ? (
          <LandingHandle placement={placement} className={c["landingHandle"]} />
        ) : null}
      </div>
      <Readout tide={tide} placement={placement} />
      <LandingControls placement={placement} c={c} />
    </div>
  )
}
