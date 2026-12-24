"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTableImport,
} from "@tabler/icons-react"
import Link from "next/link"
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react"

import {
  type CategoryId,
  categoryName,
  pastWeek,
  type ReviewDay,
  type Task,
  weekTotals,
} from "../../tide/content"
import { cx } from "../../tide/cx"
import { focusLabel, quartersOf, useFocusedToday, useLiveTasks, useReading } from "../../tide/focus"
import { hidden, IconButton, Kit, type Look, taskActions } from "../../tide/kit"
import { blockerAt, type Range, type Scheduled } from "../../tide/plan"
import {
  clock,
  countdown,
  dayNumber,
  duration,
  hoursMinutes,
  minuteOfDay,
  monthYear,
  quarterCount,
  span,
  STEP,
  useMinute,
  weekday,
  weekdayShort,
} from "../../tide/time"
import { type Tide, useTide } from "../../tide/use-tide"
import { useMedia, useView } from "../../tide/view"
import { COMMANDS, completions, readCommand } from "./commands"
import { fonts } from "./fonts"

import styles from "./punch.module.css"

const SHAPES: Readonly<Record<CategoryId, string>> = {
  deep: "M1 1H11V11H1Z",
  people: "M6 1a5 5 0 1 0 0 10a5 5 0 1 0 0 -10Z",
  admin: "M4 1H8V4H11V8H8V11H4V8H1V4H4Z",
  health: "M6 0.5L11.5 11H0.5Z",
  learning: "M6 0L12 6L6 12L0 6Z",
}

function Shape({ category }: { readonly category: CategoryId }) {
  return (
    <svg viewBox="0 0 12 12" className={styles.shape} aria-hidden="true">
      <path d={SHAPES[category]} />
    </svg>
  )
}

const LOOK: Look = {
  tokens: `${styles.tokens} ${fonts}`,
  mark: (category) => <Shape category={category} />,
}

const VIEWS = ["card", "queue", "timer", "week"] as const

/** A run of quarters, cut where the card starts a new row. */
const rowsOf = (start: number, minutes: number, { from }: Range) => {
  const rows: Array<{ row: number; column: number; cells: number }> = []
  for (let at = start; at < start + minutes;) {
    const cells = Math.min(4 - (at % 60) / STEP, (start + minutes - at) / STEP)
    rows.push({ row: Math.floor((at - from) / 60), column: (at % 60) / STEP, cells })
    at += cells * STEP
  }
  return rows
}

const cellStyle = ({ row, column, cells }: ReturnType<typeof rowsOf>[number]) => ({
  "--row": row,
  "--column": column,
  "--cells": cells,
})

/** The holes of a task: one for each quarter, punched as its time is focused. */
function Holes({ task, tide }: { readonly task: Scheduled; readonly tide: Tide }) {
  const { elapsed } = useReading(task, tide.focus)
  const { all, exact, full } = quartersOf(task.minutes, elapsed)
  const running = tide.focus?.taskId === task.id && tide.running
  return Array.from({ length: all }, (_, index) => {
    const at = task.start + index * STEP
    return (
      <span
        key={index}
        aria-hidden="true"
        className={styles.hole}
        data-punched={index < full || undefined}
        data-punching={(running && index === full) || undefined}
        style={{
          "--row": Math.floor((at - tide.range.from) / 60),
          "--column": (at % 60) / STEP,
          "--cells": 1,
          "--part": index === full ? Math.floor((exact - full) * 15) / 15 : 0,
        }}
      />
    )
  })
}

function Run({ task, tide }: { readonly task: Scheduled; readonly tide: Tide }) {
  const narrow = useMedia("(max-width: 719px)")
  const rows = rowsOf(task.start, task.minutes, tide.range)
  const widest = rows.reduce((best, row) => (row.cells > best.cells ? row : best))
  const carried = tide.drag?.id === task.id || tide.placing?.id === task.id
  return (
    <li
      className={styles.run}
      data-done={task.done || undefined}
      data-selected={tide.selectedId === task.id || undefined}
      data-carried={carried || undefined}
    >
      {rows.map((row) =>
        row === widest ? (
          <button
            key={row.row}
            type="button"
            className={styles.cells}
            style={cellStyle(row)}
            data-item={task.id}
            data-task={task.id}
            title={task.title}
            aria-pressed={tide.selectedId === task.id}
            onPointerDown={(event) => tide.grab(task.id, event)}
            onClick={(event) => {
              if (narrow) tide.openMenu(task.id, event.currentTarget)
              else tide.select(task.id)
            }}
            onContextMenu={(event) => tide.openMenu(task.id, event.currentTarget, event)}
          >
            {task.done ? (
              <IconCheck aria-hidden="true" size={14} stroke={3.5} className={styles.shape} />
            ) : (
              <Shape category={task.category} />
            )}
            <span className={styles.name}>{task.title}</span>
            <span className={hidden}>
              , {categoryName(task.category)}, {span(task.start, task.minutes)}
              {task.done ? ", done" : ""}
            </span>
          </button>
        ) : (
          <span
            key={row.row}
            className={styles.cells}
            style={cellStyle(row)}
            onPointerDown={(event) => tide.grab(task.id, event)}
          />
        ),
      )}
      <Holes task={task} tide={tide} />
    </li>
  )
}

function Card({
  tide,
  surface,
  shown,
}: {
  /** Whether the card is what a small screen shows. */
  readonly shown: boolean
  readonly tide: Tide
  readonly surface: RefObject<HTMLDivElement | null>
}) {
  const { range, drag, placing, agenda } = tide
  const minute = minuteOfDay(useMinute())
  const now = useRef<HTMLDivElement>(null)
  // On a small screen the card is taller than the window, so it opens at the present.
  useEffect(() => {
    if (shown) now.current?.scrollIntoView({ block: "center", behavior: "instant" })
  }, [shown])
  const target =
    drag?.zone === "day" && drag.start !== null
      ? { id: drag.id, start: drag.start, blocked: drag.blocker !== null }
      : placing === null
        ? null
        : { ...placing, blocked: false }
  const landing = tide.taskOf(target?.id)
  const hours = Array.from(
    { length: (range.to - range.from) / 60 },
    (_, index) => range.from + index * 60,
  )
  return (
    <section className={styles.card} aria-label="Card of the day">
      <div className={styles.columnsHead} aria-hidden="true">
        {[":00", ":15", ":30", ":45"].map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className={styles.matrix} style={{ "--rows": hours.length }}>
        <div className={styles.hours} aria-hidden="true">
          {hours.map((hour) => (
            <span key={hour} data-now={(minute >= hour && minute < hour + 60) || undefined}>
              {minute >= hour && minute < hour + 60 ? clock(minute) : clock(hour)}
            </span>
          ))}
        </div>
        <div
          ref={surface}
          className={styles.surface}
          data-surface=""
          onPointerDown={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            const row = Math.floor(((event.clientY - box.top) / box.height) * hours.length)
            const part = (event.clientX - box.left) / box.width
            if (placing !== null) tide.placeAt(range.from + row * 60 + part * 60)
          }}
        >
          <div
            ref={now}
            className={styles.nowCell}
            aria-hidden="true"
            style={{
              "--row": Math.floor((minute - range.from) / 60),
              "--column": Math.floor((minute % 60) / STEP),
              "--cells": 1,
            }}
          />
          <ol className={styles.runs} aria-label="Scheduled tasks">
            {agenda.map((task) => (
              <Run key={task.id} task={task} tide={tide} />
            ))}
          </ol>
          {target === null || landing === null
            ? null
            : rowsOf(target.start, landing.minutes, range).map((row, index) => (
                <span
                  key={row.row}
                  aria-hidden="true"
                  className={styles.landing}
                  data-preview={index === 0 ? "" : undefined}
                  data-blocked={target.blocked || undefined}
                  style={cellStyle(row)}
                >
                  {index === 0 ? <span>{clock(target.start)}</span> : null}
                </span>
              ))}
        </div>
      </div>
    </section>
  )
}

function Queue({ tide }: { readonly tide: Tide }) {
  return (
    <section
      className={styles.queue}
      aria-labelledby="queue"
      data-drop="shelf"
      data-over={tide.drag?.zone === "shelf" || undefined}
    >
      <h2 id="queue">
        Queue <span>{tide.waiting.length}</span>
      </h2>
      {tide.waiting.length === 0 ? (
        <p className={styles.note}>The queue is empty. Type add and a task, or drag one here.</p>
      ) : (
        <ul>
          {tide.waiting.map((task) => (
            <li
              key={task.id}
              data-item={task.id}
              data-done={task.done || undefined}
              data-selected={tide.selectedId === task.id || undefined}
              data-carried={tide.drag?.id === task.id || undefined}
              onPointerDown={(event) => tide.grab(task.id, event)}
            >
              <button
                type="button"
                className={styles.queueMain}
                data-task={task.id}
                aria-pressed={tide.selectedId === task.id}
                onClick={() => tide.select(task.id)}
                onContextMenu={(event) => tide.openMenu(task.id, event.currentTarget, event)}
              >
                <Shape category={task.category} />
                <span className={styles.name}>{task.title}</span>{" "}
                <span className={styles.count}>
                  {duration(task.minutes)}
                  <span className={hidden}>, {categoryName(task.category)}</span>
                  {task.done ? ", done" : ""}
                </span>
              </button>
              <IconButton
                tokens={LOOK.tokens}
                className={styles.square}
                label={`Schedule ${task.title}`}
                hint="Schedule"
                data-no-drag=""
                onClick={() => tide.beginPlacing(task.id)}
              >
                <IconTableImport aria-hidden="true" size={20} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function CommandList({ onPick }: { readonly onPick: (verb: string) => void }) {
  return (
    <section className={styles.commands} aria-labelledby="commands">
      <h2 id="commands">Commands</h2>
      <ul>
        {COMMANDS.map(([verb, rest]) => (
          <li key={verb}>
            <button type="button" onClick={() => onPick(rest === "" ? verb : `${verb} `)}>
              <b>{verb}</b> {rest}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function CommandLine({
  tide,
  value,
  onValue,
  input,
  onView,
}: {
  readonly tide: Tide
  readonly value: string
  readonly onValue: (value: string) => void
  readonly input: RefObject<HTMLInputElement | null>
  readonly onView: (view: "week" | "card") => void
}) {
  const [result, setResult] = useState({ text: "Ready. Press / to type a command.", wrong: false })
  const say = (text: string, wrong = false) => setResult({ text, wrong })
  const focusHere = useEffectEvent((event: KeyboardEvent) => {
    const typing =
      event.target instanceof HTMLElement &&
      event.target.closest("input, textarea, [role=dialog]") !== null
    if (event.key !== "/" || typing || event.metaKey || event.ctrlKey) return
    event.preventDefault()
    input.current?.focus()
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => focusHere(event)
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  const run = () => {
    const command = readCommand(value, tide.tasks)
    if (command.verb === "wrong") {
      say(command.reason, true)
      return
    }
    switch (command.verb) {
      case "add": {
        const { fields } = command
        const blocker =
          fields.start === null ? null : blockerAt(tide.tasks, null, fields.start, fields.minutes)
        if (blocker !== null) {
          say(`${blocker.title} already takes ${clock(fields.start ?? 0)}`, true)
          return
        }
        tide.add(fields)
        say(
          fields.start === null
            ? `Queued ${fields.title}, ${duration(fields.minutes)}`
            : `Added ${fields.title} at ${clock(fields.start)}`,
        )
        break
      }
      case "start":
        tide.startFocus(command.task.id)
        say(`Started ${command.task.title}`)
        break
      case "done":
        tide.setDone(command.task.id, true)
        say(`Done: ${command.task.title}`)
        break
      case "queue":
        tide.shelve(command.task.id)
        say(`Queued ${command.task.title}`)
        break
      case "drop":
        tide.remove(command.task.id)
        say(`Dropped ${command.task.title}`)
        input.current?.focus()
        break
      case "move": {
        const { task, start } = command
        const blocker = blockerAt(tide.tasks, task.id, start, task.minutes)
        const outside = start < tide.range.from || start + task.minutes > tide.range.to
        if (blocker !== null || outside) {
          say(
            blocker === null
              ? `${clock(start)} is not on the card`
              : `${blocker.title} already takes ${clock(start)}`,
            true,
          )
          return
        }
        tide.place(task.id, start)
        say(`Moved ${task.title} to ${clock(start)}`)
        break
      }
      case "pause":
      case "stop":
        if (tide.focus === null) {
          say("Nothing is running", true)
          return
        }
        if (command.verb === "pause") tide.pauseFocus()
        else tide.stopFocus()
        input.current?.focus()
        say(command.verb === "pause" ? "Paused" : "Stopped")
        break
      case "week":
      case "card":
        onView(command.verb)
        say(command.verb === "week" ? "The past seven days" : "The card of today")
        break
    }
    onValue("")
  }

  return (
    <form
      className={styles.line}
      onSubmit={(event) => {
        event.preventDefault()
        run()
      }}
    >
      <Autocomplete.Root
        items={completions(value, tide.tasks)}
        mode="none"
        value={value}
        onValueChange={(next, details) =>
          onValue(details.reason === "item-press" && next.startsWith("add") ? `${next} ` : next)
        }
      >
        <span aria-hidden="true" className={styles.prompt}>
          &gt;
        </span>
        <Autocomplete.Input
          ref={input}
          className={styles.typed}
          aria-label="Command"
          placeholder="add write report 45m at 14:00"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        <Autocomplete.Portal>
          <Autocomplete.Positioner
            className={cx(LOOK.tokens, styles.over)}
            sideOffset={8}
            align="start"
          >
            <Autocomplete.Popup className={styles.hints}>
              <Autocomplete.List>
                {(phrase: string) => (
                  <Autocomplete.Item key={phrase} value={phrase} className={styles.phrase}>
                    {phrase}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <button type="submit" className={styles.go}>
        Run
      </button>
      <output className={styles.result} data-wrong={result.wrong || undefined}>
        {result.text}
      </output>
    </form>
  )
}

/** The timer, and the slots of the task punched out of the slots planned. */
function Punches({ task, tide }: { readonly task: Task; readonly tide: Tide }) {
  const { remaining, elapsed } = useReading(task, tide.focus)
  const { all, exact, full } = quartersOf(task.minutes, elapsed)
  const running = tide.focus?.taskId === task.id && tide.running
  return (
    <>
      <p className={styles.numerals} role="timer" aria-label="Time left">
        {countdown(remaining)}
      </p>
      <div className={styles.strip} aria-hidden="true">
        {Array.from({ length: all }, (_, index) => (
          <span
            key={index}
            data-punched={index < full || undefined}
            data-punching={(running && index === full) || undefined}
            style={{ "--part": index === full ? Math.floor((exact - full) * 15) / 15 : 0 }}
          />
        ))}
      </div>
      <p className={styles.count}>
        {full} of {quarterCount(all)} punched
      </p>
    </>
  )
}

function TimerPanel({ tide }: { readonly tide: Tide }) {
  const { current: task, focus, running } = tide
  const shown = tide.selected ?? task
  return (
    <div className={styles.side}>
      <section className={styles.timer} aria-labelledby="timer" data-running={running || undefined}>
        <h2 id="timer">
          Timer <span>{focus === null ? "ready" : running ? "running" : "paused"}</span>
        </h2>
        {task === null ? (
          <p className={styles.note}>Every task is done. Add one to run the timer.</p>
        ) : (
          <>
            <p className={styles.timerTask}>{task.title}</p>
            <Punches task={task} tide={tide} />
            <div className={styles.controls}>
              <button
                type="button"
                className={styles.black}
                data-start=""
                onClick={() => tide.toggleFocus(task.id)}
              >
                {running ? (
                  <IconPlayerPauseFilled aria-hidden="true" size={18} />
                ) : (
                  <IconPlayerPlayFilled aria-hidden="true" size={18} />
                )}
                {focusLabel(tide, task)}
              </button>
              <button
                type="button"
                className={styles.white}
                disabled={focus === null}
                onClick={tide.stopFocus}
              >
                <IconPlayerStopFilled aria-hidden="true" size={18} />
                Stop
              </button>
            </div>
          </>
        )}
      </section>
      {shown === null ? null : (
        <section className={styles.chosen} aria-labelledby="chosen">
          <h2 id="chosen">Task</h2>
          <p className={styles.chosenName}>{shown.title}</p>
          <p className={styles.facts}>
            <Shape category={shown.category} />
            {categoryName(shown.category)}
            <br />
            {shown.start === null
              ? `${duration(shown.minutes)}, in the queue`
              : span(shown.start, shown.minutes)}
          </p>
          <div className={styles.actions}>
            {taskActions(tide, shown)
              .filter(({ id }) => id !== "focus")
              .map(({ id, label, icon, run }) => (
                <button key={id} type="button" className={styles.white} onClick={run}>
                  {icon}
                  {label}
                </button>
              ))}
          </div>
        </section>
      )}
    </div>
  )
}

function Totals({ tide }: { readonly tide: Tide }) {
  const focused = useFocusedToday(tide.plan)
  return (
    <dl className={styles.totals}>
      <div>
        <dt>Planned</dt>
        <dd>{hoursMinutes(tide.totals.planned)}</dd>
      </div>
      <div>
        <dt>Focused</dt>
        <dd>{hoursMinutes(Math.floor(focused))}</dd>
      </div>
      <div>
        <dt>Done</dt>
        <dd>
          {tide.totals.done}/{tide.totals.tasks}
        </dd>
      </div>
    </dl>
  )
}

/** A day of the week as a small card: yellow where time was planned, a hole where it was focused. */
function SmallCard({ day, order }: { readonly day: ReviewDay; readonly order: number }) {
  const planned = new Set<number>()
  const punched = new Set<number>()
  for (const task of day.tasks) {
    if (task.start === null) continue
    const first = (task.start - 360) / STEP
    for (let index = 0; index < task.minutes / STEP; index += 1) {
      planned.add(first + index)
      if (index < Math.round(task.focused / STEP)) punched.add(first + index)
    }
  }
  return (
    <li className={styles.small} style={{ "--order": order }}>
      <h3>
        {day.isToday ? "Today" : weekdayShort(day.date)} <span>{dayNumber(day.date)}</span>
      </h3>
      <svg viewBox="0 0 80 108" aria-hidden="true" preserveAspectRatio="none">
        {Array.from({ length: 72 }, (_, index) => (
          <rect
            key={index}
            x={(index % 4) * 20 + 1}
            y={Math.floor(index / 4) * 6 + 0.75}
            width="18"
            height="4.5"
            data-state={punched.has(index) ? "punched" : planned.has(index) ? "planned" : undefined}
          />
        ))}
      </svg>
      <p className={styles.count}>{quarterCount(punched.size)}</p>
    </li>
  )
}

function Week({ tide }: { readonly tide: Tide }) {
  const days = pastWeek(tide.minute, useLiveTasks(tide.plan))
  const totals = weekTotals(days)
  return (
    <div className={styles.week}>
      <section className={styles.pile} aria-labelledby="pile">
        <h2 id="pile">
          Past seven days{" "}
          <span className={styles.key}>
            <i data-state="planned" /> planned <i data-state="punched" /> punched
          </span>
        </h2>
        <ol>
          {days.map((day, index) => (
            <SmallCard key={day.date.getTime()} day={day} order={index} />
          ))}
        </ol>
      </section>
      <section className={styles.figures} aria-labelledby="figures">
        <h2 id="figures">Figures</h2>
        <table>
          <caption className={hidden}>Hours planned and focused and tasks done, by day</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date.getTime()}>
                <th scope="row">
                  {day.isToday ? "Today" : weekdayShort(day.date)} {dayNumber(day.date)}
                </th>
                <td>{hoursMinutes(day.planned)}</td>
                <td>{hoursMinutes(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{hoursMinutes(totals.planned)}</td>
              <td>{hoursMinutes(totals.focused)}</td>
              <td>
                {totals.done}/{totals.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <h3>Focus by category</h3>
        <dl>
          {totals.categories.map(({ id, name, focused }) => (
            <div key={id}>
              <dt>
                <Shape category={id} />
                {name}
              </dt>
              <dd>{hoursMinutes(focused)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}

function TabTime({ tide }: { readonly tide: Tide }) {
  return <>{countdown(useReading(tide.current, tide.focus).remaining)}</>
}

/** The whole vision: the command line over a ruled grid of queue, card and timer. */
export function Punch() {
  const [view, show] = useView(VIEWS, "card")
  const [value, setValue] = useState("")
  const narrow = useMedia("(max-width: 719px)")
  const input = useRef<HTMLInputElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const tide = useTide({
    shelf: "queue",
    overlap: "refuse",
    settle: { duration: 160, easing: "steps(4, end)" },
    minuteAt: (x, y) => {
      const box = surface.current?.getBoundingClientRect()
      if (box === undefined || box.height === 0) return null
      if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) return null
      const rows = (range.to - range.from) / 60
      const row = Math.floor(((y - box.top) / box.height) * rows)
      return range.from + row * 60 + ((x - box.left) / box.width) * 60
    },
    showDay: () => {
      if (narrow || view === "week") show("card", false)
    },
  })
  const { range, drag } = tide
  const carried = tide.taskOf(drag?.id)
  // The other parts of a small screen open at their top, wherever the card was scrolled to.
  useEffect(() => {
    if (view !== "card") window.scrollTo({ top: 0, behavior: "instant" })
  }, [view])

  return (
    <Kit tide={tide} look={LOOK}>
      <div
        className={cx(styles.root, LOOK.tokens)}
        data-view={view}
        data-placing={tide.placing === null ? undefined : ""}
      >
        <header className={styles.top}>
          <Link href="/" prefetch={false} className={styles.brand}>
            Tide
          </Link>
          <CommandLine tide={tide} value={value} onValue={setValue} input={input} onView={show} />
          <button type="button" className={styles.add} onClick={tide.openAdd}>
            <IconPlus aria-hidden="true" size={20} stroke={3} />
            <span>New task</span>
          </button>
          <nav className={styles.tabs} aria-label="View">
            {VIEWS.map((id) => (
              <button
                key={id}
                type="button"
                data-tab={id}
                aria-pressed={view === id || (id === "card" && !narrow && view !== "week")}
                onClick={() => show(id)}
              >
                {id === "card"
                  ? "Card"
                  : id === "queue"
                    ? "Queue"
                    : id === "timer"
                      ? "Timer"
                      : "Week"}
                {id === "timer" && tide.focus !== null ? (
                  <span>
                    {" "}
                    <TabTime tide={tide} />
                  </span>
                ) : null}
              </button>
            ))}
          </nav>
        </header>
        <main className={styles.main}>
          {view === "week" || (narrow && view !== "card") ? (
            <h1 className={hidden}>Tide, {weekday(tide.minute)}</h1>
          ) : null}
          {view === "week" ? (
            <Week tide={tide} />
          ) : (
            <div className={styles.day}>
              <div className={styles.left}>
                <Queue tide={tide} />
                <CommandList
                  onPick={(phrase) => {
                    setValue(phrase)
                    input.current?.focus()
                  }}
                />
              </div>
              <div className={styles.middle}>
                <div className={styles.heading}>
                  <div className={styles.date}>
                    <h1>
                      <span className={hidden}>{weekday(tide.minute)} </span>
                      <span aria-hidden="true">{weekdayShort(tide.minute)} </span>
                      {dayNumber(tide.minute)}
                    </h1>
                    <p>{monthYear(tide.minute)}</p>
                  </div>
                  <Totals tide={tide} />
                </div>
                <Card tide={tide} surface={surface} shown={narrow && view === "card"} />
              </div>
              <TimerPanel tide={tide} />
            </div>
          )}
        </main>
        {carried === null ? null : (
          <div ref={tide.ghostRef} aria-hidden="true" className={styles.ghost}>
            <Shape category={carried.category} />
            <span className={styles.name}>{carried.title}</span>
          </div>
        )}
      </div>
    </Kit>
  )
}
