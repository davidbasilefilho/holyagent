"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck, IconPlus } from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import {
  CATEGORIES,
  type Category,
  CATEGORY_LABEL,
  LAST_WEEK_LABEL,
  type PastTask,
  type Task,
  TODAY,
  WEEK_DAYS,
  WEEK_TOTAL,
} from "../../tide/data"
import { type Editing, Editor } from "../../tide/editor"
import {
  CategoryIcon,
  Hidden,
  PlacementBar,
  TimerStatus,
  vars,
  WithNotices,
} from "../../tide/parts"
import {
  clock,
  countdown,
  dayFigures,
  length,
  remaining,
  scheduledOf,
  span,
  waitingOf,
} from "../../tide/plan"
import { TimerControls } from "../../tide/timer-controls"
import { type Placement, usePlacement } from "../../tide/use-placement"
import { type Tide, useTide } from "../../tide/use-tide"
import { urbanist } from "./fonts"
import { angleOf, arc, minuteOf, Ring } from "./ring"

import s from "./nocturne.module.css"

const THEME = `${s.theme} ${urbanist.variable}`

export function Nocturne() {
  return (
    <WithNotices className={THEME}>
      <Page />
    </WithNotices>
  )
}

/** A category's icon in its own glowing tone. */
function Star({
  category,
  done = false,
}: {
  readonly category: Category
  readonly done?: boolean
}) {
  return (
    <i className={s.star} data-category={category} data-done={done} aria-hidden="true">
      {done ? <IconCheck size={16} stroke={2.5} /> : <CategoryIcon category={category} size={16} />}
    </i>
  )
}

function Page() {
  const tide = useTide("brief")
  const [view, setView] = useState<"day" | "week">("day")
  const [editing, setEditing] = useState<Editing>(null)
  // The ring opens turned to the task that opens selected, which is at 10:15 to 11:45.
  const [turn, setTurn] = useState(-angleOf(11 * 60))
  const [opening, setOpening] = useState(true)
  const ring = useRef<SVGSVGElement>(null)
  const list = useRef<HTMLElement>(null)

  useEffect(() => {
    if (view !== "day") return
    const timeout = setTimeout(() => setOpening(false), 1200)
    return () => clearTimeout(timeout)
  }, [view])

  /** Turns the ring the short way round, until this minute is at the top. */
  const bringUp = (minute: number) =>
    setTurn((now) => {
      const wanted = -angleOf(minute)
      return wanted + 360 * Math.round((now - wanted) / 360)
    })

  const choose = (id: string) => {
    const task = tide.find(id)
    if (task === undefined) return
    if (tide.selected?.id === id) {
      tide.select(null)
      bringUp(15 * 60)
      return
    }
    tide.select(id)
    if (task.start !== null) bringUp(task.start + task.minutes / 2)
  }

  const placement = usePlacement({
    tide,
    holdAt: (task) => task.minutes / 2,
    minuteAt: (x, y) => {
      const box = ring.current?.getBoundingClientRect()
      if (box === undefined) return null
      const dx = x - (box.left + box.width / 2)
      const dy = y - (box.top + box.height / 2)
      const far = Math.hypot(dx, dy) / (box.width / 2)
      if (far < 0.25 || far > 1.08) return null
      return minuteOf((Math.atan2(dx, -dy) * 180) / Math.PI - turn)
    },
    isShelf: (x, y) => {
      const box = list.current?.getBoundingClientRect()
      return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
    },
    onLift: (by) => {
      if (by === "keys") ring.current?.scrollIntoView({ block: "nearest" })
    },
    reveal: (start, minutes) => bringUp(start + minutes / 2),
    arrive: (element) => {
      const id = element.getAttribute("data-task")
      const paths = ring.current?.querySelectorAll(`[data-arc="${id}"] > path`) ?? []
      for (const path of paths)
        path.animate(
          [
            { strokeDasharray: "0 2", opacity: 0.4 },
            { strokeDasharray: "1 2", opacity: 1 },
          ],
          { duration: 520, easing: "ease-in-out" },
        )
    },
  })

  const figures = dayFigures(tide.tasks)

  return (
    <main className={`${THEME} ${s.page}`} data-dragging={placement.held !== null}>
      <header className={s.header}>
        <h1>
          {TODAY.weekday} {TODAY.day} {TODAY.month}
        </h1>
        <ToggleGroup
          className={s.views}
          aria-label="View"
          value={[view]}
          onValueChange={(value) => {
            if (value[0] === undefined) return
            setOpening(value[0] === "day")
            setView(value[0] as "day" | "week")
          }}
        >
          <Toggle value="day">Today</Toggle>
          <Toggle value="week">Last week</Toggle>
        </ToggleGroup>
        <button type="button" className={s.add} onClick={() => setEditing({ task: null })}>
          <IconPlus size={18} aria-hidden="true" />
          Add a task
        </button>
      </header>

      {view === "week" ? (
        <Week />
      ) : (
        <div className={s.night}>
          <section
            className={s.waiting}
            ref={list}
            data-over={placement.landing?.shelf === true}
            aria-labelledby="waiting-title"
          >
            <h2 id="waiting-title">Unscheduled</h2>
            <ul>
              {waitingOf(tide.tasks).map((task) => (
                <li key={task.id} data-task={task.id} data-held={placement.held === task.id}>
                  <button
                    type="button"
                    className={s.row}
                    aria-pressed={tide.selected?.id === task.id}
                    data-done={task.done}
                    onPointerDown={(event) => placement.grab(task, event)}
                    onClick={() => choose(task.id)}
                  >
                    <Star category={task.category} done={task.done} />
                    <b>{task.title}</b>
                    <span>{length(task.minutes)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p>
              {waitingOf(tide.tasks).length === 0
                ? "Every task has its hour. Drag an arc here to take it off the ring."
                : "Drag a task onto the ring, or select it and choose Set on the ring."}
            </p>
          </section>

          <section className={s.centre} aria-label="Today's ring and focus timer">
            <div className={s.dial}>
              <Ring
                tide={tide}
                placement={placement}
                turn={turn}
                opening={opening}
                ringRef={ring}
                onChoose={choose}
              />
              <Readout tide={tide} placement={placement} />
            </div>
            <TimerControls tide={tide} task={tide.subject} className={s.controls} />
          </section>

          <div className={s.side}>
            <section className={s.agenda} aria-labelledby="agenda-title">
              <h2 id="agenda-title">Agenda</h2>
              <p className={s.sum}>
                {length(figures.focused)} of {length(figures.planned)} focused, {figures.done} of{" "}
                {figures.tasks} done
              </p>
              <ol>
                {scheduledOf(tide.tasks).map((task) => (
                  <li key={task.id} data-task={task.id} data-held={placement.held === task.id}>
                    <button
                      type="button"
                      className={s.row}
                      aria-pressed={tide.selected?.id === task.id}
                      data-done={task.done}
                      onPointerDown={(event) => placement.grab(task, event)}
                      onClick={() => choose(task.id)}
                    >
                      <Star category={task.category} done={task.done} />
                      <b>
                        {task.title}
                        {task.done ? <Hidden>, done</Hidden> : null}
                      </b>
                      <span>{clock(task.start)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
            <Details
              tide={tide}
              placement={placement}
              onEdit={(task) => setEditing({ task })}
              onUnset={(id) => {
                tide.unschedule(id)
                bringUp(15 * 60)
              }}
            />
          </div>
        </div>
      )}

      {placement.ghost === null ? null : (
        <div className={s.ghost} ref={placement.ghostRef} style={placement.ghost.point}>
          <Star category={placement.ghost.task.category} />
          <b>{placement.ghost.task.title}</b>
        </div>
      )}
      <PlacementBar placement={placement} className={THEME} wording="Set it here" />
      <Editor
        tide={tide}
        editing={editing}
        onClose={() => setEditing(null)}
        className={THEME}
        mark={(category) => <Star category={category} />}
        waiting="Unscheduled"
        onSaved={tide.select}
      />
      <TimerStatus tide={tide} />
    </main>
  )
}

/** The middle of the ring: one large number, and a line that says what it is. */
function Readout({ tide, placement }: { readonly tide: Tide; readonly placement: Placement }) {
  const { landing } = placement
  const moving = tide.find(landing?.id)
  const task = tide.subject
  if (landing !== null && moving !== undefined)
    return (
      <div className={s.readout} aria-hidden="true" data-blocked={landing.reason !== null}>
        <strong>{landing.start === null ? "–" : clock(landing.start)}</strong>
        <p>
          {landing.reason ??
            (landing.shelf
              ? "Let go to take it off the ring"
              : landing.start === null
                ? "Hold it over an hour on the ring"
                : `Would run until ${clock(landing.start + moving.minutes)}`)}
        </p>
      </div>
    )
  const status = tide.timer?.status
  return (
    <div className={s.readout}>
      <strong role="timer" aria-label={task === null ? "Time now" : "Time left"}>
        {task === null ? clock(Math.floor(tide.nowMinute)) : countdown(remaining(task))}
      </strong>
      <p>
        {task === null
          ? "Nothing more planned today"
          : status === "over"
            ? `Time is up for ${task.title}`
            : status === "running"
              ? `left of ${task.title}`
              : status === "paused"
                ? `Paused on ${task.title}`
                : `to focus on ${task.title}`}
      </p>
    </div>
  )
}

function Details({
  tide,
  placement,
  onEdit,
  onUnset,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly onEdit: (task: Task) => void
  readonly onUnset: (id: string) => void
}) {
  const task = tide.selected
  return (
    <section className={s.details} aria-labelledby="details-title">
      {task === null ? (
        <>
          <h2 id="details-title">No task selected</h2>
          <p>Select an arc or a row and the ring turns to bring it to the top.</p>
        </>
      ) : (
        <>
          <h2 id="details-title">{task.title}</h2>
          <p>
            {CATEGORY_LABEL[task.category]},{" "}
            {task.start === null
              ? `${length(task.minutes)}, no hour yet`
              : span(task.start, task.minutes)}
          </p>
          <p>
            {Math.floor(task.focused / 60)} of {task.minutes} min focused
          </p>
          <div>
            <button type="button" onClick={() => tide.toggleDone(task.id)}>
              {task.done ? "Mark not done" : "Mark done"}
            </button>
            <button type="button" onClick={() => placement.begin(task.id)}>
              {task.start === null ? "Set on the ring" : "Move"}
            </button>
            {task.start === null ? null : (
              <button type="button" onClick={() => onUnset(task.id)}>
                Take off the ring
              </button>
            )}
            <button type="button" onClick={() => onEdit(task)}>
              Edit
            </button>
            <button type="button" onClick={() => tide.remove(task.id)}>
              Remove
            </button>
            {tide.timer !== null && tide.timer.taskId !== task.id ? (
              <button type="button" onClick={() => tide.start(task.id)}>
                Focus on this
              </button>
            ) : null}
          </div>
        </>
      )}
    </section>
  )
}

/** A day's ring in the week: its plan is the whole circle, and each tone the focus one category got. */
function DayRing({
  tasks,
  planned,
  index,
}: {
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly index: number
}) {
  const totals = CATEGORIES.map((category) => ({
    category,
    share:
      tasks
        .filter((task) => task.category === category)
        .reduce((sum, task) => sum + task.focused, 0) / planned,
  }))
  return (
    <svg viewBox="-60 -60 120 120" aria-hidden="true" style={vars({ "--index": index })}>
      <circle className={s.track} r="50" />
      {totals.map(({ category, share }, i) => {
        const before = totals.slice(0, i).reduce((sum, entry) => sum + entry.share, 0)
        return share === 0 ? null : (
          <path
            key={category}
            data-category={category}
            d={arc(50, before * 359.9, (before + share) * 359.9)}
            pathLength={1}
          />
        )
      })}
    </svg>
  )
}

function Week() {
  return (
    <section className={s.week} aria-labelledby="week-title">
      <h2 id="week-title">Last week, {LAST_WEEK_LABEL}</h2>
      <p>
        {length(WEEK_TOTAL.focused)} focused of {length(WEEK_TOTAL.planned)} planned, and{" "}
        {WEEK_TOTAL.done} of {WEEK_TOTAL.count} tasks done. Each ring is a day&rsquo;s plan, lit as
        far as it was focused.
      </p>
      <Tabs.Root defaultValue={1}>
        <Tabs.List className={s.rings} aria-label="Days of last week">
          {WEEK_DAYS.map((day, index) => (
            <Tabs.Tab key={day.day} value={index} className={s.dayTab}>
              <span className={s.dayRing}>
                <DayRing tasks={day.tasks} planned={day.planned} index={index} />
                <strong>{Math.round(day.share * 100)}%</strong>
              </span>
              <span>
                {day.short} {day.day}
              </span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {WEEK_DAYS.map((day, index) => (
          <Tabs.Panel key={day.day} value={index} className={s.dayPanel}>
            <div>
              <h3>{day.weekday}</h3>
              <p>
                {length(day.focused)} focused of {length(day.planned)} planned
              </p>
              <p>
                {day.done} of {day.count} tasks done
              </p>
            </div>
            <ul>
              {day.tasks.map((task) => (
                <li key={task.title}>
                  <Star category={task.category} done={task.done} />
                  <b>{task.title}</b>
                  <span>
                    {task.done ? "" : "Not finished, "}
                    {task.focused} of {task.planned} min
                  </span>
                </li>
              ))}
            </ul>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </section>
  )
}
