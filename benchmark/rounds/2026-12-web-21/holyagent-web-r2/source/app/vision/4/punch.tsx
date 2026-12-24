"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { IconCalendarPlus, IconPlayerPlayFilled, IconPlus } from "@tabler/icons-react"
import { type FormEvent, useEffect, useRef, useState } from "react"

import { FocusButtons, useTaskActions } from "../../planner/actions"
import { categoryLabel, type DayReview, type Task } from "../../planner/data"
import { useTaskDrag } from "../../planner/drag"
import { focusOn } from "../../planner/motion"
import { IconButton, Notices, PlacingBar, TaskEditor, useView } from "../../planner/parts"
import { PlannerProvider, usePlanner, useWeek } from "../../planner/planner"
import { canStart, nearestFit, secondsLeft } from "../../planner/state"
import {
  DAY_END,
  formatClock,
  formatDuration,
  formatHours,
  formatSpan,
  QUARTER,
  shortMonth,
  shortWeekday,
} from "../../planner/time"
import { DayCard, mark, punched } from "./card"
import { COMMANDS, readCommand, suggest } from "./commands"

import styles from "./punch.module.css"

type View = "day" | "week"

/** The line along the top: a short phrase adds, starts, places or stops a task. */
function CommandLine({
  line,
  setLine,
  show,
}: {
  readonly line: string
  readonly setLine: (line: string) => void
  readonly show: (view: View) => void
}) {
  const planner = usePlanner()
  const { tasks, dayStart, minute, said, root } = planner
  const [problem, setProblem] = useState<string | null>(null)
  /** What the line holds now, for a suggestion that is chosen and run in one press. */
  const latest = useRef(line)
  const input = useRef<HTMLInputElement>(null)

  const change = (next: string) => {
    latest.current = next
    setLine(next)
    setProblem(null)
  }

  useEffect(() => {
    latest.current = line
  }, [line])

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement
      if (event.key !== "/" || typing || event.metaKey || event.ctrlKey) return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener("keydown", press)
    return () => window.removeEventListener("keydown", press)
  }, [])

  const run = (event: FormEvent) => {
    event.preventDefault()
    const command = readCommand(latest.current, tasks)
    switch (command.verb) {
      case "unclear":
        setProblem(command.say)
        return
      case "add": {
        const { draft } = command
        const fits =
          draft.start === null ||
          nearestFit(tasks, { id: "", duration: draft.duration }, draft.start, 0, dayStart) !==
            undefined
        if (!fits) {
          setProblem(`${draft.duration} minutes do not fit there. Try another time`)
          return
        }
        planner.add(draft)
        break
      }
      case "place":
        planner.schedule(command.task.id, command.start)
        break
      case "start":
        if (!canStart(command.task)) {
          setProblem(`${command.task.title} is finished. Reopen it or add time first`)
          return
        }
        planner.start(command.task.id)
        break
      case "done":
        if (!command.task.done) planner.toggleDone(command.task.id)
        break
      case "queue":
        planner.unschedule(command.task.id)
        break
      case "remove":
        planner.remove(command.task.id)
        break
      case "edit":
        planner.edit(command.task)
        break
      case "pause":
        planner.pause()
        break
      case "stop":
        planner.stop()
        break
      case "undo":
        planner.undo()
        break
      case "week":
      case "day":
        show(command.verb)
    }
    change("")
    if (command.verb !== "edit") input.current?.focus()
  }

  const freeAt = (task: Task) =>
    nearestFit(tasks, task, Math.ceil(minute / QUARTER) * QUARTER, DAY_END, dayStart)

  return (
    <form className={styles["command"]} onSubmit={run} data-command="">
      <Autocomplete.Root
        items={suggest(line, tasks, freeAt)}
        value={line}
        onValueChange={change}
        mode="none"
        openOnInputClick
      >
        <label htmlFor="punch-line">Command</label>
        <Autocomplete.Input
          ref={input}
          id="punch-line"
          className={styles["line"]}
          placeholder="start slides"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <Autocomplete.Portal container={root}>
          <Autocomplete.Positioner align="start" sideOffset={3} style={{ zIndex: 60 }}>
            <Autocomplete.Popup className={styles["suggestions"]}>
              <Autocomplete.List>
                {(phrase: string) => (
                  <Autocomplete.Item key={phrase} value={phrase} className={styles["suggestion"]}>
                    {phrase}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <button type="submit" className={styles["go"]}>
        Run
      </button>
      <output className={styles["reply"]} data-problem={problem !== null || undefined}>
        {problem ?? said?.text ?? "Press / to type"}
      </output>
    </form>
  )
}

function Queue({ taskDrag }: { readonly taskDrag: ReturnType<typeof useTaskDrag> }) {
  const { waiting, select, selectedId, start, place } = usePlanner()
  if (waiting.length === 0)
    return <p className={styles["note"]}>The queue is empty. Add a task or drag one back here.</p>
  return (
    <ul>
      {waiting.map((task) => (
        <li
          key={task.id}
          className={styles["ticket"]}
          data-task={task.id}
          data-done={task.done || undefined}
          data-chosen={selectedId === task.id || undefined}
          data-lifted={taskDrag.drag?.task.id === task.id || undefined}
          onPointerDown={taskDrag.onPointerDown(task)}
        >
          <button
            type="button"
            className={styles["ticketMain"]}
            aria-pressed={selectedId === task.id}
            onClick={() => select(task.id)}
          >
            {mark(task.category)}
            <span className={styles["ticketTitle"]}>{task.title}</span>
            <span className={styles["mono"]}>
              {task.done ? "done" : `${task.duration} min`}
              <span className="sr-only">, {categoryLabel(task.category)}</span>
            </span>
          </button>
          {!task.done && (
            <span className={styles["ticketActions"]}>
              {canStart(task) && (
                <IconButton
                  type="button"
                  label={`Start focus on ${task.title}`}
                  tip={styles["tip"]}
                  onClick={() => start(task.id)}
                >
                  <IconPlayerPlayFilled size={16} aria-hidden="true" />
                </IconButton>
              )}
              <IconButton
                type="button"
                label={`Schedule ${task.title}`}
                tip={styles["tip"]}
                onClick={() => place(task.id)}
              >
                <IconCalendarPlus size={18} stroke={2.25} aria-hidden="true" />
              </IconButton>
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

function TimerPanel() {
  const { focusTask, running, timerTask } = usePlanner()
  const slots = focusTask === undefined ? 0 : focusTask.duration / QUARTER
  const count =
    focusTask === undefined ? 0 : Math.min(slots, Math.floor(focusTask.focused / 60 / QUARTER))
  return (
    <section
      className={styles["timer"]}
      data-live={running || undefined}
      aria-labelledby="punch-timer"
    >
      <h2 id="punch-timer">{running ? "Running" : timerTask === undefined ? "Timer" : "Paused"}</h2>
      <p className={styles["timerTitle"]}>{focusTask?.title ?? "No task chosen"}</p>
      <div className={styles["clock"]} role="timer" aria-label="Time left">
        {focusTask === undefined ? "00:00" : formatClock(secondsLeft(focusTask))}
      </div>
      {focusTask !== undefined && (
        <div className={styles["tally"]}>
          <span className={styles["tallySlots"]} aria-hidden="true">
            {Array.from({ length: slots }, (_, index) => (
              <span key={index}>
                <span style={{ scale: `${punched(focusTask, index)} 1` }} />
              </span>
            ))}
          </span>
          <span className={styles["mono"]}>
            {count} of {slots} slots punched
          </span>
        </div>
      )}
      <FocusButtons styles={styles} />
    </section>
  )
}

function Selected() {
  const { selected, focusTask } = usePlanner()
  const actions = useTaskActions(selected, {
    shelf: "To queue",
    without: selected?.id === focusTask?.id ? ["start"] : [],
  })
  return (
    <section className={styles["selected"]} aria-labelledby="punch-selected">
      <h2 id="punch-selected">Selected</h2>
      {selected === undefined ? (
        <p className={styles["note"]}>Choose a task on the card or in the queue.</p>
      ) : (
        <>
          <p className={styles["selectedTitle"]}>{selected.title}</p>
          <p className={styles["mono"]}>
            {mark(selected.category)} {categoryLabel(selected.category)},{" "}
            {selected.start === null
              ? `${selected.duration} min, queued`
              : formatSpan(selected.start, selected.duration)}
          </p>
          <ul className={styles["actions"]}>
            {actions.map(({ key, label, icon: Icon, run, disabled }) => (
              <li key={key}>
                <button type="button" onClick={run} disabled={disabled}>
                  <Icon size={18} stroke={2.25} aria-hidden="true" />
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

/** One day of the pile: its card in small, planned slots yellow and focused ones punched. */
function SmallCard({ day }: { readonly day: DayReview }) {
  const slots = day.tasks.flatMap((task) =>
    Array.from({ length: Math.ceil(task.planned / QUARTER) }, (_, index) => {
      const at = task.start + index * QUARTER
      return {
        key: at,
        x: ((at % 60) / QUARTER) * 12,
        y: (Math.floor(at / 60) - 6) * 6,
        punched: index < Math.round(task.focused / QUARTER),
      }
    }),
  )
  const holes = slots.filter((slot) => slot.punched).length
  return (
    <li className={styles["smallCard"]}>
      <h3>{day.today ? "Today" : `${shortWeekday(day.date)} ${day.date.getDate()}`}</h3>
      <svg viewBox="-1 -1 48 109" aria-hidden="true">
        {Array.from({ length: 72 }, (_, index) => (
          <rect
            key={index}
            className={styles["smallCell"]}
            x={(index % 4) * 12 + 3.5}
            y={Math.floor(index / 4) * 6 + 2}
            width={4}
            height={1}
          />
        ))}
        {slots.map((slot) => (
          <g key={slot.key} transform={`translate(${slot.x},${slot.y})`}>
            <rect className={styles["smallSlot"]} width={11} height={5} />
            {slot.punched && (
              <rect className={styles["smallHole"]} x={2} y={1.25} width={7} height={2.5} />
            )}
          </g>
        ))}
      </svg>
      <p className={styles["mono"]}>
        {holes}/{slots.length} <span className={styles["wide"]}>holes</span>
      </p>
    </li>
  )
}

function Week() {
  const week = useWeek()
  const total = (of: (day: DayReview) => number) => week.reduce((sum, day) => sum + of(day), 0)
  return (
    <div className={styles["week"]}>
      <section aria-labelledby="punch-pile">
        <h2 id="punch-pile">Seven cards</h2>
        <ul className={styles["pile"]}>
          {week.map((day) => (
            <SmallCard key={day.date.getTime()} day={day} />
          ))}
        </ul>
      </section>
      <section aria-labelledby="punch-figures">
        <h2 id="punch-figures">Figures</h2>
        <table className={styles["figures"]}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Share</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.map((day) => (
              <tr key={day.date.getTime()}>
                <th scope="row">
                  {day.today ? "Today" : `${shortWeekday(day.date)} ${day.date.getDate()}`}
                </th>
                <td>{formatHours(day.planned)}</td>
                <td>{formatHours(day.focused)}</td>
                <td>{Math.round((day.focused / Math.max(1, day.planned)) * 100)}%</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{formatHours(total((day) => day.planned))}</td>
              <td>{formatHours(total((day) => day.focused))}</td>
              <td>
                {Math.round(
                  (total((day) => day.focused) /
                    Math.max(
                      1,
                      total((day) => day.planned),
                    )) *
                    100,
                )}
                %
              </td>
              <td>
                {total((day) => day.done)}/{total((day) => day.tasks.length)}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
    </div>
  )
}

function App() {
  const planner = usePlanner()
  const { dayStart, date, today, placing, edit } = planner
  const [chosen, setView] = useView<View>(["day", "week"], "day")
  const show = (next: View) => {
    planner.leavePlacing()
    setView(next)
  }
  const view = placing === null ? chosen : "day"
  const [line, setLine] = useState("")
  const grid = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const taskDrag = useTaskDrag({
    minuteAt: (x, y) => {
      const box = grid.current?.getBoundingClientRect()
      if (box === undefined) return null
      const rows = (DAY_END - dayStart) / 60
      const label = Number.parseFloat(getComputedStyle(grid.current!).gridTemplateColumns)
      const across = (x - box.left - label) / (box.width - label)
      const row = Math.floor(((y - box.top) / box.height) * rows)
      if (across < -0.05 || across > 1.05 || row < 0 || row >= rows) return null
      return dayStart + row * 60 + Math.min(59, Math.max(0, across * 60))
    },
    shelf: queue,
    scroller,
    reach: 30,
    copy: () => ({ width: 210, height: 40 }),
    back: { duration: 160, easing: "steps(4, end)" },
  })
  const { drag } = taskDrag

  return (
    <>
      <div className={styles["app"]} data-busy={placing !== null || undefined}>
        <header className={styles["mast"]}>
          <div className={styles["bar"]}>
            <CommandLine line={line} setLine={setLine} show={show} />
            <nav aria-label="Views">
              <button
                type="button"
                aria-current={view === "day" || undefined}
                onClick={() => show("day")}
              >
                Day
              </button>
              <button
                type="button"
                aria-current={view === "week" || undefined}
                onClick={() => show("week")}
              >
                Week
              </button>
            </nav>
            <button type="button" className={styles["add"]} onClick={() => edit(null)}>
              <IconPlus size={18} stroke={3} aria-hidden="true" />
              Add task
            </button>
          </div>

          <div className={styles["head"]}>
            <h1>
              {shortWeekday(date)} {date.getDate()} {shortMonth(date)}
            </h1>
            <dl className={styles["totals"]}>
              <div>
                <dt>Planned</dt>
                <dd>{formatHours(today.planned)}</dd>
              </div>
              <div>
                <dt>Focused</dt>
                <dd>{formatHours(today.focused)}</dd>
              </div>
              <div>
                <dt>Done</dt>
                <dd>
                  {today.done}/{today.tasks.length}
                </dd>
              </div>
            </dl>
          </div>
        </header>

        {/* The week has nothing to press, so on a phone the keyboard scrolls it from here. */}
        {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
        <main className={styles["main"]} tabIndex={view === "week" ? 0 : undefined}>
          {view === "week" ? (
            <Week />
          ) : (
            <div className={styles["board"]}>
              <section ref={queue} className={styles["queue"]} aria-labelledby="punch-queue">
                <h2 id="punch-queue" tabIndex={-1} data-after-remove="">
                  Queue
                </h2>
                <Queue taskDrag={taskDrag} />
              </section>
              <section className={styles["commands"]} aria-labelledby="punch-commands">
                <h2 id="punch-commands">Commands</h2>
                <ul>
                  {COMMANDS.map(({ fill, sample }) => (
                    <li key={sample}>
                      <button
                        type="button"
                        onClick={() => {
                          setLine(fill)
                          focusOn("#punch-line")
                        }}
                      >
                        {sample}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
              <section className={styles["card"]} aria-labelledby="punch-card">
                <h2 id="punch-card" className="sr-only">
                  Card of the day
                </h2>
                <DayCard ref={grid} scroller={scroller} taskDrag={taskDrag} />
                <PlacingBar styles={styles} />
              </section>
              <div className={styles["side"]}>
                <TimerPanel />
                <Selected />
              </div>
            </div>
          )}
        </main>
      </div>

      {drag !== null && (
        <div ref={taskDrag.layerRef} className={styles["layer"]} aria-hidden="true">
          {mark(drag.task.category)}
          <span className={styles["ticketTitle"]}>{drag.task.title}</span>
          <span className={styles["mono"]}>{formatDuration(drag.task.duration)}</span>
        </div>
      )}
      <TaskEditor styles={styles} mark={mark} />
      <Notices styles={styles} />
    </>
  )
}

/** Vision 4: the day as a punch card. */
export function Punch() {
  return (
    <PlannerProvider className={styles["theme"]}>
      <App />
    </PlannerProvider>
  )
}
