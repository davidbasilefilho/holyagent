"use client"

import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowRight,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPlus,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import {
  type FormRequest,
  NoticeRegion,
  PlacingBar,
  TaskDialog,
  Tip,
  useFollow,
} from "../../tide/controls"
import {
  CATEGORY_NAMES,
  type CategoryId,
  DAY_END,
  DAY_START,
  SLOT,
  type Task,
  WEEK_TOTALS,
} from "../../tide/data"
import { type DragPoint, prefersReducedMotion, useTaskDrag } from "../../tide/drag"
import { usePlacing } from "../../tide/placing"
import { conflictAt, focusSoon, type Planner, usePlanner } from "../../tide/planner"
import {
  calendarDate,
  clockTime,
  duration,
  lastWeekDates,
  span,
  timer,
  useToday,
} from "../../tide/time"
import { useView } from "../../tide/view"
import { EXAMPLES, runCommand } from "./commands"
import { Week } from "./week"

import styles from "./punch.module.css"

const VIEWS = ["day", "week"] as const
const ROWS = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, index) => index)
const QUARTERS = [0, 1, 2, 3] as const

interface Target {
  readonly kind: "slot" | "queue"
  readonly start: number
  readonly conflict: string | null
}

/** Minutes as the hours and minutes of a counter, `6:00`. */
export const counter = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`

/** The shape that marks a category; its name always stands near it or in the task's label. */
export function Shape({ category }: { readonly category: CategoryId }) {
  return (
    <svg className={styles.shape} viewBox="0 0 12 12" aria-hidden="true">
      {category === "work" && <path d="M0 0H12V12H0Z" />}
      {category === "admin" && <path d="M6 0L12 12H0Z" />}
      {category === "people" && <circle cx="6" cy="6" r="6" />}
      {category === "health" && <path d="M4 0H8V4H12V8H8V12H4V8H0V4H4Z" />}
      {category === "home" && <path d="M6 0L12 6L6 12L0 6Z" />}
    </svg>
  )
}

interface Run {
  readonly row: number
  readonly column: number
  readonly length: number
  /** The number of the run's first slot within the task. */
  readonly first: number
}

/** The runs of slots a task takes, one for each hour it touches. */
const runsOf = (start: number, minutes: number) => {
  const runs: Array<Run> = []
  const slots = minutes / SLOT
  const offset = (start - DAY_START) / SLOT
  for (let slot = 0; slot < slots;) {
    const column = (offset + slot) % 4
    const length = Math.min(4 - column, slots - slot)
    runs.push({ row: Math.floor((offset + slot) / 4), column, length, first: slot })
    slot += length
  }
  return runs
}

const area = ({ row, column, length }: Run): CSSProperties => ({
  gridRow: row + 2,
  gridColumn: `${column + 2} / span ${length}`,
})

/** Numerals in cells of one width, so a ticking readout does not shift. */
function Counter({ text }: { readonly text: string }) {
  return (
    <span className={styles.counter} style={{ "--chars": text.length } as CSSProperties}>
      {text.split("").map((char, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- a cell is its place in the readout
        <i key={index} data-colon={char === ":" ? "" : undefined}>
          {char}
        </i>
      ))}
    </span>
  )
}

export function Punch({ builtOn, fonts }: { readonly builtOn: number; readonly fonts: string }) {
  const theme = `${fonts} ${styles.theme}`
  const planner = usePlanner()
  const placing = usePlacing(planner, "block", 4)
  const [view, open] = useView(VIEWS, "day")
  const [request, setRequest] = useState<FormRequest | null>(null)
  const [phrase, setPhrase] = useState("")
  const today = useToday(builtOn)
  const date = calendarDate(today)
  const card = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const line = useRef<HTMLInputElement>(null)
  const console_ = useRef<HTMLDivElement>(null)
  /** How many slots into the task it was grabbed. */
  const grabbed = useRef(0)

  // The slash key reaches the command line from anywhere outside a field.
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.target instanceof HTMLInputElement) return
      if (document.querySelector("[role=dialog]") !== null) return
      event.preventDefault()
      line.current?.focus()
    }
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [])

  const slotAt = (x: number, y: number) => {
    const cells = card.current?.querySelectorAll<HTMLElement>("[data-cell]")
    const first = cells?.[0]?.getBoundingClientRect()
    const last = cells?.[cells.length - 1]?.getBoundingClientRect()
    if (first === undefined || last === undefined) return null
    if (x < first.left || x > last.right || y < first.top || y > last.bottom) return null
    const column = Math.floor(((x - first.left) / (last.right - first.left)) * 4)
    const row = Math.floor(((y - first.top) / (last.bottom - first.top)) * ROWS.length)
    return DAY_START + (Math.min(17, row) * 4 + Math.min(3, column)) * SLOT
  }

  const locate = (point: DragPoint, id: string): Target | null => {
    const task = planner.tasks.find((other) => other.id === id)
    if (task === undefined) return null
    const under = slotAt(point.x, point.y)
    if (under === null) {
      const box = queue.current?.getBoundingClientRect()
      return task.start !== null &&
        box !== undefined &&
        point.x >= box.left &&
        point.x <= box.right &&
        point.y >= box.top &&
        point.y <= box.bottom
        ? { kind: "queue", start: 0, conflict: null }
        : null
    }
    const start = Math.min(
      DAY_END - task.minutes,
      Math.max(DAY_START, under - grabbed.current * SLOT),
    )
    return {
      kind: "slot",
      start,
      conflict: conflictAt(planner.tasks, start, task.minutes, id)?.title ?? null,
    }
  }

  const { drag, ghostRef, begin } = useTaskDrag<Target>({
    locate,
    settle: { duration: 120, easing: "steps(3, end)" },
    onDrop: (id, target) => {
      const title = planner.tasks.find((task) => task.id === id)?.title ?? "The task"
      if (target?.kind === "queue") planner.unschedule(id)
      else if (target?.kind === "slot" && target.conflict !== null)
        planner.say(
          `${title} does not fit at ${clockTime(target.start)}: ${target.conflict} is there.`,
        )
      else if (target?.kind === "slot") planner.schedule(id, target.start)
    },
  })
  const dragged = planner.tasks.find((task) => task.id === drag?.id)

  const landing =
    placing.held !== null
      ? {
          start: placing.held.start,
          minutes: placing.held.task.minutes,
          blocked: placing.held.conflict !== undefined,
        }
      : drag?.target?.kind === "slot" && dragged !== undefined
        ? {
            start: drag.target.start,
            minutes: dragged.minutes,
            blocked: drag.target.conflict !== null,
          }
        : null

  useFollow(placing.held?.start ?? null, (start) =>
    card.current
      ?.querySelectorAll("[data-cell]")
      [(start - DAY_START) / SLOT]?.scrollIntoView({ block: "center", behavior: "auto" }),
  )

  const { totals, selected } = planner
  const task = planner.active ?? selected
  const week = view === "week"
  const dates = lastWeekDates(today)
  const hour = Math.floor(planner.now / 3600)
  const nowSlot = Math.floor((planner.now / 60 - DAY_START) / SLOT)
  const nowShare = (planner.now / 60 - DAY_START) / SLOT - nowSlot

  const figures = week
    ? [
        ["Planned", counter(WEEK_TOTALS.planned)],
        ["Focused", counter(WEEK_TOTALS.focused)],
        ["Done", `${WEEK_TOTALS.done}/${WEEK_TOTALS.tasks}`],
      ]
    : [
        ["Planned", counter(totals.planned)],
        ["Focused", counter(totals.focused)],
        ["Done", `${totals.done}/${totals.tasks}`],
      ]

  return (
    <Tooltip.Provider>
      <main className={`${theme} ${styles.page}`} data-view={view}>
        <div className={styles.command}>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (runCommand(phrase, planner, open)) setPhrase("")
            }}
          >
            <label htmlFor="punch-line">
              <span aria-hidden="true">&gt;</span>
              <span className={styles.srOnly}>Command line</span>
            </label>
            <input
              id="punch-line"
              ref={line}
              value={phrase}
              onChange={(event) => setPhrase(event.target.value)}
              placeholder="add call the bank 30m at 14:00"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            <button type="submit" aria-label="Run the command">
              <IconArrowRight size={22} stroke={2.5} aria-hidden="true" />
            </button>
          </form>
          <nav aria-label="Day or week">
            <button type="button" aria-pressed={!week} onClick={() => open("day")}>
              Day
            </button>
            <button type="button" aria-pressed={week} onClick={() => open("week")}>
              Week
            </button>
          </nav>
        </div>
        <NoticeRegion planner={planner} className={styles.output} />

        <h1 className={styles.date}>
          <span>
            {week
              ? `${dates[0]?.day}–${dates[6]?.day} ${dates[6]?.month.slice(0, 3)}`
              : `${date.weekday.slice(0, 3)} ${date.day} ${date.month.slice(0, 3)}`}
          </span>
        </h1>
        <dl className={styles.totals}>
          {figures.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        {week ? (
          <Week today={today} />
        ) : (
          <>
            <section
              className={styles.queue}
              ref={queue}
              aria-labelledby="punch-queue"
              data-over={drag?.target?.kind === "queue" ? "" : undefined}
            >
              <div className={styles.head}>
                <h2 id="punch-queue">Queue</h2>
                <button type="button" onClick={() => setRequest({ task: null })}>
                  <IconPlus size={18} stroke={3} aria-hidden="true" />
                  Add task
                </button>
              </div>
              {planner.waiting.length === 0 ? (
                <p className={styles.empty}>
                  The queue is empty. Type add and a name, or drag a task back here.
                </p>
              ) : (
                <ul>
                  {planner.waiting.map((other) => (
                    <li
                      key={other.id}
                      data-box={other.id}
                      data-done={other.done ? "" : undefined}
                      data-selected={selected?.id === other.id ? "" : undefined}
                      data-lifted={drag?.id === other.id ? "" : undefined}
                    >
                      <button
                        type="button"
                        className={styles.name}
                        data-task={other.id}
                        aria-pressed={selected?.id === other.id}
                        onPointerDown={(event) => {
                          grabbed.current = 0
                          begin(event, other.id, "corner")
                        }}
                        onClick={() => planner.select(other.id)}
                      >
                        <Shape category={other.category} />
                        <b>{other.title}</b>
                        <small>{other.minutes}m</small>
                      </button>
                      {!other.done && (
                        <Tip label="Place on the card" className={`${theme} ${styles.tip}`}>
                          <button
                            type="button"
                            className={styles.place}
                            aria-label={`Place ${other.title} on the card`}
                            onClick={() => placing.begin(other.id)}
                          >
                            <IconArrowRight size={20} stroke={2.5} aria-hidden="true" />
                          </button>
                        </Tip>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.commands} aria-labelledby="punch-commands">
              <h2 id="punch-commands">Commands</h2>
              <ul>
                {EXAMPLES.map((example) => (
                  <li key={example}>
                    <button
                      type="button"
                      onClick={() => {
                        setPhrase(example)
                        line.current?.focus()
                      }}
                    >
                      {example}
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className={styles.cardPanel} aria-label="The card of the day">
              <div className={styles.card} ref={card}>
                <span className={styles.corner} aria-hidden="true">
                  h
                </span>
                {QUARTERS.map((quarter) => (
                  <span key={quarter} className={styles.quarter} aria-hidden="true">
                    :{String(quarter * SLOT).padStart(2, "0")}
                  </span>
                ))}
                {ROWS.map((row) => (
                  <span
                    key={row}
                    className={styles.hour}
                    style={{ gridRow: row + 2 }}
                    data-now={DAY_START / 60 + row === hour ? "" : undefined}
                    aria-hidden="true"
                  >
                    {String(DAY_START / 60 + row).padStart(2, "0")}
                  </span>
                ))}
                {ROWS.flatMap((row) =>
                  QUARTERS.map((quarter) => (
                    <span
                      key={`${row}-${quarter}`}
                      className={styles.cell}
                      style={{ gridRow: row + 2, gridColumn: quarter + 2 }}
                      data-cell=""
                    />
                  )),
                )}
                <ol>
                  {planner.scheduled.map((other) => (
                    <Punched
                      key={`${other.id}-${other.start}`}
                      task={other}
                      planner={planner}
                      lifted={drag?.id === other.id || placing.held?.task.id === other.id}
                      onPress={(event) => {
                        const under = slotAt(event.clientX, event.clientY)
                        grabbed.current =
                          under === null || other.start === null ? 0 : (under - other.start) / SLOT
                        begin(event, other.id, "corner")
                      }}
                    />
                  ))}
                </ol>
                {landing !== null &&
                  runsOf(landing.start, landing.minutes).map((run) => (
                    <span
                      key={run.first}
                      className={styles.landing}
                      style={area(run)}
                      data-blocked={landing.blocked ? "" : undefined}
                    />
                  ))}
                {nowSlot >= 0 && nowSlot < ROWS.length * 4 && (
                  <span
                    className={styles.present}
                    style={
                      {
                        gridRow: Math.floor(nowSlot / 4) + 2,
                        gridColumn: (nowSlot % 4) + 2,
                        "--share": nowShare,
                      } as CSSProperties
                    }
                  >
                    <span className={styles.srOnly}>Now {clockTime(planner.now / 60)}</span>
                  </span>
                )}
              </div>
              <div className={styles.dock}>
                <PlacingBar
                  placing={placing}
                  className={styles.placing}
                  axis="left and right by a quarter, up and down by an hour"
                  icons={[
                    <IconChevronLeft key="left" size={22} stroke={2.5} aria-hidden="true" />,
                    <IconChevronRight key="right" size={22} stroke={2.5} aria-hidden="true" />,
                  ]}
                />
              </div>
            </section>

            <div className={styles.console} ref={console_}>
              <Focus task={task} planner={planner} />
              {selected !== undefined && (
                <Details
                  task={selected}
                  planner={planner}
                  onEdit={() => setRequest({ task: selected })}
                  onPlace={placing.begin}
                />
              )}
            </div>

            {task !== undefined && !task.done && placing.held === null && (
              <div className={styles.strip} data-running={planner.running ? "" : undefined}>
                <button
                  type="button"
                  onClick={() =>
                    console_.current?.scrollIntoView({
                      behavior: prefersReducedMotion() ? "auto" : "smooth",
                    })
                  }
                >
                  <b>{task.title}</b>
                  <span>{timer(planner.remaining(task))}</span>
                </button>
                {planner.remaining(task) > 0 && (
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={() => (planner.running ? planner.pause() : planner.start(task.id))}
                  >
                    {planner.running ? "Pause" : planner.active === undefined ? "Start" : "Resume"}
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {drag !== null && dragged !== undefined && (
          <div className={styles.ghost} ref={ghostRef} aria-hidden="true">
            <Shape category={dragged.category} />
            {dragged.title}
          </div>
        )}

        <TaskDialog
          planner={planner}
          request={request}
          onClose={() => setRequest(null)}
          theme={theme}
          styles={styles}
          mark={(category) => <Shape category={category} />}
          preview={(draft) => (
            <div className={styles.preview} aria-hidden="true">
              {Array.from({ length: draft.minutes / SLOT }, (_, index) => (
                <i key={index} />
              ))}
            </div>
          )}
        />
      </main>
    </Tooltip.Provider>
  )
}

/** How far a slot is punched, in fifteenths: one step for each minute of focus. */
const punchedShare = (task: Task, planner: Planner, slot: number) =>
  task.done
    ? 1
    : Math.min(1, Math.max(0, Math.floor(planner.focused(task.id) / 60 - slot * SLOT) / SLOT))

function Punched({
  task,
  planner,
  lifted,
  onPress,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly lifted: boolean
  readonly onPress: (event: React.PointerEvent<Element>) => void
}) {
  if (task.start === null) return null
  const runs = runsOf(task.start, task.minutes)
  // The name goes on the longest run, the first of them when several are as long.
  const named = runs.reduce((best, run) => (run.length > best.length ? run : best))
  const selected = planner.selected?.id === task.id
  const active = planner.active?.id === task.id && planner.running
  const slots = (run: Run) =>
    Array.from({ length: run.length }, (_, index) => {
      const slot = run.first + index
      return (
        <i
          key={slot}
          className={styles.slot}
          style={{ "--hole": punchedShare(task, planner, slot), "--order": slot } as CSSProperties}
        />
      )
    })
  const state = {
    "data-done": task.done ? "" : undefined,
    "data-selected": selected ? "" : undefined,
    "data-active": active ? "" : undefined,
    "data-lifted": lifted ? "" : undefined,
  }
  return (
    <li>
      {runs.map((run) =>
        run === named ? (
          <button
            key={run.first}
            type="button"
            className={styles.run}
            style={area(run)}
            data-task={task.id}
            aria-pressed={selected}
            onPointerDown={onPress}
            onClick={() => planner.select(task.id)}
            {...state}
          >
            <span className={styles.runName}>
              <Shape category={task.category} />
              <b>{task.title}</b>
              <span className={styles.srOnly}>
                , {span(task.start ?? 0, task.minutes)}
                {task.done ? ", done" : ""}
              </span>
              {task.done && <IconCheck size={18} stroke={3} aria-hidden="true" />}
            </span>
            {slots(run)}
          </button>
        ) : (
          <span
            key={run.first}
            className={styles.run}
            style={area(run)}
            aria-hidden="true"
            onPointerDown={onPress}
            onClick={() => planner.select(task.id)}
            {...state}
          >
            <span className={styles.runName} data-more="">
              <b>{task.title}</b>
            </span>
            {slots(run)}
          </span>
        ),
      )}
    </li>
  )
}

function Focus({ task, planner }: { readonly task: Task | undefined; readonly planner: Planner }) {
  if (task === undefined)
    return (
      <section className={styles.focus} aria-labelledby="punch-focus">
        <h2 id="punch-focus">Focus</h2>
        <p className={styles.empty}>Select a task, or type start and its name.</p>
      </section>
    )
  const active = planner.active?.id === task.id
  const running = active && planner.running
  const over = planner.remaining(task) <= 0
  const readout = timer(planner.remaining(task))
  const slots = task.minutes / SLOT
  const holes = task.done
    ? slots
    : Math.min(slots, Math.floor(planner.focused(task.id) / 60 / SLOT))
  return (
    <section
      className={styles.focus}
      aria-labelledby="punch-focus"
      data-running={running ? "" : undefined}
    >
      <h2 id="punch-focus">
        {running ? "Running" : !active ? "Focus" : over ? "Time up" : "Paused"}
      </h2>
      <p className={styles.taskName}>{task.title}</p>
      <div role="timer" aria-label={`${readout} left`} className={styles.readout}>
        <Counter text={readout} />
      </div>
      <p className={styles.count}>
        {holes} of {slots} slots punched
      </p>
      <div className={styles.tape} aria-hidden="true">
        {Array.from({ length: slots }, (_, slot) => (
          <i
            key={slot}
            className={styles.slot}
            style={{ "--hole": punchedShare(task, planner, slot) } as CSSProperties}
          />
        ))}
      </div>
      <div className={styles.controls}>
        {task.done ? (
          <p>Done</p>
        ) : over ? (
          <>
            <button
              type="button"
              className={styles.primary}
              onClick={() => {
                planner.toggle(task.id)
                focusSoon(`[data-task="${CSS.escape(task.id)}"]`)
              }}
            >
              Mark done
            </button>
            <button
              type="button"
              className={styles.secondary}
              data-timer-main=""
              onClick={() => {
                planner.extend(task.id)
                focusSoon("[data-timer-main]")
              }}
            >
              Add 15 min
            </button>
          </>
        ) : (
          <button
            type="button"
            className={styles.primary}
            data-timer-main=""
            onClick={() => (running ? planner.pause() : planner.start(task.id))}
          >
            {running ? "Pause" : active ? "Resume" : "Start"}
          </button>
        )}
        {active && !over && (
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              planner.stop()
              focusSoon("[data-timer-main]")
            }}
          >
            Stop
          </button>
        )}
      </div>
    </section>
  )
}

function Details({
  task,
  planner,
  onEdit,
  onPlace,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly onEdit: () => void
  readonly onPlace: (id: string) => void
}) {
  const other = planner.active !== undefined && planner.active.id !== task.id
  return (
    <section className={styles.details} aria-labelledby="punch-details">
      <h2 id="punch-details">Selected</h2>
      <p className={styles.taskName}>{task.title}</p>
      <dl>
        <div>
          <dt>Kind</dt>
          <dd>
            <Shape category={task.category} />
            {CATEGORY_NAMES[task.category]}
          </dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>{task.start === null ? "in the queue" : span(task.start, task.minutes)}</dd>
        </div>
        <div>
          <dt>Length</dt>
          <dd>{duration(task.minutes)}</dd>
        </div>
      </dl>
      <div className={styles.keys}>
        {other && !task.done && planner.remaining(task) > 0 && (
          <button type="button" data-wide="" onClick={() => planner.start(task.id)}>
            Start this instead
          </button>
        )}
        <button type="button" onClick={() => planner.toggle(task.id)}>
          {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={onEdit}>
          Edit
        </button>
        <button type="button" onClick={() => onPlace(task.id)} disabled={task.done}>
          {task.start === null ? "Place" : "Move"}
        </button>
        <button
          type="button"
          onClick={() => planner.unschedule(task.id)}
          disabled={task.start === null}
        >
          Queue
        </button>
        <button
          type="button"
          data-wide=""
          onClick={() => {
            planner.remove(task.id)
            focusSoon("[data-task]")
          }}
        >
          Remove
        </button>
      </div>
    </section>
  )
}
