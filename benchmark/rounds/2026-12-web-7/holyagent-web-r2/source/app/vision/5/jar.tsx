"use client"

import { useState } from "react"

import { SLOT, type Task } from "../../tide/data"
import { progress } from "../../tide/time"

import s from "./pebbles.module.css"

/** The inside of the jar in the drawing's units. */
const LEFT = 24
const WIDTH = 172
const FLOOR = 250
const DEPTH = 184

/** Where each quarter hour of a task comes to rest: rows from the floor up, a little uneven. */
const heap = (count: number) => {
  const columns = Math.max(1, Math.round(Math.sqrt((count * WIDTH) / DEPTH)))
  const rows = Math.ceil(count / columns)
  const across = Math.min(82, WIDTH / columns, DEPTH / rows)
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns)
    const inRow = Math.min(columns, count - row * columns)
    const sway = Math.min((WIDTH - columns * across) / 2, across * 0.24) * (row % 2 === 0 ? -1 : 1)
    return {
      x: LEFT + WIDTH / 2 + (index - row * columns - (inRow - 1) / 2) * across + sway,
      y: FLOOR - across * 0.45 - row * across * 0.93,
      width: across * 0.49,
      height: across * 0.44,
      turn: ((index * 37) % 24) - 12,
    }
  })
}

/**
 * The jar that is the focus timer: a pebble for each quarter hour of the task, dropped in as focus
 * reaches it, and water that rises with the share of the plan that is done.
 */
export const Jar = ({
  task,
  running,
}: {
  readonly task: Task | null
  readonly running: boolean
}) => {
  // The first task's pebbles land with the page's opening; those of any later one land on their own.
  const [first] = useState(task?.id)
  const share = task === null ? 0 : progress(task)
  const count = task === null ? 0 : task.minutes / SLOT
  const settled = Math.ceil(share * count - 0.0001)
  return (
    <svg
      className={s.jar}
      viewBox="0 0 220 264"
      aria-hidden="true"
      data-running={running ? "" : undefined}
      data-refilled={task?.id === first ? undefined : ""}
    >
      <defs>
        <clipPath id="inside">
          <path d="M58 40H162C190 46 202 62 202 88V222C202 244 190 254 168 254H52C30 254 18 244 18 222V88C18 62 30 46 58 40Z" />
        </clipPath>
      </defs>
      <path
        className={s.glass}
        d="M58 40H162C190 46 202 62 202 88V222C202 244 190 254 168 254H52C30 254 18 244 18 222V88C18 62 30 46 58 40Z"
      />
      <g clipPath="url(#inside)" data-category={task?.category} key={task?.id}>
        <g className={s.level} style={{ transform: `translateY(${(1 - share) * DEPTH}px)` }}>
          <path
            className={s.waveBehind}
            d="M-220 66Q-192.500 56 -165 66T-110 66T-55 66T0 66T55 66T110 66T165 66T220 66T275 66T330 66T385 66T440 66V470H-220Z"
          />
        </g>
        {heap(count).map((place, index) => (
          <g
            key={`${index}-${index < settled ? "in" : "out"}`}
            transform={`translate(${place.x} ${place.y})`}
          >
            <ellipse
              className={index < settled ? s.sunk : s.waiting}
              data-latest={index === settled - 1 ? "" : undefined}
              style={{ animationDelay: running ? "0ms" : `${index * 70}ms` }}
              rx={place.width}
              ry={place.height}
              transform={`rotate(${place.turn})`}
            />
          </g>
        ))}
        <g className={s.level} style={{ transform: `translateY(${(1 - share) * DEPTH}px)` }}>
          <path
            className={s.waveBefore}
            d="M-220 70Q-192.500 79 -165 70T-110 70T-55 70T0 70T55 70T110 70T165 70T220 70T275 70T330 70T385 70T440 70V470H-220Z"
          />
        </g>
      </g>
      <path className={s.shine} d="M36 92C36 78 42 68 52 62M36 108V128" />
      <path
        className={s.glassLine}
        d="M58 40H162C190 46 202 62 202 88V222C202 244 190 254 168 254H52C30 254 18 244 18 222V88C18 62 30 46 58 40Z"
      />
      <rect className={s.rim} x="46" y="16" width="128" height="25" rx="12.500" />
    </svg>
  )
}
