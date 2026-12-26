"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Button } from "@base-ui/react/button"
import { Progress } from "@base-ui/react/progress"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconChevronLeft,
  IconChevronRight,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react"

import {
  type CategoryId,
  CATEGORY_NAME,
  DAY_START,
  HOURS,
  type Minute,
  SLOT,
  type Task,
  TODAY,
} from "../../tide/data"
import {
  FastForward,
  Hidden,
  NoticeLine,
  PlacingBar,
  Scroll,
  taskActions,
  TaskMenu,
  useHashView,
  useTaskMenu,
  useTimerControls,
} from "../../tide/parts"
import { type DaySummary, type Planner, usePlanner, weekTotals } from "../../tide/planner"
import { TaskDialog, useTaskDialog } from "../../tide/task-dialog"
import {
  amount,
  clock,
  countdown,
  hoursMinutes,
  remaining,
  span,
  spokenSpan,
} from "../../tide/time"
import { usePlacing } from "../../tide/use-placing"
import { type Desk, PHRASES, run, suggest } from "./commands"

import styles from "./punch.module.css"

const WORDS = { schedule: "Punch in", back: "Back to queue" }

const QUARTERS = 4
const SLOT_SECONDS = SLOT * 60

const SHAPES: Readonly<Record<CategoryId, ReactNode>> = {
  work: <rect x="1" y="1" width="12" height="12" />,
  admin: <circle cx="7" cy="7" r="6.5" />,
  health: <path d="M7 0.5 14 13.5H0Z" />,
  home: <path d="M7 0 14 7 7 14 0 7Z" />,
  learning: <path d="M4.5 0h5v4.5H14v5H9.5V14h-5V9.5H0v-5h4.5Z" />,
}

const Shape = ({ category }: { readonly category: CategoryId }) => (
  <svg className={styles.shape} viewBox="0 0 14 14" aria-hidden="true">
    {SHAPES[category]}
  </svg>
)

const punchedOf = (task: Task) => Math.floor(task.focused / SLOT_SECONDS)
const slotsOf = (task: Task) => task.duration / SLOT

interface Run {
  readonly row: number
  readonly column: number
  readonly length: number
}

/** The runs of slots a span takes on the card, one for each row it touches. */
const runsOf = (start: Minute, duration: number): ReadonlyArray<Run> => {
  const first = (start - DAY_START) / SLOT
  const last = first + duration / SLOT
  const runs: Array<Run> = []
  for (let slot = first; slot < last;) {
    const row = Math.floor(slot / QUARTERS)
    const end = Math.min(last, (row + 1) * QUARTERS)
    runs.push({ row, column: slot % QUARTERS, length: end - slot })
    slot = end
  }
  return runs
}

/** The run that carries the name: the longest, and the first of those. */
const widest = (runs: ReadonlyArray<Run>) =>
  runs.reduce((best, entry) => (entry.length > best.length ? entry : best))

const runStyle = ({ row, column, length }: Run): CSSProperties => ({
  gridArea: `${row + 1} / ${column + 1} / span 1 / span ${length}`,
})

interface Cell {
  readonly task: Task
  /** How much of the slot is punched, from 0 to 1, in whole minutes. */
  readonly punched: number
}

/** Every taken slot of a day, by its place on the card. */
const cellsOf = (tasks: ReadonlyArray<Task>) => {
  const cells = new Map<number, Cell>()
  for (const task of tasks)
    for (let index = 0; index < slotsOf(task); index += 1) {
      const seconds = Math.min(SLOT_SECONDS, Math.max(0, task.focused - index * SLOT_SECONDS))
      cells.set(((task.start ?? 0) - DAY_START) / SLOT + index, {
        task,
        punched: Math.floor(seconds / 60) / SLOT,
      })
    }
  return cells
}

function CommandLine({
  planner,
  desk,
  value,
  onValue,
  field,
}: {
  readonly planner: Planner
  readonly desk: Desk
  readonly value: string
  readonly onValue: (value: string) => void
  readonly field: React.RefObject<HTMLInputElement | null>
}) {
  const [typing, setTyping] = useState(false)
  const phrases = suggest(value, planner.tasks)
  const offered = typing && phrases.length > 0
  return (
    <form
      className={styles.command}
      onSubmit={(event) => {
        event.preventDefault()
        if (value.trim() !== "" && run(value, planner, desk)) onValue("")
      }}
    >
      <label className={styles.prompt} htmlFor="punch-command">
        <span aria-hidden="true">&gt;</span>
        <Hidden>Command</Hidden>
      </label>
      {/* The list is part of the page, not a layer over it, so nothing else is hidden meanwhile. */}
      <Autocomplete.Root items={phrases} value={value} onValueChange={onValue} mode="none" inline>
        <Autocomplete.Input
          ref={field}
          id="punch-command"
          className={styles.input}
          placeholder="add call mum 30m at 15:00"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-expanded={offered}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
        />
        <Autocomplete.List
          className={styles.suggestions}
          data-open={offered}
          aria-label="Phrases that fit"
        >
          {(phrase: string) => (
            <Autocomplete.Item
              key={phrase}
              className={styles.suggestion}
              value={phrase}
              onClick={() => onValue(phrase)}
            >
              {phrase}
            </Autocomplete.Item>
          )}
        </Autocomplete.List>
      </Autocomplete.Root>
      <Button type="submit" className={styles.run}>
        Run
      </Button>
    </form>
  )
}

/** The planned slots of a task as one strip, punched from the left. */
const Strip = ({ task, running }: { readonly task: Task; readonly running: boolean }) => (
  <span className={styles.strip} aria-hidden="true">
    {Array.from({ length: slotsOf(task) }, (_, index) => {
      const seconds = task.focused - index * SLOT_SECONDS
      const share = Math.min(1, Math.max(0, Math.floor(seconds / 60) / SLOT))
      return (
        <span key={index} data-live={running && share < 1 && seconds >= 0}>
          <span style={{ "--punched": share } as CSSProperties} />
        </span>
      )
    })}
  </span>
)

function Timer({ planner }: { readonly planner: Planner }) {
  const { focusTask: task, dispatch } = planner
  const { main, active, running, label, Icon, toggle, stop } = useTimerControls(planner)
  if (task === undefined)
    return (
      <section className={styles.timer} data-area="timer" aria-labelledby="punch-timer">
        <h2 id="punch-timer" className={styles.title}>
          Timer
        </h2>
        <p className={styles.plain}>The queue is empty. Type add and a name.</p>
      </section>
    )
  const left = countdown(remaining(task))
  const spent = remaining(task) === 0 && !task.done
  const punched = punchedOf(task)
  return (
    <section
      className={styles.timer}
      data-area="timer"
      data-running={running}
      aria-labelledby="punch-timer"
    >
      <h2 id="punch-timer" className={styles.title}>
        Timer
      </h2>
      <p className={styles.subject}>{task.title}</p>
      <p className={styles.readout} data-long={left.length > 5}>
        <Hidden>Time left: </Hidden>
        {left}
      </p>
      <Progress.Root
        className={styles.slots}
        value={punched}
        max={slotsOf(task)}
        getAriaValueText={() => `${punched} of ${slotsOf(task)} slots punched`}
        aria-label={`Focus on ${task.title}`}
      >
        <Strip task={task} running={running} />
        <span className={styles.count}>
          {punched} of {slotsOf(task)} slots punched
        </span>
      </Progress.Root>
      <div className={styles.keys}>
        <Button
          ref={main}
          className={styles.start}
          disabled={task.done}
          onClick={spent ? () => dispatch({ type: "toggleDone", id: task.id }) : toggle}
        >
          <Icon size={20} aria-hidden="true" />
          {task.done ? "Done" : spent ? "Mark done" : active ? label : "Start"}
        </Button>
        {active ? (
          <>
            <Button className={styles.key} onClick={stop}>
              <IconPlayerStopFilled size={20} aria-hidden="true" /> Stop
            </Button>
            <FastForward planner={planner} className={styles.key} theme={styles.theme} />
          </>
        ) : null}
        {spent ? (
          <Button className={styles.key} onClick={() => dispatch({ type: "extend", id: task.id })}>
            <IconPlus size={20} aria-hidden="true" /> 15 min
          </Button>
        ) : null}
      </div>
    </section>
  )
}

/** A day of the pile: the same card in small, with the holes of that day. */
function SmallCard({ day }: { readonly day: DaySummary }) {
  const cells = cellsOf(day.tasks)
  const holes = day.tasks.reduce((sum, task) => sum + punchedOf(task), 0)
  return (
    <li className={styles.small}>
      <h3 className={styles.smallTitle}>
        {day.short} {day.date}
        <span>{day.today ? "today" : `${holes} holes`}</span>
      </h3>
      <div className={styles.smallCard} aria-hidden="true">
        {Array.from({ length: HOURS.length * QUARTERS }, (_, slot) => {
          const cell = cells.get(slot)
          return (
            <span
              key={slot}
              data-taken={cell !== undefined}
              data-punched={cell !== undefined && cell.punched === 1}
              style={{ "--row": Math.floor(slot / QUARTERS) } as CSSProperties}
            />
          )
        })}
      </div>
    </li>
  )
}

function Week({ planner }: { readonly planner: Planner }) {
  const { week } = planner
  const totals = weekTotals(week)
  const holesOf = (day: DaySummary) => day.tasks.reduce((sum, task) => sum + punchedOf(task), 0)
  const holes = week.reduce((sum, day) => sum + holesOf(day), 0)
  return (
    <section className={styles.week} aria-labelledby="punch-week">
      <div className={styles.pile}>
        <h2 id="punch-week" className={styles.title}>
          The pile
          <span>{TODAY.weekSpan}</span>
        </h2>
        <ol className={styles.cards}>
          {week.map((day) => (
            <SmallCard key={day.id} day={day} />
          ))}
          <li className={styles.sum}>
            <span className={styles.sumFigure}>{holes}</span>
            <span>holes in seven days, of {totals.planned / SLOT} slots planned</span>
          </li>
        </ol>
      </div>
      <div className={styles.figures}>
        <h2 className={styles.title}>Figures</h2>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Holes</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.map((day) => (
              <tr key={day.id}>
                <th scope="row">
                  {day.short} {day.date}
                </th>
                <td>{hoursMinutes(day.planned)}</td>
                <td>{hoursMinutes(day.focused)}</td>
                <td>{holesOf(day)}</td>
                <td>
                  {day.done}/{day.total}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{hoursMinutes(totals.planned)}</td>
              <td>{hoursMinutes(totals.focused)}</td>
              <td>{holes}</td>
              <td>
                {totals.done}/{totals.total}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}

/** Vision 4, Punch: a card of quarter hours, and focus that punches them out. */
export function Punch() {
  const planner = usePlanner()
  const { dispatch, placing, placingTask, running, session, minute, waiting } = planner
  const { selected, scheduled, today, focusTask } = planner
  const dialog = useTaskDialog()
  const menu = useTaskMenu()
  const [view, show] = useHashView(["day", "week"], "day")
  const [phrase, setPhrase] = useState("")
  const field = useRef<HTMLInputElement>(null)
  const slots = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const { grab, ghost, lifted, overTray } = usePlacing({
    planner,
    surface: slots,
    tray: queue,
    rowStep: 60,
    minuteAt: ({ x, y }, box) => {
      const row = Math.floor(((y - box.top) / box.height) * HOURS.length)
      return DAY_START + row * 60 + ((x - box.left) / box.width) * 60
    },
  })

  // The slash key goes to the command line from anywhere outside a field.
  useEffect(() => {
    const slash = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey) return
      if (event.target instanceof Element && event.target.closest("input, [role=dialog]") !== null)
        return
      event.preventDefault()
      field.current?.focus()
    }
    window.addEventListener("keydown", slash)
    return () => window.removeEventListener("keydown", slash)
  }, [])

  const week = view === "week"
  const desk: Desk = {
    showWeek: (next) => show(next ? "week" : "day"),
    edit: dialog.edit,
  }
  const cells = cellsOf(scheduled)
  const lift = planner.tasks.find(({ id }) => id === lifted)
  const shown = selected ?? focusTask
  const nowRow = Math.floor((minute - DAY_START) / 60)
  const pick = (task: Task) => () => dispatch({ type: "select", id: task.id })
  const preview =
    placing === null || placing.start === null || placingTask === undefined
      ? []
      : runsOf(placing.start, placingTask.duration)

  return (
    <div className={`${styles.theme} ${styles.page}`}>
      <header className={styles.top}>
        <CommandLine
          planner={planner}
          desk={desk}
          value={phrase}
          onValue={setPhrase}
          field={field}
        />
        <NoticeLine planner={planner} className={styles.notice} />
        <div className={styles.head}>
          <h1 className={styles.today}>
            {TODAY.short} {TODAY.date} Oct
          </h1>
          <nav aria-label="Views">
            <ToggleGroup
              className={styles.views}
              value={[view]}
              onValueChange={([next]) => {
                if (next === "day" || next === "week") show(next)
              }}
            >
              <Toggle className={styles.viewKey} value="day">
                Day
              </Toggle>
              <Toggle className={styles.viewKey} value="week">
                Week
              </Toggle>
            </ToggleGroup>
          </nav>
          <dl className={styles.totals}>
            <div>
              <dt>Planned</dt>
              <dd>{hoursMinutes(today.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{hoursMinutes(today.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {today.done}/{today.total}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      <main className={styles.main}>
        {week ? (
          <Week planner={planner} />
        ) : (
          <div className={styles.desk}>
            <section
              ref={queue}
              className={styles.queue}
              data-area="queue"
              data-over={overTray}
              aria-labelledby="punch-queue"
            >
              <div className={styles.titleRow}>
                <h2 id="punch-queue" className={styles.title}>
                  Queue
                </h2>
                <Button className={styles.add} onClick={dialog.add}>
                  <IconPlus size={18} stroke={2.5} aria-hidden="true" /> Add
                </Button>
              </div>
              <Scroll theme={styles.theme}>
                {waiting.length === 0 ? (
                  <p className={styles.plain}>The queue is empty. Every task has its slots.</p>
                ) : (
                  <ul className={styles.list}>
                    {waiting.map((task) => (
                      <li key={task.id}>
                        <Button
                          className={styles.item}
                          data-task={task.id}
                          data-done={task.done}
                          data-lifted={placing?.taskId === task.id}
                          aria-pressed={selected?.id === task.id}
                          onPointerDown={grab(task.id)}
                          onContextMenu={menu.openAt(task.id)}
                          onClick={pick(task)}
                        >
                          <Shape category={task.category} />
                          <span className={styles.name}>{task.title}</span>
                          <Hidden>
                            {`, ${CATEGORY_NAME[task.category]}${task.done ? ", done" : ""},`}
                          </Hidden>
                          <span className={styles.length}>{task.duration} min</span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </Scroll>
            </section>

            <section
              className={styles.commands}
              data-area="commands"
              aria-labelledby="punch-commands"
            >
              <h2 id="punch-commands" className={styles.title}>
                Commands <span>/ to type</span>
              </h2>
              <ul className={styles.list}>
                {PHRASES.map((entry) => (
                  <li key={entry.phrase}>
                    <Button
                      className={styles.phrase}
                      onClick={() => {
                        setPhrase(entry.phrase)
                        field.current?.focus()
                      }}
                    >
                      {entry.phrase} <span>{entry.does}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            </section>

            <section className={styles.cardPanel} data-area="card" aria-labelledby="punch-card">
              <div className={styles.titleRow}>
                <h2 id="punch-card" className={styles.title} data-placing={placing?.held === false}>
                  Card
                </h2>
                {placing !== null && !placing.held ? (
                  <PlacingBar
                    planner={planner}
                    className={styles.placing}
                    earlier={<IconChevronLeft size={20} stroke={2.5} aria-hidden="true" />}
                    later={<IconChevronRight size={20} stroke={2.5} aria-hidden="true" />}
                  />
                ) : (
                  <p className={styles.legend} aria-hidden="true">
                    <span data-key="planned" /> scheduled
                    <span data-key="punched" /> punched
                  </p>
                )}
              </div>
              <div className={styles.card}>
                <div className={styles.quarters} aria-hidden="true">
                  {[":00", ":15", ":30", ":45"].map((quarter) => (
                    <span key={quarter}>{quarter}</span>
                  ))}
                </div>
                <ol className={styles.hours} aria-hidden="true">
                  {HOURS.map((hour, row) => (
                    <li key={hour} data-now={row === nowRow}>
                      {String(hour).padStart(2, "0")}
                    </li>
                  ))}
                </ol>
                <div ref={slots} className={styles.slotGrid} data-loose={placing?.held === false}>
                  {Array.from({ length: HOURS.length * QUARTERS }, (_, slot) => {
                    const cell = cells.get(slot)
                    return (
                      <span
                        key={slot}
                        className={styles.cell}
                        style={
                          {
                            gridArea: `${Math.floor(slot / QUARTERS) + 1} / ${(slot % QUARTERS) + 1}`,
                            "--punched": cell?.punched ?? 0,
                          } as CSSProperties
                        }
                        data-taken={cell !== undefined}
                        data-lifted={cell !== undefined && cell.task.id === placing?.taskId}
                        data-live={
                          cell !== undefined && running && session?.taskId === cell.task.id
                        }
                        aria-hidden="true"
                      />
                    )
                  })}
                  {scheduled.map((task) => {
                    const start = task.start ?? 0
                    const runs = runsOf(start, task.duration)
                    const main = widest(runs)
                    return runs.map((entry) =>
                      entry === main ? (
                        <Button
                          key={`${task.id}-${start}`}
                          className={styles.span}
                          style={runStyle(entry)}
                          data-task={task.id}
                          data-done={task.done}
                          aria-pressed={shown?.id === task.id}
                          onPointerDown={grab(task.id)}
                          onContextMenu={menu.openAt(task.id)}
                          onClick={pick(task)}
                        >
                          <Shape category={task.category} />
                          <span className={styles.name}>{task.title}</span>
                          <Hidden>
                            {`, ${CATEGORY_NAME[task.category]}, ${spokenSpan(start, task.duration)}${task.done ? ", done" : ""}`}
                          </Hidden>
                          {main.length < 3 ? null : (
                            <span className={styles.when} aria-hidden="true">
                              {span(start, task.duration)}
                            </span>
                          )}
                        </Button>
                      ) : (
                        <span
                          key={`${task.id}-${start}-${entry.row}`}
                          className={styles.rest}
                          style={runStyle(entry)}
                          data-chosen={shown?.id === task.id}
                          aria-hidden="true"
                        />
                      ),
                    )
                  })}
                  {preview.map((entry, index) => (
                    <span
                      key={`preview-${entry.row}`}
                      className={styles.preview}
                      style={runStyle(entry)}
                      data-preview={index === 0 ? "" : undefined}
                      aria-hidden="true"
                    >
                      {entry === widest(preview) && placing?.start != null
                        ? `${clock(placing.start)} ${placingTask?.title ?? ""}`
                        : null}
                    </span>
                  ))}
                  <span
                    className={styles.now}
                    style={
                      {
                        gridRow: nowRow + 1,
                        "--at": `${((minute % 60) / 60) * 100}%`,
                      } as CSSProperties
                    }
                  >
                    <Hidden>Now {clock(minute)}</Hidden>
                  </span>
                </div>
              </div>
            </section>

            <Timer planner={planner} />

            <section
              className={styles.selected}
              data-area="selected"
              aria-labelledby="punch-selected"
            >
              <h2 id="punch-selected" className={styles.title}>
                Selected
              </h2>
              {shown === undefined ? (
                <p className={styles.plain}>Pick a task on the card or in the queue.</p>
              ) : (
                <>
                  <p className={styles.subject}>{shown.title}</p>
                  <p className={styles.facts}>
                    <Shape category={shown.category} /> {CATEGORY_NAME[shown.category]},{" "}
                    {shown.start === null
                      ? `queued, ${amount(shown.duration)}`
                      : span(shown.start, shown.duration)}
                  </p>
                  <ul className={styles.actions}>
                    {taskActions(planner, shown, WORDS, dialog.edit)
                      .filter(({ key }) => key !== "focus" || shown.id !== focusTask?.id)
                      .map(({ key, label, Icon, run: act }) => (
                        <li key={key}>
                          <Button className={styles.action} onClick={act}>
                            <Icon size={18} stroke={2.25} aria-hidden="true" />
                            {label}
                          </Button>
                        </li>
                      ))}
                  </ul>
                </>
              )}
            </section>
          </div>
        )}
      </main>

      {lift === undefined ? null : (
        <div ref={ghost} className={styles.ghost} aria-hidden="true">
          <Shape category={lift.category} />
          {lift.title}
        </div>
      )}
      <TaskMenu
        planner={planner}
        menu={menu}
        words={WORDS}
        onEdit={dialog.edit}
        theme={styles.theme}
      />
      <TaskDialog
        planner={planner}
        dialog={dialog}
        theme={styles.theme}
        kindMark={(category) => <Shape category={category} />}
      />
    </div>
  )
}
