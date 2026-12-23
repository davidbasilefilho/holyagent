"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import {
  IconArrowBarToLeft,
  IconArrowBarToRight,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlus,
  IconRotate,
  IconTrash,
} from "@tabler/icons-react"
import { useEffect, useRef } from "react"

import {
  CATEGORY_NAMES,
  type CategoryId,
  DAY_MINUTES,
  DAY_START,
  focusByCategory,
  HOURS,
  scheduledOf,
  summarize,
  type Task,
  TODAY,
  waitingOf,
  weekOf,
} from "../../tide/data"
import { TaskEditor, useEditor } from "../../tide/editor"
import { glide, useMedia, useShuffle, useView } from "../../tide/hooks"
import { CarryBar, FastClock, Notice } from "../../tide/parts"
import { type Tide, useTide } from "../../tide/store"
import { clock, length, nextFree, progress, readout, span } from "../../tide/time"
import { type Mover, useMove } from "../../tide/use-move"

import s from "./grid.module.css"

const HOUR = 60
const VIEWS = ["inbox", "day", "focus", "week"] as const
type View = (typeof VIEWS)[number]

const yOf = (minute: number) => ((minute - DAY_START) / 60) * HOUR
const hoursMinutes = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`

const Square = ({ category }: { readonly category: CategoryId }) => (
  <span className={s.square} data-category={category} aria-hidden="true" />
)

const DoneBox = ({ tide, task }: { readonly tide: Tide; readonly task: Task }) => (
  <Checkbox.Root
    className={s.check}
    data-still=""
    checked={task.done}
    onCheckedChange={() => tide.toggleDone(task.id)}
    aria-label={`Done: ${task.title}`}
  >
    <Checkbox.Indicator className={s.checkMark}>
      <IconCheck aria-hidden="true" size={14} stroke={3} />
    </Checkbox.Indicator>
  </Checkbox.Root>
)

interface RowProps {
  readonly tide: Tide
  readonly mover: Mover
  readonly task: Task
  readonly onOpen: (task: Task) => void
}

const InboxRow = ({ tide, mover, task, onOpen }: RowProps) => (
  <li
    className={s.row}
    data-selected={tide.selected?.id === task.id ? "" : undefined}
    data-done={task.done ? "" : undefined}
    {...mover.taskProps(task)}
  >
    <DoneBox tide={tide} task={task} />
    <button
      type="button"
      className={s.rowName}
      aria-pressed={tide.selected?.id === task.id}
      onClick={() => onOpen(task)}
    >
      <span className={s.rowTitle}>{task.title}</span>
      <span className={s.rowMeta}>
        <Square category={task.category} />
        {CATEGORY_NAMES[task.category]}, {length(task.minutes)}
      </span>
    </button>
    <button {...mover.gripProps(task)} className={s.grip}>
      <IconGripVertical aria-hidden="true" size={18} />
    </button>
  </li>
)

const Block = ({ tide, mover, task, onOpen }: RowProps & { readonly task: Task }) => {
  const live = tide.isRunning(task.id)
  return (
    <li
      className={s.block}
      style={{ top: yOf(task.start ?? 0), height: (task.minutes / 60) * HOUR }}
      data-size={task.minutes <= 15 ? "small" : task.minutes <= 30 ? "line" : undefined}
      data-selected={tide.selected?.id === task.id ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-live={live ? "" : undefined}
      {...mover.taskProps(task)}
    >
      <span className={s.band} aria-hidden="true">
        <span style={{ transform: `scaleY(${progress(task)})` }} />
      </span>
      <DoneBox tide={tide} task={task} />
      <button
        type="button"
        className={s.blockName}
        aria-pressed={tide.selected?.id === task.id}
        onClick={() => onOpen(task)}
      >
        <span className={s.blockTitle}>
          <Square category={task.category} />
          <span>{task.title}</span>
        </span>
        <span className="sr-only">, {CATEGORY_NAMES[task.category]}, </span>
        <span className={s.blockTime}>{span(task.start ?? 0, task.minutes)}</span>
      </button>
      <button {...mover.gripProps(task)} className={s.grip}>
        <IconGripVertical aria-hidden="true" size={18} />
      </button>
    </li>
  )
}

const Timeline = ({
  tide,
  mover,
  onOpen,
}: {
  readonly tide: Tide
  readonly mover: Mover
  readonly onOpen: (task: Task) => void
}) => {
  const { move } = mover
  const now = tide.seconds / 60
  return (
    <div className={s.track} data-track="" style={{ height: yOf(DAY_START + DAY_MINUTES) + 24 }}>
      <div aria-hidden="true">
        {HOURS.map((hour) => (
          <div key={hour} className={s.hour} style={{ top: yOf(hour * 60) }}>
            {Math.abs(hour * 60 - now) > 18 && <span>{clock(hour * 60)}</span>}
          </div>
        ))}
      </div>
      <ol aria-label="Scheduled tasks">
        {scheduledOf(tide.tasks).map((task) => (
          <Block key={task.id} tide={tide} mover={mover} task={task} onOpen={onOpen} />
        ))}
      </ol>
      {move !== null && move.start !== null && (
        <div
          className={s.slot}
          data-preview=""
          style={{ top: yOf(move.start), height: (move.task.minutes / 60) * HOUR }}
        >
          {move.by === "keys" && <span>{span(move.start, move.task.minutes)}</span>}
        </div>
      )}
      {now <= DAY_START + DAY_MINUTES && (
        <div
          className={s.now}
          data-now=""
          data-live={tide.timer?.running ? "" : undefined}
          style={{ transform: `translateY(${yOf(now)}px)` }}
        >
          <span>
            <span className="sr-only">Now </span>
            {clock(tide.minute)}
          </span>
        </div>
      )}
    </div>
  )
}

const TaskActions = ({
  tide,
  task,
  onEdit,
}: {
  readonly tide: Tide
  readonly task: Task
  readonly onEdit: (task: Task) => void
}) => {
  const free = task.start === null ? nextFree(tide.tasks, tide.minute, task.minutes, task.id) : null
  return (
    <ul className={s.actions} aria-label={`Actions for ${task.title}`}>
      <li>
        <button type="button" onClick={() => tide.toggleDone(task.id)}>
          {task.done ? (
            <IconRotate aria-hidden="true" size={18} />
          ) : (
            <IconCheck aria-hidden="true" size={18} />
          )}
          {task.done ? "Open again" : "Mark done"}
        </button>
      </li>
      <li>
        {task.start === null ? (
          <button
            type="button"
            disabled={free === null}
            onClick={() => free !== null && tide.place(task.id, free)}
          >
            <IconArrowBarToRight aria-hidden="true" size={18} />
            {free === null ? "No gap long enough today" : `Schedule at ${clock(free)}`}
          </button>
        ) : (
          <button type="button" onClick={() => tide.unplace(task.id)}>
            <IconArrowBarToLeft aria-hidden="true" size={18} />
            Back to inbox
          </button>
        )}
      </li>
      <li>
        <button type="button" onClick={() => onEdit(task)}>
          <IconPencil aria-hidden="true" size={18} />
          Edit
        </button>
      </li>
      <li>
        <button type="button" onClick={() => tide.remove(task.id)}>
          <IconTrash aria-hidden="true" size={18} />
          Remove
        </button>
      </li>
    </ul>
  )
}

const FocusPanel = ({
  tide,
  onEdit,
}: {
  readonly tide: Tide
  readonly onEdit: (task: Task) => void
}) => {
  const { focus: task, timer, timed, selected } = tide
  if (task === null)
    return (
      <p className={s.empty}>Nothing selected. Choose a task in the inbox or on the timeline.</p>
    )
  const { value, over } = readout(task)
  const other = timed !== null && selected !== null && selected.id !== timed.id ? selected : null
  const status =
    timer === null
      ? task.done
        ? "Done"
        : "Remaining"
      : over
        ? "Over plan"
        : timer.running
          ? "Remaining, running"
          : "Remaining, paused"
  return (
    <div className={s.focus}>
      <p className={s.status}>{status}</p>
      <p
        className={s.timer}
        role="timer"
        data-long={value.length > 5 ? "" : undefined}
        data-live={timer?.running ? "" : undefined}
      >
        {value}
      </p>
      <div className={s.progress} data-live={timer?.running ? "" : undefined} aria-hidden="true">
        <span style={{ transform: `scaleX(${progress(task)})` }} />
      </div>
      <h3 className={s.focusTitle}>{task.title}</h3>
      <dl className={s.facts}>
        <div>
          <dt>Category</dt>
          <dd>
            <Square category={task.category} /> {CATEGORY_NAMES[task.category]}
          </dd>
        </div>
        <div>
          <dt>Planned</dt>
          <dd>{task.start === null ? "Not scheduled" : span(task.start, task.minutes)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>
            {length(Math.floor(task.focused / 60))} of {length(task.minutes)}
          </dd>
        </div>
      </dl>
      <div className={s.controls}>
        {timer?.running ? (
          <button type="button" className={s.primary} onClick={tide.pause}>
            Pause
          </button>
        ) : (
          <button type="button" className={s.primary} onClick={() => tide.start(task.id)}>
            {timer === null ? "Start focus" : "Resume"}
          </button>
        )}
        <button type="button" className={s.secondary} disabled={timer === null} onClick={tide.stop}>
          Stop
        </button>
      </div>
      {other !== null && (
        <div className={s.other}>
          <h3>{other.title}</h3>
          <button type="button" className={s.secondary} onClick={() => tide.start(other.id)}>
            Focus on this instead
          </button>
        </div>
      )}
      <TaskActions tide={tide} task={other ?? task} onEdit={onEdit} />
      <FastClock tide={tide} className={s.fast} />
    </div>
  )
}

const Week = ({ tide }: { readonly tide: Tide }) => {
  const days = weekOf(tide.tasks).map((day) => ({ ...day, ...summarize(day.tasks) }))
  const all = days.flatMap((day) => day.tasks)
  const total = summarize(all)
  const longest = Math.max(...days.map((day) => Math.max(day.planned, day.focused)))
  const categories = focusByCategory(all)
  const most = Math.max(1, ...categories.map((entry) => entry.minutes))
  return (
    // It scrolls on a small screen and holds no control, so it takes the focus itself.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={s.week} aria-label="The past seven days" tabIndex={0}>
      <section aria-labelledby="days-title">
        <h2 id="days-title" className={s.columnTitle}>
          Days
        </h2>
        <table className={s.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
              <th scope="col" className={s.barHead}>
                Focused of planned
              </th>
            </tr>
          </thead>
          <tbody>
            {days.map((day, index) => (
              <tr key={day.id} data-today={day.id === "today" ? "" : undefined}>
                <th scope="row">
                  {day.short} {day.date}
                  {day.id === "today" && <span className={s.todayTag}> today</span>}
                </th>
                <td>{hoursMinutes(day.planned)}</td>
                <td>{hoursMinutes(day.focused)}</td>
                <td>
                  {day.done} of {day.count}
                </td>
                <td className={s.barCell}>
                  <span
                    className={s.bar}
                    style={{
                      width: `calc((100% - 56px) * ${day.planned / longest})`,
                      animationDelay: `${index * 30}ms`,
                    }}
                    aria-hidden="true"
                  >
                    <span style={{ transform: `scaleX(${day.share})` }} />
                  </span>
                  <span className={s.share}>{Math.round(day.share * 100)}%</span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{hoursMinutes(total.planned)}</td>
              <td>{hoursMinutes(total.focused)}</td>
              <td>
                {total.done} of {total.count}
              </td>
              <td className={s.totalShare}>{Math.round(total.share * 100)}% of the plan focused</td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="categories-title">
        <h2 id="categories-title" className={s.columnTitle}>
          Where the focus went
        </h2>
        <ol className={s.categories}>
          {categories.map((entry, index) => (
            <li key={entry.id}>
              <span className={s.categoryName}>
                <Square category={entry.id} /> {CATEGORY_NAMES[entry.id]}
              </span>
              <span className={s.categoryTime}>{hoursMinutes(entry.minutes)}</span>
              <span
                className={s.categoryBar}
                style={{
                  width: `${(entry.minutes / most) * 100}%`,
                  animationDelay: `${index * 30}ms`,
                }}
                aria-hidden="true"
              />
            </li>
          ))}
        </ol>
      </section>
    </section>
  )
}

/** The whole of vision 1. */
export const Grid = () => {
  const tide = useTide()
  const editor = useEditor()
  const [view, setView] = useView<View>(VIEWS, "day")
  const narrow = useMedia("(max-width: 899px)")
  const scroller = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLUListElement>(null)
  const waiting = waitingOf(tide.tasks)
  const today = summarize(scheduledOf(tide.tasks))
  const week = view === "week"

  const mover = useMove({
    tide,
    onClash: "nearest",
    scroller: () => scroller.current,
    settle: { duration: 160, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    spotAt: (x, y) => {
      const area = scroller.current?.getBoundingClientRect()
      const track = scroller.current?.querySelector("[data-track]")?.getBoundingClientRect()
      if (area === undefined || track === undefined) return null
      if (x >= area.left && x <= area.right && y >= area.top - 40)
        return DAY_START + ((y - track.top) / HOUR) * 60
      const list = inbox.current?.getBoundingClientRect()
      return list !== undefined && list.width > 0 && x < area.left ? "waiting" : null
    },
    onLift: () => setView("day", "once"),
    onCancel: (task) => {
      if (narrow && task.start === null) setView("inbox", "once")
    },
  })

  useShuffle(inbox, waiting.map((task) => task.id).join(), { duration: 160, easing: "ease-out" })

  const toNow = (behavior: ScrollBehavior) => {
    const box = scroller.current
    if (box === null) return
    box.scrollTo({ top: yOf(tide.minute) - box.clientHeight * 0.3, behavior })
  }

  const opened = useRef(false)
  useEffect(() => {
    // The day opens at the present moment, once, however it is first shown.
    if (opened.current || week) return
    opened.current = true
    toNow("instant")
  })

  const open = (task: Task) => {
    tide.select(task.id)
    if (narrow) setView("focus")
  }

  const labels: Readonly<Record<View, string>> = {
    inbox: "Inbox",
    day: "Day",
    focus: "Focus",
    week: "Week",
  }

  return (
    <div className={s.root} data-view={view}>
      <header className={s.header}>
        <h1 className={s.date}>
          {week ? "8 to 14" : `${TODAY.weekday} ${TODAY.date}`} <span>{TODAY.month}</span>
        </h1>
        <dl className={s.totals} hidden={week}>
          <div>
            <dt>Planned</dt>
            <dd>{length(today.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{length(today.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {today.done} of {today.count}
            </dd>
          </div>
        </dl>
        <nav className={s.switch} aria-label="Day or week">
          <button
            type="button"
            aria-current={week ? undefined : "page"}
            onClick={() => setView("day")}
          >
            Day
          </button>
          <button
            type="button"
            aria-current={week ? "page" : undefined}
            onClick={() => setView("week")}
          >
            Week
          </button>
        </nav>
      </header>

      <main className={s.main}>
        {week ? (
          <Week tide={tide} />
        ) : (
          <div className={s.columns}>
            <section className={s.inbox} aria-labelledby="inbox-title">
              <h2 id="inbox-title" className={s.columnTitle}>
                Inbox <span>{waiting.length}</span>
                <button type="button" className={s.quiet} onClick={editor.addTask}>
                  <IconPlus aria-hidden="true" size={16} /> Add task
                </button>
              </h2>
              <div className={s.scroll} data-target={mover.move?.overWaiting ? "" : undefined}>
                <ul ref={inbox} className={s.rows}>
                  {waiting.map((task) => (
                    <InboxRow key={task.id} tide={tide} mover={mover} task={task} onOpen={open} />
                  ))}
                </ul>
                {waiting.length === 0 && (
                  <p className={s.empty}>Everything is on the timeline. Add a task to plan more.</p>
                )}
              </div>
            </section>

            <section className={s.day} aria-labelledby="day-title">
              <h2 id="day-title" className={s.columnTitle}>
                Timeline
                <button type="button" className={s.quiet} onClick={() => toNow(glide())}>
                  Now, {clock(tide.minute)}
                </button>
              </h2>
              <div ref={scroller} className={s.scroll}>
                <Timeline tide={tide} mover={mover} onOpen={open} />
              </div>
            </section>

            <section className={s.panel} aria-labelledby="focus-title">
              <h2 id="focus-title" className={s.columnTitle}>
                Focus
              </h2>
              <div className={s.scroll}>
                <FocusPanel tide={tide} onEdit={editor.editTask} />
              </div>
            </section>
          </div>
        )}
      </main>

      <nav className={s.tabs} aria-label="Views">
        {VIEWS.map((entry) => (
          <button
            key={entry}
            type="button"
            aria-current={view === entry ? "page" : undefined}
            data-live={entry === "focus" && tide.timer?.running ? "" : undefined}
            onClick={() => setView(entry)}
          >
            {labels[entry]}
            {entry === "inbox" && <span> {waiting.length}</span>}
            {entry === "focus" && tide.timed !== null && <span> {readout(tide.timed).value}</span>}
          </button>
        ))}
      </nav>

      {mover.move?.by === "pointer" && (
        <div ref={mover.ghostRef} className={s.ghost} aria-hidden="true">
          <Square category={mover.move.task.category} /> {mover.move.task.title}
          {mover.move.start !== null && (
            <span className={s.ghostTime}>{span(mover.move.start, mover.move.task.minutes)}</span>
          )}
        </div>
      )}
      <CarryBar mover={mover} className={s.notice} />
      <Notice tide={tide} className={s.notice} />
      <TaskEditor
        tide={tide}
        editor={editor}
        theme={s.editor}
        lengthAs="counter"
        mark={(category) => <Square category={category} />}
      />
    </div>
  )
}
