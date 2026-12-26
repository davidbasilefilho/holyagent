"use client"

import type { ReactNode, Ref } from "react"

import { TaskFacts } from "../../../components/parts"
import type { Lift, useDrag } from "../../../lib/drag"
import type { Task } from "../../../lib/example-data"
import { agendaOf, focusedSeconds, type PlannerState, useNow } from "../../../lib/planner"
import { clock, DAY_LENGTH, DAY_START, duration, minuteOf, span } from "../../../lib/time"
import { Pebble, widthOf } from "./pebble"

import styles from "./pebbles.module.css"

const HOURS = Array.from({ length: DAY_LENGTH / 60 + 1 }, (_, index) => DAY_START + index * 60)

/** How far the stream swings, as a share of its panel, and how long one bend takes. */
const SWING = 11
const BEND = 400

/** The middle of the stream at a minute of the day, in percent of the panel's width. */
const middleAt = (minute: number) =>
  50 + SWING * Math.sin(((minute - DAY_START) / BEND) * 2 * Math.PI)
const downAt = (minute: number) => ((minute - DAY_START) / DAY_LENGTH) * 100

/** The line the stream follows, from an hour before the day to an hour after it. */
const COURSE = Array.from({ length: DAY_LENGTH / 10 + 13 }, (_, index) => {
  const minute = DAY_START + (index - 6) * 10
  return `${index === 0 ? "M" : "L"}${middleAt(minute).toFixed(2)} ${(minute - DAY_START).toFixed(0)}`
}).join(" ")

/** The water that has soaked a pebble so far: the share of its plan that has been focused. */
function Soak({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  const running = state.timer.id === task.id && state.timer.since !== null
  const now = useNow(running ? 250 : 60_000)
  const part = Math.min(1, focusedSeconds(task, state.timer, now) / (task.minutes * 60))
  return <span className={styles.soak} style={{ translate: `0 ${(1 - part) * 100}%` }} />
}

function NowRope() {
  const now = minuteOf(useNow(1000))
  if (now < DAY_START) return null
  return (
    <div className={styles.now} style={{ top: `${downAt(now)}%` }} aria-hidden="true">
      <span>{clock(Math.floor(now))}</span>
    </div>
  )
}

/** Which bank each label lies on: the roomier one, unless the label above it is too close. */
const banksOf = (tasks: ReadonlyArray<Task & { readonly start: number }>) => {
  const last = { left: -Infinity, right: -Infinity }
  return tasks.map((task) => {
    const middle = task.start + task.minutes / 2
    const roomy = middleAt(middle) > 50 ? "left" : "right"
    const other = roomy === "left" ? "right" : "left"
    const bank = middle - last[roomy] < 44 && last[other] < last[roomy] ? other : roomy
    last[bank] = middle
    return bank
  })
}

/** The bank an hour is written on: the one whose nearest label is further away. */
const hourBank = (
  hour: number,
  tasks: ReadonlyArray<Task & { readonly start: number }>,
  banks: ReadonlyArray<string>,
) => {
  const nearest = (bank: string) =>
    Math.min(
      ...tasks.map((task, index) =>
        banks[index] === bank ? Math.abs(task.start + task.minutes / 2 - hour) : Infinity,
      ),
      240,
    )
  const [left, right] = [nearest("left"), nearest("right")]
  if (Math.max(left, right) < 24) return "edge"
  return right > left && left < 60 ? "right" : "left"
}

export function Stream({
  state,
  lift,
  grab,
  bedRef,
  onPick,
  onPlace,
  children,
}: {
  readonly state: PlannerState
  readonly lift: Lift | null
  readonly grab: ReturnType<typeof useDrag>["grab"]
  readonly bedRef: Ref<HTMLDivElement>
  readonly onPick: (id: string) => void
  /** Sets the task being placed down at a height of the page. */
  readonly onPlace: (y: number) => void
  readonly children?: ReactNode
}) {
  const agenda = agendaOf(state.tasks)
  const banks = banksOf(agenda)
  const placing = state.tasks.find(({ id }) => id === state.placing?.id)
  const landing =
    lift?.start != null
      ? { start: lift.start, minutes: lift.task.minutes, blocked: lift.blocked }
      : state.placing !== null && placing !== undefined
        ? { start: state.placing.start, minutes: placing.minutes, blocked: null }
        : null
  return (
    <div
      ref={bedRef}
      className={styles.bed}
      data-placing={state.placing !== null || undefined}
      onPointerUp={(event) => {
        if (state.placing !== null) onPlace(event.clientY)
      }}
    >
      <svg
        className={styles.course}
        viewBox={`0 0 100 ${DAY_LENGTH}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path className={styles.bank} d={COURSE} />
        <path className={styles.current} d={COURSE} />
        <path className={styles.ripple} d={COURSE} />
      </svg>
      <div aria-hidden="true">
        {HOURS.map((minute) => {
          const side = hourBank(minute, agenda, banks)
          return (
            <span
              key={minute}
              className={styles.hour}
              data-side={side}
              style={{
                top: `${downAt(minute)}%`,
                left: side === "edge" ? undefined : `${middleAt(minute)}%`,
              }}
            >
              {clock(minute)}
            </span>
          )
        })}
      </div>
      <NowRope />
      <ol aria-label="Pebbles in the stream">
        {agenda.map((task, index) => {
          const middle = task.start + task.minutes / 2
          return (
            <li
              key={task.id}
              data-flip={task.id}
              data-scope="stream"
              data-bank={banks[index]}
              data-selected={task.id === state.selected || undefined}
              data-lifted={task.id === lift?.task.id || undefined}
              data-pebble={task.id}
              style={{ top: `${downAt(middle)}%`, left: `${middleAt(middle)}%` }}
              onPointerDown={grab(task)}
            >
              <button
                type="button"
                data-task={task.id}
                aria-pressed={task.id === state.selected}
                onClick={() => {
                  if (state.placing === null) onPick(task.id)
                }}
              >
                <span data-grip="" className={styles.hold}>
                  <Pebble
                    name={task.id}
                    category={task.category}
                    minutes={task.minutes}
                    done={task.done}
                  >
                    <Soak state={state} task={task} />
                  </Pebble>
                </span>
                <span
                  className={styles.tag}
                  style={{ "--half": `${widthOf(task.minutes) / 2}px` } as React.CSSProperties}
                >
                  <span className={styles.title} data-done={task.done || undefined}>
                    {task.title}
                  </span>
                  <span aria-hidden="true" className={styles.small}>
                    {clock(task.start)}, {duration(task.minutes)}
                  </span>
                  <TaskFacts task={task} />
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {landing !== null && (
        <div
          className={styles.landing}
          data-blocked={landing.blocked !== null || undefined}
          aria-hidden="true"
          style={{
            top: `${downAt(landing.start + landing.minutes / 2)}%`,
            left: `${middleAt(landing.start + landing.minutes / 2)}%`,
            width: widthOf(landing.minutes) + 8,
            height: widthOf(landing.minutes) * 0.8 + 8,
          }}
        >
          <span>
            {landing.blocked === null
              ? span(landing.start, landing.minutes)
              : `${landing.blocked.title} lies there`}
          </span>
        </div>
      )}
      {children}
    </div>
  )
}
