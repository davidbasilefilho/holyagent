"use client"

import { Progress } from "@base-ui/react/progress"
import {
  IconArrowBackUp,
  IconArrowDown,
  IconArrowUp,
  IconArrowsVertical,
  IconCalendarPlus,
  IconCheck,
  IconInbox,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconTable,
  IconTarget,
  IconCalendarTime,
  IconTrash,
} from "@tabler/icons-react"
import { useLayoutEffect, useRef, useState } from "react"

import {
  CATEGORY_NAMES,
  type Category,
  type Task,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_TOTAL,
} from "../../_tide/data"
import { prefersReducedMotion, swapView } from "../../_tide/motion"
import { Notices } from "../../_tide/notices"
import { PlaceBar } from "../../_tide/place-bar"
import { openingMinute } from "../../_tide/schedule"
import { TaskDialog } from "../../_tide/task-dialog"
import {
  clock,
  countdown,
  DAY_LENGTH,
  DAY_START,
  dayNumber,
  duration,
  HOURS,
  lastWeek,
  lastWeekLabel,
  monthName,
  weekdayName,
  yearNumber,
} from "../../_tide/time"
import { describeTask, type Tide, useTide, vars } from "../../_tide/use-tide"

import css from "./grid.module.css"

const MOTION = { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" }

const VIEWS = [
  { name: "inbox", label: "Inbox", Icon: IconInbox },
  { name: "day", label: "Day", Icon: IconCalendarTime },
  { name: "focus", label: "Focus", Icon: IconTarget },
  { name: "week", label: "Week", Icon: IconTable },
] as const

type View = (typeof VIEWS)[number]["name"]

const isNarrow = () => window.matchMedia("(max-width: 719px)").matches

/** The small square that marks a category; the name in words is always beside it or on the row. */
const mark = (category: Category) => (
  <span aria-hidden className={css.square} data-category={category} />
)

/** Vision 1: three open columns under a large date, and one signal blue. */
export function Grid() {
  const [view, setView] = useState<View>("day")
  const tray = useRef<HTMLElement | null>(null)
  const scroller = useRef<HTMLDivElement | null>(null)
  const hours = useRef<HTMLDivElement | null>(null)

  const show = (next: View) => {
    if (next !== view) swapView(() => setView(next))
  }

  const tide = useTide({
    policy: "nearest",
    motion: MOTION,
    tray,
    scroller,
    locate: (x, y) => {
      const frame = scroller.current?.getBoundingClientRect()
      const box = hours.current?.getBoundingClientRect()
      if (!frame || !box || x < frame.left || x > frame.right) return null
      if (y < frame.top || y > frame.bottom) return null
      return DAY_START + ((y - box.top) / box.height) * DAY_LENGTH
    },
    onPlaceByKeys: () => setView("day"),
  })
  const { now, minute, tasks, totals } = tide

  /** Brings a minute of the day near the top of the timeline. */
  const showMinute = (target: number, behavior: ScrollBehavior) => {
    const box = scroller.current
    const all = hours.current
    if (!box || !all) return
    const y = ((target - DAY_START) / DAY_LENGTH) * all.offsetHeight
    box.scrollTo({ top: y - box.clientHeight * 0.3, behavior })
  }

  const known = minute !== null
  const openAt = openingMinute(tasks, minute ?? DAY_START)
  const opening = useRef(openAt)
  useLayoutEffect(() => {
    opening.current = openAt
  })
  useLayoutEffect(() => {
    if (!known || view === "week") return
    const box = scroller.current
    const all = hours.current
    if (!box || !all) return
    const y = ((opening.current - DAY_START) / DAY_LENGTH) * all.offsetHeight
    box.scrollTop = y - box.clientHeight * 0.3
  }, [known, view])

  const week = view === "week"
  return (
    <main className={`${css.page} ${css.theme}`} data-view={view}>
      <header className={css.header}>
        <h1>
          {week ? "Last week" : now === 0 ? "\u00a0" : `${weekdayName(now)} ${dayNumber(now)}`}
          <span>
            {now === 0
              ? "\u00a0"
              : week
                ? lastWeekLabel(now)
                : `${monthName(now)} ${yearNumber(now)}`}
          </span>
        </h1>
        <div className={css.side}>
          <nav aria-label="View" className={css.switch}>
            <button type="button" aria-pressed={!week} onClick={() => show("day")}>
              <IconCalendarTime aria-hidden size={18} /> Day
            </button>
            <button type="button" aria-pressed={week} onClick={() => show("week")}>
              <IconTable aria-hidden size={18} /> Week
            </button>
          </nav>
          <dl className={css.totals}>
            <div>
              <dt>Planned</dt>
              <dd>{duration(week ? WEEK_TOTAL.planned : totals.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{duration(week ? WEEK_TOTAL.focused : totals.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {week
                  ? `${WEEK_TOTAL.done} of ${WEEK_TOTAL.tasks} tasks`
                  : `${totals.done} of ${totals.count} tasks`}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      {week ? (
        <Week tide={tide} />
      ) : (
        <div className={css.columns}>
          <Inbox
            tide={tide}
            tray={tray}
            onSelect={(task) => {
              tide.select(task.id)
              if (isNarrow()) show("focus")
            }}
          />
          <section className={css.day} aria-labelledby="day-title">
            <div className={css.head}>
              <h2 id="day-title">Day</h2>
              <button
                type="button"
                className={css.quiet}
                onClick={() =>
                  showMinute(minute ?? DAY_START, prefersReducedMotion() ? "auto" : "smooth")
                }
              >
                Now <span className={css.mono}>{minute === null ? "--:--" : clock(minute)}</span>
              </button>
            </div>
            <div ref={scroller} className={css.scroller}>
              <div ref={hours} className={css.hours}>
                {HOURS.map((hour) => (
                  <div key={hour} className={css.hour}>
                    <span className={css.mono}>{clock(hour * 60)}</span>
                  </div>
                ))}
                <ol>
                  {tide.scheduled.map((task) => (
                    <Slot
                      key={task.id}
                      tide={tide}
                      task={task}
                      onSelect={() => {
                        tide.select(task.id)
                        if (isNarrow()) show("focus")
                      }}
                    />
                  ))}
                </ol>
                {tide.shownMinute === null ? null : (
                  <div
                    aria-hidden
                    className={css.now}
                    data-running={tide.running}
                    style={vars({ "--at": tide.shownMinute - DAY_START })}
                  >
                    <span className={css.mono}>{clock(tide.shownMinute)}</span>
                  </div>
                )}
                {tide.placing === null || tide.placing.start === null ? null : (
                  <div
                    data-preview
                    className={css.preview}
                    style={vars({
                      "--at": tide.placing.start - DAY_START,
                      "--long": tide.placing.task.minutes,
                    })}
                  >
                    <span className={css.mono}>
                      {clock(tide.placing.start)}–
                      {clock(tide.placing.start + tide.placing.task.minutes)}
                    </span>
                  </div>
                )}
              </div>
            </div>
            <PlaceBar
              tide={tide}
              className={css.placeBar}
              earlier={
                <>
                  <IconArrowUp aria-hidden size={18} /> Earlier
                </>
              }
              later={
                <>
                  <IconArrowDown aria-hidden size={18} /> Later
                </>
              }
            >
              {tide.placing?.task.title}
              {tide.placing?.start == null ? null : (
                <span className={css.mono}>
                  {" "}
                  {clock(tide.placing.start)}–
                  {clock(tide.placing.start + tide.placing.task.minutes)}
                </span>
              )}
            </PlaceBar>
          </section>
          <Focus tide={tide} />
        </div>
      )}

      <nav aria-label="Sections" className={css.tabs}>
        {VIEWS.map(({ name, label, Icon }) => (
          <button key={name} type="button" aria-pressed={view === name} onClick={() => show(name)}>
            <Icon aria-hidden size={22} stroke={1.75} />
            {name === "focus" && tide.running ? (
              <span className={css.mono}>
                <span className={css.hidden}>Focus, </span>
                {countdown(tide.left)}
              </span>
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
            {tide.placing.returning ? "Back to inbox" : duration(tide.placing.task.minutes)}
          </span>
        </div>
      ) : null}
      <TaskDialog tide={tide} theme={css.theme} mark={mark} />
      <Notices theme={css.theme} viewport={css.toasts} toast={undefined} />
    </main>
  )
}

function Inbox({
  tide,
  tray,
  onSelect,
}: {
  readonly tide: Tide
  readonly tray: React.RefObject<HTMLElement | null>
  readonly onSelect: (task: Task) => void
}) {
  const { waiting, placing } = tide
  return (
    <section
      ref={tray}
      className={css.inbox}
      aria-labelledby="inbox-title"
      data-target={placing?.returning === true}
    >
      <div className={css.head}>
        <h2 id="inbox-title">
          Inbox <span>{waiting.length}</span>
        </h2>
        <button type="button" className={css.quiet} onClick={() => tide.openAdd()}>
          <IconPlus aria-hidden size={18} /> Add task
        </button>
      </div>
      {waiting.length === 0 ? (
        <p className={css.empty}>Every task has its place in the day.</p>
      ) : (
        <ul className={css.rows}>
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
                className={css.row}
                aria-pressed={tide.selected?.id === task.id}
                onPointerDown={(event) => tide.grab(event, task)}
                onClick={() => onSelect(task)}
              >
                {mark(task.category)}
                <strong data-done={task.done}>{task.title}</strong>
                <span>
                  {CATEGORY_NAMES[task.category]}, {duration(task.minutes)}
                </span>
              </button>
              <button
                type="button"
                className={css.icon}
                aria-label={`Schedule ${task.title}`}
                title="Schedule"
                onClick={() => tide.placeByKeys(task)}
              >
                <IconCalendarPlus aria-hidden size={20} stroke={1.75} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Slot({
  tide,
  task,
  onSelect,
}: {
  readonly tide: Tide
  readonly task: Task & { readonly start: number }
  readonly onSelect: () => void
}) {
  const live = tide.timer?.id === task.id
  return (
    <li
      data-move={task.id}
      data-lifted={tide.placing?.task.id === task.id}
      data-selected={tide.selected?.id === task.id}
      data-live={live}
      data-short={task.minutes < 45}
      className={css.slot}
      style={vars({
        "--at": task.start - DAY_START,
        "--long": task.minutes,
        "--share": tide.shareOf(task),
      })}
    >
      <span aria-hidden className={css.band}>
        <span />
      </span>
      <button
        type="button"
        data-item={task.id}
        className={css.block}
        aria-pressed={tide.selected?.id === task.id}
        onPointerDown={(event) => tide.grab(event, task)}
        onClick={onSelect}
      >
        {mark(task.category)}
        <strong data-done={task.done}>{task.title}</strong>
        <span aria-hidden className={css.mono}>
          {clock(task.start)}–{clock(task.start + task.minutes)}
        </span>
        <span className={css.hidden}>
          , {CATEGORY_NAMES[task.category]}, {describeTask(task, tide.secondsOf(task))}
        </span>
      </button>
      <button
        type="button"
        className={css.check}
        aria-pressed={task.done}
        aria-label={`Done: ${task.title}`}
        title={task.done ? "Reopen" : "Mark done"}
        onClick={() => tide.setDone(task, !task.done)}
      >
        <IconCheck aria-hidden size={14} stroke={2.5} />
      </button>
    </li>
  )
}

function Focus({ tide }: { readonly tide: Tide }) {
  const { focus, selected, running, timer, left } = tide
  if (focus === null)
    return (
      <section className={css.focus} aria-labelledby="focus-title">
        <div className={css.head}>
          <h2 id="focus-title">Focus</h2>
        </div>
        <p className={css.empty}>Select a task in the inbox or on the day to focus on it.</p>
      </section>
    )
  const time = countdown(Math.abs(left))
  const other = selected !== null && selected.id !== focus.id
  return (
    <section className={css.focus} aria-labelledby="focus-title">
      <div className={css.head}>
        <h2 id="focus-title">Focus</h2>
        <span>{running ? "Running" : timer === null ? "Ready" : "Paused"}</span>
      </div>
      <h3 className={css.task}>{focus.title}</h3>
      <p className={css.meta}>
        {mark(focus.category)}
        {CATEGORY_NAMES[focus.category]}
        <span className={css.mono}>
          {focus.start === null
            ? ""
            : `${clock(focus.start)}–${clock(focus.start + focus.minutes)}`}
        </span>
      </p>
      <p
        className={css.timer}
        data-running={running}
        style={vars({ "--digits": time.length + (left < 0 ? 1 : 0) })}
      >
        {left < 0 ? "+" : ""}
        {time}
      </p>
      <Progress.Root
        className={css.progress}
        aria-label="Focused so far"
        value={Math.round(tide.shareOf(focus) * 100)}
      >
        <Progress.Track className={css.track}>
          <span
            className={css.fill}
            data-live={timer !== null}
            style={vars({ "--share": tide.shareOf(focus) })}
          />
        </Progress.Track>
      </Progress.Root>
      <p className={css.under}>
        <span>{left < 0 ? "over the plan" : "left"}</span>
        <span>
          {duration(Math.floor(tide.spent / 60))} of {duration(focus.minutes)}
        </span>
      </p>
      <div className={css.controls}>
        {running ? (
          <button type="button" data-start className={css.primary} onClick={tide.pause}>
            <IconPlayerPause aria-hidden size={18} /> Pause
          </button>
        ) : (
          <button
            type="button"
            data-start
            className={css.primary}
            onClick={() => tide.start(focus)}
          >
            <IconPlayerPlay aria-hidden size={18} /> {timer === null ? "Start focus" : "Resume"}
          </button>
        )}
        <button type="button" className={css.quiet} disabled={timer === null} onClick={tide.stop}>
          <IconPlayerStop aria-hidden size={18} /> Stop
        </button>
        <button
          type="button"
          className={css.quiet}
          title="Add five minutes you spent without the timer"
          onClick={() => tide.log(focus, 5)}
        >
          +5 min
        </button>
      </div>
      {selected === null ? null : (
        <div className={css.actions}>
          {other ? (
            <>
              <h3>{selected.title}</h3>
              <button type="button" onClick={() => tide.start(selected)}>
                <IconPlayerPlay aria-hidden size={18} /> Focus on this instead
              </button>
            </>
          ) : null}
          <button type="button" onClick={() => tide.setDone(selected, !selected.done)}>
            {selected.done ? (
              <IconArrowBackUp aria-hidden size={18} />
            ) : (
              <IconCheck aria-hidden size={18} />
            )}
            {selected.done ? "Reopen" : "Mark done"}
          </button>
          <button type="button" onClick={() => tide.openEdit(selected)}>
            <IconPencil aria-hidden size={18} /> Edit
          </button>
          <button type="button" onClick={() => tide.placeByKeys(selected)}>
            <IconArrowsVertical aria-hidden size={18} />
            {selected.start === null ? "Schedule" : "Move"}
          </button>
          {selected.start === null ? null : (
            <button type="button" onClick={() => tide.unschedule(selected)}>
              <IconInbox aria-hidden size={18} /> Back to inbox
            </button>
          )}
          <button type="button" onClick={() => tide.remove(selected)}>
            <IconTrash aria-hidden size={18} /> Remove
          </button>
        </div>
      )}
    </section>
  )
}

const LONGEST_DAY = Math.max(...WEEK.flatMap((day) => [day.planned, day.focused]))
const MOST = Math.max(...WEEK_CATEGORIES.map((one) => one.focused))

function Week({ tide }: { readonly tide: Tide }) {
  const { totals, now } = tide
  const dates = now === 0 ? [] : lastWeek(now)
  const scale = Math.max(LONGEST_DAY, totals.planned, totals.focused)
  const rows = [
    ...WEEK.map((day, index) => {
      const date = dates[index]
      return {
        name: day.name,
        date: date === undefined ? "" : `${dayNumber(date)} ${monthName(date).slice(0, 3)}`,
        done: `${day.done} of ${day.tasks.length}`,
        planned: day.planned,
        focused: day.focused,
        live: false,
      }
    }),
    {
      name: "Today",
      date: "so far",
      done: `${totals.done} of ${totals.count}`,
      planned: totals.planned,
      focused: totals.focused,
      live: true,
    },
  ]
  return (
    <div className={css.week}>
      <section aria-labelledby="week-title">
        <div className={css.head}>
          <h2 id="week-title">Each day</h2>
          <span className={css.legend}>
            <span aria-hidden data-key="focused" /> Focused <span aria-hidden data-key="planned" />{" "}
            Planned
          </span>
        </div>
        <p className={css.weekTotals}>
          {duration(WEEK_TOTAL.focused)} of {duration(WEEK_TOTAL.planned)}, {WEEK_TOTAL.done} of{" "}
          {WEEK_TOTAL.tasks} tasks done
        </p>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Tasks done</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Of plan</th>
              <th aria-hidden className={css.barHead} />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.name} data-live={row.live} data-running={row.live && tide.running}>
                <th scope="row">
                  {row.name} <span>{row.date}</span>
                </th>
                <td>{row.done}</td>
                <td>{duration(row.planned)}</td>
                <td>{duration(row.focused)}</td>
                <td>{row.planned === 0 ? 0 : Math.round((row.focused / row.planned) * 100)}%</td>
                <td aria-hidden className={css.barCell}>
                  <span
                    className={css.bar}
                    style={vars({
                      "--planned": row.planned / scale,
                      "--focused": row.focused / scale,
                      "--order": index,
                    })}
                  >
                    <span />
                    <span />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <div className={css.head}>
          <h2 id="where-title">Where the focus went</h2>
        </div>
        <ul className={css.where}>
          {WEEK_CATEGORIES.map(({ category, focused }, index) => (
            <li key={category}>
              {mark(category)}
              <span>{CATEGORY_NAMES[category]}</span>
              <span>{duration(focused)}</span>
              <span
                aria-hidden
                className={css.share}
                style={vars({ "--focused": focused / MOST, "--order": index })}
              />
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
