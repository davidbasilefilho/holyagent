"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarWeek,
  IconCheck,
  IconCornerDownLeft,
  IconGridDots,
  IconPlus,
  IconStack2,
  IconStopwatch,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from "react"

import {
  Announcer,
  FocusControls,
  Grip,
  InBrowser,
  NoticeStrip,
  PickedStrip,
  PlacingBar,
  TaskActions,
  TaskFacts,
} from "../../../components/parts"
import { TaskDialog, useEditing } from "../../../components/task-dialog"
import { useDrag } from "../../../lib/drag"
import { type Category, CATEGORY_NAMES, type Task } from "../../../lib/example-data"
import { calm, useFlip } from "../../../lib/motion"
import {
  agendaOf,
  focusedSeconds,
  type Planner,
  type PlannerState,
  secondsLeft,
  todayAsPast,
  totalsOf,
  useNow,
  usePlanner,
  useView,
  waitingOf,
} from "../../../lib/planner"
import {
  clock,
  countdown,
  dateParts,
  DAY_LENGTH,
  DAY_START,
  duration,
  hoursMinutes,
  minuteOf,
  QUARTER,
  span,
} from "../../../lib/time"
import { EXAMPLES, type Reply, run, suggest } from "./command"
import { Pile } from "./pile"
import { Shape } from "./shape"

import styles from "./punch.module.css"

const grotesque = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  variable: "--font-grotesque",
})
const typewriter = localFont({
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
  variable: "--font-typewriter",
})
const theme = `${styles["theme"] ?? ""} ${grotesque.variable} ${typewriter.variable}`

const ROWS = DAY_LENGTH / 60
const HOURS = Array.from({ length: ROWS }, (_, row) => DAY_START + row * 60)
const QUARTERS = [0, 15, 30, 45]

type View = "card" | "queue" | "timer" | "week"

interface Run {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** Which slot of the task the run starts with. */
  readonly first: number
}

/** The runs of cells a task takes: one for each hour it touches. */
const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const runs: Array<Run> = []
  const from = (start - DAY_START) / QUARTER
  const to = from + minutes / QUARTER
  for (let slot = from; slot < to;) {
    const row = Math.floor(slot / 4)
    const end = Math.min(to, (row + 1) * 4)
    runs.push({ row, column: slot % 4, slots: end - slot, first: slot - from })
    slot = end
  }
  return runs
}

const place = ({ row, column, slots }: Run): CSSProperties => ({
  top: `${(row / ROWS) * 100}%`,
  left: `${column * 25}%`,
  width: `${slots * 25}%`,
  height: `${100 / ROWS}%`,
})

function Holes({
  state,
  task,
  part,
}: {
  readonly state: PlannerState
  readonly task: Task
  readonly part: Run
}) {
  const running = state.timer.id === task.id && state.timer.since !== null
  const punched = focusedSeconds(task, state.timer, useNow(running ? 1000 : 60_000)) / 60 / QUARTER
  return (
    <span className={styles.holes} aria-hidden="true">
      {Array.from({ length: part.slots }, (_, index) => {
        const slot = part.first + index
        const hole =
          punched >= slot + 1 ? "punched" : running && punched >= slot ? "punching" : undefined
        return <span key={slot} data-hole={hole} />
      })}
    </span>
  )
}

/** The slots of the task on the timer, each with its fifteen minutes, punched one after another. */
function Slots({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  const running = state.timer.id === task.id && state.timer.since !== null
  const minutes = focusedSeconds(task, state.timer, useNow(1000)) / 60
  const slots = task.minutes / QUARTER
  const whole = Math.floor(minutes / QUARTER)
  return (
    <>
      <p className={styles.count}>
        <strong>
          {whole}/{slots}
        </strong>{" "}
        slots punched
      </p>
      <div className={styles.slots} aria-hidden="true">
        {Array.from({ length: slots }, (_, slot) => (
          <span key={slot} data-punched={slot < whole || undefined}>
            {slot >= whole &&
              Array.from({ length: QUARTER }, (_minute, minute) => {
                const at = slot * QUARTER + minute
                return (
                  <i
                    key={at}
                    data-hole={
                      minutes >= at + 1
                        ? "punched"
                        : running && minutes >= at
                          ? "punching"
                          : undefined
                    }
                  />
                )
              })}
          </span>
        ))}
      </div>
    </>
  )
}

function Digits({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  const text = countdown(secondsLeft(task, state.timer, useNow(250)))
  return (
    <p className={styles.digits} data-long={text.length > 5 || undefined} role="timer">
      {text}
    </p>
  )
}

function Totals({ state }: { readonly state: PlannerState }) {
  const now = useNow(state.timer.since === null ? 60_000 : 1000)
  const { planned, focused, done, count } = totalsOf(todayAsPast(state, now))
  return (
    <dl className={styles.totals}>
      <div>
        <dt>Plan</dt>
        <dd>{hoursMinutes(planned)}</dd>
      </div>
      <div>
        <dt>Punched</dt>
        <dd>{hoursMinutes(Math.floor(focused))}</dd>
      </div>
      <div>
        <dt>Done</dt>
        <dd>
          {done}/{count}
        </dd>
      </div>
    </dl>
  )
}

/** Where the present moment is on the card: a notch in its row. */
function NowNotch() {
  const now = minuteOf(useNow(1000)) - DAY_START
  if (now < 0) return null
  return (
    <span
      className={styles.now}
      aria-hidden="true"
      style={{
        top: `${(Math.floor(now / 60) / ROWS) * 100}%`,
        left: `${((now % 60) / 60) * 100}%`,
        height: `${100 / ROWS}%`,
      }}
    />
  )
}

function CommandLine({
  planner,
  state,
  show,
  line,
  setLine,
}: {
  readonly planner: Planner
  readonly state: PlannerState
  readonly show: (view: "card" | "week") => void
  readonly line: string
  readonly setLine: (line: string) => void
}) {
  const [reply, setReply] = useState<Reply | null>(null)
  const input = useId()
  return (
    <form
      className={styles.command}
      onSubmit={(event) => {
        event.preventDefault()
        const answer = run(planner, line, show)
        setReply(answer)
        if (answer.failed) planner.say(answer.text)
        else setLine("")
      }}
    >
      <Autocomplete.Root
        items={suggest(state.tasks, line)}
        value={line}
        onValueChange={(value) => setLine(value)}
        mode="none"
      >
        <div className={styles.prompt}>
          <label htmlFor={input}>Command</label>
          <Autocomplete.Input
            id={input}
            data-command=""
            placeholder="add Water the plants 15m at 17:00"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
          />
        </div>
        <Autocomplete.Portal>
          <Autocomplete.Positioner
            sideOffset={3}
            align="start"
            className={`${theme} ${styles.over}`}
          >
            <Autocomplete.Popup className={styles.suggestions}>
              <Autocomplete.List>
                {(item: string) => (
                  <Autocomplete.Item key={item} value={item} className={styles.suggestion}>
                    {item}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <button type="submit" className={styles.enter}>
        <IconCornerDownLeft aria-hidden="true" size={20} stroke={2.5} />
        Run
      </button>
      <p className={styles.reply} data-failed={reply?.failed || undefined}>
        {reply?.text ?? "Ready"}
      </p>
    </form>
  )
}

const shape = (category: Category): ReactNode => <Shape category={category} />

function Page() {
  const { planner, state } = usePlanner()
  const editing = useEditing()
  const [view, setView] = useView<View>(state, { day: "card", waiting: "queue" })
  const [picked, setPicked] = useState(false)
  const [line, setLine] = useState("")
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const matrix = useRef<HTMLDivElement>(null)

  useFlip(root, planner, {
    duration: 180,
    easing: "steps(4, jump-start)",
    enter: { opacity: 0 },
  })

  const slotAt = ({ x, y }: { readonly x: number; readonly y: number }) => {
    const box = matrix.current?.getBoundingClientRect()
    if (box === undefined || x < box.left - 48 || x > box.right + 8) return null
    if (y < box.top || y > box.bottom) return null
    const row = Math.min(ROWS - 1, Math.floor(((y - box.top) / box.height) * ROWS))
    const column = Math.min(3, Math.max(0, Math.floor(((x - box.left) / box.width) * 4)))
    return DAY_START + row * 60 + column * QUARTER
  }
  const { lift, grab, ghost } = useDrag({
    planner,
    scroller,
    onLift: () => setView((current) => (current === "queue" ? "card" : current)),
    minuteAt: ({ pointer }) => slotAt(pointer),
  })

  // A card taller than its place opens at the present hour.
  useEffect(() => {
    const area = scroller.current
    if (view !== "card" || area === null) return
    const row = (minuteOf(Date.now()) - DAY_START) / 60
    area.scrollTo({
      top: (row / ROWS) * area.scrollHeight - area.clientHeight * 0.3,
      behavior: "instant",
    })
  }, [view])
  const placed = state.placing?.start
  useEffect(() => {
    if (placed === undefined) return
    const area = scroller.current
    area?.scrollTo({
      top: ((placed - DAY_START) / DAY_LENGTH) * area.scrollHeight - area.clientHeight * 0.3,
      behavior: calm() ? "instant" : "auto",
    })
  }, [placed])

  const agenda = agendaOf(state.tasks)
  const waiting = waitingOf(state.tasks)
  const selected = state.tasks.find(({ id }) => id === state.selected)
  const focus = state.tasks.find(({ id }) => id === state.timer.id) ?? selected
  const running = state.timer.since !== null
  const date = dateParts(planner.today)
  const pick = (id: string) => {
    planner.select(id)
    setPicked(true)
  }
  const placing = state.tasks.find(({ id }) => id === state.placing?.id)
  const landing =
    lift?.start != null
      ? { start: lift.start, minutes: lift.task.minutes, blocked: lift.blocked }
      : state.placing !== null && placing !== undefined
        ? { start: state.placing.start, minutes: placing.minutes, blocked: null }
        : null

  return (
    <div ref={root} className={`${styles.page} ${theme}`} data-view={view}>
      <header className={styles.top}>
        <CommandLine planner={planner} state={state} show={setView} line={line} setLine={setLine} />
        <ToggleGroup
          aria-label="View"
          className={styles.views}
          value={[view]}
          onValueChange={([next]) => {
            if (next !== undefined) setView(next as View)
          }}
        >
          <Toggle value="card" data-main={view !== "week" || undefined}>
            <IconGridDots aria-hidden="true" size={20} stroke={2.5} />
            Card
          </Toggle>
          <Toggle value="queue" className={styles.narrow}>
            <IconStack2 aria-hidden="true" size={20} stroke={2.5} />
            Queue
          </Toggle>
          <Toggle value="timer" className={styles.narrow}>
            <IconStopwatch aria-hidden="true" size={20} stroke={2.5} />
            {focus !== undefined && state.timer.id === focus.id ? (
              <TabTime state={state} task={focus} />
            ) : (
              "Timer"
            )}
          </Toggle>
          <Toggle value="week">
            <IconCalendarWeek aria-hidden="true" size={20} stroke={2.5} />
            Week
          </Toggle>
        </ToggleGroup>
      </header>

      <main className={styles.main}>
        <h1 className={styles.hidden}>
          {date.weekday} {date.day} {date.month}
        </h1>
        {view === "week" ? (
          <Pile planner={planner} state={state} />
        ) : (
          <div className={styles.board}>
            <div className={styles.center}>
              <div className={styles.banner}>
                <p className={styles.date} aria-hidden="true">
                  {date.weekdayShort} {date.day}
                  <span>{date.month}</span>
                </p>
                <Totals state={state} />
              </div>
              <section className={styles.card} aria-label="Card of the day">
                <div className={styles.columnHeads} aria-hidden="true">
                  <span />
                  {QUARTERS.map((minute) => (
                    <span key={minute}>:{String(minute).padStart(2, "0")}</span>
                  ))}
                </div>
                <div ref={scroller} className={styles.scroller}>
                  <div className={styles.sheet}>
                    <div className={styles.rowHeads} aria-hidden="true">
                      {HOURS.map((minute) => (
                        <span key={minute}>{clock(minute).slice(0, 2)}</span>
                      ))}
                    </div>
                    <div
                      ref={matrix}
                      className={styles.matrix}
                      data-placing={state.placing !== null || undefined}
                      onPointerUp={(event) => {
                        const at = state.placing
                        const slot = slotAt({ x: event.clientX, y: event.clientY })
                        if (at !== null && slot !== null) planner.schedule(at.id, slot)
                      }}
                    >
                      <ol aria-label="Scheduled tasks">
                        {agenda.map((task) => {
                          const runs = runsOf(task.start, task.minutes)
                          const named = runs.reduce((wide, one) =>
                            one.slots > wide.slots ? one : wide,
                          )
                          return (
                            <li
                              key={task.id}
                              data-selected={task.id === state.selected || undefined}
                              data-lifted={task.id === lift?.task.id || undefined}
                            >
                              {runs.map((part) => (
                                <div
                                  key={part.first}
                                  className={styles.run}
                                  style={place(part)}
                                  data-flip={task.id}
                                  data-scope={`card-${part.first}`}
                                  data-more={part !== runs.at(-1) || undefined}
                                  onPointerDown={grab(task)}
                                >
                                  {part === named ? (
                                    <button
                                      type="button"
                                      data-task={task.id}
                                      data-grip={task.id === state.selected ? "" : undefined}
                                      data-single={part.slots === 1 || undefined}
                                      aria-pressed={task.id === state.selected}
                                      onClick={() => {
                                        if (state.placing === null) pick(task.id)
                                      }}
                                    >
                                      {task.done ? (
                                        <IconCheck aria-hidden="true" size={16} stroke={4} />
                                      ) : (
                                        <Shape category={task.category} />
                                      )}
                                      <span
                                        className={styles.name}
                                        data-done={task.done || undefined}
                                      >
                                        {task.title}
                                      </span>
                                      <TaskFacts task={task} />
                                    </button>
                                  ) : (
                                    <span className={styles.rest}>
                                      <Shape category={task.category} />
                                    </span>
                                  )}
                                  <Holes state={state} task={task} part={part} />
                                </div>
                              ))}
                            </li>
                          )
                        })}
                      </ol>
                      <NowNotch />
                      {landing !== null &&
                        runsOf(landing.start, landing.minutes).map((part) => (
                          <div
                            key={part.first}
                            className={styles.landing}
                            data-blocked={landing.blocked !== null || undefined}
                            style={place(part)}
                            aria-hidden="true"
                          >
                            {part.first === 0 && (
                              <span>
                                {landing.blocked === null
                                  ? clock(landing.start)
                                  : `Taken: ${landing.blocked.title}`}
                              </span>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </section>
            </div>

            <div className={styles.side}>
              <section
                className={styles.queue}
                aria-labelledby="queue-title"
                data-home=""
                data-over={lift?.home || undefined}
              >
                <div className={styles.strip}>
                  <h2 id="queue-title">Queue {waiting.length}</h2>
                  <button type="button" data-add="" onClick={editing.add}>
                    <IconPlus aria-hidden="true" size={18} stroke={3} />
                    Add task
                  </button>
                </div>
                {waiting.length === 0 && <p className={styles.empty}>The queue is empty.</p>}
                <ul>
                  {waiting.map((task) => (
                    <li
                      key={task.id}
                      data-flip={task.id}
                      data-scope="queue"
                      data-selected={task.id === state.selected || undefined}
                      data-lifted={task.id === lift?.task.id || undefined}
                      onPointerDown={grab(task)}
                    >
                      <button
                        type="button"
                        data-task={task.id}
                        className={styles.pick}
                        aria-pressed={task.id === state.selected}
                        onClick={() => pick(task.id)}
                      >
                        <Shape category={task.category} />
                        <span className={styles.name} data-done={task.done || undefined}>
                          {task.title}
                        </span>
                        <span className={styles.mono}>{hoursMinutes(task.minutes)}</span>
                      </button>
                      <Grip planner={planner} task={task} />
                    </li>
                  ))}
                </ul>
              </section>
              <section className={styles.commands} aria-labelledby="commands-title">
                <h2 id="commands-title" className={styles.strip}>
                  Commands
                </h2>
                <ul>
                  {EXAMPLES.map(({ text, says }) => (
                    <li key={text}>
                      <button
                        type="button"
                        onClick={() => {
                          setLine(text)
                          document.querySelector<HTMLElement>("[data-command]")?.focus()
                        }}
                      >
                        <code>{text}</code>
                        <span>{says}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <div className={styles.side} data-right="">
              <section
                className={styles.timer}
                aria-labelledby="timer-title"
                data-running={running || undefined}
              >
                <h2 id="timer-title" className={styles.strip}>
                  Timer
                </h2>
                {focus === undefined ? (
                  <p className={styles.empty}>Pick a task, then start the timer.</p>
                ) : (
                  <div className={styles.inner}>
                    <Digits state={state} task={focus} />
                    <h3>{focus.title}</h3>
                    <Slots state={state} task={focus} />
                    <FocusControls planner={planner} state={state} task={focus} />
                  </div>
                )}
              </section>
              <section className={styles.selected} aria-labelledby="selected-title">
                <h2 id="selected-title" className={styles.strip}>
                  Selected
                </h2>
                {selected === undefined ? (
                  <p className={styles.empty}>Nothing is selected.</p>
                ) : (
                  <div className={styles.inner}>
                    <h3>{selected.title}</h3>
                    <dl className={styles.facts}>
                      <div>
                        <dt>Kind</dt>
                        <dd>
                          <Shape category={selected.category} /> {CATEGORY_NAMES[selected.category]}
                        </dd>
                      </div>
                      <div>
                        <dt>Slots</dt>
                        <dd>
                          {selected.start === null
                            ? `${duration(selected.minutes)}, in the queue`
                            : span(selected.start, selected.minutes)}
                        </dd>
                      </div>
                    </dl>
                    <TaskActions
                      planner={planner}
                      state={state}
                      task={selected}
                      onEdit={editing.edit}
                      back="Queue"
                      withFocus={selected.id !== focus?.id}
                    />
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </main>

      <div className={styles.foot}>
        <NoticeStrip planner={planner} state={state} />
        <PlacingBar planner={planner} state={state} axis="x" />
        {picked && selected !== undefined && state.placing === null && lift === null && (
          <div className={styles.picked}>
            <PickedStrip
              planner={planner}
              state={state}
              task={selected}
              onEdit={editing.edit}
              back="Queue"
              onClose={() => setPicked(false)}
            />
          </div>
        )}
      </div>
      {lift !== null && (
        <div
          ref={ghost}
          className={styles.ghost}
          style={{ "--slots": Math.min(4, lift.task.minutes / QUARTER) } as CSSProperties}
        >
          <Shape category={lift.task.category} />
          <span className={styles.name}>{lift.task.title}</span>
        </div>
      )}
      <TaskDialog
        planner={planner}
        state={state}
        editing={editing.editing}
        open={editing.open}
        onClose={editing.close}
        theme={theme}
        mark={shape}
        waiting="In the queue"
      />
      <Announcer state={state} />
    </div>
  )
}

function TabTime({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  return <>{countdown(secondsLeft(task, state.timer, useNow(250)))}</>
}

/** Vision 4, Punch: the day as a punch card. */
export function Punch() {
  return (
    <InBrowser
      fallback={
        <main className={`${styles.wait} ${theme}`}>
          <h1>Tide</h1>
          <p>Opening today</p>
        </main>
      }
    >
      <Page />
    </InBrowser>
  )
}
