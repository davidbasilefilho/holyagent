"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Button } from "@base-ui/react/button"
import { IconArrowBarToRight, IconPlus } from "@tabler/icons-react"
import localFont from "next/font/local"
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react"

import { FocusControls, focusTaskOf, type TaskAction, taskActions } from "../../tide/actions"
import { type Clock, useClock } from "../../tide/clock"
import {
  CATEGORY_LABEL,
  type CategoryId,
  DAY_START,
  HOURS,
  pastWeek,
  type PastDay,
  type PlacedTask,
  STEP,
  type Task,
  weekTotals,
} from "../../tide/data"
import { type Drag, type Placement, useDrag, usePlacement } from "../../tide/placement"
import { type Planner, usePlanner } from "../../tide/planner"
import {
  agenda,
  clockSpan,
  clockTime,
  dayTotals,
  isPlaced,
  length,
  timeLeft,
} from "../../tide/time"
import { PlaceBar, Spoken, Stage, TaskDialog, useEditor, withBones } from "../../tide/ui"
import { COMMANDS, type Reply, run, suggest } from "./command"

import styles from "./punch.module.css"

const heavy = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
  weight: "100 900",
  variable: "--font-punch",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
})
const typed = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2",
      weight: "700",
    },
  ],
  variable: "--font-typed",
})

const looks = withBones(styles)
const theme = `${looks["theme"]} ${heavy.variable} ${typed.variable}`

const QUARTERS = [0, 15, 30, 45] as const

/** Each category has a shape, so the card stays black, white and yellow. */
const SHAPES: Readonly<Record<CategoryId, string>> = {
  deep: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Z",
  people: "M2 2h12v12H2Z",
  admin: "M8 1 15 8 8 15 1 8Z",
  home: "M8 1.5 15 14H1Z",
  health: "M5.5 1h5v4.5H15v5h-4.5V15h-5v-4.5H1v-5h4.5Z",
}

const mark = (category: CategoryId) => (
  <svg className={styles["shape"]} viewBox="0 0 16 16" width={14} height={14} aria-hidden="true">
    <path d={SHAPES[category]} />
  </svg>
)

const slotsOf = (minutes: number) => minutes / STEP
const punchedOf = (task: Task) => Math.min(slotsOf(task.minutes), Math.floor(task.focused / 900))

interface Run {
  readonly row: number
  readonly column: number
  readonly span: number
  /** The first slot of the task that lies in this run. */
  readonly first: number
}

/** Cuts a span of the day into its runs of slots, one for each hour it touches. */
const runsOf = (start: number, minutes: number) => {
  const runs: Array<Run> = []
  let slot = (start - DAY_START) / STEP
  const end = slot + slotsOf(minutes)
  let first = 0
  while (slot < end) {
    const column = slot % 4
    const span = Math.min(4 - column, end - slot)
    runs.push({ row: Math.floor(slot / 4), column, span, first })
    slot += span
    first += span
  }
  return runs
}

const runStyle = (run: Run): CSSProperties => ({
  top: `calc(var(--row) * ${run.row})`,
  left: `${run.column * 25}%`,
  width: `${run.span * 25}%`,
})

export function Punch() {
  return (
    <Stage theme={theme} looks={looks}>
      {() => <Machine />}
    </Stage>
  )
}

function Machine() {
  const clock = useClock()
  const planner = usePlanner(clock)
  const placement = usePlacement(planner, clock.now)
  const editor = useEditor()
  const [view, setView] = useState<"day" | "week">("day")
  const [line, setLine] = useState("")
  const command = useRef<HTMLInputElement>(null)
  const matrix = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)

  const drag = useDrag(planner, placement, {
    anchor: "start",
    reach: 30,
    list: queue,
    settle: { duration: 130, easing: "steps(3, end)" },
    minuteAt: (point) => {
      const box = matrix.current?.getBoundingClientRect()
      if (box === undefined) return null
      const column = Math.floor(((point.x - box.x) / box.width) * 4)
      const row = Math.floor(((point.y - box.y) / box.height) * HOURS.length)
      if (column < 0 || column > 3 || row < 0 || row >= HOURS.length) return null
      return DAY_START + row * 60 + (column + 0.5) * STEP
    },
  })

  const type = (text: string) => {
    setLine(text)
    command.current?.focus()
  }
  const { selected } = planner
  const totals = dayTotals(planner.tasks)

  return (
    <div className={`${theme} ${styles["page"]}`}>
      <CommandLine
        line={line}
        setLine={setLine}
        field={command}
        planner={planner}
        show={setView}
        example={clock.example}
        now={clock.now}
      />
      <header className={styles["header"]}>
        <h1>
          <span className="spoken">
            {clock.today.toLocaleDateString("en-GB", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </span>
          <span aria-hidden="true">
            {clock.today.toLocaleDateString("en-GB", { weekday: "short" })} {clock.today.getDate()}.
            {clock.today.getMonth() + 1}
          </span>
        </h1>
        <dl>
          <div>
            <dt>Planned</dt>
            <dd>{clockTime(totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{clockTime(totals.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done}/{totals.tasks}
            </dd>
          </div>
        </dl>
        <div className={styles["tools"]}>
          <Button aria-pressed={view === "day"} onClick={() => setView("day")}>
            Day
          </Button>
          <Button aria-pressed={view === "week"} onClick={() => setView("week")}>
            Week
          </Button>
          <Button onClick={editor.add}>
            <IconPlus size={18} stroke={3} aria-hidden="true" />
            Add task
          </Button>
        </div>
      </header>

      {view === "week" ? (
        <Week today={clock.today} />
      ) : (
        <main className={styles["day"]}>
          <Queue planner={planner} drag={drag} placement={placement} list={queue} />
          <Card clock={clock} planner={planner} placement={placement} drag={drag} matrix={matrix} />
          <section className={styles["commands"]} aria-labelledby="commands-title">
            <h2 id="commands-title">Commands</h2>
            <ul>
              {COMMANDS.map(({ verb, rest, does }) => (
                <li key={verb}>
                  <Button onClick={() => type(rest === "" ? verb : `${verb} `)}>
                    <span>
                      <b>{verb}</b> {rest}
                    </span>
                    <small>{does}</small>
                  </Button>
                </li>
              ))}
            </ul>
          </section>
          <div className={styles["deck"]}>
            <Timer planner={planner} />
            <section className={styles["selected"]} aria-labelledby="selected-title">
              {placement.placing?.via === "keyboard" ? (
                <>
                  <h2 id="selected-title">Placing</h2>
                  <PlaceBar placement={placement} looks={looks} />
                </>
              ) : (
                <Selected
                  task={selected}
                  actions={
                    selected === undefined
                      ? []
                      : taskActions(selected, planner, placement, editor, {
                          place: "Place on card",
                          wait: "To queue",
                        }).filter(
                          ({ key }) =>
                            key !== "focus" ||
                            (planner.timed !== undefined && planner.timed.id !== selected.id),
                        )
                  }
                />
              )}
            </section>
          </div>
        </main>
      )}

      {drag.dragged === undefined ? null : (
        <div className={styles["ghost"]} ref={drag.ghostRef} aria-hidden="true">
          {mark(drag.dragged.task.category)}
          {drag.dragged.task.title}
        </div>
      )}
      <Spoken>{planner.spoken}</Spoken>
      <TaskDialog
        editor={editor}
        planner={planner}
        theme={theme}
        looks={looks}
        mark={mark}
        waiting="In the queue"
      />
    </div>
  )
}

function CommandLine({
  line,
  setLine,
  field,
  planner,
  show,
  example,
  now,
}: {
  readonly line: string
  readonly setLine: (line: string) => void
  readonly field: RefObject<HTMLInputElement | null>
  readonly planner: Planner
  readonly show: (view: "day" | "week") => void
  readonly example: boolean
  readonly now: number
}) {
  const [reply, setReply] = useState<Reply>({
    text: example ? `Night. This card shows ${clockTime(now)}` : "Ready",
    ok: true,
  })
  useEffect(() => {
    const jump = (event: KeyboardEvent) => {
      const at = event.target as HTMLElement
      if (event.key !== "/" || at.closest("input, textarea, [role=dialog]") !== null) return
      event.preventDefault()
      field.current?.focus()
    }
    window.addEventListener("keydown", jump)
    return () => window.removeEventListener("keydown", jump)
  }, [field])
  const phrases = suggest(line, planner.tasks)
  return (
    <form
      className={styles["command"]}
      aria-label="Commands"
      onSubmit={(event) => {
        event.preventDefault()
        const answer = run(line, planner, show)
        setReply(answer)
        if (answer.ok) setLine("")
      }}
    >
      <Autocomplete.Root
        items={phrases}
        mode="none"
        value={line}
        onValueChange={(value) => setLine(value)}
      >
        <label htmlFor="command-line">
          <span aria-hidden="true">&gt;</span>
          <span className="spoken">Command line</span>
        </label>
        <Autocomplete.Input
          id="command-line"
          ref={field}
          className={styles["line"]}
          placeholder="add call Ines 30m at 14:00"
          aria-keyshortcuts="/"
          spellCheck={false}
          autoCapitalize="none"
        />
        <Autocomplete.Portal>
          <Autocomplete.Positioner
            className={`${theme} ${looks["layer"]}`}
            sideOffset={3}
            align="start"
          >
            <Autocomplete.Popup className={styles["phrases"]} hidden={phrases.length === 0}>
              <Autocomplete.List>
                {(phrase: string) => (
                  <Autocomplete.Item key={phrase} value={phrase}>
                    {phrase}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <output data-refused={reply.ok ? undefined : ""}>{reply.text}</output>
      <Button type="submit">Run</Button>
    </form>
  )
}

function Queue({
  planner,
  drag,
  placement,
  list,
}: {
  readonly planner: Planner
  readonly drag: Drag
  readonly placement: Placement
  readonly list: RefObject<HTMLElement | null>
}) {
  const waiting = planner.tasks.filter((task) => !isPlaced(task))
  return (
    <section
      className={styles["queue"]}
      ref={list}
      aria-labelledby="queue-title"
      data-over={drag.dragged !== undefined && drag.dragged.task.start !== null ? "" : undefined}
    >
      <h2 id="queue-title" tabIndex={-1} data-list="">
        Queue <span>{waiting.length}</span>
      </h2>
      {waiting.length === 0 ? (
        <p>Nothing waits. Type add, or drag a task back here.</p>
      ) : (
        <ul data-list="">
          {waiting.map((task) => (
            <li key={task.id} data-lifted={drag.dragged?.task.id === task.id ? "" : undefined}>
              <Button
                className={styles["waiting"]}
                data-task={task.id}
                data-done={task.done ? "" : undefined}
                aria-pressed={planner.selected?.id === task.id}
                onClick={() => planner.select(task.id)}
                onPointerDown={(event) => drag.begin(event, task)}
              >
                {mark(task.category)}
                <span>{task.title}</span>
                <small>{task.done ? "done" : `${task.minutes} min`}</small>
              </Button>
              <Button
                className={styles["put"]}
                aria-label={`Place ${task.title} on the card`}
                title="Place on the card"
                onClick={() => placement.begin(task.id)}
              >
                <IconArrowBarToRight size={18} stroke={2.5} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Card({
  clock,
  planner,
  placement,
  drag,
  matrix,
}: {
  readonly clock: Clock
  readonly planner: Planner
  readonly placement: Placement
  readonly drag: Drag
  readonly matrix: RefObject<HTMLDivElement | null>
}) {
  const { placing } = placement
  const landing = placing === undefined ? [] : runsOf(placing.start, placing.task.minutes)
  const top = landing[0]?.row ?? 0
  const nowSlot = Math.floor((clock.now - DAY_START) / STEP)
  return (
    <section className={styles["card"]} aria-labelledby="card-title">
      <h2 id="card-title" className="spoken">
        Today’s card
      </h2>
      <div className={styles["quarters"]} aria-hidden="true">
        <span>Hour</span>
        {QUARTERS.map((quarter) => (
          <span key={quarter}>:{String(quarter).padStart(2, "0")}</span>
        ))}
      </div>
      <div className={styles["body"]}>
        <div className={styles["hours"]} aria-hidden="true">
          {HOURS.map((hour) => (
            <span key={hour} data-now={Math.floor(clock.now / 60) === hour ? "" : undefined}>
              {String(hour).padStart(2, "0")}
            </span>
          ))}
        </div>
        <div className={styles["matrix"]} ref={matrix}>
          <div
            className={styles["nowSlot"]}
            aria-hidden="true"
            style={{
              top: `calc(var(--row) * ${Math.floor(nowSlot / 4)})`,
              left: `${(nowSlot % 4) * 25}%`,
            }}
          >
            <span style={{ left: `${((clock.now % STEP) / STEP) * 100}%` }} />
          </div>
          <ol aria-label="Scheduled tasks">
            {agenda(planner.tasks).map((task) => (
              <Punched
                key={`${task.id}-${task.start}-${task.minutes}`}
                task={task}
                planner={planner}
                drag={drag}
                lifted={drag.dragged?.task.id === task.id || placing?.task.id === task.id}
              />
            ))}
          </ol>
          {placing === undefined ? null : (
            <div
              className={styles["landing"]}
              data-clash={placing.clash === undefined ? undefined : ""}
              style={{
                top: `calc(var(--row) * ${top})`,
                height: `calc(var(--row) * ${landing.length})`,
              }}
              {...placement.sliderProps}
            >
              {landing.map((part, index) => (
                <span key={part.first} style={runStyle({ ...part, row: part.row - top })}>
                  {index === 0 ? clockTime(placing.start) : ""}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

/** A scheduled task: a yellow run of slots in each hour it touches, with a hole for each. */
function Punched({
  task,
  planner,
  drag,
  lifted,
}: {
  readonly task: PlacedTask
  readonly planner: Planner
  readonly drag: Drag
  readonly lifted: boolean
}) {
  const runs = runsOf(task.start, task.minutes)
  const widest = runs.toSorted((a, b) => b.span - a.span)[0]
  const punched = punchedOf(task)
  const running = planner.running && planner.timed?.id === task.id
  const isSelected = planner.selected?.id === task.id
  // The slot being punched fills by the minute, in fifteen hard steps.
  const part = Math.floor((task.focused % 900) / 60) / 15
  const holes = (run: Run) =>
    Array.from({ length: run.span }, (_, index) => {
      const slot = run.first + index
      const state = slot < punched ? "punched" : slot === punched ? "next" : "planned"
      return (
        <i
          key={slot}
          data-state={state}
          style={{ "--slot": slot, "--part": state === "next" ? part : 1 } as CSSProperties}
        />
      )
    })
  const shared = {
    "data-selected": isSelected ? "" : undefined,
    "data-running": running ? "" : undefined,
    "data-lifted": lifted ? "" : undefined,
  }
  return (
    <li>
      {runs.map((run) =>
        run === widest ? (
          <Button
            key={run.first}
            className={styles["run"]}
            data-task={task.id}
            data-slot-of={task.id}
            data-done={task.done ? "" : undefined}
            aria-pressed={isSelected}
            style={runStyle(run)}
            onClick={() => planner.select(task.id)}
            onPointerDown={(event) => drag.begin(event, task)}
            {...shared}
          >
            <span className={styles["runTitle"]}>
              {mark(task.category)}
              <span>{task.title}</span>
              <span className="spoken">
                , {clockSpan(task.start, task.minutes)}, {punched} of {slotsOf(task.minutes)} slots
                punched{task.done ? ", done" : ""}
              </span>
            </span>
            <span className={styles["holes"]} aria-hidden="true">
              {holes(run)}
            </span>
          </Button>
        ) : (
          <span
            key={run.first}
            className={styles["run"]}
            aria-hidden="true"
            style={runStyle(run)}
            onClick={() => planner.select(task.id)}
            onPointerDown={(event) => drag.begin(event, task)}
            {...shared}
          >
            <span className={styles["holes"]}>{holes(run)}</span>
          </span>
        ),
      )}
    </li>
  )
}

function Timer({ planner }: { readonly planner: Planner }) {
  const task = focusTaskOf(planner)
  if (task === undefined)
    return (
      <section className={styles["timer"]} aria-labelledby="timer-title">
        <h2 id="timer-title">Timer</h2>
        <p>Choose a task on the card or in the queue.</p>
      </section>
    )
  const running = planner.running && planner.timed?.id === task.id
  const slots = slotsOf(task.minutes)
  const punched = punchedOf(task)
  const left = timeLeft(task)
  return (
    <section
      className={styles["timer"]}
      aria-labelledby="timer-title"
      data-running={running ? "" : undefined}
    >
      <h2 id="timer-title">{running ? "Punching" : "Timer"}</h2>
      <p className={styles["timerTask"]}>{task.title}</p>
      <p className={styles["readout"]} data-long={left.text.length > 5 ? "" : undefined}>
        {left.text}
      </p>
      <p className={styles["count"]}>
        {left.over ? "over the plan. " : "left. "}
        {punched} of {slots} slots punched
      </p>
      <div className={styles["strip"]} aria-hidden="true">
        {Array.from({ length: slots }, (_, slot) => (
          <i
            key={slot}
            data-state={slot < punched ? "punched" : slot === punched ? "next" : "planned"}
          />
        ))}
      </div>
      <FocusControls planner={planner} task={task} looks={looks} iconSize={20} />
    </section>
  )
}

function Selected({
  task,
  actions,
}: {
  readonly task: Task | undefined
  readonly actions: ReadonlyArray<TaskAction>
}) {
  if (task === undefined)
    return (
      <>
        <h2 id="selected-title">Task</h2>
        <p>Nothing is selected.</p>
      </>
    )
  return (
    <>
      <h2 id="selected-title">Task</h2>
      <p className={styles["selectedTask"]}>{task.title}</p>
      <p className={styles["selectedText"]}>
        {mark(task.category)}
        {CATEGORY_LABEL[task.category]},{" "}
        {task.start === null ? length(task.minutes) : clockSpan(task.start, task.minutes)}
        {task.done ? ", done" : ""}
      </p>
      <div className={styles["actions"]}>
        {actions.map(({ key, label, Icon, run: act }) => (
          <Button key={key} onClick={act}>
            <Icon size={18} stroke={2.5} aria-hidden="true" />
            {label}
          </Button>
        ))}
      </div>
    </>
  )
}

/** A past day as a small card: yellow where it was planned, black where it was punched. */
function SmallCard({ day }: { readonly day: PastDay }) {
  const cells = day.tasks.flatMap((task) => {
    const first = (task.start - DAY_START) / STEP
    return Array.from({ length: slotsOf(task.planned) }, (_, index) => ({
      slot: first + index,
      punched: index < Math.round(task.focused / STEP),
    }))
  })
  return (
    <svg viewBox="0 0 64 144" preserveAspectRatio="none" aria-hidden="true">
      {cells.map(({ slot, punched }, index) => (
        <g
          key={slot}
          transform={`translate(${(slot % 4) * 16} ${Math.floor(slot / 4) * 8})`}
          style={{ "--slot": index } as CSSProperties}
        >
          <rect width={16} height={8} className={styles["cell"]} />
          {punched ? <rect x={4} y={2} width={8} height={4} /> : null}
        </g>
      ))}
    </svg>
  )
}

function Week({ today }: { readonly today: Date }) {
  const week = pastWeek(today)
  const totals = weekTotals(week)
  const holes = (day: PastDay) =>
    day.tasks.reduce((total, task) => total + Math.round(task.focused / STEP), 0)
  const all = week.reduce((total, day) => total + holes(day), 0)
  return (
    <main className={styles["week"]}>
      <section className={styles["pile"]} aria-labelledby="pile-title">
        <h2 id="pile-title">The past week</h2>
        <ol>
          {week.map((day) => (
            <li key={day.key}>
              <h3>
                {day.short} {day.day}
              </h3>
              <SmallCard day={day} />
              <p>
                <b>{holes(day)}</b> of {slotsOf(day.planned)} slots
              </p>
            </li>
          ))}
          <li className={styles["sum"]}>
            <h3>All 7</h3>
            <p>
              <b>{all}</b> of {slotsOf(totals.planned)} slots punched
            </p>
          </li>
        </ol>
      </section>
      <section className={styles["figures"]} aria-labelledby="figures-title">
        <h2 id="figures-title">Figures</h2>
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
                <th scope="row">{day.weekday}</th>
                <td>{clockTime(day.planned)}</td>
                <td>{clockTime(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{clockTime(totals.planned)}</td>
              <td>{clockTime(totals.focused)}</td>
              <td>
                {totals.done}/{totals.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <h2>By kind</h2>
        <ul>
          {totals.byCategory.map(({ category, focused }) => (
            <li key={category}>
              {mark(category)}
              <span>{CATEGORY_LABEL[category]}</span>
              <span>{clockTime(focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
