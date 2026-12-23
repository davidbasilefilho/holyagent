"use client"

import { Button } from "@base-ui/react/button"
import { Input } from "@base-ui/react/input"
import {
  IconCheck,
  IconGripVertical,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"
import { type SubmitEvent, useRef, useState } from "react"

import { vars } from "../../tide/css"
import { TODAY } from "../../tide/data"
import {
  type Category,
  CATEGORY_NAMES,
  clock,
  countdown,
  DAY_MINUTES,
  DAY_START,
  length,
  type ScheduledTask,
  span,
  STEP,
  type Task,
} from "../../tide/model"
import { FastClock, NoticeLine, PlacingBar } from "../../tide/parts"
import { CLOSED, type Editor, TaskDialog } from "../../tide/task-dialog"
import { type Day, useDay } from "../../tide/use-day"
import { type Planner, slideFrom, usePlanner } from "../../tide/use-planner"
import { reviewWeek, type WeekDay } from "../../tide/week"
import { EXAMPLES, runCommand } from "./command"
import { archivo, courier } from "./fonts"

import styles from "./punch.module.css"

const THEME = `${archivo.variable} ${courier.variable} ${styles.theme}`

const ROWS = DAY_MINUTES / 60
const QUARTERS = [0, 15, 30, 45] as const

/** A shape for each category: black, so the yellow stays free for what is planned. */
function Shape({ category }: { readonly category: Category }) {
  return (
    <svg className={styles.shape} viewBox="0 0 16 16" aria-hidden="true">
      {
        {
          studio: <rect x="2" y="2" width="12" height="12" />,
          admin: <path d="M1 3.5h14v3H1zM1 9.5h14v3H1z" />,
          people: <circle cx="8" cy="8" r="6.5" />,
          body: <path d="M8 1l7 13.5H1z" />,
          home: <path d="M5.5 1h5v4.500h4.500v5h-4.500v4.500h-5v-4.500h-4.500v-5h4.500z" />,
        }[category]
      }
    </svg>
  )
}

/** The part of a run of slots that lies in one row of the card. */
interface Segment {
  readonly row: number
  readonly column: number
  readonly cells: number
  /** How many slots of the run come before this part. */
  readonly before: number
}

const segmentsOf = (start: number, minutes: number) => {
  const segments: Array<Segment> = []
  const total = minutes / STEP
  for (let before = 0; before < total;) {
    const slot = (start - DAY_START) / STEP + before
    const column = slot % 4
    const cells = Math.min(4 - column, total - before)
    segments.push({ row: Math.floor(slot / 4), column, cells, before })
    before += cells
  }
  return segments
}

const slotsOf = (task: Task) => ({
  total: task.minutes / STEP,
  punched: Math.min(task.minutes / STEP, Math.floor(task.focused / (STEP * 60) + 0.001)),
})

const place = ({ row, column, cells }: Segment) => ({
  gridRow: row + 1,
  gridColumn: `${column + 2} / span ${cells}`,
})

function Holes({
  segment,
  punched,
  running,
}: {
  readonly segment: Segment
  readonly punched: number
  readonly running: boolean
}) {
  return Array.from({ length: segment.cells }, (_, index) => {
    const slot = segment.before + index
    return (
      <i
        key={slot}
        className={styles.hole}
        data-punched={slot < punched || undefined}
        data-next={(running && slot === punched) || undefined}
        style={vars({ "--cell": index, "--cells": segment.cells })}
      />
    )
  })
}

interface PartProps {
  readonly day: Day
  readonly planner: Planner
}

function Run({ day, planner, task }: PartProps & { readonly task: ScheduledTask }) {
  const segments = segmentsOf(task.start, task.minutes)
  const longest = Math.max(...segments.map(({ cells }) => cells))
  const titled = segments.findIndex(({ cells }) => cells === longest)
  const { punched } = slotsOf(task)
  const chosen = day.selectedId === task.id
  const running = day.focus.status === "running" && day.focus.task?.id === task.id
  return (
    <li>
      {segments.map((segment, index) => (
        <div
          key={segment.row}
          {...planner.draggable(task)}
          // A finger scrolls the card until a task is chosen; then it drags that task.
          data-grip={chosen ? "" : undefined}
          className={styles.run}
          data-done={task.done || undefined}
          data-selected={chosen || undefined}
          data-first={index === 0 || undefined}
          data-last={index === segments.length - 1 || undefined}
          style={place(segment)}
        >
          <span aria-hidden="true">
            <Holes segment={segment} punched={punched} running={running} />
          </span>
          {index === titled ? (
            <Button
              data-focus={task.id}
              aria-pressed={chosen}
              onClick={() => day.select(task.id)}
              style={vars({ "--cells": segment.cells })}
            >
              <Shape category={task.category} />
              <span>
                {task.title}
                <span className={styles.hidden}>
                  , {span(task.start, task.minutes)}
                  {task.done && ", done"}
                </span>
              </span>
            </Button>
          ) : (
            // The rest of the run is the same task for a pointer; the keyboard has the title.
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
            <div className={styles.rest} onClick={() => day.select(task.id)} />
          )}
        </div>
      ))}
    </li>
  )
}

function Card({
  day,
  planner,
  matrix,
}: PartProps & { readonly matrix: React.RefObject<HTMLUListElement | null> }) {
  const { preview } = planner
  const hour = Math.floor((day.minute - DAY_START) / 60)
  return (
    <section className={styles.card} aria-labelledby="card-title">
      <div className={styles.cardHead}>
        <h2 id="card-title">Today</h2>
        {QUARTERS.map((quarter) => (
          <span key={quarter} aria-hidden="true">
            :{String(quarter).padStart(2, "0")}
          </span>
        ))}
      </div>
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the preview takes the keys */}
      <ul
        className={styles.matrix}
        ref={matrix}
        onClick={(event) => planner.placeAt(event.clientX, event.clientY)}
      >
        <li aria-hidden="true">
          {Array.from({ length: ROWS }, (_, row) => (
            <span
              key={`hour-${row}`}
              className={styles.hour}
              data-now={row === hour || undefined}
              style={{ gridRow: row + 1 }}
            >
              {row === hour ? clock(day.minute) : clock(DAY_START + row * 60)}
            </span>
          ))}
          {Array.from({ length: ROWS * 4 }, (_, slot) => (
            <span
              key={slot}
              className={styles.cell}
              data-minute={DAY_START + slot * STEP}
              style={{ gridRow: Math.floor(slot / 4) + 1, gridColumn: (slot % 4) + 2 }}
            >
              <i className={styles.hole} style={vars({ "--cell": 0, "--cells": 1 })} />
            </span>
          ))}
        </li>
        {day.scheduled.map((task) => (
          <Run key={task.id} day={day} planner={planner} task={task} />
        ))}
        {preview !== null && (
          <li>
            {segmentsOf(preview.start, preview.task.minutes).map((segment, index) => (
              <div
                // The first part holds the focus while it moves from row to row.
                key={segment.before}
                {...(index === 0 ? planner.placingProps : {})}
                className={styles.preview}
                data-blocked={preview.blocker !== null || undefined}
                style={place(segment)}
              >
                {index === 0 && (
                  <span>{preview.blocker === null ? clock(preview.start) : "Taken"}</span>
                )}
              </div>
            ))}
          </li>
        )}
        <li aria-hidden="true" className={styles.nowRow} style={{ gridRow: hour + 1 }}>
          <i style={vars({ "--at": (day.minute % 60) / 60 })} />
        </li>
      </ul>
      <PlacingBar planner={planner} className={styles.placing} />
    </section>
  )
}

function Queue({ day, planner, add }: PartProps & { readonly add: () => void }) {
  return (
    <section className={styles.queue} data-drop="waiting" aria-labelledby="queue-title">
      <div className={styles.head}>
        <h2 id="queue-title">Queue</h2>
        <b>{day.open}</b>
        <Button onClick={add}>
          <IconPlus aria-hidden="true" />
          Add task
        </Button>
      </div>
      {day.waiting.length === 0 && <p>The queue is empty.</p>}
      <ul>
        {day.waiting.map((task) => (
          <li
            key={task.id}
            {...planner.draggable(task)}
            data-done={task.done || undefined}
            data-selected={day.selectedId === task.id || undefined}
          >
            <Button
              data-focus={task.id}
              aria-pressed={day.selectedId === task.id}
              onClick={() => day.select(task.id)}
            >
              <Shape category={task.category} />
              <span>{task.title}</span>
              <small>{length(task.minutes)}</small>
            </Button>
            {!task.done && (
              <Button
                className={styles.grip}
                data-grip=""
                aria-label={`Place ${task.title} on the card`}
                onClick={() => planner.place(task)}
              >
                <IconGripVertical aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Timer({ day }: { readonly day: Day }) {
  const { focus } = day
  const { task } = focus
  if (task === null)
    return (
      <section className={styles.timer} aria-label="Timer">
        <p>Pick a task to punch in.</p>
      </section>
    )
  const { total, punched } = slotsOf(task)
  const running = focus.status === "running"
  return (
    <section className={styles.timer} data-running={running || undefined} aria-label="Timer">
      <h2>{task.title}</h2>
      <div className={styles.numerals} role="timer" aria-label="Time left">
        {countdown(focus.left)}
      </div>
      <p>
        <span>
          {punched} of {total} slots punched
        </span>
        <span>
          {
            { idle: "Not running", running: "Running", paused: "Paused", up: "Time is up" }[
              focus.status
            ]
          }
        </span>
      </p>
      <div className={styles.strip} aria-hidden="true">
        {Array.from({ length: total }, (_, slot) => (
          // oxlint-disable-next-line react/no-array-index-key -- a slot is its place in the run
          <span key={slot}>
            <i
              className={styles.hole}
              data-punched={slot < punched || undefined}
              data-next={(running && slot === punched) || undefined}
            />
          </span>
        ))}
      </div>
      <div className={styles.controls}>
        <Button className={styles.primary} data-focus="primary" onClick={focus.primary?.run}>
          {running ? (
            <IconPlayerPauseFilled aria-hidden="true" />
          ) : focus.status === "up" || task.done ? (
            <IconCheck aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled aria-hidden="true" />
          )}
          {focus.primary?.label}
        </Button>
        {focus.status === "up" ? (
          <Button onClick={focus.extend}>
            <IconPlus aria-hidden="true" />
            15 min
          </Button>
        ) : (
          <Button disabled={!focus.active} focusableWhenDisabled onClick={focus.stop}>
            <IconPlayerStopFilled aria-hidden="true" />
            Stop
          </Button>
        )}
      </div>
      <FastClock day={day} className={styles.fast} />
    </section>
  )
}

function Selected({
  day,
  planner,
  edit,
}: PartProps & { readonly edit: (task: Task | null) => void }) {
  const { selected: task, focus } = day
  if (task === null)
    return (
      <section className={styles.selected} aria-label="Selected task">
        <p>Select a task to work on it.</p>
      </section>
    )
  const timed = focus.active && focus.task?.id === task.id
  return (
    <section className={styles.selected} aria-label="Selected task">
      <h2>{task.title}</h2>
      <p>
        <Shape category={task.category} />
        {CATEGORY_NAMES[task.category]},{" "}
        {task.start === null
          ? `${length(task.minutes)}, in the queue`
          : span(task.start, task.minutes)}
      </p>
      <div>
        <Button onClick={() => day.toggle(task.id)}>{task.done ? "Not done" : "Done"}</Button>
        {!task.done && !timed && focus.active && (
          <Button onClick={() => day.start(task.id)}>Start this</Button>
        )}
        <Button onClick={() => edit(task)}>Edit</Button>
        {!task.done && (
          <Button onClick={() => planner.place(task)}>
            {task.start === null ? "Punch in" : "Move"}
          </Button>
        )}
        {!task.done && task.start !== null && (
          <Button onClick={() => day.unschedule(task.id)}>To queue</Button>
        )}
        <Button onClick={() => planner.remove(task)}>Remove</Button>
      </div>
    </section>
  )
}

function MiniCard({ entry }: { readonly entry: WeekDay }) {
  const cells = new Map<number, boolean>()
  for (const task of entry.tasks)
    for (let slot = 0; slot < task.minutes / STEP; slot += 1)
      cells.set(
        (task.start - DAY_START) / STEP + slot,
        slot < Math.floor(task.focused / STEP + 0.001),
      )
  const punched = [...cells.values()].filter(Boolean).length
  return (
    <li>
      <h3>
        {entry.today ? "Today" : entry.short} {entry.day}
      </h3>
      <svg viewBox={`0 0 40 ${ROWS * 5}`} preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: ROWS * 4 }, (_, slot) => {
          const x = (slot % 4) * 10
          const y = Math.floor(slot / 4) * 5
          return (
            <g key={slot}>
              {cells.has(slot) && (
                <rect className={styles.planned} x={x} y={y} width="10" height="5" />
              )}
              <rect
                className={cells.get(slot) === true ? styles.punched : styles.blank}
                x={x + 2}
                y={y + 1.25}
                width="6"
                height="2.5"
                style={vars({ "--index": slot })}
              />
            </g>
          )
        })}
      </svg>
      <p>
        <b>{punched}</b> of {cells.size} slots
      </p>
    </li>
  )
}

function Week({ day }: { readonly day: Day }) {
  const week = reviewWeek(day.tasks)
  return (
    <section className={styles.week} aria-labelledby="week-title">
      <h2 id="week-title" className={styles.hidden}>
        The week
      </h2>
      <ul className={styles.pile}>
        {week.days.map((entry) => (
          <MiniCard key={entry.day} entry={entry} />
        ))}
        <li className={styles.best}>
          <span>Most focus</span>
          <b>{week.best.name}</b>
          <span>{length(week.best.focused)}</span>
        </li>
      </ul>
      <div className={styles.figures}>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.days.map((entry) => (
              <tr key={entry.day} data-best={entry === week.best || undefined}>
                <th scope="row">
                  {entry.name} {entry.day}
                </th>
                <td>{length(entry.planned)}</td>
                <td>{length(entry.focused)}</td>
                <td>
                  {entry.done}/{entry.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              <td>{length(week.planned)}</td>
              <td>{length(week.focused)}</td>
              <td>
                {week.done}/{week.count}
              </td>
            </tr>
          </tfoot>
        </table>
        <h3>Where the focus went</h3>
        <ul>
          {week.categories.map(({ category, focused }) => (
            <li key={category}>
              <Shape category={category} />
              <span>{CATEGORY_NAMES[category]}</span>
              <span>{length(focused)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** The punch card: a matrix of quarter hours, a queue, a timer that punches, and a command line. */
export function Punch() {
  const day = useDay()
  const [view, setView] = useState<"day" | "week">("day")
  const [editor, setEditor] = useState<Editor>(CLOSED)
  const [phrase, setPhrase] = useState("")
  const matrix = useRef<HTMLUListElement>(null)
  const prompt = useRef<HTMLInputElement>(null)

  const planner = usePlanner(day, {
    locate: (x, y) => {
      const box = matrix.current?.getBoundingClientRect()
      const first = matrix.current?.querySelector("[data-minute]")?.getBoundingClientRect()
      if (!box || !first || box.height === 0) return null
      if (x < box.left || x > box.right || y < box.top || y >= box.bottom) return null
      const row = Math.min(ROWS - 1, Math.floor(((y - box.top) / box.height) * ROWS))
      const column = Math.floor(((x - first.left) / (box.right - first.left)) * 4)
      return DAY_START + row * 60 + Math.min(3, Math.max(0, column)) * STEP
    },
    hold: () => 0,
    reach: 0,
    rowStep: 60,
    land: (element, from) => slideFrom(element, from, { duration: 130, easing: "steps(3, end)" }),
    onDragStart: () => setView("day"),
  })

  const edit = (task: Task | null) => setEditor({ open: true, task })
  const { drag } = planner
  const { totals, focus } = day

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (phrase.trim() === "") return
    const problem = runCommand(phrase, day, setView)
    if (problem === null) setPhrase("")
    else day.say(problem)
  }

  return (
    <main className={`${THEME} ${styles.page}`} data-view={view}>
      <form className={styles.command} onSubmit={submit}>
        <label htmlFor="command">Command</label>
        <Input
          id="command"
          ref={prompt}
          value={phrase}
          onValueChange={setPhrase}
          placeholder="add water the plants 30 at 15:00"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <Button type="submit">Run</Button>
        {focus.active && <span className={styles.left}>{countdown(focus.left)}</span>}
      </form>
      <NoticeLine
        day={day}
        planner={planner}
        className={styles.notice}
        idle={<p>Ready. Type a phrase above, or drag a task onto the card.</p>}
      />

      <header className={styles.header}>
        <h1>
          {TODAY.weekday.slice(0, 3)} {TODAY.day} {TODAY.month.slice(0, 3)}
        </h1>
        <dl>
          <div>
            <dt>Planned</dt>
            <dd>{length(totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{length(Math.floor(totals.focused))}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done} of {totals.count}
            </dd>
          </div>
        </dl>
        <div className={styles.views}>
          <Button aria-pressed={view === "day"} onClick={() => setView("day")}>
            Day
          </Button>
          <Button aria-pressed={view === "week"} onClick={() => setView("week")}>
            Week
          </Button>
        </div>
      </header>

      {view === "week" ? (
        <Week day={day} />
      ) : (
        <div className={styles.desk}>
          <div className={styles.side}>
            <Queue day={day} planner={planner} add={() => edit(null)} />
            <section className={styles.commands} aria-labelledby="commands-title">
              <h2 id="commands-title">Commands</h2>
              <ul>
                {EXAMPLES.map((example) => (
                  <li key={example}>
                    <Button
                      onClick={() => {
                        setPhrase(example)
                        prompt.current?.focus()
                      }}
                    >
                      {example}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
          <Card day={day} planner={planner} matrix={matrix} />
          <div className={styles.side}>
            <Timer day={day} />
            <Selected day={day} planner={planner} edit={edit} />
          </div>
        </div>
      )}

      {drag !== null && (
        <div ref={planner.ghostRef} className={styles.ghost} aria-hidden="true">
          <Shape category={drag.task.category} />
          {drag.task.title}
        </div>
      )}
      <TaskDialog
        day={day}
        editor={editor}
        onClose={() => setEditor((was) => ({ ...was, open: false }))}
        theme={THEME}
        popup={styles.dialog}
        mark={(category) => <Shape category={category} />}
      />
    </main>
  )
}
