"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Button } from "@base-ui/react/button"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarPlus,
  IconCheck,
  IconLayoutGrid,
  IconList,
  IconPlayerStopFilled,
  IconPlus,
  IconStack2,
  IconStopwatch,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { categoryOf, TODAY, WEEK } from "../../tide/data"
import {
  type CategoryId,
  DAY_START,
  formatClock,
  formatLength,
  formatSpan,
  formatTimePadded,
  HOURS,
  leftOf,
  pastTotals,
  STEP,
  type Task,
  totalsOf,
} from "../../tide/model"
import { cx, FastForward, Hidden, Messages, PlacingBar, TaskEditor } from "../../tide/parts"
import { isInside, type TaskDrag, useTaskDrag } from "../../tide/use-drag"
import { focusAction, taskActions, type Tide, useTide } from "../../tide/use-tide"
import { COMMANDS, runCommand, suggest } from "./commands"

import styles from "./punch.module.css"

const QUARTERS = [0, 15, 30, 45] as const
const pad = (value: number) => String(value).padStart(2, "0")

/** Categories are shapes, never colours: a square, a circle, a triangle, a diamond and a cross. */
const SHAPES: Readonly<Record<CategoryId, string>> = {
  deep: "M1 1H15V15H1Z",
  meet: "M8 0.5A7.5 7.5 0 1 1 8 15.5A7.5 7.5 0 1 1 8 0.5Z",
  admin: "M8 0.5L15.8 15.5H0.2Z",
  health: "M5.5 0.5H10.5V5.5H15.5V10.5H10.5V15.5H5.5V10.5H0.5V5.5H5.5Z",
  home: "M8 0L16 8L8 16L0 8Z",
}

const Shape = ({ category }: { readonly category: CategoryId }) => (
  <svg className={styles["shape"]} viewBox="0 0 16 16" aria-hidden="true">
    <path d={SHAPES[category]} />
  </svg>
)

interface Segment {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** The index in the run of the segment's first slot. */
  readonly first: number
}

/** Breaks a run of slots into one piece for each row of the card it crosses. */
const segmentsOf = (start: number, minutes: number) => {
  const segments: Array<Segment> = []
  let slot = (start - DAY_START) / STEP
  let left = minutes / STEP
  let first = 0
  while (left > 0) {
    const column = slot % 4
    const slots = Math.min(left, 4 - column)
    segments.push({ row: Math.floor(slot / 4), column, slots, first })
    slot += slots
    left -= slots
    first += slots
  }
  return segments
}

/** The piece with the most room, which carries the name. */
const longestOf = (segments: ReadonlyArray<Segment>) =>
  segments.reduce((longest, segment) => (segment.slots > longest.slots ? segment : longest))

const cellsOf = ({ row, column, slots }: Segment) =>
  ({ gridRow: row + 1, gridColumn: `${column + 2} / span ${slots}` }) as CSSProperties

const punchedOf = (task: Task) => Math.floor(task.focused / (STEP * 60) + 0.001)
const slotsOf = (task: Task) => task.minutes / STEP

type Part = "card" | "queue" | "timer" | "week"

const PARTS = [
  { id: "card", name: "Card", icon: IconLayoutGrid },
  { id: "queue", name: "Queue", icon: IconList },
  { id: "timer", name: "Timer", icon: IconStopwatch },
  { id: "week", name: "Week", icon: IconStack2 },
] as const

export function Punch() {
  const tide = useTide()
  const { store, held } = tide
  const [part, setPart] = useState<Part>("card")
  const card = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const show = (view: "day" | "week") => setPart(view === "week" ? "week" : "card")

  const locate = (x: number, y: number) => {
    if (!isInside(card.current, x, y) || card.current === null) return null
    const box = card.current.getBoundingClientRect()
    const row = Math.min(HOURS.length - 1, Math.floor(((y - box.top) / box.height) * HOURS.length))
    const column = Math.min(3, Math.floor(((x - box.left) / box.width) * 4))
    return DAY_START + row * 60 + column * STEP
  }
  const drag = useTaskDrag(store, {
    locate,
    overShelf: (x, y) => isInside(queue.current, x, y),
    onLift: () => setPart("card"),
    settle: { duration: 160, easing: "steps(4, end)" },
  })
  const week = part === "week"

  return (
    <div className={cx(styles["theme"], styles["root"])} data-part={part}>
      <header className={styles["bar"]}>
        <CommandLine tide={tide} show={show} />
        <div className={styles["switch"]}>
          <ToggleGroup
            aria-label="View"
            className={styles["views"]}
            value={[week ? "week" : "day"]}
            onValueChange={([value]) => {
              if (value !== undefined) show(value === "week" ? "week" : "day")
            }}
          >
            <Toggle value="day">Day</Toggle>
            <Toggle value="week">Week</Toggle>
          </ToggleGroup>
          <ToggleGroup
            aria-label="Part to show"
            className={styles["parts"]}
            value={[part]}
            onValueChange={([value]) => {
              if (value !== undefined) setPart(value)
            }}
          >
            {PARTS.map(({ id, name, icon: Icon }) => (
              <Toggle key={id} value={id}>
                <Icon size={18} aria-hidden="true" />
                {name}
              </Toggle>
            ))}
          </ToggleGroup>
        </div>
      </header>

      {week ? (
        <Week />
      ) : (
        <main className={styles["day"]}>
          <Queue tide={tide} drag={drag} sectionRef={queue} onSchedule={() => setPart("card")} />
          <section className={styles["center"]} aria-labelledby="punch-date">
            <Heading tide={tide} />
            <Card tide={tide} drag={drag} cardRef={card} />
            <PlacingBar tide={tide} drag={drag} locate={locate} skin={styles} verb="Punch it" />
          </section>
          <Timer tide={tide} />
          <Chosen tide={tide} onSchedule={() => setPart("card")} />
          <Guide />
        </main>
      )}
      <Strip tide={tide} />

      {held?.mode === "pointer" ? (
        <div className={styles["ghost"]} ref={drag.ghostRef} aria-hidden="true">
          <Shape category={held.task.category} />
          {held.task.title}
          <span className={styles["minutes"]}>
            {held.start === null ? `${held.task.minutes}m` : formatTimePadded(held.start)}
          </span>
        </div>
      ) : null}
      <TaskEditor
        tide={tide}
        skin={styles}
        mark={(category) => <Shape category={category} />}
        waitingName="In the queue"
        preview={(_, minutes) => (
          <div className={styles["editorSlots"]} aria-hidden="true">
            {Array.from({ length: minutes / STEP }, (_unused, index) => (
              <span key={index} />
            ))}
          </div>
        )}
      />
      <Messages tide={tide} skin={styles} />
    </div>
  )
}

function CommandLine({
  tide,
  show,
}: {
  readonly tide: Tide
  readonly show: (view: "day" | "week") => void
}) {
  const { store, state } = tide
  const [text, setText] = useState("")
  const [error, setError] = useState<string>()
  const input = useRef<HTMLInputElement>(null)

  // A slash brings the keyboard here from anywhere on the page but a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.target instanceof HTMLElement && event.target.closest("input, [role=dialog]"))
        return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
  useEffect(() => {
    const onFill = (event: Event) => {
      if (!(event instanceof CustomEvent) || typeof event.detail !== "string") return
      setText(event.detail)
      setError(undefined)
      input.current?.focus()
    }
    window.addEventListener(FILL, onFill)
    return () => window.removeEventListener(FILL, onFill)
  }, [])

  const run = () => {
    const result = runCommand(store, text, show)
    if (result === "more") {
      input.current?.focus()
      return
    }
    if (result === "done") {
      setText("")
      setError(undefined)
      return
    }
    setError(result.error)
    store.announce(result.error)
  }

  return (
    <form
      className={styles["command"]}
      onSubmit={(event) => {
        event.preventDefault()
        run()
      }}
    >
      <Autocomplete.Root
        items={suggest(text, state.tasks)}
        mode="none"
        value={text}
        onValueChange={(value) => {
          setText(value)
          setError(undefined)
        }}
      >
        <div className={styles["prompt"]}>
          <span aria-hidden="true">&gt;</span>
          <Autocomplete.Input
            ref={input}
            aria-label="Command line"
            placeholder="Type / then a command: add call Sam 30m 15:00"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            enterKeyHint="go"
          />
        </div>
        <Autocomplete.Portal>
          <Autocomplete.Positioner
            className={cx(styles["theme"], styles["suggestions"])}
            sideOffset={3}
            align="start"
          >
            <Autocomplete.Popup className={styles["suggestPopup"]}>
              <Autocomplete.List>
                {(item: string) => (
                  <Autocomplete.Item key={item} value={item} className={styles["suggestItem"]}>
                    {item}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <p className={styles["reply"]} data-error={error !== undefined} aria-hidden="true">
        {error ?? state.announcement}
      </p>
      <Button type="submit" className={styles["run"]}>
        Run
      </Button>
    </form>
  )
}

/** Tells the command line to take a line of text and the keyboard. */
const FILL = "tide-punch-fill"

function Heading({ tide }: { readonly tide: Tide }) {
  const totals = totalsOf(tide.state.tasks)
  return (
    <header className={styles["heading"]}>
      <h1 id="punch-date">
        {TODAY.short} {TODAY.date}
        <span>
          {TODAY.month} {TODAY.year}
        </span>
      </h1>
      <dl>
        <div>
          <dt>Planned</dt>
          <dd>{formatLength(totals.planned)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{formatLength(Math.floor(totals.focused))}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {totals.done} of {totals.count}
          </dd>
        </div>
      </dl>
    </header>
  )
}

function Card({
  tide,
  drag,
  cardRef,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly cardRef: React.RefObject<HTMLDivElement | null>
}) {
  const { store, state, agenda, held } = tide
  const nowMinute = state.now / 60
  const nowRow = Math.floor((nowMinute - DAY_START) / 60)
  const nowShare = ((nowMinute - DAY_START) % 60) / 60
  const preview =
    held === undefined || held.start === null ? [] : segmentsOf(held.start, held.task.minutes)
  const previewMain = preview.length === 0 ? undefined : longestOf(preview)
  return (
    <div className={styles["card"]}>
      <div className={styles["columns"]} aria-hidden="true">
        <span />
        {QUARTERS.map((quarter) => (
          <span key={quarter}>:{pad(quarter)}</span>
        ))}
      </div>
      <div className={styles["matrix"]}>
        <div className={styles["body"]} ref={cardRef} />
        {HOURS.map((hour, row) => (
          <span
            key={hour}
            className={styles["hour"]}
            data-now={row === nowRow}
            style={{ gridRow: row + 1 }}
            aria-hidden="true"
          >
            {pad(hour)}
          </span>
        ))}
        {HOURS.flatMap((hour, row) =>
          QUARTERS.map((quarter, column) => (
            <span
              key={`${hour}-${quarter}`}
              className={styles["cell"]}
              style={{ gridRow: row + 1, gridColumn: column + 2 }}
              aria-hidden="true"
            />
          )),
        )}
        <ol className={styles["runs"]} aria-label="Scheduled tasks">
          {agenda.map((task) => {
            const segments = segmentsOf(task.start, task.minutes)
            const main = longestOf(segments)
            const punched = punchedOf(task)
            const live = state.timer?.taskId === task.id
            return (
              <li
                key={task.id}
                data-held={held?.task.id === task.id ? held.mode : undefined}
                data-selected={state.selectedId === task.id}
                data-done={task.done}
                onPointerDown={drag.lift(task)}
              >
                {segments.map((segment) => (
                  <button
                    key={segment.row}
                    type="button"
                    className={styles["run-piece"]}
                    style={cellsOf(segment)}
                    data-first={segment.first === 0}
                    data-last={segment.first + segment.slots === slotsOf(task)}
                    {...(segment === main
                      ? {
                          "data-task-el": task.id,
                          "data-task-button": "",
                          "aria-pressed": state.selectedId === task.id,
                        }
                      : { tabIndex: -1, "aria-hidden": true })}
                    onClick={() => store.select(task.id)}
                  >
                    {segment === main ? (
                      <span className={styles["title"]}>
                        {task.done ? (
                          <IconCheck size={16} stroke={3.5} aria-hidden="true" />
                        ) : (
                          <Shape category={task.category} />
                        )}
                        <span>{task.title}</span>
                        <Hidden>
                          , {formatSpan(task.start, task.minutes)}, {categoryOf(task.category).name}
                          , {punched} of {slotsOf(task)} slots punched{task.done ? ", done" : ""}
                        </Hidden>
                      </span>
                    ) : null}
                    <span className={styles["holes"]}>
                      {Array.from({ length: segment.slots }, (_, index) => {
                        const slot = segment.first + index
                        return (
                          <span
                            key={slot}
                            data-punched={slot < punched}
                            data-next={live && tide.isRunning && slot === punched}
                          />
                        )
                      })}
                    </span>
                  </button>
                ))}
              </li>
            )
          })}
        </ol>
        {preview.map((segment) => (
          <span
            key={segment.row}
            className={styles["preview"]}
            style={cellsOf(segment)}
            data-overlap={held?.overlap !== undefined}
            {...(segment === previewMain ? { "data-preview": "" } : {})}
            aria-hidden="true"
          >
            {segment === previewMain && held !== undefined && held.start !== null ? (
              <span>{held.overlap === undefined ? formatTimePadded(held.start) : "Taken"}</span>
            ) : null}
          </span>
        ))}
        <span
          className={styles["now"]}
          data-live={tide.isRunning}
          style={{ gridRow: nowRow + 1, "--share": nowShare } as CSSProperties}
          aria-hidden="true"
        />
      </div>
    </div>
  )
}

function Queue({
  tide,
  drag,
  sectionRef,
  onSchedule,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly sectionRef: React.RefObject<HTMLElement | null>
  readonly onSchedule: () => void
}) {
  const { store, state, waiting, held } = tide
  return (
    <section
      className={styles["queue"]}
      ref={sectionRef}
      aria-labelledby="punch-queue"
      data-target={held?.mode === "pointer" && held.task.start !== null}
    >
      <div className={styles["panelHead"]}>
        <h2 id="punch-queue">Queue</h2>
        <span className={styles["count"]}>{waiting.filter((task) => !task.done).length}</span>
      </div>
      <ul>
        {waiting.map((task) => (
          <li
            key={task.id}
            data-task-el={task.id}
            data-held={held?.task.id === task.id ? held.mode : undefined}
            data-selected={state.selectedId === task.id}
            data-done={task.done}
            onPointerDown={drag.lift(task)}
          >
            <button
              type="button"
              data-task-button=""
              aria-pressed={state.selectedId === task.id}
              onClick={() => store.select(task.id)}
            >
              {task.done ? (
                <IconCheck size={16} stroke={3.5} aria-hidden="true" />
              ) : (
                <Shape category={task.category} />
              )}
              <Hidden>
                {categoryOf(task.category).name}
                {task.done ? ", done" : ""}:{" "}
              </Hidden>
              <span className={styles["name"]}>{task.title}</span>
              <span className={styles["minutes"]}>{task.minutes}m</span>
            </button>
            {task.done ? null : (
              <Button
                className={styles["icon"]}
                data-no-drag=""
                aria-label={`Schedule ${task.title}`}
                title="Schedule"
                onClick={() => {
                  onSchedule()
                  store.pickUp(task.id, "keys")
                }}
              >
                <IconCalendarPlus size={20} aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {waiting.length === 0 ? (
        <p className={styles["empty"]}>The queue is empty. Type add, or press Add task.</p>
      ) : null}
      <Button
        className={styles["add"]}
        data-fallback-focus=""
        onClick={() => store.openEditor(null)}
      >
        <IconPlus size={20} stroke={3} aria-hidden="true" />
        Add task
      </Button>
    </section>
  )
}

function Guide() {
  return (
    <section className={styles["guide"]} aria-labelledby="punch-guide">
      <div className={styles["panelHead"]}>
        <h2 id="punch-guide">Commands</h2>
      </div>
      <ul>
        {COMMANDS.map(({ form, does, start }) => (
          <li key={form}>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent(FILL, { detail: start }))}
            >
              <code>{form}</code>
              <span>{does}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Timer({ tide }: { readonly tide: Tide }) {
  const { store, state, focus } = tide
  const main = useRef<HTMLButtonElement>(null)
  const action = focusAction(store, state, focus)
  const slots = focus === undefined ? 0 : slotsOf(focus)
  const punched = focus === undefined ? 0 : punchedOf(focus)
  return (
    <section className={styles["timer"]} aria-labelledby="punch-timer" data-live={tide.isRunning}>
      <div className={styles["panelHead"]}>
        <h2 id="punch-timer">Timer</h2>
        <span className={styles["count"]}>
          {state.timer === null ? "Off" : state.timer.running ? "Running" : "Paused"}
        </span>
      </div>
      <p className={styles["timerTitle"]}>{focus?.title ?? "Choose a task to time"}</p>
      <p
        className={styles["digits"]}
        role="timer"
        aria-label="Time left"
        data-long={focus !== undefined && leftOf(focus) >= 3600}
      >
        {formatClock(focus === undefined ? 0 : leftOf(focus))}
      </p>
      <div className={styles["tape"]} aria-hidden="true">
        {Array.from({ length: slots }, (_, slot) => (
          <span
            key={slot}
            data-punched={slot < punched}
            data-next={tide.isRunning && slot === punched}
          />
        ))}
      </div>
      <p className={styles["tapeNote"]}>
        {punched} of {slots} slots punched
      </p>
      <div className={styles["buttons"]}>
        <Button
          ref={main}
          className={styles["primary"]}
          disabled={action.disabled}
          onClick={action.run}
        >
          <action.icon size={20} aria-hidden="true" />
          {action.label}
        </Button>
        <Button
          className={styles["quiet"]}
          disabled={state.timer === null}
          focusableWhenDisabled
          onClick={() => {
            store.stop()
            main.current?.focus()
          }}
        >
          <IconPlayerStopFilled size={18} aria-hidden="true" />
          Stop
        </Button>
        <FastForward tide={tide} className={styles["quiet"]} />
      </div>
    </section>
  )
}

function Chosen({ tide, onSchedule }: { readonly tide: Tide; readonly onSchedule: () => void }) {
  const { store, state, selected, focus } = tide
  return (
    <section className={styles["chosen"]} aria-labelledby="punch-task">
      <div className={styles["panelHead"]}>
        <h2 id="punch-task">Task</h2>
        {selected === undefined ? null : (
          <span className={styles["kind"]}>
            <Shape category={selected.category} />
            {categoryOf(selected.category).name}
          </span>
        )}
      </div>
      {selected === undefined ? (
        <p className={styles["empty"]}>Choose a task in the queue or on the card.</p>
      ) : (
        <>
          <p className={styles["chosenName"]}>{selected.title}</p>
          <p className={styles["chosenMeta"]}>
            {selected.start === null
              ? "In the queue"
              : formatSpan(selected.start, selected.minutes)}
            <span>{formatLength(selected.minutes)}</span>
          </p>
          <ul>
            {taskActions(store, state, selected, "To queue")
              .filter(({ key }) => key !== "focus" || selected.id !== focus?.id)
              .map(({ key, label, icon: Icon, run }) => (
                <li key={key}>
                  <Button
                    onClick={() => {
                      if (key === "place") onSchedule()
                      run()
                    }}
                  >
                    <Icon size={18} stroke={2.4} aria-hidden="true" />
                    {label}
                  </Button>
                </li>
              ))}
          </ul>
        </>
      )}
    </section>
  )
}

/** On a phone, the timer and its button stay in view under every part. */
function Strip({ tide }: { readonly tide: Tide }) {
  const { store, state, focus } = tide
  const action = focusAction(store, state, focus)
  return (
    <aside className={styles["strip"]} aria-label="Timer" data-live={tide.isRunning}>
      <p>
        <strong>{formatClock(focus === undefined ? 0 : leftOf(focus))}</strong>
        <span>{focus?.title ?? "No task chosen"}</span>
      </p>
      <Button className={styles["primary"]} disabled={action.disabled} onClick={action.run}>
        {action.label}
      </Button>
    </aside>
  )
}

const DAYS = WEEK.map((day) => ({
  ...day,
  ...pastTotals(day.tasks),
  holes: day.tasks.reduce((sum, task) => sum + Math.floor(task.focused / STEP), 0),
}))
const ALL = pastTotals(WEEK.flatMap((day) => day.tasks))

function Week() {
  const [open, setOpen] = useState(3)
  const day = DAYS[open]
  return (
    <main className={styles["week"]}>
      <h1 className={styles["weekTitle"]}>
        Last week<span>14 to 20 December</span>
      </h1>
      <div className={styles["pile"]}>
        {DAYS.map((entry, index) => (
          <button
            key={entry.date}
            type="button"
            className={styles["mini"]}
            aria-pressed={index === open}
            onClick={() => setOpen(index)}
          >
            <span className={styles["miniHead"]}>
              <strong>
                {entry.short} {entry.date}
              </strong>
              <span>
                {entry.holes}
                <Hidden> slots punched</Hidden>
              </span>
            </span>
            <span className={styles["miniCard"]} aria-hidden="true">
              {entry.tasks.flatMap((task) =>
                Array.from({ length: task.minutes / STEP }, (_, slot) => {
                  const at = (task.start - DAY_START) / STEP + slot
                  return (
                    <span
                      key={`${task.title}-${slot}`}
                      data-punched={slot < Math.floor(task.focused / STEP)}
                      style={{ gridRow: Math.floor(at / 4) + 1, gridColumn: (at % 4) + 1 }}
                    />
                  )
                }),
              )}
            </span>
          </button>
        ))}
      </div>
      <div className={styles["figures"]}>
        <table>
          <caption>Hours planned and focused, and tasks done</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {DAYS.map((entry, index) => (
              <tr key={entry.date} data-open={index === open}>
                <th scope="row">{entry.short}</th>
                <td>{formatLength(entry.planned)}</td>
                <td>{formatLength(entry.focused)}</td>
                <td>
                  {entry.done}/{entry.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              <td>{formatLength(ALL.planned)}</td>
              <td>{formatLength(ALL.focused)}</td>
              <td>
                {ALL.done}/{ALL.count}
              </td>
            </tr>
          </tfoot>
        </table>
        {day === undefined ? null : (
          <section className={styles["dayTasks"]} aria-labelledby="punch-day">
            <div className={styles["panelHead"]}>
              <h2 id="punch-day">
                {day.weekday} {day.date}
              </h2>
            </div>
            <ul>
              {day.tasks.map((task) => (
                <li key={task.title}>
                  <Shape category={task.category} />
                  <Hidden>{categoryOf(task.category).name}: </Hidden>
                  <span className={styles["name"]}>{task.title}</span>
                  <span className={styles["minutes"]}>
                    {task.focused}/{task.minutes}m
                  </span>
                  <span className={styles["state"]}>{task.done ? "Done" : "Open"}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  )
}
