import { type CSSProperties, type RefObject, useState } from "react"

import { timerActions, timerStatus } from "../../tide/actions"
import type { Task } from "../../tide/data"
import type { Drag, useTaskDrag } from "../../tide/drag"
import { PlacingSurface } from "../../tide/parts"
import type { Placing } from "../../tide/placing"
import { conflict, progress, remaining, type Tide } from "../../tide/store"
import { clock, countdown, DAY_START, duration, HOURS, SLOT, snap } from "../../tide/time"
import { angleOf, arc, BAND, MIDDLE, pointAt, RADIUS, sector, shortestTurn, SIZE } from "./geometry"

import styles from "./vision.module.css"

interface RingProps {
  readonly tide: Tide
  readonly drag: Drag | null
  readonly placing: Placing
  /** The ring's box, which carries how far the ring is turned as `data-turn`. */
  readonly boxRef: RefObject<HTMLDivElement | null>
  readonly dragProps: ReturnType<typeof useTaskDrag>["dragProps"]
  readonly minuteAt: (point: { x: number; y: number }) => number
}

const middle = (task: Task) => angleOf((task.start ?? 0) + task.minutes / 2)

/** The ring of the waking hours, with each task as an arc and the readout in the middle. */
export const Ring = ({ tide, drag, placing, boxRef, dragProps, minuteAt }: RingProps) => {
  const { selected, focus, timerTask } = tide
  const focused = tide.tasks.find((task) => task.id === focus?.taskId)
  // Held still while a task is on its way, so the hour under the pointer stays the same.
  const goal =
    drag !== null || placing.task !== undefined || selected === undefined || selected.start === null
      ? null
      : -middle(selected)
  const [turn, setTurn] = useState(() => goal ?? -angleOf(Math.max(tide.minute, DAY_START)))
  const rest = goal === null ? 0 : shortestTurn(turn, goal)
  if (Math.abs(rest) > 0.01) setTurn(turn + rest)

  const coming =
    drag === null
      ? placing.task === undefined
        ? undefined
        : { task: placing.task, start: placing.start, blocker: placing.blocker }
      : drag.start === null
        ? undefined
        : {
            task: drag.task,
            start: drag.start,
            blocker: conflict(tide.tasks, drag.start, drag.task.minutes, drag.task.id),
          }
  const upright = { transform: `rotate(${-turn}deg)` }

  return (
    <div ref={boxRef} data-turn={turn} className={styles.ringBox}>
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className={styles.ring}
        role={placing.task === undefined ? "img" : "group"}
        aria-label={`The ring of the day, 06:00 to midnight, with ${tide.scheduled.length} tasks`}
      >
        <g className={styles.wheel} style={{ transform: `rotate(${turn}deg)` }}>
          <path
            className={styles.track}
            d={arc(angleOf(DAY_START), angleOf(24 * 60))}
            strokeWidth={BAND}
          />
          {HOURS.map((hour) => {
            const angle = angleOf(hour * 60)
            const inner = pointAt(angle, RADIUS - BAND / 2 - 6)
            const outer = pointAt(angle, RADIUS - BAND / 2 - (hour % 3 === 0 ? 18 : 12))
            const label = pointAt(angle, RADIUS + BAND / 2 + 24)
            return (
              <g key={hour}>
                <line className={styles.tick} x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} />
                <g transform={`translate(${label.x} ${label.y})`}>
                  <text
                    className={styles.hour}
                    data-minor={hour % 3 !== 0 || undefined}
                    style={upright}
                  >
                    {String(hour).padStart(2, "0")}
                  </text>
                </g>
              </g>
            )
          })}

          {tide.scheduled.map((task, index) => {
            const start = task.start ?? 0
            const from = angleOf(start) + 0.35
            const to = angleOf(start + task.minutes) - 0.35
            const badge = pointAt((from + to) / 2, RADIUS)
            return (
              <g
                key={`${task.id}-${start}`}
                className={styles.arc}
                data-category={task.category}
                data-done={task.done || undefined}
                data-selected={selected?.id === task.id || undefined}
                data-dragged={drag?.task.id === task.id || undefined}
                style={{ "--delay": `${index * 45}ms` } as CSSProperties}
                onPointerUp={() => {
                  if (drag === null) tide.select(task.id)
                }}
                {...dragProps(task)}
              >
                <path className={styles.arcGlow} d={arc(from, to)} strokeWidth={BAND + 8} />
                <path
                  className={styles.arcPlan}
                  d={arc(from, to)}
                  strokeWidth={BAND - 8}
                  pathLength={1}
                />
                <path
                  className={styles.arcFocus}
                  d={arc(from, to)}
                  strokeWidth={BAND - 8}
                  pathLength={1}
                  style={{ strokeDashoffset: 1 - progress(task) }}
                />
                {selected?.id === task.id ? (
                  <path
                    className={styles.arcFrame}
                    d={sector(from - 0.5, to + 0.5, RADIUS - BAND / 2, RADIUS + BAND / 2)}
                  />
                ) : null}
                <g transform={`translate(${badge.x} ${badge.y})`}>
                  <circle className={styles.arcBadge} r={12} />
                  <text className={styles.arcNumber} style={upright}>
                    {index + 1}
                  </text>
                </g>
              </g>
            )
          })}

          {tide.minute >= DAY_START ? (
            <g style={{ transform: `rotate(${angleOf(tide.minute)}deg)` }} className={styles.spoke}>
              <line
                className={styles.now}
                x1={MIDDLE}
                x2={MIDDLE}
                y1={MIDDLE - RADIUS - BAND / 2 - 8}
                y2={MIDDLE - RADIUS + BAND / 2 + 8}
              />
            </g>
          ) : null}

          {focused === undefined || focused.start === null ? null : (
            <g
              className={styles.hand}
              data-running={focus?.running || undefined}
              style={{
                transform: `rotate(${angleOf(focused.start + focused.focused / 60)}deg)`,
              }}
            >
              <line
                x1={MIDDLE}
                x2={MIDDLE}
                y1={MIDDLE - RADIUS + BAND / 2 + 42}
                y2={MIDDLE - RADIUS - BAND / 2 + 6}
              />
              <circle cx={MIDDLE} cy={MIDDLE - RADIUS + BAND / 2 + 42} r={6} />
            </g>
          )}

          {coming === undefined ? null : (
            <path
              className={styles.coming}
              data-taken={coming.blocker !== undefined || undefined}
              d={sector(
                angleOf(coming.start),
                angleOf(coming.start + coming.task.minutes),
                RADIUS - BAND / 2 - 4,
                RADIUS + BAND / 2 + 4,
              )}
              {...(drag === null ? placing.sliderProps : { "aria-hidden": true })}
            />
          )}
        </g>
      </svg>

      <PlacingSurface
        placing={placing}
        className={styles.surface}
        minuteAt={(event) =>
          snap(minuteAt({ x: event.clientX, y: event.clientY }) - (placing.task?.minutes ?? 0) / 2)
        }
      />

      <div className={styles.readout}>
        {coming !== undefined ? (
          <>
            <p className={styles.readoutLabel}>
              {coming.blocker === undefined ? "Would start at" : "Taken"}
            </p>
            <p className={styles.numeral}>{clock(coming.start)}</p>
            <p
              className={styles.readoutText}
              data-taken={coming.blocker !== undefined || undefined}
              role={drag === null ? undefined : "status"}
            >
              {coming.blocker === undefined
                ? `until ${clock(coming.start + coming.task.minutes)}`
                : `Overlaps ${coming.blocker.title}`}
            </p>
          </>
        ) : drag !== null ? (
          <>
            <p className={styles.readoutLabel}>Moving</p>
            <p className={styles.numeral}>{duration(drag.task.minutes)}</p>
            <p className={styles.readoutText}>Bring it to an hour on the ring</p>
          </>
        ) : timerTask === undefined ? (
          <>
            <p className={styles.readoutLabel}>Now</p>
            <p className={styles.numeral}>{clock(tide.minute)}</p>
            <p className={styles.readoutText}>Add a task to plan the day</p>
          </>
        ) : (
          <>
            <p className={styles.readoutLabel}>{timerStatus(tide, timerTask)}</p>
            <p className={styles.numeral} role="timer" aria-label="Time left">
              {countdown(remaining(timerTask))}
            </p>
            <p className={styles.readoutText}>{timerTask.title}</p>
          </>
        )}
        {placing.task === undefined ? (
          timerTask === undefined || drag !== null ? null : (
            <div className={styles.controls}>
              {timerActions(tide, timerTask).map(({ key, label, Icon, run }) =>
                key === "stop" || key === "five" ? (
                  <button
                    key={key}
                    type="button"
                    data-action={key}
                    className={styles.round}
                    aria-label={label}
                    title={label}
                    onClick={run}
                  >
                    <Icon aria-hidden="true" size={20} stroke={1.75} />
                  </button>
                ) : (
                  <button
                    key={key}
                    type="button"
                    data-action={key}
                    className={key === "run" ? styles.primary : styles.quiet}
                    onClick={run}
                  >
                    <Icon aria-hidden="true" size={18} stroke={1.75} />
                    {label}
                  </button>
                ),
              )}
            </div>
          )
        ) : (
          <div className={styles.controls}>
            <button
              type="button"
              className={styles.round}
              aria-label={`${SLOT} minutes earlier`}
              title="Earlier"
              onClick={() => placing.step(-1)}
            >
              −
            </button>
            <button
              type="button"
              className={styles.primary}
              aria-disabled={placing.blocker !== undefined}
              onClick={placing.place}
            >
              Place here
            </button>
            <button
              type="button"
              className={styles.round}
              aria-label={`${SLOT} minutes later`}
              title="Later"
              onClick={() => placing.step(1)}
            >
              +
            </button>
            <button type="button" className={styles.cancel} onClick={placing.cancel}>
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
