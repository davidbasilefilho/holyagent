"use client"

import "@fontsource-variable/archivo/wdth.css"
import "@fontsource/courier-prime/latin-400.css"
import "@fontsource/courier-prime/latin-700.css"
import { Button } from "@base-ui/react/button"
import { Field } from "@base-ui/react/field"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import {
  CATEGORIES,
  type CategoryId,
  DAY_END,
  DAY_START,
  DAYS,
  HOURS,
  type ReviewedDay,
  SLOT,
  type Task,
  TODAY,
  WEEK_LABEL,
  WEEK_TOTALS,
} from "../../tide/data"
import { Announcer, FastSwitch, Hidden, Placer, WithToasts } from "../../tide/parts"
import type { ScheduledTask } from "../../tide/planner"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { clock, countdown, figures, length, span } from "../../tide/time"
import { type Placing, SHELF, usePlacement } from "../../tide/use-placement"
import { mainControl, type Planner, remaining, usePlanner } from "../../tide/use-planner"
import { type Answer, EXAMPLES, run } from "./commands"

import styles from "./vision.module.css"

const vars = (values: Readonly<Record<`--${string}`, string | number>>) => values as CSSProperties

const SHAPES: Readonly<Record<CategoryId, string>> = {
  deep: "M2 2h12v12H2z",
  meet: "M8 1a7 7 0 1 0 0 14A7 7 0 1 0 8 1z",
  admin: "M8 1l7.5 14H.5z",
  health: "M5.5 1h5v4.5H15v5h-4.5V15h-5v-4.5H1v-5h4.5z",
  home: "M8 0l8 8-8 8-8-8z",
}

const Shape = ({ category }: { readonly category: CategoryId }) => (
  <svg className={styles.shape} viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
    <path d={SHAPES[category]} />
  </svg>
)

const COLUMNS = 60 / SLOT

/** The run of slots on one row of the card. */
interface Segment {
  readonly row: number
  readonly column: number
  readonly slots: ReadonlyArray<number>
}

/** Cuts a run of slots into the rows of the card; `slots` counts from the start of the task. */
const segmentsOf = (start: number, duration: number): ReadonlyArray<Segment> => {
  const first = (start - DAY_START) / SLOT
  const all = Array.from({ length: duration / SLOT }, (_, index) => index)
  const rows = Math.ceil(((first % COLUMNS) + all.length) / COLUMNS)
  return Array.from({ length: rows }, (_, index) => {
    const row = Math.floor(first / COLUMNS) + index
    const slots = all.filter((slot) => Math.floor((first + slot) / COLUMNS) === row)
    return { row, column: (first + (slots[0] ?? 0)) % COLUMNS, slots }
  })
}

const slotsOf = (minutes: number) => Math.round(minutes / SLOT)
const punchedOf = (task: Task) => Math.floor(task.focused / 60 / SLOT)

/** How far a slot is punched, in fifths, so it moves in hard steps of three minutes. */
const punchAt = (task: Task, slot: number) =>
  Math.min(1, Math.max(0, Math.floor((task.focused / 60 - slot * SLOT) / 3) / 5))

/** Vision 4, Punch: the day as a punch card. */
export function Vision() {
  return (
    <WithToasts look={styles}>
      <Punch />
    </WithToasts>
  )
}

function Punch() {
  const planner = usePlanner()
  const [view, setView] = useState<"day" | "week">("day")
  const [editing, setEditing] = useState<Editing>(null)
  const matrix = useRef<HTMLDivElement>(null)
  const { totals } = planner

  const placing = usePlacement({
    planner,
    rule: "strict",
    onBegin: () => setView("day"),
    locate: (x, y) => {
      const box = matrix.current?.getBoundingClientRect()
      if (box === undefined || box.height === 0) return null
      const across = (x - box.left) / box.width
      const down = (y - box.top) / box.height
      if (across < -0.12 || across > 1.02 || down < 0 || down > 1) return null
      // Reading order: whole rows are hours, and the place across is a quarter of the hour.
      const row = Math.min(HOURS.length - 1, Math.floor(down * HOURS.length))
      return DAY_START + row * 60 + Math.min(59.9, Math.max(0, across * 60))
    },
  })

  return (
    <div className={styles.app}>
      <header className={styles.top}>
        <CommandLine planner={planner} show={setView} />
        <ToggleGroup
          className={styles.views}
          aria-label="View"
          value={[view]}
          onValueChange={([next]) => next !== undefined && setView(next as typeof view)}
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
        <button type="button" className={styles.add} onClick={() => setEditing({ task: null })}>
          + Add task
        </button>
      </header>

      <section className={styles.head} aria-label="Totals">
        <h1>{view === "day" ? `${TODAY.short} ${TODAY.day} ${TODAY.month}` : WEEK_LABEL}</h1>
        <dl>
          {(view === "day"
            ? [
                ["Planned", figures(totals.planned)],
                ["Focused", figures(totals.focused)],
                ["Done", `${totals.done}/${totals.count}`],
              ]
            : [
                ["Planned", figures(WEEK_TOTALS.planned)],
                ["Focused", figures(WEEK_TOTALS.focused)],
                ["Done", `${WEEK_TOTALS.done}/${WEEK_TOTALS.count}`],
              ]
          ).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {view === "day" ? (
        <main className={styles.day}>
          <Queue planner={planner} placing={placing} />
          <Card planner={planner} placing={placing} matrix={matrix} />
          <Side planner={planner} placing={placing} onEdit={(task) => setEditing({ task })} />
        </main>
      ) : (
        <Week />
      )}
      <Dock planner={planner} />

      {placing.carried !== null && (
        <div ref={placing.ghostRef} className={styles.ghost} aria-hidden="true">
          <Shape category={placing.carried.category} />
          {placing.carried.title}
        </div>
      )}
      <TaskDialog
        planner={planner}
        editing={editing}
        look={styles}
        mark={(category) => <Shape category={category} />}
        onClose={() => setEditing(null)}
      />
      <Announcer planner={planner} />
    </div>
  )
}

function CommandLine({
  planner,
  show,
}: {
  readonly planner: Planner
  readonly show: (view: "day" | "week") => void
}) {
  const [line, setLine] = useState("")
  const [answer, setAnswer] = useState<Answer>({ ok: true, text: "Ready. Type help for the list." })
  const [history, setHistory] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)

  const recall = (step: number) => {
    const next = Math.min(history.length, Math.max(0, back + step))
    setBack(next)
    setLine(next === 0 ? "" : (history[history.length - next] ?? ""))
  }

  return (
    <form
      className={styles.command}
      onSubmit={(event) => {
        event.preventDefault()
        const result = run(planner, line, show)
        setAnswer(result)
        if (!result.ok) return
        setHistory([...history, line])
        setBack(0)
        setLine("")
      }}
    >
      <Field.Root className={styles.prompt}>
        <Field.Label>
          <span aria-hidden="true">&gt;</span>
          <Hidden>Command</Hidden>
        </Field.Label>
        <Field.Control
          id="command"
          value={line}
          onValueChange={setLine}
          placeholder="add plants 15m at 20:00"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
            event.preventDefault()
            recall(event.key === "ArrowUp" ? 1 : -1)
          }}
        />
      </Field.Root>
      <button type="submit">Run</button>
      <output data-refused={!answer.ok || undefined}>{answer.text}</output>
    </form>
  )
}

/** Writes an example into the command line, ready to change or run. */
const suggest = (command: string) => {
  const input = document.querySelector<HTMLInputElement>("#command")
  if (input === null) return
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, command)
  input.dispatchEvent(new Event("input", { bubbles: true }))
  input.focus()
}

function Queue({ planner, placing }: { readonly planner: Planner; readonly placing: Placing }) {
  return (
    <div className={styles.left}>
      <section
        className={styles.queue}
        aria-labelledby="queue-title"
        data-target={placing.placement?.overShelf || undefined}
        {...SHELF}
      >
        <h2 id="queue-title">Queue</h2>
        {planner.waiting.length === 0 ? (
          <p className={styles.empty}>Empty. Every task is on the card.</p>
        ) : (
          <ul>
            {planner.waiting.map((task) => (
              <li
                key={task.id}
                data-carried={placing.placement?.task.id === task.id || undefined}
                data-done={task.done || undefined}
              >
                <button
                  type="button"
                  className={styles.waiting}
                  data-task={task.id}
                  aria-pressed={planner.selected?.id === task.id}
                  onPointerDown={(event) => placing.grab(event, task)}
                  onClick={() => planner.select(task.id)}
                >
                  <Shape category={task.category} />
                  <span>{task.title}</span>
                  <span className={styles.size}>{task.duration}m</span>
                  <Hidden>
                    , {CATEGORIES[task.category]}
                    {task.done ? ", done" : ""}
                  </Hidden>
                </button>
                <button
                  type="button"
                  className={styles.punchIn}
                  aria-label={`Punch in ${task.title}`}
                  onClick={() => placing.begin(task)}
                >
                  Punch in
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={styles.commands} aria-labelledby="commands-title">
        <h2 id="commands-title">Commands</h2>
        <ul>
          {EXAMPLES.map(({ command, does }) => (
            <li key={command}>
              <button type="button" onClick={() => suggest(command)}>
                <span>{command}</span>
                <span>{does}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

const cell = (row: number, column: number, columns = 1) =>
  vars({ "--row": row, "--column": column, "--columns": columns })

function Card({
  planner,
  placing,
  matrix,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly matrix: React.RefObject<HTMLDivElement | null>
}) {
  const { preview } = placing
  const minutes = planner.now / 60 - DAY_START
  const nowRow = Math.min(HOURS.length - 1, Math.floor(minutes / 60))

  // The slots of a task placed by keyboard stay in sight when the card is taller than the screen.
  const followed = preview?.via === "keys" ? preview.start : null
  useEffect(() => {
    if (followed !== null)
      matrix.current?.querySelector("[data-preview]")?.scrollIntoView({ block: "nearest" })
  }, [followed, matrix])

  return (
    <section className={styles.card} aria-labelledby="card-title">
      <div className={styles.cardHead}>
        <h2 id="card-title">Card</h2>
        {[0, 15, 30, 45].map((quarter) => (
          <span key={quarter} aria-hidden="true">
            :{String(quarter).padStart(2, "0")}
          </span>
        ))}
      </div>
      <div className={styles.cardBody}>
        <div className={styles.hours} aria-hidden="true">
          {HOURS.map((hour, row) => (
            <span key={hour} data-now={row === nowRow || undefined}>
              {clock(hour).slice(0, 2)}
            </span>
          ))}
        </div>
        <div ref={matrix} className={styles.matrix} onPointerDown={placing.pick}>
          <div className={styles.blank} aria-hidden="true" />
          <ol>
            {planner.agenda.map((task, index) => (
              <Punched
                key={`${task.id}-${task.start}-${task.duration}`}
                task={task}
                order={index}
                planner={planner}
                placing={placing}
              />
            ))}
          </ol>
          {preview !== null &&
            segmentsOf(preview.start, preview.task.duration).map(({ row, column, slots }) => (
              <div
                key={row}
                className={styles.preview}
                data-preview=""
                style={cell(row, column, slots.length)}
                data-blocked={preview.blocker !== null || undefined}
                aria-hidden="true"
              >
                {slots[0] === 0 &&
                  (preview.blocker === null ? clock(preview.start) : `Taken: ${preview.blocker}`)}
              </div>
            ))}
          <div
            className={styles.now}
            style={cell(nowRow, Math.floor((minutes % 60) * 4) / 60)}
            aria-hidden="true"
          />
          <Hidden>
            It is <time>{clock(planner.minute)}</time>
          </Hidden>
        </div>
      </div>
    </section>
  )
}

function Punched({
  task,
  order,
  planner,
  placing,
}: {
  readonly task: ScheduledTask
  readonly order: number
  readonly planner: Planner
  readonly placing: Placing
}) {
  const segments = segmentsOf(task.start, task.duration)
  // The name stands on the first row, unless only one slot of a longer task is there.
  const titled = segments.length > 1 && segments[0]?.slots.length === 1 ? 1 : 0
  const live = planner.timer?.taskId === task.id && planner.running
  const current = Math.min(punchedOf(task), slotsOf(task.duration) - 1)
  return (
    <li>
      <button
        type="button"
        className={styles.task}
        data-task={task.id}
        data-done={task.done || undefined}
        data-carried={placing.placement?.task.id === task.id || undefined}
        aria-pressed={planner.selected?.id === task.id}
        style={vars({
          "--first": segments[0]?.row ?? 0,
          "--rows": segments.length,
          "--order": order,
        })}
        onPointerDown={(event) => {
          const slot = (event.target as Element).closest<HTMLElement>("[data-slot]")?.dataset[
            "slot"
          ]
          placing.grab(event, task, Number(slot ?? 0) * SLOT + SLOT / 2)
        }}
        onClick={() => planner.select(task.id)}
      >
        {segments.map(({ row, column, slots }, index) => (
          <span
            key={row}
            className={styles.run}
            style={cell(row - (segments[0]?.row ?? 0), column, slots.length)}
            data-first={index === 0 || undefined}
            data-last={index === segments.length - 1 || undefined}
          >
            {index === titled && (
              <span className={styles.taskName}>
                <Shape category={task.category} />
                <span>
                  {task.done && "✓ "}
                  {task.title}
                </span>
                <Hidden>
                  , {span(task.start, task.duration)}, {CATEGORIES[task.category]}
                  {task.done ? ", done" : ""}, {punchedOf(task)} of {slotsOf(task.duration)} slots
                  punched
                </Hidden>
              </span>
            )}
            {slots.map((slot) => (
              <span key={slot} className={styles.slot} data-slot={slot} aria-hidden="true">
                <span
                  className={styles.hole}
                  data-live={(live && slot === current) || undefined}
                  style={vars({ "--punch": punchAt(task, slot) })}
                />
              </span>
            ))}
          </span>
        ))}
      </button>
    </li>
  )
}

function Side({
  planner,
  placing,
  onEdit,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
}) {
  const { focusTask, selected, timer, running } = planner
  const main = mainControl(planner)
  const slots = focusTask === undefined ? 0 : slotsOf(focusTask.duration)
  const current = focusTask === undefined ? 0 : Math.min(punchedOf(focusTask), slots - 1)
  return (
    <div className={styles.side}>
      <section className={styles.timerPanel} aria-labelledby="timer-title">
        <h2 id="timer-title">
          Timer
          <span>
            {timer === null
              ? "Idle"
              : { running: "Running", paused: "Paused", finished: "Time is up" }[timer.status]}
          </span>
        </h2>
        <div
          className={styles.timer}
          role="timer"
          aria-label="Time remaining"
          data-running={running || undefined}
        >
          {countdown(remaining(focusTask))}
        </div>
        <p className={styles.timed}>{focusTask?.title ?? "No task selected"}</p>
        <div className={styles.strip} aria-hidden="true">
          {focusTask !== undefined &&
            Array.from({ length: slots }, (_, slot) => (
              <span key={slot}>
                <span
                  className={styles.hole}
                  data-live={(running && slot === current) || undefined}
                  style={vars({ "--punch": punchAt(focusTask, slot) })}
                />
              </span>
            ))}
        </div>
        <p className={styles.count}>
          {focusTask === undefined
            ? "Choose one from the queue or the card."
            : `${punchedOf(focusTask)} of ${slots} slots punched`}
        </p>
        <div className={styles.controls}>
          <Button
            className={styles.start}
            data-running={running || undefined}
            focusableWhenDisabled
            disabled={main.disabled}
            onClick={main.run}
          >
            {main.label}
          </Button>
          {timer?.status === "finished" && focusTask !== undefined ? (
            <Button className={styles.stop} onClick={() => planner.extend(focusTask)}>
              Add 15 min
            </Button>
          ) : (
            <Button
              className={styles.stop}
              focusableWhenDisabled
              disabled={timer === null}
              onClick={planner.stop}
            >
              Stop
            </Button>
          )}
        </div>
        <FastSwitch planner={planner} look={styles} />
      </section>

      <section className={styles.selected} aria-labelledby="selected-title">
        <h2 id="selected-title">Selected</h2>
        {selected === undefined ? (
          <p className={styles.empty}>Nothing. Choose a task.</p>
        ) : (
          <>
            <h3>{selected.title}</h3>
            <p className={styles.facts}>
              <Shape category={selected.category} /> {CATEGORIES[selected.category]},{" "}
              {selected.start === null
                ? `${length(selected.duration)}, in the queue`
                : span(selected.start, selected.duration)}
            </p>
            <div className={styles.verbs}>
              <Button
                focusableWhenDisabled
                onClick={() => planner.focus(selected)}
                disabled={timer !== null && focusTask?.id === selected.id}
              >
                Focus
              </Button>
              <button type="button" onClick={() => planner.toggleDone(selected)}>
                {selected.done ? "Reopen" : "Done"}
              </button>
              <button type="button" onClick={() => placing.begin(selected)}>
                {selected.start === null ? "Punch in" : "Move"}
              </button>
              <button type="button" onClick={() => onEdit(selected)}>
                Edit
              </button>
              <Button
                focusableWhenDisabled
                onClick={() => planner.unschedule(selected)}
                disabled={selected.start === null}
              >
                To queue
              </Button>
              <button type="button" onClick={() => planner.remove(selected)}>
                Remove
              </button>
            </div>
          </>
        )}
      </section>
      <Placer placing={placing} look={styles} />
    </div>
  )
}

/** On a phone, the timer in one line that stays in view while the card scrolls. */
function Dock({ planner }: { readonly planner: Planner }) {
  const main = mainControl(planner)
  return (
    <section className={styles.dock} aria-label="Timer at a glance">
      <span className={styles.dockTime}>{countdown(remaining(planner.focusTask))}</span>
      <span className={styles.dockName}>{planner.focusTask?.title ?? "No task selected"}</span>
      <Button
        className={styles.start}
        data-running={planner.running || undefined}
        focusableWhenDisabled
        disabled={main.disabled}
        onClick={main.run}
      >
        {main.label}
      </Button>
    </section>
  )
}

const SLOT_WIDTH = 24
const SLOT_HEIGHT = 6

/** A day of last week as a small card: planned slots are yellow, focused ones have a hole. */
const MiniCard = ({ day }: { readonly day: ReviewedDay }) => (
  <svg
    viewBox={`0 0 ${COLUMNS * SLOT_WIDTH} ${((DAY_END - DAY_START) / 60) * SLOT_HEIGHT}`}
    aria-hidden="true"
  >
    {day.tasks.flatMap((task) =>
      Array.from({ length: slotsOf(task.planned) }, (_, slot) => {
        const place = (task.start - DAY_START) / SLOT + slot
        const x = (place % COLUMNS) * SLOT_WIDTH
        const y = Math.floor(place / COLUMNS) * SLOT_HEIGHT
        return (
          <g key={place}>
            <rect className={styles.yellow} x={x} y={y} width={SLOT_WIDTH} height={SLOT_HEIGHT} />
            {task.focused >= (slot + 1) * SLOT && (
              <rect x={x + 5} y={y + 1.5} width={SLOT_WIDTH - 10} height={SLOT_HEIGHT - 3} />
            )}
          </g>
        )
      }),
    )}
    <path
      className={styles.rules}
      d={[
        ...HOURS.slice(1).map((_, row) => `M0 ${(row + 1) * SLOT_HEIGHT}H${COLUMNS * SLOT_WIDTH}`),
        ...[1, 2, 3].map((column) => `M${column * SLOT_WIDTH} 0V${HOURS.length * SLOT_HEIGHT}`),
      ].join("")}
    />
  </svg>
)

const holesOf = (day: ReviewedDay) =>
  day.tasks.reduce((sum, task) => sum + Math.floor(task.focused / SLOT), 0)

function Week() {
  return (
    <main className={styles.week}>
      <section className={styles.pile} aria-labelledby="pile-title">
        <h2 id="pile-title">
          Cards
          <span className={styles.legend}>
            <span className={styles.keyPlanned} /> Planned <span className={styles.keyPunched} />{" "}
            Focused
          </span>
        </h2>
        <ul>
          {DAYS.map((day, index) => (
            <li key={day.short} style={vars({ "--order": index })}>
              <h3>
                {day.short} {day.day}
              </h3>
              <MiniCard day={day} />
              <p>{holesOf(day)} holes</p>
            </li>
          ))}
        </ul>
      </section>
      <section className={styles.figures} aria-labelledby="figures-title">
        <h2 id="figures-title">Figures</h2>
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
            {DAYS.map(({ weekday, day, totals }) => (
              <tr key={day}>
                <th scope="row">{weekday}</th>
                <td>{figures(totals.planned)}</td>
                <td>{figures(totals.focused)}</td>
                <td>
                  {totals.done}/{totals.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{figures(WEEK_TOTALS.planned)}</td>
              <td>{figures(WEEK_TOTALS.focused)}</td>
              <td>
                {WEEK_TOTALS.done}/{WEEK_TOTALS.count}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
    </main>
  )
}
