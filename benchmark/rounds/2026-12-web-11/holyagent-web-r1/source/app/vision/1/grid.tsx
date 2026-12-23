"use client"

import { Button } from "@base-ui/react/button"
import {
  IconArrowBackUp,
  IconArrowsMoveVertical,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import { vars } from "../../tide/css"
import { TODAY } from "../../tide/data"
import {
  type Category,
  CATEGORY_NAMES,
  clock,
  countdown,
  DAY_MINUTES,
  DAY_START,
  fraction,
  HOURS,
  length,
  type ScheduledTask,
  span,
  type Task,
} from "../../tide/model"
import { FastClock, NoticeLine, PlacingBar } from "../../tide/parts"
import { CLOSED, type Editor, TaskDialog } from "../../tide/task-dialog"
import { type Day, useDay } from "../../tide/use-day"
import { type Planner, prefersLessMotion, slideFrom, usePlanner } from "../../tide/use-planner"
import { reviewWeek, WEEK_SPAN } from "../../tide/week"

import styles from "./grid.module.css"

const VIEWS = ["inbox", "day", "focus", "week"] as const
type View = (typeof VIEWS)[number]
const VIEW_NAMES: Readonly<Record<View, string>> = {
  inbox: "Inbox",
  day: "Day",
  focus: "Focus",
  week: "Week",
}

function Mark({ category }: { readonly category: Category }) {
  return <span className={styles.mark} data-category={category} aria-hidden="true" />
}

interface PartProps {
  readonly day: Day
  readonly planner: Planner
  readonly edit: (task: Task | null) => void
}

function DoneButton({ day, task }: { readonly day: Day; readonly task: Task }) {
  return (
    <Button
      className={styles.check}
      aria-label={`Done: ${task.title}`}
      aria-pressed={task.done}
      onClick={() => day.toggle(task.id)}
    >
      <span>{task.done && <IconCheck aria-hidden="true" />}</span>
    </Button>
  )
}

function Inbox({ day, planner, edit }: PartProps) {
  return (
    <section className={styles.inbox} data-drop="waiting" aria-labelledby="inbox-title">
      <div className={styles.head}>
        <h2 id="inbox-title">Inbox</h2>
        <span>{day.open} waiting</span>
        <Button className={styles.text} onClick={() => edit(null)}>
          <IconPlus aria-hidden="true" />
          Add task
        </Button>
      </div>
      {day.waiting.length === 0 && (
        <p className={styles.quiet}>Nothing is waiting. Add a task to plan it.</p>
      )}
      <ul className={styles.rows}>
        {day.waiting.map((task) => (
          <li
            key={task.id}
            {...planner.draggable(task)}
            data-done={task.done || undefined}
            data-selected={day.selectedId === task.id || undefined}
          >
            <DoneButton day={day} task={task} />
            <Button
              className={styles.name}
              data-focus={task.id}
              aria-pressed={day.selectedId === task.id}
              onClick={() => day.select(task.id)}
            >
              <span>{task.title}</span>
              <small>
                <Mark category={task.category} />
                {CATEGORY_NAMES[task.category]}, {length(task.minutes)}
              </small>
            </Button>
            {!task.done && (
              <Button
                className={styles.grip}
                data-grip=""
                aria-label={`Place ${task.title} on the timeline`}
                onClick={() => planner.place(task)}
              >
                <IconGripVertical aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Block({
  day,
  planner,
  task,
}: {
  readonly day: Day
  readonly planner: Planner
  readonly task: ScheduledTask
}) {
  const live = day.focus.task?.id === task.id && day.focus.status === "running"
  return (
    <li
      {...planner.draggable(task)}
      className={styles.block}
      data-done={task.done || undefined}
      data-live={live || undefined}
      data-selected={day.selectedId === task.id || undefined}
      data-short={task.minutes < 45 || undefined}
      style={vars({ "--at": fraction(task.start), "--size": task.minutes / DAY_MINUTES })}
    >
      <Button
        className={styles.name}
        data-focus={task.id}
        aria-pressed={day.selectedId === task.id}
        onClick={() => day.select(task.id)}
      >
        <span>
          <Mark category={task.category} />
          <b>{task.title}</b>
        </span>
        <small>
          <time>{live ? `${countdown(day.focus.left)} left` : span(task.start, task.minutes)}</time>
          <span>{CATEGORY_NAMES[task.category]}</span>
        </small>
      </Button>
      <DoneButton day={day} task={task} />
      {!task.done && (
        <Button
          className={styles.grip}
          data-grip=""
          aria-label={`Move ${task.title}`}
          onClick={() => planner.place(task)}
        >
          <IconGripVertical aria-hidden="true" />
        </Button>
      )}
    </li>
  )
}

function Timeline({
  day,
  planner,
  track,
  scroller,
}: Omit<PartProps, "edit"> & {
  readonly track: React.RefObject<HTMLDivElement | null>
  readonly scroller: React.RefObject<HTMLDivElement | null>
}) {
  const { preview } = planner
  const toNow = (behavior: ScrollBehavior) => {
    const area = scroller.current
    if (area === null) return
    const top = fraction(day.minute) * area.scrollHeight - area.clientHeight * 0.32
    area.scrollTo({ top, behavior })
  }
  // The day opens at the present moment, once.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow("instant")
  })

  return (
    <section className={styles.day} aria-labelledby="day-title">
      <div className={styles.head}>
        <h2 id="day-title">Day</h2>
        <span>{length(day.totals.planned)} planned</span>
        <Button
          className={styles.text}
          onClick={() => toNow(prefersLessMotion() ? "instant" : "smooth")}
        >
          Go to now
        </Button>
      </div>
      <div className={styles.scroller} ref={scroller}>
        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the preview takes the keys */}
        <div
          className={styles.track}
          ref={track}
          onClick={(event) => planner.placeAt(event.clientX, event.clientY)}
        >
          <div aria-hidden="true">
            {HOURS.map((hour) => (
              <div key={hour} className={styles.hour} style={vars({ "--at": fraction(hour * 60) })}>
                <span>{clock(hour * 60)}</span>
              </div>
            ))}
            {day.sessions.map((session) => (
              <span
                key={`${session.taskId}-${session.start}`}
                className={styles.session}
                data-live={
                  (day.focus.status === "running" && session === day.sessions.at(-1)) || undefined
                }
                style={vars({
                  "--at": fraction(session.start / 60),
                  "--size": (session.end - session.start) / 60 / DAY_MINUTES,
                })}
              />
            ))}
          </div>
          <ul className={styles.blocks}>
            {day.scheduled.map((task) => (
              <Block key={task.id} day={day} planner={planner} task={task} />
            ))}
          </ul>
          {preview !== null && (
            <div
              {...planner.placingProps}
              className={styles.preview}
              data-blocked={preview.blocker !== null || undefined}
              style={vars({
                "--at": fraction(preview.start),
                "--size": preview.task.minutes / DAY_MINUTES,
              })}
            >
              <time>{clock(preview.start)}</time>
              <span>{preview.blocker === null ? preview.task.title : "Taken"}</span>
            </div>
          )}
          <div className={styles.now} style={vars({ "--at": fraction(day.minute) })}>
            <time aria-label={`Now ${clock(day.minute)}`}>{clock(day.minute)}</time>
          </div>
        </div>
      </div>
      <PlacingBar planner={planner} className={styles.placing} />
    </section>
  )
}

function Focus({ day, planner, edit }: PartProps) {
  const { focus, selected } = day
  const { task } = focus
  const subject = selected ?? task
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <div className={styles.head}>
        <h2 id="focus-title">Focus</h2>
        <span>
          {
            { idle: "Not running", running: "Running", paused: "Paused", up: "Time is up" }[
              focus.status
            ]
          }
        </span>
      </div>
      {task === null ? (
        <p className={styles.quiet}>Pick a task to focus on.</p>
      ) : (
        <>
          <p className={styles.current}>
            <Mark category={task.category} />
            {task.title}
          </p>
          <div className={styles.timer} role="timer" aria-label="Time left">
            {countdown(focus.left)}
          </div>
          <div className={styles.meter} data-live={focus.status === "running" || undefined}>
            <span style={vars({ "--share": focus.progress })} />
          </div>
          <p className={styles.planned}>
            <span>{task.start === null ? "Not scheduled" : span(task.start, task.minutes)}</span>
            <span>
              {length(Math.floor(task.focused / 60))} of {length(task.minutes)}
            </span>
          </p>
          <div className={styles.controls}>
            <Button className={styles.primary} data-focus="primary" onClick={focus.primary?.run}>
              {focus.status === "running" ? (
                <IconPlayerPauseFilled aria-hidden="true" />
              ) : focus.status === "up" || task.done ? (
                <IconCheck aria-hidden="true" />
              ) : (
                <IconPlayerPlayFilled aria-hidden="true" />
              )}
              {focus.primary?.label}
            </Button>
            {focus.status === "up" ? (
              <Button className={styles.second} onClick={focus.extend}>
                <IconPlus aria-hidden="true" />
                15 min
              </Button>
            ) : (
              <Button
                className={styles.second}
                disabled={!focus.active}
                focusableWhenDisabled
                onClick={focus.stop}
              >
                <IconPlayerStopFilled aria-hidden="true" />
                Stop
              </Button>
            )}
          </div>
          <FastClock day={day} className={styles.fast} />
        </>
      )}
      {subject !== null && (
        <div className={styles.actions}>
          <h3>{subject.id === task?.id ? "This task" : subject.title}</h3>
          {subject.id !== task?.id && !subject.done && (
            <Button onClick={() => day.start(subject.id)}>
              <IconPlayerPlayFilled aria-hidden="true" />
              Start focus on this instead
            </Button>
          )}
          <Button onClick={() => day.toggle(subject.id)}>
            <IconCheck aria-hidden="true" />
            {subject.done ? "Mark as not done" : "Mark as done"}
          </Button>
          <Button onClick={() => edit(subject)}>
            <IconPencil aria-hidden="true" />
            Edit
          </Button>
          {!subject.done && (
            <Button onClick={() => planner.place(subject)}>
              <IconArrowsMoveVertical aria-hidden="true" />
              {subject.start === null ? "Place on the timeline" : "Move to another time"}
            </Button>
          )}
          {subject.start !== null && !subject.done && (
            <Button onClick={() => day.unschedule(subject.id)}>
              <IconArrowBackUp aria-hidden="true" />
              Back to the inbox
            </Button>
          )}
          <Button onClick={() => planner.remove(subject)}>
            <IconTrash aria-hidden="true" />
            Remove
          </Button>
        </div>
      )}
    </section>
  )
}

function Week({ day }: { readonly day: Day }) {
  const week = reviewWeek(day.tasks)
  const longest = Math.max(...week.days.map((entry) => entry.planned))
  const most = week.categories[0]?.focused ?? 1
  return (
    // It scrolls by itself on a narrow screen, so the keyboard has to reach it.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={styles.week} tabIndex={0} aria-labelledby="week-title">
      <div className={styles.weekDays}>
        <div className={styles.head}>
          <h2 id="week-title">Week</h2>
          <span>{WEEK_SPAN}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles.barHead}>
                Focused of planned
              </th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.days.map((entry, index) => (
              <tr key={entry.day} data-today={entry.today || undefined}>
                <th scope="row">
                  {entry.name} <span>{entry.day}</span>
                </th>
                <td
                  className={styles.barCell}
                  style={vars({
                    "--planned": entry.planned / longest,
                    "--share": entry.share,
                    "--index": index,
                  })}
                >
                  <span className={styles.bar}>
                    <span />
                  </span>
                  <span className={styles.percent}>{Math.round(entry.share * 100)}%</span>
                </td>
                <td>{length(entry.planned)}</td>
                <td>{length(entry.focused)}</td>
                <td>
                  {entry.done} of {entry.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Seven days</th>
              <td className={styles.barCell}>
                {Math.round((week.focused / week.planned) * 100)}% of the plan
              </td>
              <td>{length(week.planned)}</td>
              <td>{length(week.focused)}</td>
              <td>
                {week.done} of {week.count}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className={styles.where}>
        <div className={styles.head}>
          <h2>Where the focus went</h2>
        </div>
        <ul>
          {week.categories.map(({ category, focused }, index) => (
            <li key={category} style={vars({ "--share": focused / most, "--index": index })}>
              <Mark category={category} />
              <span>{CATEGORY_NAMES[category]}</span>
              <span>{length(focused)}</span>
              <i aria-hidden="true" />
            </li>
          ))}
        </ul>
        <p className={styles.quiet}>
          {week.best.name} had the most focus: {length(week.best.focused)} across{" "}
          {week.best.tasks.length} tasks.
        </p>
      </div>
    </section>
  )
}

/** The Swiss page: an inbox, the day and a focus panel in three open columns. */
export function Grid() {
  const day = useDay()
  const [view, setView] = useState<View>("day")
  const [editor, setEditor] = useState<Editor>(CLOSED)
  const track = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const planner = usePlanner(day, {
    locate: (x, y) => {
      const area = scroller.current?.getBoundingClientRect()
      const box = track.current?.getBoundingClientRect()
      if (!area || !box || box.height === 0) return null
      if (x < area.left || x > area.right || y < area.top || y > area.bottom) return null
      return DAY_START + ((y - box.top) / box.height) * DAY_MINUTES
    },
    hold: () => 8,
    reach: 45,
    scroller: () => scroller.current,
    land: (element, from) =>
      slideFrom(element, from, { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" }),
    onDragStart: () => setView("day"),
  })

  const edit = (task: Task | null) => setEditor({ open: true, task })
  const { drag } = planner
  const { totals, focus } = day

  return (
    <main className={`${styles.theme} ${styles.page}`} data-view={view}>
      <header className={styles.header}>
        <h1>
          {TODAY.weekday} {TODAY.day}
          <span>
            {TODAY.month} {TODAY.year}
          </span>
        </h1>
        <nav className={styles.modes} aria-label="Day or week">
          <Button aria-pressed={view !== "week"} onClick={() => setView("day")}>
            Day
          </Button>
          <Button aria-pressed={view === "week"} onClick={() => setView("week")}>
            Week
          </Button>
        </nav>
        <NoticeLine
          day={day}
          planner={planner}
          className={styles.notice}
          idle={
            <p>
              {totals.done} of {totals.count} tasks done, {length(totals.focused)} focused
            </p>
          }
        />
      </header>

      <div className={styles.columns}>
        <Inbox day={day} planner={planner} edit={edit} />
        <Timeline day={day} planner={planner} track={track} scroller={scroller} />
        <Focus day={day} planner={planner} edit={edit} />
      </div>
      {view === "week" && <Week day={day} />}

      <nav className={styles.tabs} aria-label="Views">
        {VIEWS.map((name) => (
          <Button key={name} aria-pressed={view === name} onClick={() => setView(name)}>
            {VIEW_NAMES[name]}
            {name === "inbox" && <span>{day.open}</span>}
            {name === "focus" && focus.active && <span>{countdown(focus.left)}</span>}
          </Button>
        ))}
      </nav>

      {drag !== null && (
        <div ref={planner.ghostRef} className={styles.ghost} aria-hidden="true">
          <Mark category={drag.task.category} />
          {drag.task.title}
          <span>{length(drag.task.minutes)}</span>
        </div>
      )}
      <TaskDialog
        day={day}
        editor={editor}
        onClose={() => setEditor((was) => ({ ...was, open: false }))}
        theme={styles.theme ?? ""}
        popup={styles.dialog}
        mark={(category) => <Mark category={category} />}
      />
    </main>
  )
}
