"use client"

import {
  IconArrowsVertical,
  IconCalendarPlus,
  IconCheck,
  IconInbox,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useLayoutEffect, useRef, useState } from "react"

import {
  type Category,
  CATEGORY_NAME,
  dateParts,
  DAY_END,
  DAY_START,
  pastWeek,
  type Task,
  weekSummary,
} from "../../tide/data"
import { TaskEditor } from "../../tide/editor"
import {
  Announcer,
  DoneBox,
  FastClock,
  Ghost,
  PlaceBar,
  TideProvider,
  TimerControls,
  useToday,
  useView,
} from "../../tide/parts"
import { clock, dayShare, HOURS, progress, range, remaining, span, timer } from "../../tide/time"
import { type Tide, useTide } from "../../tide/use-tide"

import s from "./grid.module.css"

const THEME = s.theme ?? ""
const PANES = ["inbox", "day", "focus"] as const
type Pane = (typeof PANES)[number]

/** The three columns share the screen from this width up; below it they are tabs. */
const NARROW = "(max-width: 719px)"

const Square = ({ category }: { readonly category: Category }) => (
  <span className={s.square} data-category={category} aria-hidden="true" />
)

/** Vision 1: the day as a page set in the Swiss manner. */
export function Grid({ built }: { readonly built: string }) {
  return (
    <TideProvider theme={THEME} classes={{ viewport: s.toasts, toast: s.toast }}>
      <Page built={built} />
    </TideProvider>
  )
}

function Page({ built }: { readonly built: string }) {
  const today = useToday(built)
  const { weekday, day, month } = dateParts(today)
  const [view, show] = useView(["day", "week"], "day")
  const [pane, setPane] = useState<Pane>("day")
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)

  const tide = useTide({
    overlap: "slide",
    scroller: () => scroller.current,
    minutesAt: (x, y) => {
      const window_ = scroller.current?.getBoundingClientRect()
      const box = track.current?.getBoundingClientRect()
      if (window_ === undefined || box === undefined || box.height === 0) return null
      const inside =
        x >= window_.left && x <= window_.right && y >= window_.top && y <= window_.bottom
      return inside ? DAY_START + ((y - box.top) / box.height) * (DAY_END - DAY_START) : null
    },
    onPick: () => setPane("day"),
    land: (element, from) => {
      element.animate(
        [{ transform: `translate(${from.x}px, ${from.y}px)` }, { transform: "none" }],
        {
          duration: 180,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
        },
      )
    },
  })

  const select = (id: string) => {
    tide.select(id)
    if (window.matchMedia(NARROW).matches) setPane("focus")
  }

  const tabs = [
    { key: "inbox", label: "Inbox", on: () => setPane("inbox") },
    { key: "day", label: "Day", on: () => setPane("day") },
    {
      key: "focus",
      label:
        tide.timer !== null && tide.current !== undefined
          ? timer(Math.abs(remaining(tide.current)))
          : "Focus",
      on: () => setPane("focus"),
    },
  ]

  return (
    <div
      className={`${THEME} ${s.page}`}
      style={{ "--tick": tide.fast ? "100ms" : "1s" } as CSSProperties}
    >
      <Announcer tide={tide} />
      <header className={s.header}>
        <h1>
          {weekday} {day}
          <span>{month}</span>
        </h1>
        <nav className={s.views} aria-label="Views">
          <button type="button" aria-current={view === "day"} onClick={() => show("day")}>
            Day
          </button>
          <button type="button" aria-current={view === "week"} onClick={() => show("week")}>
            Week
          </button>
        </nav>
      </header>

      {view === "week" ? (
        <Week today={today} />
      ) : (
        <main className={s.columns} data-pane={pane}>
          <Inbox tide={tide} onSelect={select} />
          <Timeline tide={tide} scroller={scroller} track={track} pane={pane} onSelect={select} />
          <Focus tide={tide} />
        </main>
      )}

      <nav className={s.tabs} aria-label="Parts of the day">
        {tabs.map(({ key, label, on }) => (
          <button
            key={key}
            type="button"
            aria-current={view === "day" && pane === key}
            aria-label={key === "focus" && label !== "Focus" ? `Focus ${label}` : undefined}
            onClick={() => {
              show("day")
              on()
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      <PlaceBar
        tide={tide}
        classes={{
          bar: s.placeBar,
          time: s.placeTime,
          slider: s.slider,
          button: s.placeStep,
          primary: s.placeGo,
        }}
      />
      <Ghost tide={tide} className={s.ghost}>
        {(task) => (
          <>
            <Square category={task.category} />
            {task.title}
            <span className={s.muted}>{span(task.minutes)}</span>
          </>
        )}
      </Ghost>
      <TaskEditor
        tide={tide}
        theme={THEME}
        length="stepper"
        mark={(category) => <Square category={category} />}
        classes={{
          backdrop: s.backdrop,
          popup: s.dialog,
          field: s.field,
          input: s.input,
          choices: s.choices,
          choice: s.choice,
          stepper: s.stepper,
          trigger: s.trigger,
          list: s.list,
          option: s.option,
          error: s.error,
          actions: s.dialogActions,
          secondary: s.quiet,
          primary: s.primary,
        }}
      />
    </div>
  )
}

function Inbox({
  tide,
  onSelect,
}: {
  readonly tide: Tide
  readonly onSelect: (id: string) => void
}) {
  const { waiting } = tide
  const open = waiting.filter((task) => !task.done).length
  return (
    <section className={s.inbox} aria-labelledby="inbox">
      <header className={s.columnHead}>
        <h2 id="inbox" tabIndex={-1} data-focus-fallback="">
          Inbox
        </h2>
        <span>{open} waiting</span>
      </header>
      <ul className={s.inboxList}>
        {waiting.map((task) => (
          <li
            key={task.id}
            className={s.item}
            data-done={task.done ? "" : undefined}
            data-selected={tide.selected?.id === task.id ? "" : undefined}
            {...tide.draggable(task)}
          >
            <DoneBox tide={tide} task={task} className={s.check}>
              <span>
                {task.done ? <IconCheck size={14} stroke={2.5} aria-hidden="true" /> : null}
              </span>
            </DoneBox>
            <button
              type="button"
              className={s.itemMain}
              data-task={task.id}
              onClick={() => onSelect(task.id)}
            >
              <span className={s.itemTitle}>{task.title}</span>
              <span className={s.itemMeta}>
                <Square category={task.category} />
                {CATEGORY_NAME[task.category]}
                <span>{span(task.minutes)}</span>
              </span>
            </button>
            {task.done ? null : (
              <button
                type="button"
                className={s.icon}
                aria-label={`Schedule ${task.title}`}
                title="Schedule"
                onClick={() => tide.pick(task.id)}
              >
                <IconCalendarPlus size={18} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {waiting.length === 0 ? (
        <p className={s.empty}>Everything has a time. Add a task to plan more.</p>
      ) : null}
      <button type="button" className={s.add} onClick={tide.add}>
        <IconPlus size={18} aria-hidden="true" />
        Add a task
      </button>
    </section>
  )
}

const slotStyle = (start: number, minutes: number) =>
  ({ "--from": (start - DAY_START) / 60, "--long": minutes / 60 }) as CSSProperties

function Timeline({
  tide,
  scroller,
  track,
  pane,
  onSelect,
}: {
  readonly tide: Tide
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly track: RefObject<HTMLDivElement | null>
  readonly pane: Pane
  readonly onSelect: (id: string) => void
}) {
  const { scheduled, placing, placingTask, now } = tide
  const minute = now / 60
  const marker = useRef<HTMLDivElement>(null)

  const toNow = (behavior: ScrollBehavior) => {
    const view = scroller.current
    if (view === null || marker.current === null) return
    view.scrollTo({ top: marker.current.offsetTop - view.clientHeight * 0.38, behavior })
  }
  const opened = useRef(false)
  useLayoutEffect(() => {
    const view = scroller.current
    if (opened.current || view === null || marker.current === null || view.clientHeight === 0)
      return
    opened.current = true
    view.scrollTo({ top: marker.current.offsetTop - view.clientHeight * 0.38 })
  }, [scroller, pane])

  return (
    <section className={s.day} aria-labelledby="timeline">
      <header className={s.columnHead}>
        <h2 id="timeline">Day</h2>
        <button
          type="button"
          className={s.link}
          onClick={() => {
            const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches
            toNow(calm ? "auto" : "smooth")
          }}
        >
          Jump to now
        </button>
      </header>
      <div className={s.scroller} ref={scroller}>
        <div className={s.track} ref={track}>
          <ol className={s.hours} aria-hidden="true">
            {HOURS.map((hour) => (
              <li key={hour} style={slotStyle(hour, 60)}>
                {clock(hour)}
              </li>
            ))}
          </ol>
          {tide.sessions.map((session) => (
            <span
              key={`${session.taskId}-${session.from}`}
              className={s.trace}
              data-live={tide.running && session === tide.sessions.at(-1) ? "" : undefined}
              style={slotStyle(session.from / 60, (session.to - session.from) / 60)}
              aria-hidden="true"
            />
          ))}
          <ol className={s.blocks}>
            {scheduled.map((task) => (
              <li key={task.id} style={slotStyle(task.start, task.minutes)}>
                <button
                  type="button"
                  className={s.block}
                  data-block={task.id}
                  data-task={task.id}
                  data-done={task.done ? "" : undefined}
                  data-active={tide.timer?.id === task.id ? "" : undefined}
                  data-selected={tide.selected?.id === task.id ? "" : undefined}
                  data-size={task.minutes < 30 ? "s" : task.minutes < 45 ? "m" : "l"}
                  onClick={() => onSelect(task.id)}
                  {...tide.draggable(task)}
                >
                  <span
                    className={s.fill}
                    style={{ transform: `scaleY(${progress(task)})` }}
                    aria-hidden="true"
                  />
                  <Square category={task.category} />
                  <span className={s.blockTitle}>
                    {task.title}
                    <span className="sr-only">, {CATEGORY_NAME[task.category]}, </span>
                    {task.done ? <span className={s.doneWord}>Done</span> : null}{" "}
                  </span>
                  <span className={s.mono}>{range(task.start, task.minutes)}</span>
                </button>
              </li>
            ))}
          </ol>
          {placing !== null && placing.start !== null && placingTask !== undefined ? (
            <div
              className={s.preview}
              data-preview=""
              style={slotStyle(placing.start, placingTask.minutes)}
              aria-hidden="true"
            >
              {range(placing.start, placingTask.minutes)}
            </div>
          ) : null}
          <div
            ref={marker}
            className={s.now}
            style={{ top: `${dayShare(minute) * 100}%` }}
            aria-hidden="true"
          >
            <span>{clock(minute)}</span>
          </div>
        </div>
      </div>
    </section>
  )
}

function Focus({ tide }: { readonly tide: Tide }) {
  const { current, totals } = tide
  const shown = tide.selected ?? current
  return (
    <section className={s.focus} aria-labelledby="focus">
      <header className={s.columnHead}>
        <h2 id="focus">Focus</h2>
        <FastClock tide={tide} className={s.link} />
      </header>
      {current === undefined ? (
        <p className={s.empty}>Nothing left to focus on. Add a task to start the timer.</p>
      ) : (
        <Readout tide={tide} task={current} />
      )}
      {shown === undefined ? null : (
        <Details tide={tide} task={shown} named={shown.id !== current?.id} />
      )}
      <dl className={s.totals}>
        <div>
          <dt>Planned</dt>
          <dd>{span(totals.planned)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{span(totals.focused)}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {totals.done} of {totals.tasks}
          </dd>
        </div>
      </dl>
    </section>
  )
}

function Readout({ tide, task }: { readonly tide: Tide; readonly task: Task }) {
  const left = remaining(task)
  const active = tide.timer?.id === task.id
  return (
    <div className={s.readout} data-active={active ? "" : undefined}>
      <p className={s.numerals} role="timer" aria-label={left < 0 ? "Time over" : "Time left"}>
        {left < 0 ? "+" : ""}
        {timer(Math.abs(left))}
      </p>
      <span className={s.meter} aria-hidden="true">
        <span style={{ transform: `scaleX(${progress(task)})` }} />
      </span>
      <p className={s.readoutTask}>{task.title}</p>
      <p className={s.readoutPlan}>
        {left < 0 ? "Over the plan of " : ""}
        {span(task.minutes)}
        {left < 0 ? "" : " planned"}
        {task.start === null ? ", no time yet" : `, ${range(task.start, task.minutes)}`}
      </p>
      <div className={s.controls}>
        <TimerControls tide={tide} task={task} main={s.primary} stop={s.quiet} />
      </div>
    </div>
  )
}

function Details({
  tide,
  task,
  named,
}: {
  readonly tide: Tide
  readonly task: Task
  /** Whether the task needs its name here, because the timer above shows another one. */
  readonly named: boolean
}) {
  return (
    <div className={s.details}>
      <h3 className={named ? undefined : "sr-only"}>
        <Square category={task.category} />
        <span>{task.title}</span>
      </h3>
      <ul>
        <li>
          <button type="button" onClick={() => tide.complete(task.id, !task.done)}>
            <IconCheck size={18} aria-hidden="true" />
            {task.done ? "Reopen" : "Mark done"}
          </button>
        </li>
        <li>
          <button type="button" onClick={() => tide.pick(task.id)}>
            <IconArrowsVertical size={18} aria-hidden="true" />
            {task.start === null ? "Schedule" : "Move"}
          </button>
        </li>
        {task.start === null ? null : (
          <li>
            <button type="button" onClick={() => tide.unschedule(task.id)}>
              <IconInbox size={18} aria-hidden="true" />
              Back to inbox
            </button>
          </li>
        )}
        <li>
          <button type="button" onClick={() => tide.edit(task.id)}>
            <IconPencil size={18} aria-hidden="true" />
            Edit
          </button>
        </li>
        <li>
          <button type="button" onClick={() => tide.remove(task.id)}>
            <IconTrash size={18} aria-hidden="true" />
            Remove
          </button>
        </li>
      </ul>
    </div>
  )
}

function Week({ today }: { readonly today: string }) {
  const days = pastWeek(today)
  const week = weekSummary(days)
  const longest = Math.max(...days.map((day) => Math.max(day.planned, day.focused)))
  const most = week.categories[0]?.focused ?? 1
  return (
    <main className={s.week}>
      <section aria-labelledby="week">
        <header className={s.columnHead}>
          <h2 id="week">Last seven days</h2>
          <span className={s.key} aria-hidden="true">
            <i /> Focused <i data-planned="" /> Planned
          </span>
        </header>
        <table className={s.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={s.barCell}>
                <span className="sr-only">Share of the plan focused</span>
              </th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day, index) => (
              <tr key={day.key} style={{ "--row": index } as CSSProperties}>
                <th scope="row">
                  {day.weekday} <span>{day.date}</span>
                </th>
                <td className={s.barCell}>
                  <span className="sr-only">{Math.round((day.focused / day.planned) * 100)}%</span>
                  <span className={s.bar} aria-hidden="true">
                    <span style={{ width: `${(day.planned / longest) * 100}%` }} />
                    <span style={{ width: `${(day.focused / longest) * 100}%` }} />
                  </span>
                </td>
                <td>{span(day.focused)}</td>
                <td>{span(day.planned)}</td>
                <td>
                  {day.done} of {day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td className={s.barCell}>
                <span>{Math.round((week.focused / week.planned) * 100)}% of the plan</span>
              </td>
              <td>{span(week.focused)}</td>
              <td>{span(week.planned)}</td>
              <td>
                {week.done} of {week.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where">
        <header className={s.columnHead}>
          <h2 id="where">Where the focus went</h2>
        </header>
        <ul className={s.where}>
          {week.categories.map(({ category, focused }, index) => (
            <li key={category} style={{ "--row": index } as CSSProperties}>
              <Square category={category} />
              <span>{CATEGORY_NAME[category]}</span>
              <span className={s.whereTime}>{span(focused)}</span>
              <span className={s.whereBar} aria-hidden="true">
                <span style={{ width: `${(focused / most) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
        {week.best === undefined ? null : (
          <p className={s.note}>
            {week.best.weekday} held the most focus: {span(week.best.focused)} of{" "}
            {span(week.best.planned)} planned.
          </p>
        )}
      </section>
    </main>
  )
}
