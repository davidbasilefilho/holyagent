"use client"

import { type KeyboardEvent, type PointerEvent, type Ref, useState } from "react"

import { type CategoryId, categoryName, DAY_END, DAY_START, STEP, type Task } from "../../tide/data"
import { clock } from "../../tide/time"

import css from "./punch.module.css"

const SHAPES: Readonly<Record<CategoryId, string>> = {
  deep: "M1 1H11V11H1Z",
  admin: "M6 0.5L11.8 11H0.2Z",
  people: "M6 0.5A5.5 5.5 0 1 1 5.99 0.5Z",
  health: "M4 0.5H8V4H11.5V8H8V11.5H4V8H0.5V4H4Z",
  home: "M6 0L12 6L6 12L0 6Z",
}

/** The shape of a category: a square, a triangle, a circle, a cross or a diamond. */
export function Shape({ category }: { readonly category: CategoryId }) {
  return (
    <svg className={css["shape"]} viewBox="0 0 12 12" width={12} height={12} aria-hidden="true">
      <path d={SHAPES[category]} />
    </svg>
  )
}

const ROWS = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, index) => DAY_START + index * 60,
)
const COLUMNS = [0, 1, 2, 3]

type Scheduled = Task & { readonly start: number }

export interface Ghost {
  readonly start: number
  readonly minutes: number
}

/** Of the rows a task runs over, the one with the most slots carries its name. */
const nameSlot = (task: Scheduled) => {
  const end = task.start + task.minutes
  let best = { start: task.start, slots: 0 }
  for (let from = task.start; from < end; from = (Math.floor(from / 60) + 1) * 60) {
    const slots = (Math.min(end, (Math.floor(from / 60) + 1) * 60) - from) / STEP
    if (slots > best.slots) best = { start: from, slots }
  }
  return best
}

/** The day as a matrix: an hour in each row, its four quarters in the columns. */
export function Card({
  tasks,
  numberOf,
  now,
  selectedId,
  timerId,
  liftedId,
  ghost,
  bodyRef,
  grip,
  onPick,
  onFree,
}: {
  readonly tasks: ReadonlyArray<Scheduled>
  readonly numberOf: (task: Task) => string
  readonly now: number
  readonly selectedId: string | null
  readonly timerId: string | null
  readonly liftedId: string | undefined
  readonly ghost: Ghost | null
  readonly bodyRef: Ref<HTMLTableSectionElement>
  readonly grip: (task: Task) => {
    readonly onPointerDown: (event: PointerEvent<HTMLElement | SVGElement>) => void
  }
  readonly onPick: (task: Task) => void
  readonly onFree: (start: number) => void
}) {
  // One cell is in the tab order; the arrow keys move it over the matrix.
  const [cursor, setCursor] = useState(Math.floor(now / STEP) * STEP)

  const onKeyDown = (event: KeyboardEvent<HTMLTableElement>) => {
    const step = { ArrowLeft: -STEP, ArrowRight: STEP, ArrowUp: -60, ArrowDown: 60 }[event.key]
    if (step === undefined) return
    event.preventDefault()
    const next = cursor + step
    if (next < DAY_START || next >= DAY_END) return
    setCursor(next)
    event.currentTarget.querySelector<HTMLElement>(`[data-slot="${next}"]`)?.focus()
  }

  return (
    // A table that is moved through with the arrow keys is the ARIA grid pattern.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
    <table className={css["card"]} role="grid" aria-label="Today’s card" onKeyDown={onKeyDown}>
      <thead>
        <tr>
          <th scope="col">Hour</th>
          {COLUMNS.map((column) => (
            <th key={column} scope="col">
              :{String(column * STEP).padStart(2, "0")}
            </th>
          ))}
        </tr>
      </thead>
      <tbody ref={bodyRef}>
        {ROWS.map((hour) => (
          <tr key={hour} data-now={(hour <= now && now < hour + 60) || undefined}>
            <th scope="row">{String(hour / 60).padStart(2, "0")}</th>
            {COLUMNS.map((column) => {
              const slot = hour + column * STEP
              const task = tasks.find(
                (item) => item.start <= slot && slot < item.start + item.minutes,
              )
              const isNow = slot <= now && now < slot + STEP
              const inGhost =
                ghost !== null && ghost.start <= slot && slot < ghost.start + ghost.minutes
              const place = task === undefined ? 0 : (slot - task.start) / STEP
              const name = task === undefined ? undefined : nameSlot(task)
              const punched =
                task === undefined
                  ? 0
                  : Math.min(STEP, Math.max(0, Math.floor(task.focused / 60) - place * STEP))
              return (
                <td
                  key={column}
                  data-slot={slot}
                  tabIndex={slot === cursor ? 0 : -1}
                  onFocus={() => setCursor(slot)}
                  onClick={() => (task === undefined ? onFree(slot) : onPick(task))}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return
                    event.preventDefault()
                    if (task === undefined) onFree(slot)
                    else onPick(task)
                  }}
                  aria-label={
                    task === undefined
                      ? `${clock(slot)}, free`
                      : `${clock(slot)}, ${numberOf(task)} ${task.title}, ${categoryName(task.category)}, slot ${place + 1} of ${task.minutes / STEP}${punched === STEP ? ", punched" : ""}${task.done ? ", done" : ""}`
                  }
                  aria-selected={task !== undefined && selectedId === task.id}
                  data-task={task !== undefined && place === 0 ? task.id : undefined}
                  data-on={task !== undefined || undefined}
                  data-head={(task !== undefined && (place === 0 || column === 0)) || undefined}
                  data-tail={
                    (task !== undefined &&
                      (slot + STEP === task.start + task.minutes || column === 3)) ||
                    undefined
                  }
                  data-timer={(task !== undefined && timerId === task.id) || undefined}
                  data-done={task?.done || undefined}
                  data-lifted={(task !== undefined && liftedId === task.id) || undefined}
                  data-ghost={inGhost || undefined}
                  style={task === undefined ? undefined : { animationDelay: `${place * 45}ms` }}
                  {...(task === undefined ? {} : grip(task))}
                >
                  {task !== undefined && name?.start === slot ? (
                    <span
                      className={css["name"]}
                      style={{ width: `calc(${name.slots * 100}% - 12px)` }}
                    >
                      <Shape category={task.category} />
                      <span className={css["number"]} data-number={numberOf(task)} />
                      <span className={css["nameText"]}>{task.title}</span>
                    </span>
                  ) : null}
                  <span className={css["slot"]}>
                    <span style={{ width: `${(punched / STEP) * 100}%` }} />
                  </span>
                  {isNow ? (
                    <span
                      className={css["needle"]}
                      style={{ left: `${(Math.floor(now - slot) / STEP) * 100}%` }}
                    />
                  ) : null}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
