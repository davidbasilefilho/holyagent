"use client"

import { categoryName, DAY_END, DAY_START, HOURS } from "../../tide/data"
import { clock, progress, type Scheduled, span } from "../../tide/plan"
import type { Planner } from "../../tide/use-planner"
import type { Tide } from "../../tide/use-tide"
import { Pebble, sizeOf, vars } from "./pebble"

import s from "./vision.module.css"

const DAY = DAY_END - DAY_START
/** The stream's course, in percent of the lane: where its middle runs, how far it swings, and half its width. */
const COURSE = 32
const SWING = 7
const BANK = 14

/** Where the middle of the stream is at a time, in percent of the lane's width. */
const bend = (minutes: number) =>
  COURSE + Math.sin(((minutes - DAY_START) / 60) * 0.95 - 0.6) * SWING

const down = (minutes: number) => (minutes - DAY_START) / 60

/** The water between its two banks, drawn once in steps fine enough to look like a curve. */
const WATER = (() => {
  const steps = Array.from({ length: 73 }, (_, index) => DAY_START + (index * DAY) / 72)
  const left = steps.map((time) => `${(bend(time) - BANK).toFixed(2)} ${down(time)}`)
  const right = steps.map((time) => `${(bend(time) + BANK).toFixed(2)} ${down(time)}`)
  return {
    body: `M${left.join("L")}L${right.toReversed().join("L")}Z`,
    left: `M${left.join("L")}`,
    right: `M${right.join("L")}`,
  }
})()

/** Pixels in an hour, which the stylesheet uses too. */
export const HOUR = 84
const LABEL = 46

/** How far each label moves down so that the labels of short neighbours do not cover each other. */
const shiftsOf = (tasks: ReadonlyArray<Scheduled>) => {
  let floor = 0
  return tasks.map((task) => {
    const height = task.minutes < 45 ? 30 : LABEL
    const top = down(task.start + task.minutes / 2) * HOUR - height / 2
    const shift = Math.max(0, floor - top)
    floor = top + shift + height + 3
    return shift
  })
}

export const timeAt = (x: number, y: number) => {
  const frame = document.querySelector("[data-scroller]")?.getBoundingClientRect()
  const lane = document.querySelector("[data-timeline]")?.getBoundingClientRect()
  if (frame === undefined || lane === undefined) return null
  if (x < frame.left || x > frame.right || y < frame.top || y > frame.bottom) return null
  return DAY_START + ((y - lane.top) / lane.height) * DAY
}

/** The day as a stream that winds down, with each task's pebble resting in it at its hour. */
export const Stream = ({ tide, planner }: { readonly tide: Tide; readonly planner: Planner }) => {
  const { preview } = planner
  const shifts = shiftsOf(tide.scheduled)
  return (
    <div className={s.lane} data-timeline style={vars({ "--hour": `${HOUR}px` })}>
      <svg viewBox={`0 0 100 ${DAY / 60}`} preserveAspectRatio="none" aria-hidden="true">
        <path className={s.body} d={WATER.body} />
        <path className={s.edge} d={WATER.left} />
        <path className={s.edge} d={WATER.right} />
      </svg>
      {HOURS.map((hour) => (
        <span
          key={hour}
          className={s.hour}
          aria-hidden="true"
          style={vars({ "--down": down(hour * 60), "--bank": bend(hour * 60) - BANK })}
        >
          {clock(hour * 60)}
        </span>
      ))}
      <div
        className={s.now}
        aria-hidden="true"
        style={vars({ "--down": down(tide.now), "--bank": bend(tide.now) - BANK })}
      >
        <span>{clock(tide.now)}</span>
      </div>
      <ol className={s.resting}>
        {tide.scheduled.map((task, index) => {
          const middle = task.start + task.minutes / 2
          return (
            <li
              key={task.id}
              data-flip={task.id}
              data-done={task.done || undefined}
              data-lifted={preview?.task.id === task.id || undefined}
              style={vars({
                "--down": down(middle),
                "--middle": bend(middle),
                "--wide": `${sizeOf(task.minutes) * 1.22}px`,
                "--shift": `${shifts[index] ?? 0}px`,
              })}
            >
              <button
                type="button"
                data-focus={task.id}
                aria-pressed={tide.selected?.id === task.id}
                onClick={() => tide.select(task.id)}
                {...planner.grip(task)}
              >
                <Pebble
                  id={task.id}
                  category={task.category}
                  minutes={task.minutes}
                  share={progress(task)}
                  done={task.done}
                />
                <span className={s.label} data-short={task.minutes < 45 || undefined}>
                  <b>{task.title}</b>
                  <span>
                    {task.minutes < 45 ? clock(task.start) : span(task.start, task.minutes)}
                  </span>
                  <span className="sr-only">
                    {categoryName(task.category)}
                    {task.done && ", done"}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {preview !== null && (
        <div
          className={s.preview}
          data-preview
          data-taken={preview.blocker !== undefined || undefined}
          style={vars({
            "--down": down(preview.start + preview.task.minutes / 2),
            "--middle": bend(preview.start + preview.task.minutes / 2),
            "--wide": `${sizeOf(preview.task.minutes) * 1.22}px`,
            "--size": `${sizeOf(preview.task.minutes)}px`,
          })}
        >
          <i />
          <span>
            {preview.blocker === undefined
              ? span(preview.start, preview.task.minutes)
              : `Taken by ${preview.blocker.title}`}
          </span>
        </div>
      )}
    </div>
  )
}
