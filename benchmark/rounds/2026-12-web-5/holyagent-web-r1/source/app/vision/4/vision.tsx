"use client"

import { Button } from "@base-ui/react/button"
import { Input } from "@base-ui/react/input"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconArrowBarToRight, IconPlayerStop, IconPlus } from "@tabler/icons-react"
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useRef,
  useState,
} from "react"

import {
  CATEGORY_NAME,
  type Category,
  DAY_END,
  DAY_START,
  type PastDay,
  STEP,
  type Task,
  weekTotals,
} from "../../tide/data"
import { type Drag, previewLabel, useDrag } from "../../tide/drag"
import { useLanding } from "../../tide/flight"
import { Shell, TaskMenu, usePlacingInView } from "../../tide/parts"
import { actionsFor, focusControl, type Planner, usePlanner } from "../../tide/planner"
import { brief, clock, countdown, duration, span } from "../../tide/time"
import { COMMANDS, runCommand, type View } from "./command"

import s from "./vision.module.css"

const ROWS = (DAY_END - DAY_START) / 60
const HOURS = Array.from({ length: ROWS }, (_, index) => 6 + index)
const QUARTERS = [0, 15, 30, 45] as const
const SNAP = { duration: 150, easing: "steps(3, end)" }

/** Categories are told apart by shape, each cut from the same 16 px square. */
const SHAPES: Readonly<Record<Category, ReactNode>> = {
  deep: <rect x="1" y="1" width="14" height="14" />,
  people: <circle cx="8" cy="8" r="7.5" />,
  admin: <path d="M8 0 16 15H0Z" />,
  body: <path d="M5 0h6v5h5v6h-5v5H5v-5H0V5h5Z" />,
  home: <path d="M8 0l8 8-8 8-8-8Z" />,
}

function Mark({ category }: { readonly category: Category }) {
  return (
    <svg className={s.mark} viewBox="0 0 16 16" aria-hidden="true">
      {SHAPES[category]}
    </svg>
  )
}

const markOf = (category: Category) => <Mark category={category} />

/** Vision 4, Punch: a card of quarter hours, punched out as the day is planned and worked. */
export function PunchVision() {
  return (
    <Shell
      className={s.root ?? ""}
      words={{ waiting: "the queue", day: "the card", place: "Punch in" }}
      mark={markOf}
    >
      <Page />
    </Shell>
  )
}

function Page() {
  const planner = usePlanner()
  const { totals, today } = planner
  const [view, setView] = useState<View>("day")
  const [line, setLine] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const cells = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)

  const drag = useDrag({
    locate: ({ x, y }) => {
      const box = cells.current?.getBoundingClientRect()
      if (box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom) {
        const column = box.width / 4
        const row = Math.floor((y - box.top) / (box.height / ROWS))
        return DAY_START + row * 60 + Math.floor((x - box.left) / column) * STEP
      }
      const list = queue.current?.getBoundingClientRect()
      return list !== undefined &&
        x > list.left &&
        x < list.right &&
        y > list.top &&
        y < list.bottom
        ? "waiting"
        : null
    },
  })

  return (
    <>
      <main className={s.page} data-running={planner.running ? "" : undefined}>
        <CommandLine
          planner={planner}
          line={line}
          setLine={setLine}
          input={input}
          view={view}
          setView={setView}
        />
        <header className={s.headline}>
          <h1>
            {today.toLocaleDateString("en-GB", { weekday: "short" })} {today.getDate()}{" "}
            {today.toLocaleDateString("en-GB", { month: "short" })}
          </h1>
          <dl>
            <div>
              <dt>Planned</dt>
              <dd>{duration(totals.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{duration(totals.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {totals.done}/{totals.tasks}
              </dd>
            </div>
          </dl>
        </header>
        {view === "week" ? (
          <Week />
        ) : (
          <>
            <div className={s.left}>
              <Queue drag={drag} queue={queue} />
              <section className={s.commands} aria-labelledby="commands-title">
                <h2 id="commands-title">Commands</h2>
                <ul>
                  {COMMANDS.map(([name, example]) => (
                    <li key={name}>
                      <Button
                        onClick={() => {
                          setLine(example)
                          input.current?.focus()
                        }}
                      >
                        {example}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <Card drag={drag} cells={cells} />
            <div className={s.right}>
              <Timer />
              <Selected />
            </div>
          </>
        )}
      </main>

      {planner.running && planner.placing === null ? (
        <div className={s.strip}>
          <strong>{countdown(planner.left)}</strong>
          <span>{planner.subject?.title}</span>
          <Button onClick={planner.pause}>Pause</Button>
        </div>
      ) : null}

      {drag.dragged === null ? null : (
        <div className={s.ghost} ref={drag.ghostRef} aria-hidden="true">
          <Mark category={drag.dragged.category} />
          {drag.dragged.title}
        </div>
      )}
    </>
  )
}

function CommandLine({
  planner,
  line,
  setLine,
  input,
  view,
  setView,
}: {
  readonly planner: Planner
  readonly line: string
  readonly setLine: (line: string) => void
  readonly input: RefObject<HTMLInputElement | null>
  readonly view: View
  readonly setView: (view: View) => void
}) {
  const [answer, setAnswer] = useState("Type a phrase and press Enter.")
  const [past, setPast] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)

  const recall = (event: KeyboardEvent) => {
    const step = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0
    if (step === 0 || past.length === 0) return
    event.preventDefault()
    const next = Math.min(past.length, Math.max(0, back + step))
    setBack(next)
    setLine(next === 0 ? "" : (past[past.length - next] ?? ""))
  }

  return (
    <div className={s.bar}>
      <form
        className={s.command}
        onSubmit={(event) => {
          event.preventDefault()
          setAnswer(runCommand(planner, line, setView))
          if (line.trim() !== "") setPast((lines) => [...lines, line])
          setBack(0)
          setLine("")
        }}
      >
        <span aria-hidden="true">&gt;</span>
        <Input
          ref={input}
          aria-label="Command line"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="add Pay the rent 30m at 15:00"
          value={line}
          onValueChange={setLine}
          onKeyDown={recall}
        />
        <Button type="submit">Run</Button>
      </form>
      <output className={s.answer}>{answer}</output>
      <ToggleGroup
        className={s.switch}
        aria-label="View"
        value={[view]}
        onValueChange={(value: ReadonlyArray<string>) => {
          if (value[0] === "day" || value[0] === "week") setView(value[0])
        }}
      >
        <Toggle value="day">Day</Toggle>
        <Toggle value="week">Week</Toggle>
      </ToggleGroup>
    </div>
  )
}

function QueueRow({ task, drag }: { readonly task: Task; readonly drag: Drag }) {
  const planner = usePlanner()
  const ref = useLanding<HTMLLIElement>(task.id, null, SNAP)
  const selected = planner.selected?.id === task.id
  return (
    <li
      ref={ref}
      data-selected={selected ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-held={drag.dragged?.id === task.id ? "" : undefined}
      {...drag.handle(task)}
    >
      <button
        type="button"
        className={s.queueMain}
        data-task={task.id}
        aria-pressed={selected}
        onClick={() => planner.select(task.id)}
      >
        <Mark category={task.category} />
        <span className={s.taskName}>{task.title}</span>
        <span className="sr-only">
          , {CATEGORY_NAME[task.category]}
          {task.done ? ", done" : ""},{" "}
        </span>
        <span className={s.mono}>{duration(task.minutes)}</span>
      </button>
      <Button
        className={s.iconButton}
        aria-label={`Punch in ${task.title}`}
        title="Punch in"
        onClick={() => planner.beginPlacing(task.id)}
      >
        <IconArrowBarToRight size={20} stroke={2.5} aria-hidden="true" />
      </Button>
      <TaskMenu task={task} className={s.iconButton} />
    </li>
  )
}

function Queue({
  drag,
  queue,
}: {
  readonly drag: Drag
  readonly queue: RefObject<HTMLElement | null>
}) {
  const planner = usePlanner()
  return (
    <section
      ref={queue}
      className={s.queue}
      aria-labelledby="queue-title"
      data-over={drag.overWaiting ? "" : undefined}
    >
      <div className={s.panelHead}>
        <h2 id="queue-title">Queue</h2>
        <Button onClick={() => planner.openEditor(null)}>
          <IconPlus size={18} stroke={3} aria-hidden="true" />
          Add task
        </Button>
      </div>
      {planner.waiting.length === 0 ? (
        <p className={s.empty}>The queue is empty. Type add and a name to fill it.</p>
      ) : (
        <ul>
          {planner.waiting.map((task) => (
            <QueueRow key={task.id} task={task} drag={drag} />
          ))}
        </ul>
      )}
    </section>
  )
}

interface Run {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** How many slots of the task come before this run. */
  readonly before: number
}

/** Cuts a stretch of the day into runs of slots, one for each hour row it touches. */
const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const runs: Array<Run> = []
  const first = (start - DAY_START) / STEP
  const count = minutes / STEP
  for (let done = 0; done < count;) {
    const slot = first + done
    const slots = Math.min(4 - (slot % 4), count - done)
    runs.push({ row: Math.floor(slot / 4), column: slot % 4, slots, before: done })
    done += slots
  }
  return runs
}

const cellOf = ({ row, column, slots }: Omit<Run, "before">): CSSProperties => ({
  gridRow: row + 2,
  gridColumn: `${column + 2} / span ${slots}`,
})

/** The holes of one run: a slot is punched once its quarter hour has been focused. */
function Holes({ run, punched }: { readonly run: Run; readonly punched: number }) {
  return (
    <span className={s.holes} aria-hidden="true">
      {Array.from({ length: run.slots }, (_, index) => (
        <i key={index} data-punched={run.before + index < punched ? "" : undefined} />
      ))}
    </span>
  )
}

function CardTask({ task, drag }: { readonly task: Task; readonly drag: Drag }) {
  const planner = usePlanner()
  const start = task.start ?? 0
  const ref = useLanding<HTMLButtonElement>(task.id, start, SNAP)
  const selected = planner.selected?.id === task.id
  const punched = Math.floor(planner.focusedOn(task.id) / STEP + 0.001)
  // The name goes on the longest run, where it has the most room.
  const runs = runsOf(start, task.minutes)
  const main = runs.toSorted((a, b) => b.slots - a.slots)[0]
  if (main === undefined) return null
  const flags = {
    "data-selected": selected ? "" : undefined,
    "data-done": task.done ? "" : undefined,
    "data-running": planner.running && planner.focusTask?.id === task.id ? "" : undefined,
    "data-held": drag.dragged?.id === task.id ? "" : undefined,
  }
  // The other runs belong to the same task: the pointer can use them too, while the
  // keyboard and a screen reader meet the task once.
  const extension = {
    ...flags,
    ...drag.handle(task),
    onClick: () => planner.select(task.id),
    "aria-hidden": true,
  }
  return (
    <li>
      <button
        ref={ref}
        type="button"
        className={s.run}
        style={cellOf(main)}
        data-task={task.id}
        data-single={main.slots === 1 ? "" : undefined}
        aria-pressed={selected}
        {...flags}
        {...drag.handle(task)}
        onClick={() => planner.select(task.id)}
      >
        <span className={s.runTitle}>
          <Mark category={task.category} />
          <span className={s.taskName}>{task.title}</span>
        </span>
        <span className="sr-only">
          , {CATEGORY_NAME[task.category]}, {span(start, task.minutes)}, {punched} of{" "}
          {task.minutes / STEP} slots punched{task.done ? ", done" : ""}
        </span>
        <Holes run={main} punched={punched} />
      </button>
      {runs
        .filter((run) => run !== main)
        .map((run) => (
          <span key={run.before} className={s.run} style={cellOf(run)} {...extension}>
            <Holes run={run} punched={punched} />
          </span>
        ))}
    </li>
  )
}

function Card({
  drag,
  cells,
}: {
  readonly drag: Drag
  readonly cells: RefObject<HTMLDivElement | null>
}) {
  const planner = usePlanner()
  const { now } = planner
  const { preview } = drag
  const hourNow = Math.floor((now - DAY_START) / 60)

  usePlacingInView((start) => {
    const box = cells.current?.getBoundingClientRect()
    if (box === undefined) return
    const y = box.top + ((start - DAY_START) / (DAY_END - DAY_START)) * box.height
    if (y < 60 || y > window.innerHeight - 180)
      window.scrollBy({ top: y - window.innerHeight * 0.4 })
  })

  return (
    <section className={s.card} aria-labelledby="card-title">
      <h2 id="card-title" className="sr-only">
        Today’s card
      </h2>
      <div className={s.grid}>
        <div className={s.contents} aria-hidden="true">
          <span className={s.corner} style={{ gridRow: 1, gridColumn: 1 }}>
            hr
          </span>
          {QUARTERS.map((quarter, column) => (
            <span
              key={quarter}
              className={s.quarter}
              style={{ gridRow: 1, gridColumn: column + 2 }}
            >
              :{String(quarter).padStart(2, "0")}
            </span>
          ))}
          {HOURS.map((hour, row) => (
            <span
              key={hour}
              className={s.hour}
              data-now={row === hourNow ? "" : undefined}
              style={{ gridRow: row + 2, gridColumn: 1 }}
            >
              {String(hour).padStart(2, "0")}
            </span>
          ))}
          {HOURS.flatMap((hour, row) =>
            QUARTERS.map((quarter, column) => (
              <i
                key={`${hour}-${quarter}`}
                className={s.cell}
                style={{ gridRow: row + 2, gridColumn: column + 2 }}
              />
            )),
          )}
        </div>
        <ul className={s.contents}>
          {planner.scheduled.map((task) => (
            <CardTask key={task.id} task={task} drag={drag} />
          ))}
        </ul>
        {preview === null
          ? null
          : runsOf(preview.start, preview.task.minutes).map((run) => (
              <span
                key={run.before}
                className={s.preview}
                data-conflict={preview.conflict === null ? undefined : ""}
                style={cellOf(run)}
                aria-hidden="true"
              >
                {run.before === 0 ? previewLabel(preview) : null}
              </span>
            ))}
        <div className={s.overlay} ref={cells}>
          <span
            className={s.now}
            style={{
              top: `${(hourNow / ROWS) * 100}%`,
              left: `${((now % 60) / 60) * 100}%`,
            }}
          >
            <span className="sr-only">Now {clock(now)}</span>
          </span>
        </div>
      </div>
    </section>
  )
}

function Timer() {
  const planner = usePlanner()
  const { subject, focusTask, running, left } = planner
  const control = focusControl(planner)
  const reading = subject === null ? "00:00" : countdown(left)
  const focused = subject === null ? 0 : planner.focusedOn(subject.id)
  const slots = subject === null ? 0 : subject.minutes / STEP
  return (
    <section
      className={s.timer}
      aria-labelledby="timer-title"
      data-running={running ? "" : undefined}
    >
      <div className={s.panelHead}>
        <h2 id="timer-title">Focus</h2>
        <span className={s.mono}>
          {running ? "running" : focusTask === null ? "ready" : "paused"}
        </span>
      </div>
      <div className={s.timerBody}>
        <p
          className={s.reading}
          role="timer"
          aria-label="Time left"
          style={{ "--chars": reading.length } as CSSProperties}
        >
          {reading}
        </p>
        <p className={s.taskName}>{subject?.title ?? "No task selected"}</p>
        <p className={s.mono}>
          {Math.min(slots, Math.floor(focused / STEP + 0.001))} of {slots} slots punched
        </p>
        <div className={s.pips} aria-hidden="true">
          {Array.from({ length: slots }, (_, slot) => (
            <span key={slot}>
              {Array.from({ length: STEP }, (__, minute) => (
                <i
                  key={minute}
                  data-punched={slot * STEP + minute + 1 <= focused + 0.001 ? "" : undefined}
                />
              ))}
            </span>
          ))}
        </div>
      </div>
      <div className={s.controls}>
        <Button className={s.start} disabled={control.disabled} onClick={control.run}>
          <control.icon size={20} stroke={2.5} aria-hidden="true" />
          {control.label}
        </Button>
        <Button className={s.stop} disabled={focusTask === null} onClick={planner.stop}>
          <IconPlayerStop size={20} stroke={2.5} aria-hidden="true" />
          Stop
        </Button>
      </div>
    </section>
  )
}

function Selected() {
  const planner = usePlanner()
  const { selected } = planner
  return (
    <section className={s.selected} aria-labelledby="selected-title">
      <h2 id="selected-title" className={s.selectedName}>
        {selected?.title ?? "Nothing selected"}
      </h2>
      {selected === null ? (
        <p className={s.empty}>Press a task on the card or in the queue.</p>
      ) : (
        <>
          <p className={s.mono}>
            <Mark category={selected.category} /> {CATEGORY_NAME[selected.category]},{" "}
            {selected.start === null ? "in the queue" : span(selected.start, selected.minutes)}
          </p>
          <ul>
            {actionsFor(planner, selected).map(({ key, label, icon: Icon, run }) => (
              <li key={key}>
                <Button onClick={run}>
                  <Icon size={18} stroke={2.5} aria-hidden="true" />
                  {label.replace("Back to the", "To")}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

/** The slots of a past day: which were planned, and which of those were focused. */
const slotsOf = (day: PastDay) => {
  const slots = new Map<number, "planned" | "punched">()
  for (const task of day.tasks)
    for (let minute = 0; minute < task.planned; minute += STEP)
      slots.set(
        (task.start - DAY_START + minute) / STEP,
        minute + STEP <= task.focused ? "punched" : "planned",
      )
  return slots
}

function DayCard({ day }: { readonly day: PastDay }) {
  const slots = slotsOf(day)
  const punched = [...slots.values()].filter((slot) => slot === "punched").length
  return (
    <li className={s.dayCard}>
      <h3>{day.short}</h3>
      <p className={s.mono}>
        {punched}/{slots.size} slots
      </p>
      <div className={s.mini} aria-hidden="true">
        {Array.from({ length: ROWS * 4 }, (_, slot) => (
          <i key={slot} data-slot={slots.get(slot)} />
        ))}
      </div>
    </li>
  )
}

function Week() {
  const { week } = usePlanner()
  const totals = weekTotals(week)
  return (
    <>
      <section className={s.pile} aria-labelledby="pile-title">
        <h2 id="pile-title" className="sr-only">
          The past week, a card for each day
        </h2>
        <ul>
          {week.map((day) => (
            <DayCard key={day.key} day={day} />
          ))}
          <li className={s.total}>
            <p>{Math.round((totals.focused / totals.planned) * 100)}%</p>
            <p className={s.mono}>of the week’s plan was punched</p>
          </li>
        </ul>
      </section>
      <section className={s.figures} aria-labelledby="figures-title">
        <div className={s.panelHead}>
          <h2 id="figures-title">Week</h2>
        </div>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.map((day) => (
              <tr key={day.key}>
                <th scope="row">
                  {day.short} {day.date.split(" ")[0]}
                </th>
                <td>{brief(day.planned)}</td>
                <td>{brief(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              <td>{brief(totals.planned)}</td>
              <td>{brief(totals.focused)}</td>
              <td>
                {totals.done}/{totals.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <ul className={s.categories}>
          {totals.byCategory.map(({ category, focused }) => (
            <li key={category}>
              <Mark category={category} />
              <span className={s.taskName}>{CATEGORY_NAME[category]}</span>
              <span className={s.mono}>{duration(focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
