"use client"

import { Button } from "@base-ui/react/button"
import { Input } from "@base-ui/react/input"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCheck,
  IconCircleFilled,
  IconDiamondsFilled,
  IconGripVertical,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconPlusFilled,
  IconSquareFilled,
  IconTableImport,
  IconTriangleFilled,
} from "@tabler/icons-react"
import {
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react"

import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  type DayRecord,
  type Task,
  TODAY,
} from "../../../lib/tide/data"
import { previewOf, useRevealPlacing, useTaskDrag } from "../../../lib/tide/drag"
import {
  composeStyles,
  type Editing,
  FastClock,
  focusUndo,
  NoticeStrip,
  PlacingBar,
  PlanProgress,
  type Styles,
  TaskDialog,
} from "../../../lib/tide/parts"
import { type Planner, useHashView, usePlanner } from "../../../lib/tide/planner"
import {
  byStart,
  clockTime,
  countdown,
  duration,
  hoursFigure,
  remainingOf,
  type ScheduledTask,
  SLOT,
  spanOf,
  totalsOf,
  weekTotals,
} from "../../../lib/tide/time"
import { EXAMPLES, readCommand } from "./command"

import vision from "./punch.module.css"

const ROWS = (DAY_END - DAY_START) / 60
const HOURS = Array.from({ length: ROWS }, (_, index) => DAY_START + index * 60)
const QUARTERS = [0, 15, 30, 45] as const

const SHAPES = {
  make: IconSquareFilled,
  people: IconCircleFilled,
  admin: IconTriangleFilled,
  learn: IconDiamondsFilled,
  self: IconPlusFilled,
} as const

const shape = (category: CategoryId) => {
  const Shape = SHAPES[category]
  return <Shape aria-hidden="true" size={12} />
}

/** A run of slots within one row of the card. */
interface Segment {
  readonly row: number
  readonly column: number
  readonly length: number
  /** The first slot's place in the task. */
  readonly offset: number
}

/** Breaks a span into its runs, one for each hour it touches. */
const segmentsOf = (start: number, minutes: number): ReadonlyArray<Segment> => {
  const first = (start - DAY_START) / SLOT
  const last = first + minutes / SLOT
  const rows = Array.from(
    { length: Math.ceil(last / 4) - Math.floor(first / 4) },
    (_, index) => Math.floor(first / 4) + index,
  )
  return rows.map((row) => {
    const from = Math.max(first, row * 4)
    return {
      row,
      column: from - row * 4,
      length: Math.min(last, row * 4 + 4) - from,
      offset: from - first,
    }
  })
}

const placeOf = ({ row, column, length }: Segment) => ({
  top: `${(row / ROWS) * 100}%`,
  left: `${column * 25}%`,
  width: `${length * 25}%`,
  height: `${100 / ROWS}%`,
})

const slotsOf = (task: Task) => task.minutes / SLOT
const punchedOf = (task: Task) =>
  Math.min(slotsOf(task), Math.floor(task.focused / 60 / SLOT + 0.001))

/** How far the slot being punched has come, in the five hard steps its hole is cut in. */
const stepOf = (task: Task, slot: number) => {
  const minutes = task.focused / 60 - slot * SLOT
  return minutes >= SLOT ? 5 : Math.max(0, Math.floor(minutes / 3))
}

type Source = ReturnType<typeof useTaskDrag>["source"]

const Run = ({
  task,
  planner,
  source,
  onGrab,
  dragging,
  styles,
}: {
  readonly task: ScheduledTask
  readonly planner: Planner
  readonly source: Source
  readonly onGrab: (slot: number) => void
  readonly dragging: boolean
  readonly styles: Styles
}) => {
  const { selected, dispatch } = planner
  const segments = segmentsOf(task.start, task.minutes)
  const longest = Math.max(...segments.map((segment) => segment.length))
  const titled = segments.findIndex((segment) => segment.length === longest)
  const select = () => dispatch({ type: "select", id: task.id })
  return (
    <li data-selected={selected?.id === task.id || undefined} data-dragging={dragging || undefined}>
      {segments.map((segment, index) => {
        const drag = source(task, true)
        const pointer = {
          onPointerDown: (event: PointerEvent<Element>) => {
            const box = event.currentTarget.getBoundingClientRect()
            const slot = Math.floor(((event.clientX - box.left) / box.width) * segment.length)
            onGrab(segment.offset + slot)
            drag.onPointerDown(event)
          },
        }
        const holes = (
          <span className={styles.holes} aria-hidden="true">
            {Array.from({ length: segment.length }, (_, slot) => (
              <span key={slot} data-step={stepOf(task, segment.offset + slot)} />
            ))}
          </span>
        )
        const shared = {
          className: styles.run,
          style: { ...placeOf(segment), animationDelay: `${index * 50}ms` },
          "data-grip": "",
          "data-done": task.done || undefined,
        }
        return index === titled ? (
          <Button
            key={index}
            {...shared}
            {...pointer}
            data-day-task={task.id}
            data-focus-task={task.id}
            aria-pressed={selected?.id === task.id}
            onClick={select}
          >
            {holes}
            <span className={styles.runLabel}>
              {task.done ? (
                <IconCheck aria-hidden="true" size={14} stroke={4} />
              ) : (
                shape(task.category)
              )}
              <span className={styles.runTitle}>{task.title}</span>
              <span className={styles.srOnly}>
                {`, ${spanOf(task.start, task.minutes)}, ${categoryName(task.category)}, ${punchedOf(task)} of ${slotsOf(task)} slots punched${task.done ? ", done" : ""}`}
              </span>
            </span>
          </Button>
        ) : (
          <div key={index} {...shared} {...pointer} {...{ onClick: select }}>
            {holes}
          </div>
        )
      })}
    </li>
  )
}

const CommandLine = ({
  planner,
  onView,
  onEdit,
  styles,
  inputRef,
}: {
  readonly planner: Planner
  readonly onView: (view: "day" | "week") => void
  readonly onEdit: (task: Task) => void
  readonly styles: Styles
  readonly inputRef: React.RefObject<HTMLInputElement | null>
}) => {
  const { state, dispatch, find } = planner
  const [text, setText] = useState("")
  const [history, setHistory] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target
      if (event.key !== "/" || (target instanceof HTMLElement && target.matches("input"))) return
      event.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [inputRef])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (text.trim() === "") return
    const outcome = readCommand(text, state.tasks, state.selectedId)
    if (outcome.do === "act") for (const action of outcome.actions) dispatch(action)
    else if (outcome.do === "view") onView(outcome.view)
    else {
      const task = find(outcome.id)
      if (task !== null) onEdit(task)
    }
    // A phrase that failed stays, so it can be corrected instead of typed again.
    const failed =
      outcome.do === "act" &&
      outcome.actions.some((action) => action.type === "say" && action.tone === "error")
    if (failed) return
    setHistory([text, ...history].slice(0, 20))
    setBack(0)
    setText("")
  }

  const recall = (event: KeyboardEvent) => {
    const next = event.key === "ArrowUp" ? back + 1 : event.key === "ArrowDown" ? back - 1 : null
    if (next === null || next < 0 || next > history.length) return
    event.preventDefault()
    setBack(next)
    setText(history[next - 1] ?? "")
  }

  return (
    <form className={styles.command} onSubmit={submit}>
      <label htmlFor="command">Command</label>
      <Input
        ref={inputRef}
        id="command"
        className={styles.commandInput}
        value={text}
        onValueChange={setText}
        onKeyDown={recall}
        placeholder="add call the bank 30m #admin @16:00"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="go"
      />
      <Button type="submit" className={styles.run2}>
        Run
      </Button>
    </form>
  )
}

const TimerPanel = ({
  planner,
  styles,
}: {
  readonly planner: Planner
  readonly styles: Styles
}) => {
  const { state, dispatch, focusTask: task } = planner
  const status = state.timer?.status
  const running = status === "running"
  const ended = status === "ended"
  return (
    <section className={styles.timer} aria-labelledby="timer-title">
      <h2 id="timer-title" className={styles.head}>
        Timer
        <span>
          {running ? "Punching" : ended ? "Time is up" : status === "paused" ? "Paused" : "Idle"}
        </span>
      </h2>
      <div className={styles.timerBody}>
        <p className={styles.timerTask}>{task?.title ?? "No task selected"}</p>
        <p className={styles.numerals} role="timer" aria-label="Time left">
          {task === null ? "00:00" : countdown(remainingOf(task))}
        </p>
        <PlanProgress task={task} className={styles.slots}>
          <span className={styles.slotText}>
            {task === null
              ? "Select a task on the card"
              : `${punchedOf(task)} of ${slotsOf(task)} slots punched`}
          </span>
          <span className={styles.slotRow} aria-hidden="true">
            {task === null
              ? null
              : Array.from({ length: slotsOf(task) }, (_, slot) => (
                  <span key={slot} className={styles.slot}>
                    <span data-step={stepOf(task, slot)} />
                  </span>
                ))}
          </span>
        </PlanProgress>
        <div className={styles.timerActions}>
          <Button
            className={styles.primary}
            data-running={running || undefined}
            disabled={task === null}
            focusableWhenDisabled
            onClick={() => {
              if (task === null) return
              dispatch(
                running
                  ? { type: "pause" }
                  : ended
                    ? { type: "extend" }
                    : { type: "start", id: task.id },
              )
            }}
          >
            {running ? (
              <IconPlayerPauseFilled aria-hidden="true" size={18} />
            ) : ended ? (
              <IconPlus aria-hidden="true" size={18} stroke={3} />
            ) : (
              <IconPlayerPlayFilled aria-hidden="true" size={18} />
            )}
            {running ? "Pause" : ended ? "1 slot more" : status === "paused" ? "Resume" : "Start"}
          </Button>
          <Button
            className={styles.secondary}
            disabled={state.timer === null}
            focusableWhenDisabled
            onClick={() => dispatch({ type: "stop" })}
          >
            <IconPlayerStopFilled aria-hidden="true" size={18} />
            Stop
          </Button>
        </div>
        <FastClock planner={planner} styles={styles} />
      </div>
    </section>
  )
}

const SelectedPanel = ({
  planner,
  onEdit,
  styles,
}: {
  readonly planner: Planner
  readonly onEdit: (task: Task) => void
  readonly styles: Styles
}) => {
  const { selected: task, dispatch, state } = planner
  return (
    <section className={styles.selected} aria-labelledby="selected-title">
      <h2 id="selected-title" className={styles.head}>
        Selected
      </h2>
      {task === null ? (
        <p className={styles.empty}>Nothing selected. Click a task on the card or in the queue.</p>
      ) : (
        <>
          <div className={styles.selectedBody}>
            <h3>{task.title}</h3>
            <p>
              {shape(task.category)}
              {categoryName(task.category)}
              <span>
                {task.start === null ? duration(task.minutes) : spanOf(task.start, task.minutes)}
              </span>
            </p>
          </div>
          <div className={styles.keys}>
            <Button onClick={() => dispatch({ type: "toggleDone", id: task.id })}>
              {task.done ? "Reopen" : "Done"}
            </Button>
            <Button onClick={() => onEdit(task)}>Edit</Button>
            <Button onClick={() => dispatch({ type: "beginPlacing", id: task.id })}>
              {task.start === null ? "Place" : "Move"}
            </Button>
            <Button
              disabled={task.start === null}
              focusableWhenDisabled
              onClick={() => dispatch({ type: "unschedule", id: task.id })}
            >
              To queue
            </Button>
            <Button
              onClick={() => {
                dispatch({ type: "remove", id: task.id })
                focusUndo()
              }}
            >
              Remove
            </Button>
            <Button
              disabled={state.timer === null || state.timer.taskId === task.id}
              focusableWhenDisabled
              onClick={() => dispatch({ type: "start", id: task.id })}
            >
              Switch to it
            </Button>
          </div>
        </>
      )}
    </section>
  )
}

const MiniCard = ({ record, styles }: { readonly record: DayRecord; readonly styles: Styles }) => {
  const totals = totalsOf(record.tasks)
  const holes = byStart(record.tasks).reduce((sum, task) => sum + punchedOf(task), 0)
  return (
    <figure className={styles.mini}>
      <figcaption>
        <strong>
          {record.short} {record.date}
        </strong>
        <span>{holes} holes</span>
      </figcaption>
      <svg viewBox="0 0 160 216" preserveAspectRatio="none" aria-hidden="true">
        {HOURS.flatMap((_, row) =>
          QUARTERS.map((quarter, column) => (
            <rect
              key={`${row}-${quarter}`}
              className={styles.miniSlot}
              x={column * 40 + 18}
              y={row * 12 + 5}
              width={4}
              height={2}
            />
          )),
        )}
        {byStart(record.tasks).flatMap((task) =>
          Array.from({ length: slotsOf(task) }, (_, slot) => {
            const at = (task.start - DAY_START) / SLOT + slot
            const x = (at % 4) * 40
            const y = Math.floor(at / 4) * 12
            return (
              <g key={`${task.id}-${slot}`}>
                <rect className={styles.miniCell} x={x} y={y + 0.75} width={40} height={10.5} />
                {slot < punchedOf(task) ? (
                  <rect className={styles.miniHole} x={x + 9} y={y + 3} width={22} height={6} />
                ) : null}
              </g>
            )
          }),
        )}
      </svg>
      <span className={styles.srOnly}>
        {`${duration(totals.focused)} focused of ${duration(totals.planned)} planned`}
      </span>
    </figure>
  )
}

const Week = ({ planner, styles }: { readonly planner: Planner; readonly styles: Styles }) => {
  const { week } = planner
  const totals = weekTotals(week)
  return (
    <main className={styles.week}>
      <h2 className={styles.srOnly}>The past seven days</h2>
      <div className={styles.pile}>
        {week.map((record) => (
          <MiniCard key={record.id} record={record} styles={styles} />
        ))}
        <div className={styles.key}>
          <p>
            <span data-key="planned" aria-hidden="true" />
            Slot planned
          </p>
          <p>
            <span data-key="punched" aria-hidden="true" />
            Slot punched: a quarter hour of focus
          </p>
        </div>
      </div>
      <div className={styles.ledger}>
        <table>
          <caption className={styles.srOnly}>Planned and focused time by day</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Rate</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.map((record) => {
              const day = totalsOf(record.tasks)
              return (
                <tr key={record.id}>
                  <th scope="row">
                    {record.short} {record.date}
                    {record.id === TODAY.id ? <small> so far</small> : null}
                  </th>
                  <td>{hoursFigure(day.planned)}</td>
                  <td>{hoursFigure(day.focused)}</td>
                  <td>{Math.round(day.share * 100)}%</td>
                  <td>
                    {day.done}/{day.count}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              <td>{hoursFigure(totals.planned)}</td>
              <td>{hoursFigure(totals.focused)}</td>
              <td>{Math.round(totals.share * 100)}%</td>
              <td>
                {totals.done}/{totals.count}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </main>
  )
}

/** Punch: the day as a card of quarter-hour slots, driven by pointing or by typing. */
export const PunchVision = ({ fonts }: { readonly fonts: string }) => {
  const styles = composeStyles(vision, fonts)
  const planner = usePlanner()
  const { state, dispatch, scheduled, waiting, now, selected } = planner
  const [view, setView] = useHashView(["day", "week"], "day")
  const [editing, setEditing] = useState<Editing>(null)
  const slotsRef = useRef<HTMLDivElement>(null)
  const queueRef = useRef<HTMLElement>(null)
  const commandRef = useRef<HTMLInputElement>(null)
  const grabbedSlot = useRef(0)
  const totals = view === "week" ? weekTotals(planner.week) : totalsOf(state.tasks)

  const { drag, ghostRef, source } = useTaskDrag({
    planner,
    landing: { duration: 160, easing: "steps(3, end)" },
    locate: (x, y, grab) => {
      const slots = slotsRef.current?.getBoundingClientRect()
      const queue = queueRef.current?.getBoundingClientRect()
      if (slots === undefined || queue === undefined) return null
      if (x > slots.left - 48 && x < slots.right && y > slots.top && y < slots.bottom) {
        const row = Math.floor(((y - slots.top) / slots.height) * ROWS)
        const column = Math.max(0, Math.floor(((x - slots.left) / slots.width) * 4))
        const slot = row * 4 + column - (grab.fromDay ? grabbedSlot.current : 0)
        return { minute: DAY_START + slot * SLOT }
      }
      return x > queue.left && x < queue.right && y > queue.top && y < queue.bottom
        ? "waiting"
        : null
    },
  })
  const preview = previewOf(planner, drag)
  useRevealPlacing(planner)

  const nowRow = Math.floor((now - DAY_START) / 60)

  return (
    <div className={`${styles.theme} ${styles.root}`} data-view={view}>
      <div className={styles.top}>
        <CommandLine
          planner={planner}
          onView={setView}
          onEdit={setEditing}
          styles={styles}
          inputRef={commandRef}
        />
        <div className={styles.output}>
          {state.placing === null ? (
            <>
              {state.notice === null ? (
                <p className={styles.idle}>
                  {state.timer?.status === "running"
                    ? `${clockTime(now)}, punching ${planner.focusTask?.title}.`
                    : `${clockTime(now)}, ready. Type a command, or drag a task to the card.`}
                </p>
              ) : null}
              <NoticeStrip planner={planner} styles={styles} />
            </>
          ) : (
            <PlacingBar planner={planner} styles={styles} />
          )}
        </div>
      </div>

      <header className={styles.header}>
        <h1>
          {view === "day" ? `${TODAY.short} ${TODAY.date}` : "7 days"}
          <span>
            {view === "day"
              ? `${TODAY.month} ${TODAY.year}`
              : `9 to ${TODAY.date} ${TODAY.month} ${TODAY.year}`}
          </span>
        </h1>
        <dl className={styles.totals}>
          <div>
            <dt>Planned</dt>
            <dd>{hoursFigure(totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{hoursFigure(totals.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done}/{totals.count}
            </dd>
          </div>
        </dl>
        <div className={styles.switches}>
          <ToggleGroup
            className={styles.views}
            aria-label="View"
            value={[view]}
            onValueChange={([next]) => {
              if (next === "day" || next === "week") setView(next)
            }}
          >
            <Toggle className={styles.view} value="day">
              Day
            </Toggle>
            <Toggle className={styles.view} value="week">
              Week
            </Toggle>
          </ToggleGroup>
          <Button className={styles.add} onClick={() => setEditing("new")}>
            <IconPlus aria-hidden="true" size={18} stroke={3} />
            Add task
          </Button>
        </div>
      </header>

      {view === "week" ? (
        <Week planner={planner} styles={styles} />
      ) : (
        <main className={styles.day}>
          <div className={styles.left}>
            <section
              className={styles.queue}
              ref={queueRef}
              aria-labelledby="queue-title"
              data-target={(drag?.overWaiting && drag.task.start !== null) || undefined}
            >
              <h2 id="queue-title" className={styles.head}>
                Queue
                <span>{waiting.length} waiting</span>
              </h2>
              {waiting.length === 0 ? (
                <p className={styles.empty}>The queue is empty. Type “add” to fill it.</p>
              ) : (
                <ul>
                  {waiting.map((task) => (
                    <li
                      key={task.id}
                      className={styles.row}
                      data-selected={selected?.id === task.id || undefined}
                      data-done={task.done || undefined}
                      data-dragging={drag?.task.id === task.id || undefined}
                      {...source(task, false)}
                    >
                      <span className={styles.grip} data-grip="" aria-hidden="true">
                        <IconGripVertical size={16} />
                      </span>
                      <Button
                        className={styles.rowMain}
                        data-focus-task={task.id}
                        aria-pressed={selected?.id === task.id}
                        onClick={() => dispatch({ type: "select", id: task.id })}
                      >
                        {shape(task.category)}
                        <span className={styles.rowTitle}>{task.title}</span>
                        <span className={styles.rowTime}>
                          {task.minutes}m
                          <span className={styles.srOnly}>, {categoryName(task.category)}</span>
                        </span>
                      </Button>
                      <Button
                        className={styles.iconButton}
                        aria-label={`Place ${task.title} on the card`}
                        title="Place on the card"
                        onClick={() => dispatch({ type: "beginPlacing", id: task.id })}
                      >
                        <IconTableImport aria-hidden="true" size={18} />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className={styles.commands} aria-labelledby="commands-title">
              <h2 id="commands-title" className={styles.head}>
                Commands
                <span>
                  press <kbd>/</kbd>
                </span>
              </h2>
              <ul>
                {EXAMPLES.map((example) => (
                  <li key={example.text}>
                    <Button
                      onClick={() => {
                        const input = commandRef.current
                        if (input === null) return
                        // The native setter, so the controlled input hears of the change.
                        Object.getOwnPropertyDescriptor(
                          HTMLInputElement.prototype,
                          "value",
                        )?.set?.call(input, example.text)
                        input.dispatchEvent(new Event("input", { bubbles: true }))
                        input.focus()
                      }}
                    >
                      <code>{example.text}</code>
                      <span>{example.what}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className={styles.card} aria-labelledby="card-title">
            <h2 id="card-title" className={styles.srOnly}>
              Card of the day
            </h2>
            <div className={styles.columnHeads} aria-hidden="true">
              <span>Hour</span>
              {QUARTERS.map((quarter) => (
                <span key={quarter}>:{String(quarter).padStart(2, "0")}</span>
              ))}
            </div>
            <div className={styles.matrix}>
              <div className={styles.hours} aria-hidden="true">
                {HOURS.map((hour, row) => (
                  <span key={hour} data-now={row === nowRow || undefined}>
                    {row === nowRow ? clockTime(now) : clockTime(hour).slice(0, 2)}
                  </span>
                ))}
              </div>
              <div className={styles.cells} ref={slotsRef}>
                <span
                  className={styles.nowBar}
                  style={{
                    top: `${((nowRow + 1) / ROWS) * 100}%`,
                    width: `${((now % 60) / 60) * 100}%`,
                  }}
                  aria-hidden="true"
                />
                <ul className={styles.runs} aria-label="Tasks on the card">
                  {scheduled.map((task) => (
                    <Run
                      key={`${task.id}-${task.start}`}
                      task={task}
                      planner={planner}
                      source={source}
                      onGrab={(slot) => {
                        grabbedSlot.current = slot
                      }}
                      dragging={drag?.task.id === task.id || state.placing?.taskId === task.id}
                      styles={styles}
                    />
                  ))}
                </ul>
                {preview === null
                  ? null
                  : segmentsOf(preview.start, preview.task.minutes).map((segment) => (
                      <span
                        key={segment.row}
                        className={styles.preview}
                        data-preview=""
                        data-blocked={preview.reason !== null || undefined}
                        style={placeOf(segment)}
                        aria-hidden="true"
                      />
                    ))}
              </div>
            </div>
          </section>

          <div className={styles.right}>
            <TimerPanel planner={planner} styles={styles} />
            <SelectedPanel planner={planner} onEdit={setEditing} styles={styles} />
          </div>
        </main>
      )}

      {drag === null ? null : (
        <div
          ref={ghostRef}
          className={styles.ghost}
          style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}
          aria-hidden="true"
        >
          <strong>{drag.task.title}</strong>
          <span>
            {drag.reason ??
              (drag.start === null
                ? duration(drag.task.minutes)
                : spanOf(drag.start, drag.task.minutes))}
          </span>
        </div>
      )}

      <TaskDialog
        planner={planner}
        editing={editing}
        onClose={() => setEditing(null)}
        styles={styles}
        mark={shape}
      />
    </div>
  )
}
