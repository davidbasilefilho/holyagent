"use client"

import { Button } from "@base-ui/react/button"
import { Checkbox } from "@base-ui/react/checkbox"
import {
  IconArrowBackUp,
  IconArrowsVertical,
  IconCalendarPlus,
  IconCalendarWeek,
  IconCheck,
  IconCurrentLocation,
  IconInbox,
  IconLayoutList,
  IconPencil,
  IconPlus,
  IconTarget,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect } from "react"

import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  HOURS,
  type Task,
} from "../../tide/data"
import { FocusButtons, SpeedButton } from "../../tide/focus-buttons"
import { Placer } from "../../tide/placer"
import {
  clock,
  countdown,
  dayMonthShort,
  length,
  monthYear,
  progress,
  remaining,
  span,
  weekday,
} from "../../tide/plan"
import { TaskDialog, useEditor } from "../../tide/task-dialog"
import { Toasts, useToasts } from "../../tide/toasts"
import { usePlanner } from "../../tide/use-planner"
import { type Tide, totalsOf, useTide, useToday, useView, useWeek } from "../../tide/use-tide"

import s from "./vision.module.css"

const VIEWS = [
  { id: "day", name: "Day", icon: IconLayoutList },
  { id: "inbox", name: "Inbox", icon: IconInbox },
  { id: "focus", name: "Focus", icon: IconTarget },
  { id: "week", name: "Week", icon: IconCalendarWeek },
] as const

const vars = (values: Readonly<Record<`--${string}`, string | number>>) => values as CSSProperties

const Square = ({ category }: { readonly category: CategoryId }) => (
  <i className={s.square} data-category={category} aria-hidden="true" />
)

/** Where a time sits on the timeline, in hours from its top. */
const top = (minutes: number) => (minutes - DAY_START) / 60

const TIMELINE = "[data-timeline]"

const locate = (x: number, y: number) => {
  const inside = (box: DOMRect) =>
    box.width > 0 && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
  const lane = document.querySelector(TIMELINE)
  const window = document.querySelector("[data-scroller]")
  if (lane !== null && window !== null && inside(window.getBoundingClientRect())) {
    const box = lane.getBoundingClientRect()
    return DAY_START + ((y - box.top) / box.height) * (DAY_END - DAY_START)
  }
  const inbox = document.querySelector("[data-inbox]")
  return inbox !== null && inside(inbox.getBoundingClientRect()) ? "waiting" : null
}

const Week = ({ tide, today }: { readonly tide: Tide; readonly today: Date }) => {
  const week = useWeek(tide, today)
  const totals = totalsOf(week)
  const most = Math.max(...totals.categories.map(({ focused }) => focused))
  return (
    <section className={s.week} aria-labelledby="week-title">
      <div className={s.head}>
        <h2 id="week-title">Past seven days</h2>
        <p className={s.key}>
          <span>
            <i className={s.keyFocused} aria-hidden="true" /> Focused
          </span>
          <span>
            <i className={s.keyPlanned} aria-hidden="true" /> Planned
          </span>
        </p>
      </div>
      <table className={s.table}>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col" className={s.wide}>
              Focused of planned
            </th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {week.map(({ date, today: live, summary }, index) => (
            <tr key={date.getTime()}>
              <th scope="row">
                <b>{live ? "Today" : weekday(date)}</b> <span>{dayMonthShort(date)}</span>
              </th>
              <td className={s.wide}>
                <div
                  className={s.bar}
                  aria-hidden="true"
                  style={vars({
                    "--planned": summary.planned / totals.longest,
                    "--focused": summary.focused / totals.longest,
                    "--row": index,
                  })}
                >
                  <i />
                  <b />
                </div>
                <span className="sr-only">
                  {Math.round((summary.focused / Math.max(1, summary.planned)) * 100)}%
                </span>
              </td>
              <td className={s.mono}>{length(summary.focused)}</td>
              <td className={s.mono}>{length(summary.planned)}</td>
              <td className={s.mono}>
                {summary.done} of {summary.total}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">
              <b>Week</b>
            </th>
            <td className={s.wide}>
              {Math.round((totals.focused / totals.planned) * 100)}% of the planned time was focused
            </td>
            <td className={s.mono}>{length(totals.focused)}</td>
            <td className={s.mono}>{length(totals.planned)}</td>
            <td className={s.mono}>
              {totals.done} of {totals.total}
            </td>
          </tr>
        </tfoot>
      </table>
      <div className={s.where}>
        <div className={s.head}>
          <h2>Where the focus went</h2>
        </div>
        <ul>
          {totals.categories
            .toSorted((a, b) => b.focused - a.focused)
            .map(({ id, name, focused }) => (
              <li key={id}>
                <Square category={id} />
                <span>{name}</span>
                <span className={s.mono}>{length(focused)}</span>
                <i
                  className={s.share}
                  data-category={id}
                  aria-hidden="true"
                  style={vars({ "--share": focused / most })}
                />
              </li>
            ))}
        </ul>
        {totals.best && (
          <p className={s.note}>
            {weekday(totals.best.date)} had the most focus: {length(totals.best.summary.focused)} of{" "}
            {length(totals.best.summary.planned)} planned.
          </p>
        )}
      </div>
    </section>
  )
}

/** Vision 1, Grid: three open columns under a large date, one signal colour, no boxes. */
export const Vision = ({ builtOn }: { readonly builtOn: string }) => {
  const toasts = useToasts()
  const tide = useTide(toasts.notify)
  const today = useToday(builtOn)
  const [view, setView] = useView(["day", "inbox", "focus", "week"])
  const editor = useEditor()
  const planner = usePlanner(tide, {
    locate,
    reach: 30,
    settle: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    scroller: "[data-scroller]",
    onPick: () => setView("day"),
  })
  const { current, selected, timer } = tide
  const { preview } = planner

  const toNow = (behavior: ScrollBehavior) => {
    const window = document.querySelector("[data-scroller]")
    const lane = document.querySelector(TIMELINE)
    if (window === null || lane === null) return
    const share = (tide.now - DAY_START) / (DAY_END - DAY_START)
    window.scrollTo({
      top: share * lane.clientHeight - window.clientHeight * 0.22,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : behavior,
    })
  }

  useEffect(() => {
    const window = document.querySelector("[data-scroller]")
    const lane = document.querySelector(TIMELINE)
    if (window === null || lane === null || window.scrollTop > 0) return
    const share = (tide.now - DAY_START) / (DAY_END - DAY_START)
    window.scrollTop = share * lane.clientHeight - window.clientHeight * 0.22
    // Only as the day comes into view, not as the clock moves.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [view])

  const block = (task: Task) => {
    const live = timer?.id === task.id
    return (
      <li
        key={task.id}
        className={s.block}
        data-flip={task.id}
        data-short={task.minutes < 45 || undefined}
        data-done={task.done || undefined}
        data-live={live || undefined}
        data-lifted={preview?.task.id === task.id || undefined}
        style={vars({
          "--top": top(task.start ?? 0),
          "--span": task.minutes / 60,
          "--done": progress(task),
        })}
      >
        <button
          type="button"
          className={s.pick}
          data-focus={task.id}
          aria-pressed={selected?.id === task.id}
          onClick={() => tide.select(task.id)}
          {...planner.grip(task)}
        >
          <i className={s.band} aria-hidden="true" />
          <span className={s.name}>
            <Square category={task.category} />
            <span className={s.title}>{task.title}</span>
            {task.done && <IconCheck size={14} aria-hidden="true" />}
            {task.done && <span className="sr-only">done</span>}
          </span>
          <span className={s.meta}>
            <span className={s.mono}>{span(task.start ?? 0, task.minutes)}</span>
            <span className={s.kind}>{categoryName(task.category)}</span>
          </span>
        </button>
      </li>
    )
  }

  const detail = selected ?? current

  return (
    <div
      className={s.root}
      data-view={view}
      data-active={timer !== null || undefined}
      style={vars({ "--tick": `${tide.tick}ms` })}
    >
      <header className={s.header}>
        <h1 className={s.date}>
          {weekday(today)} {today.getDate()}
          <span>{monthYear(today)}</span>
        </h1>
        <div className={s.side}>
          <p className={s.brand}>Tide</p>
          <nav className={s.nav} aria-label="Views">
            {VIEWS.map(({ id, name, icon: Icon }) => (
              <a
                key={id}
                href={`#${id}`}
                data-id={id}
                aria-current={view === id ? "page" : undefined}
              >
                <Icon aria-hidden="true" size={20} />
                {name}
              </a>
            ))}
          </nav>
          <dl className={s.totals}>
            <div>
              <dt>Planned</dt>
              <dd>{length(tide.today.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{length(tide.today.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {tide.today.done} of {tide.today.total}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      <main className={s.main}>
        {view === "week" ? (
          <Week tide={tide} today={today} />
        ) : (
          <>
            <section
              className={s.inbox}
              data-inbox
              data-over={planner.overWaiting || undefined}
              aria-labelledby="inbox-title"
            >
              <div className={s.head}>
                <h2 id="inbox-title">
                  Inbox <span>{tide.waiting.length}</span>
                </h2>
                <Button className={s.text} data-focus-fallback onClick={editor.add}>
                  <IconPlus aria-hidden="true" size={16} />
                  Add task
                </Button>
              </div>
              {tide.waiting.length === 0 ? (
                <p className={s.empty}>
                  Nothing is waiting. Add a task, or drag one back from the day.
                </p>
              ) : (
                <ul className={s.rows}>
                  {tide.waiting.map((task) => (
                    <li
                      key={task.id}
                      className={s.row}
                      data-flip={task.id}
                      data-done={task.done || undefined}
                      data-chosen={selected?.id === task.id || undefined}
                      data-lifted={preview?.task.id === task.id || undefined}
                    >
                      <Checkbox.Root
                        className={s.check}
                        checked={task.done}
                        aria-label={`${task.title} is done`}
                        onCheckedChange={() => tide.toggleDone(task.id)}
                      >
                        <Checkbox.Indicator className={s.mark}>
                          <IconCheck aria-hidden="true" size={14} stroke={3} />
                        </Checkbox.Indicator>
                      </Checkbox.Root>
                      <button
                        type="button"
                        className={s.rowPick}
                        data-focus={task.id}
                        aria-pressed={selected?.id === task.id}
                        onClick={() => tide.select(task.id)}
                        {...planner.grip(task)}
                      >
                        <span className={s.title}>{task.title}</span>
                        <span className={s.meta}>
                          <Square category={task.category} />
                          {categoryName(task.category)}
                          <span className={s.mono}>{length(task.minutes)}</span>
                        </span>
                      </button>
                      <Button
                        className={s.icon}
                        aria-label={`Schedule ${task.title}`}
                        title="Schedule"
                        onClick={() => planner.place(task.id)}
                      >
                        <IconCalendarPlus aria-hidden="true" size={18} />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={s.day} aria-labelledby="day-title">
              <div className={s.head}>
                <h2 id="day-title">Day</h2>
                <Button className={s.text} onClick={() => toNow("smooth")}>
                  <IconCurrentLocation aria-hidden="true" size={16} />
                  Now <span className={s.mono}>{clock(tide.now)}</span>
                </Button>
              </div>
              <div className={s.scroller} data-scroller>
                <div className={s.lane} data-timeline>
                  {HOURS.map((hour, index) => (
                    <div key={hour} className={s.hour} style={vars({ "--top": index })}>
                      <span>{clock(hour * 60)}</span>
                    </div>
                  ))}
                  <ol className={s.blocks}>{tide.scheduled.map(block)}</ol>
                  {preview !== null && (
                    <div
                      className={s.preview}
                      data-preview
                      data-taken={preview.blocker !== undefined || undefined}
                      style={vars({
                        "--top": top(preview.start),
                        "--span": preview.task.minutes / 60,
                      })}
                    >
                      <span className={s.mono}>
                        {preview.blocker === undefined
                          ? span(preview.start, preview.task.minutes)
                          : clock(preview.start)}
                      </span>
                      {preview.blocker !== undefined && (
                        <span>Taken by {preview.blocker.title}</span>
                      )}
                    </div>
                  )}
                  <div className={s.now} style={vars({ "--top": top(tide.now) })}>
                    <span>{clock(tide.now)}</span>
                  </div>
                </div>
              </div>
            </section>

            <section className={s.focus} aria-labelledby="focus-title">
              <div className={s.head}>
                <h2 id="focus-title">Focus</h2>
                <SpeedButton tide={tide} className={s.text ?? ""} />
              </div>
              {current === undefined ? (
                <p className={s.empty}>Every task is done. Add one to keep going.</p>
              ) : (
                <>
                  <p className={s.running}>{current.title}</p>
                  <p className={s.timer} role="timer" aria-label="Time left">
                    {countdown(remaining(current))}
                  </p>
                  <div
                    key={current.id}
                    className={s.track}
                    data-live={timer?.running || undefined}
                    style={vars({ "--done": progress(current) })}
                    aria-hidden="true"
                  >
                    <i />
                  </div>
                  <p className={s.meta}>
                    <span>
                      {length(Math.floor(current.focused / 60))} of {length(current.minutes)}
                    </span>
                    <span>
                      {timer?.running
                        ? `Ends ${clock(tide.now + remaining(current) / 60)}`
                        : timer === null
                          ? "Not running"
                          : "Paused"}
                    </span>
                  </p>
                  <div className={s.controls}>
                    <FocusButtons
                      tide={tide}
                      task={current}
                      main={s.primary ?? ""}
                      stop={s.secondary ?? ""}
                    />
                  </div>
                </>
              )}
              {detail !== undefined && (
                <div className={s.detail}>
                  <h3>
                    {detail.id === current?.id ? "This task" : detail.title}
                    <span>
                      <Square category={detail.category} />
                      {categoryName(detail.category)}, {length(detail.minutes)}
                      {detail.start === null ? ", waiting" : ` from ${clock(detail.start)}`}
                    </span>
                  </h3>
                  <div className={s.actions}>
                    {detail.id !== current?.id && !detail.done && (
                      <Button onClick={() => tide.start(detail.id)}>
                        <IconTarget aria-hidden="true" size={18} />
                        Focus on this instead
                      </Button>
                    )}
                    <Button onClick={() => tide.toggleDone(detail.id)}>
                      <IconCheck aria-hidden="true" size={18} />
                      {detail.done ? "Open again" : "Mark done"}
                    </Button>
                    <Button onClick={() => planner.place(detail.id)}>
                      <IconArrowsVertical aria-hidden="true" size={18} />
                      {detail.start === null ? "Schedule" : "Move"}
                    </Button>
                    {detail.start !== null && (
                      <Button
                        onClick={() => planner.travel(detail.id, () => tide.unschedule(detail.id))}
                      >
                        <IconArrowBackUp aria-hidden="true" size={18} />
                        Back to inbox
                      </Button>
                    )}
                    <Button onClick={() => editor.edit(detail)}>
                      <IconPencil aria-hidden="true" size={18} />
                      Edit
                    </Button>
                    <Button onClick={() => tide.remove(detail.id)}>
                      <IconTrash aria-hidden="true" size={18} />
                      Remove
                    </Button>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {tide.active !== undefined && (
        <aside className={s.strip} aria-label="Focus in progress">
          <span className={s.title}>{tide.active.title}</span>
          <span className={s.mono}>{countdown(remaining(tide.active))}</span>
          <Button className={s.secondary} onClick={timer?.running ? tide.pause : tide.resume}>
            {timer?.running ? "Pause" : "Resume"}
          </Button>
        </aside>
      )}

      {planner.dragged !== undefined && (
        <div ref={planner.ghost} className={s.ghost} aria-hidden="true">
          <div>
            <Square category={planner.dragged.category} />
            {planner.dragged.title}
            <span className={s.mono}>{length(planner.dragged.minutes)}</span>
          </div>
        </div>
      )}
      <Placer planner={planner} skin={s.skin ?? ""} />
      <TaskDialog
        tide={tide}
        editor={editor}
        skin={s.skin ?? ""}
        mark={(category) => <Square category={category} />}
      />
      <Toasts toasts={toasts} skin={s.skin ?? ""} />
    </div>
  )
}
