"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import {
  IconArrowBackUp,
  IconArrowDown,
  IconArrowsMove,
  IconArrowUp,
  IconCheck,
  IconInbox,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react"

import {
  CATEGORY_NAMES,
  type Category,
  type PastDay,
  type Task,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_TOTAL,
} from "../../_tide/data"
import { Notices } from "../../_tide/notices"
import { PlaceBar } from "../../_tide/place-bar"
import { TaskDialog } from "../../_tide/task-dialog"
import {
  clock,
  countdown,
  DAY_END,
  DAY_START,
  dayNumber,
  duration,
  HOURS,
  lastWeek,
  lastWeekLabel,
  monthName,
  span,
  STEP,
  weekdayName,
  yearNumber,
} from "../../_tide/time"
import { type Tide, useTide, vars } from "../../_tide/use-tide"
import { EXAMPLES, isUnfinished, type Reply, run, suggest } from "./command"
import { fonts } from "./fonts"

import css from "./punch.module.css"

const MOTION = { duration: 150, easing: "steps(3, end)" }
const THEME = `${css.theme} ${fonts}`
const QUARTERS = [0, 15, 30, 45] as const

const SHAPES: Readonly<Record<Category, string>> = {
  work: "M1 1H13V13H1Z",
  errands: "M7 1L13.5 13H.5Z",
  health: "M5 1H9V5H13V9H9V13H5V9H1V5H5Z",
  learning: "M7 0L14 7L7 14L0 7Z",
  people: "M7 .5A6.5 6.5 0 1 1 6.99 .5Z",
}

const mark = (category: Category) => (
  <svg aria-hidden viewBox="0 0 14 14" className={css.shape}>
    <path d={SHAPES[category]} />
  </svg>
)

const TABS = [
  { name: "card", label: "Card" },
  { name: "queue", label: "Queue" },
  { name: "timer", label: "Timer" },
  { name: "week", label: "Week" },
] as const

const isNarrow = () => window.matchMedia("(max-width: 759px)").matches

type View = (typeof TABS)[number]["name"]

/** A length as the card counts it: "1h30", "45m". */
const short = (minutes: number) => {
  const whole = Math.floor(minutes)
  const hours = Math.floor(whole / 60)
  if (hours === 0) return `${whole}m`
  return whole % 60 === 0 ? `${hours}h` : `${hours}h${String(whole % 60).padStart(2, "0")}`
}

/** Vision 4: a card of quarter-hour slots that the timer punches out, and a command line. */
export function Punch() {
  const [view, setView] = useState<View>("card")
  const [line, setLine] = useState("")
  const [reply, setReply] = useState<Reply>({ ok: true, text: "Ready for a command" })
  const input = useRef<HTMLInputElement | null>(null)
  const tray = useRef<HTMLElement | null>(null)
  const slots = useRef<HTMLTableSectionElement | null>(null)

  const tide = useTide({
    policy: "nearest",
    motion: MOTION,
    tray,
    locate: (x, y) => {
      const body = slots.current
      const first = body?.querySelector("td")
      if (!body || !first) return null
      const box = body.getBoundingClientRect()
      const left = first.getBoundingClientRect().left
      if (x < box.left || x > box.right || y < box.top || y >= box.bottom) return null
      const row = Math.floor(((y - box.top) / box.height) * HOURS.length)
      const part = Math.min(0.999, Math.max(0, (x - left) / (box.right - left)))
      return DAY_START + row * 60 + part * 60
    },
    onPlaceByKeys: () => setView("card"),
  })
  const { now, totals } = tide

  const type = (text: string) => {
    setLine(text)
    input.current?.focus()
  }
  const submit = (text: string) => {
    const answer = run(tide, text, setView)
    setReply(answer)
    if (answer.ok) setLine("")
  }

  useEffect(() => {
    const focusLine = (event: globalThis.KeyboardEvent) => {
      const at = event.target
      if (event.key !== "/" || (at instanceof HTMLElement && at.closest("input, [role=dialog]")))
        return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener("keydown", focusLine)
    return () => window.removeEventListener("keydown", focusLine)
  }, [])

  const week = view === "week"
  return (
    <main className={`${css.page} ${THEME}`} data-view={view}>
      <div className={css.frame}>
        <CommandLine
          tide={tide}
          input={input}
          line={line}
          setLine={setLine}
          submit={submit}
          reply={reply}
        />
        <header className={css.header}>
          <h1>
            {now === 0
              ? "\u00a0"
              : week
                ? "Last week"
                : `${weekdayName(now).slice(0, 3)} ${dayNumber(now)}`}
            <span>
              {now === 0
                ? "\u00a0"
                : week
                  ? lastWeekLabel(now)
                  : `${monthName(now)} ${yearNumber(now)}`}
            </span>
          </h1>
          <dl>
            <div>
              <dt>Planned</dt>
              <dd>{short(week ? WEEK_TOTAL.planned : totals.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{short(week ? WEEK_TOTAL.focused : totals.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {week ? `${WEEK_TOTAL.done}/${WEEK_TOTAL.tasks}` : `${totals.done}/${totals.count}`}
              </dd>
            </div>
          </dl>
          <nav aria-label="View">
            <button type="button" aria-pressed={!week} onClick={() => setView("card")}>
              Day
            </button>
            <button type="button" aria-pressed={week} onClick={() => setView("week")}>
              Week
            </button>
          </nav>
        </header>

        {week ? (
          <Week now={now} />
        ) : (
          <div className={css.board}>
            <div className={css.left}>
              <Queue tide={tide} tray={tray} onSelect={() => setView("timer")} />
              <section className={css.commands} aria-labelledby="commands-title">
                <h2 id="commands-title">Commands</h2>
                <p>Press / to type one.</p>
                <ul>
                  {EXAMPLES.map(({ line: example, about }) => (
                    <li key={example}>
                      <button type="button" onClick={() => type(example)}>
                        {example} <span>{about}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <Card tide={tide} slots={slots} onSelect={() => setView("timer")} />
            <div className={css.right}>
              <Timer tide={tide} />
              <Selected tide={tide} />
            </div>
          </div>
        )}
      </div>

      <nav aria-label="Sections" className={css.tabs}>
        {TABS.map(({ name, label }) => (
          <button
            key={name}
            type="button"
            aria-pressed={view === name}
            onClick={() => setView(name)}
          >
            {name === "timer" && tide.running ? (
              <>
                <span className={css.hidden}>Timer, </span>
                {countdown(tide.left)}
              </>
            ) : (
              label
            )}
          </button>
        ))}
      </nav>

      {tide.placing?.via === "pointer" ? (
        <div ref={tide.holdGhost} className={css.ghost}>
          {mark(tide.placing.task.category)}
          <strong>{tide.placing.task.title}</strong>
          <span>
            {tide.placing.returning
              ? "queue"
              : tide.placing.start === null
                ? short(tide.placing.task.minutes)
                : clock(tide.placing.start)}
          </span>
        </div>
      ) : null}
      <TaskDialog tide={tide} theme={THEME} mark={mark} />
      <Notices theme={THEME} viewport={css.toasts} toast={undefined} />
    </main>
  )
}

function CommandLine({
  tide,
  input,
  line,
  setLine,
  submit,
  reply,
}: {
  readonly tide: Tide
  readonly input: RefObject<HTMLInputElement | null>
  readonly line: string
  readonly setLine: (line: string) => void
  readonly submit: (line: string) => void
  readonly reply: Reply
}) {
  const items = suggest(tide.tasks, line)
  const lit = useRef<string | undefined>(undefined)
  const choose = (item: string) => {
    if (isUnfinished(item)) setLine(`${item} `)
    else submit(item)
    input.current?.focus()
  }
  return (
    <form
      className={css.command}
      onSubmit={(event) => {
        event.preventDefault()
        submit(line)
      }}
    >
      <span aria-hidden className={css.prompt}>
        &gt;
      </span>
      <Autocomplete.Root
        inline
        open
        items={items}
        value={line}
        onValueChange={setLine}
        onItemHighlighted={(item) => {
          lit.current = item
        }}
        filter={null}
      >
        <Autocomplete.Input
          ref={input}
          className={css.line}
          aria-label="Command line"
          aria-keyshortcuts="/"
          placeholder="add Read 45m at 16:00"
          autoCapitalize="off"
          spellCheck={false}
          onKeyDown={(event) => {
            const item = lit.current
            if (event.key !== "Enter" || item === undefined || !items.includes(item)) return
            event.preventDefault()
            event.preventBaseUIHandler()
            choose(item)
          }}
        />
        {/* Inline, because the popup would hide the rest of the page from a screen reader. */}
        <Autocomplete.List className={css.suggestions} aria-label="Suggested commands">
          {(item: string) => (
            <Autocomplete.Item
              key={item}
              value={item}
              className={css.suggestion}
              onClick={() => choose(item)}
            >
              {item}
            </Autocomplete.Item>
          )}
        </Autocomplete.List>
      </Autocomplete.Root>
      <output className={css.reply} data-ok={reply.ok}>
        {reply.text}
      </output>
      <button type="submit">Run</button>
    </form>
  )
}

function Queue({
  tide,
  tray,
  onSelect,
}: {
  readonly tide: Tide
  readonly tray: RefObject<HTMLElement | null>
  readonly onSelect: () => void
}) {
  const { waiting, placing } = tide
  return (
    <section
      ref={tray}
      className={css.queue}
      aria-labelledby="queue-title"
      data-target={placing?.returning === true}
    >
      <div className={css.head}>
        <h2 id="queue-title">Queue</h2>
        <button type="button" onClick={() => tide.openAdd()}>
          <IconPlus aria-hidden size={18} stroke={3} /> Add task
        </button>
      </div>
      {waiting.length === 0 ? (
        <p>The queue is empty. All tasks are on the card.</p>
      ) : (
        <ul>
          {waiting.map((task) => (
            <li
              key={task.id}
              data-move={task.id}
              data-lifted={placing?.via === "pointer" && placing.task.id === task.id}
              data-selected={tide.selected?.id === task.id}
            >
              <button
                type="button"
                data-item={task.id}
                aria-pressed={tide.selected?.id === task.id}
                onPointerDown={(event) => tide.grab(event, task)}
                onClick={() => {
                  tide.select(task.id)
                  if (isNarrow()) onSelect()
                }}
              >
                {mark(task.category)}
                <span className={css.hidden}>{CATEGORY_NAMES[task.category]}: </span>
                <strong data-done={task.done}>{task.title}</strong>
                <span>{short(task.minutes)}</span>
              </button>
              <button
                type="button"
                aria-label={`Place ${task.title} on the card`}
                title="Place on the card"
                onClick={() => tide.placeByKeys(task)}
              >
                <IconArrowsMove aria-hidden size={18} stroke={2.25} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** How full a slot is: 0 to 1 in fifths, because the punch moves in steps. */
const punchOf = (task: Task, minute: number, spent: number) => {
  const inSlot = (spent / 60 - (minute - (task.start ?? 0))) / STEP
  return Math.floor(Math.min(1, Math.max(0, inSlot)) * 5) / 5
}

/** The slot that carries a task's name: the start of its longest stretch within one hour. */
const nameSlot = (task: Task & { readonly start: number }) => {
  const end = task.start + task.minutes
  const rows: Array<{ start: number; slots: number }> = []
  for (let from = task.start; from < end;) {
    const to = Math.min(end, (Math.floor(from / 60) + 1) * 60)
    rows.push({ start: from, slots: (to - from) / STEP })
    from = to
  }
  return rows.reduce((best, row) => (row.slots > best.slots ? row : best))
}

const KEYS: Readonly<Record<string, number>> = {
  ArrowLeft: -STEP,
  ArrowRight: STEP,
  ArrowUp: -60,
  ArrowDown: 60,
}

function Card({
  tide,
  slots,
  onSelect,
}: {
  readonly onSelect: () => void
  readonly tide: Tide
  readonly slots: RefObject<HTMLTableSectionElement | null>
}) {
  const { placing, scheduled, shownMinute } = tide
  const [cursor, setCursor] = useState(9 * 60)
  const from = placing?.start ?? null
  const until = from === null || placing === null ? 0 : from + placing.task.minutes

  const travel = (event: KeyboardEvent, minute: number) => {
    const by = KEYS[event.key]
    if (by === undefined) return
    event.preventDefault()
    const next = minute + by
    if (next < DAY_START || next >= DAY_END) return
    setCursor(next)
    slots.current?.querySelector<HTMLElement>(`[data-minute="${next}"]`)?.focus()
  }

  return (
    <section className={css.card} aria-labelledby="card-title">
      <h2 id="card-title" className={css.hidden}>
        Today’s card
      </h2>
      <table>
        <thead>
          <tr>
            <th scope="col">
              <span className={css.hidden}>Hour</span>
            </th>
            {QUARTERS.map((quarter) => (
              <th key={quarter} scope="col">
                :{String(quarter).padStart(2, "0")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={slots}>
          {HOURS.map((hour) => (
            <tr key={hour} data-now={shownMinute !== null && Math.floor(shownMinute / 60) === hour}>
              <th scope="row">{String(hour).padStart(2, "0")}</th>
              {QUARTERS.map((quarter) => {
                const minute = hour * 60 + quarter
                const task = scheduled.find(
                  (one) => one.start <= minute && minute < one.start + one.minutes,
                )
                const name = task === undefined ? null : nameSlot(task)
                const titled = name?.start === minute
                const landing = from !== null && minute >= from && minute < until
                const passing =
                  shownMinute !== null && shownMinute >= minute && shownMinute < minute + STEP
                const fill = task === undefined ? 0 : punchOf(task, minute, tide.secondsOf(task))
                const current =
                  task !== undefined &&
                  tide.running &&
                  tide.timer?.id === task.id &&
                  Math.floor(tide.secondsOf(task) / 60 / STEP) === (minute - task.start) / STEP
                const place = task === undefined ? 0 : (minute - task.start) / STEP + 1
                return (
                  <td key={quarter}>
                    <button
                      type="button"
                      tabIndex={cursor === minute ? 0 : -1}
                      data-minute={minute}
                      data-item={titled ? task?.id : undefined}
                      data-task={task !== undefined}
                      data-first={task?.start === minute}
                      data-last={task !== undefined && task.start + task.minutes === minute + STEP}
                      data-selected={task !== undefined && task.id === tide.selected?.id}
                      data-lifted={task !== undefined && task.id === placing?.task.id}
                      data-landing={landing}
                      data-preview={landing || undefined}
                      aria-label={
                        task === undefined
                          ? `${clock(minute)}, free. Add a task here`
                          : `${clock(minute)}, ${task.title}${task.done ? ", done" : ""}, slot ${place} of ${task.minutes / STEP}${fill === 1 ? ", punched" : ""}`
                      }
                      onFocus={() => setCursor(minute)}
                      onKeyDown={(event) => travel(event, minute)}
                      onPointerDown={(event) => {
                        if (task !== undefined) tide.grab(event, task)
                      }}
                      onClick={() => {
                        if (placing !== null) tide.aim(minute)
                        else if (task === undefined) tide.openAdd(minute)
                        else {
                          tide.select(task.id)
                          if (isNarrow()) onSelect()
                        }
                      }}
                    >
                      {titled && task !== undefined ? (
                        <span className={css.name} style={vars({ "--cells": name.slots })}>
                          {mark(task.category)}
                          <strong data-done={task.done}>{task.title}</strong>
                        </span>
                      ) : null}
                      <span
                        key={task?.id ?? "free"}
                        aria-hidden
                        className={css.hole}
                        data-punched={fill === 1}
                        data-live={current}
                        style={vars({ "--fill": fill, "--order": place })}
                      />
                      {passing && shownMinute !== null ? (
                        <span
                          aria-hidden
                          className={css.now}
                          style={vars({ "--at": (shownMinute - minute) / STEP })}
                        />
                      ) : null}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <PlaceBar
        tide={tide}
        className={css.placeBar}
        earlier={
          <>
            <IconArrowUp aria-hidden size={18} stroke={2.5} /> Earlier
          </>
        }
        later={
          <>
            <IconArrowDown aria-hidden size={18} stroke={2.5} /> Later
          </>
        }
      >
        <strong>{placing?.task.title}</strong>{" "}
        {placing === null || placing.start === null
          ? null
          : `${clock(placing.start)}-${clock(placing.start + placing.task.minutes)}`}
      </PlaceBar>
    </section>
  )
}

function Timer({ tide }: { readonly tide: Tide }) {
  const { focus, left, running, spent, timer } = tide
  if (focus === null)
    return (
      <section className={css.timer} aria-labelledby="timer-title">
        <h2 id="timer-title">Timer</h2>
        <p className={css.time}>00:00</p>
        <p className={css.count}>Choose a task to punch in.</p>
      </section>
    )
  const planned = focus.minutes / STEP
  const punched = Math.min(planned, Math.floor(spent / 60 / STEP))
  return (
    <section className={css.timer} aria-labelledby="timer-title" data-running={running}>
      <h2 id="timer-title">
        {running ? "Running" : timer === null ? "Timer" : "Paused"}
        <span>{focus.title}</span>
      </h2>
      <p className={css.time} data-long={Math.abs(left) >= 6000 || left < 0}>
        {left < 0 ? "+" : ""}
        {countdown(Math.abs(left))}
      </p>
      <div aria-hidden className={css.strip}>
        {Array.from({ length: planned }, (_, index) => (
          <span
            key={index}
            data-punched={index < punched}
            data-live={running && index === punched}
          />
        ))}
      </div>
      <p className={css.count}>
        {punched} of {planned} slots punched
      </p>
      <div className={css.keys}>
        <button
          type="button"
          data-start
          onClick={() => (running ? tide.pause() : tide.start(focus))}
        >
          {running ? (
            <IconPlayerPauseFilled aria-hidden size={20} />
          ) : (
            <IconPlayerPlayFilled aria-hidden size={20} />
          )}
          {running ? "Pause" : timer === null ? "Start focus" : "Resume"}
        </button>
        <button type="button" disabled={timer === null} onClick={tide.stop}>
          <IconPlayerStopFilled aria-hidden size={18} /> Stop
        </button>
        <button
          type="button"
          title="Add five minutes you spent without the timer"
          onClick={() => tide.log(focus, 5)}
        >
          +5 min
        </button>
      </div>
    </section>
  )
}

function Selected({ tide }: { readonly tide: Tide }) {
  const { selected: task, timer } = tide
  if (task === null)
    return (
      <section className={css.selected} aria-labelledby="task-title">
        <h2 id="task-title">No task</h2>
        <p>Point at a run of slots, or at a task in the queue.</p>
      </section>
    )
  return (
    <section className={css.selected} aria-labelledby="task-title">
      <h2 id="task-title">Task</h2>
      <h3>{task.title}</h3>
      <p>
        {mark(task.category)} {CATEGORY_NAMES[task.category]}
        <span>{task.start === null ? short(task.minutes) : span(task.start, task.minutes)}</span>
      </p>
      <div className={css.keys}>
        {timer !== null && timer.id !== task.id ? (
          <button type="button" data-wide onClick={() => tide.start(task)}>
            <IconPlayerPlayFilled aria-hidden size={18} /> Start this instead
          </button>
        ) : null}
        <button type="button" onClick={() => tide.setDone(task, !task.done)}>
          {task.done ? (
            <IconArrowBackUp aria-hidden size={18} stroke={2.5} />
          ) : (
            <IconCheck aria-hidden size={18} stroke={3} />
          )}
          {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => tide.openEdit(task)}>
          <IconPencil aria-hidden size={18} stroke={2.25} /> Edit
        </button>
        <button type="button" onClick={() => tide.placeByKeys(task)}>
          <IconArrowsMove aria-hidden size={18} stroke={2.25} />
          {task.start === null ? "Place" : "Move"}
        </button>
        <button type="button" disabled={task.start === null} onClick={() => tide.unschedule(task)}>
          <IconInbox aria-hidden size={18} stroke={2.25} /> Queue
        </button>
        <button type="button" data-wide onClick={() => tide.remove(task)}>
          <IconTrash aria-hidden size={18} stroke={2.25} /> Remove
        </button>
      </div>
    </section>
  )
}

/** The slots of a past day that were planned, and those that focus punched out. */
const holesOf = (day: PastDay) =>
  Array.from({ length: (DAY_END - DAY_START) / STEP }, (_, index) => {
    const minute = DAY_START + index * STEP
    const task = day.tasks.find((one) => one.start <= minute && minute < one.start + one.minutes)
    if (task === undefined) return "free"
    return minute - task.start < Math.round(task.focused / STEP) * STEP ? "punched" : "planned"
  })

const PILE = WEEK.map((day) => {
  const holes = holesOf(day)
  return { day, holes, count: holes.filter((hole) => hole === "punched").length }
})

function Week({ now }: { readonly now: number }) {
  const dates = lastWeek(now)
  return (
    <div className={css.week}>
      <section className={css.pile} aria-labelledby="pile-title">
        <h2 id="pile-title">The pile</h2>
        <ul>
          {PILE.map(({ day, holes, count }, index) => (
            <li key={day.name} style={vars({ "--order": index })}>
              <h3>
                {day.short} <span>{count} holes</span>
              </h3>
              <div aria-hidden>
                {holes.map((hole, slot) => (
                  <span key={slot} data-hole={hole} />
                ))}
              </div>
            </li>
          ))}
          <li className={css.key}>
            <h3>Key</h3>
            <p>
              <span aria-hidden data-hole="planned" /> Planned
            </p>
            <p>
              <span aria-hidden data-hole="punched" /> Punched
            </p>
            <p>One slot is 15 minutes. The first row is 06:00.</p>
          </li>
        </ul>
      </section>
      <section className={css.figures} aria-labelledby="figures-title">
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
            {WEEK.map((day, index) => {
              const date = dates[index]
              return (
                <tr key={day.name}>
                  <th scope="row">
                    {day.name} <span>{date === undefined ? "" : dayNumber(date)}</span>
                  </th>
                  <td>{short(day.planned)}</td>
                  <td>{short(day.focused)}</td>
                  <td>
                    {day.done}/{day.tasks.length}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{short(WEEK_TOTAL.planned)}</td>
              <td>{short(WEEK_TOTAL.focused)}</td>
              <td>
                {WEEK_TOTAL.done}/{WEEK_TOTAL.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <h2>By category</h2>
        <ul>
          {WEEK_CATEGORIES.map(({ category, focused }) => (
            <li key={category}>
              {mark(category)} {CATEGORY_NAMES[category]} <span>{duration(focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
