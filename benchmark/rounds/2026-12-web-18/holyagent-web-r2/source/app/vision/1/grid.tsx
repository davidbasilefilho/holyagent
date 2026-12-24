"use client"

import "../../tide/tide.css"
import { Button } from "@base-ui/react/button"
import { Checkbox } from "@base-ui/react/checkbox"
import {
  IconCalendar,
  IconCalendarPlus,
  IconCheck,
  IconDots,
  IconInbox,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconTable,
  IconTarget,
} from "@tabler/icons-react"
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react"

import { type CategoryId, categoryName, DAY_END, DAY_START, type Task } from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { TaskEditor } from "../../tide/editor"
import { FocusMeter, Messages, Placer, TaskMenu, TimeLapse, useTaskMenu } from "../../tide/parts"
import { prefersStill, TideProvider, useTide } from "../../tide/store"
import { clock, clockNow, digits, HOURS, length, pastWeek, span, withinDay } from "../../tide/time"

import styles from "./grid.module.css"

const DAY = DAY_END - DAY_START

/** Where a stretch of the day sits on the timeline, in shares of its height. */
const slot = (start: number, minutes: number): CSSProperties => ({
  top: `${((start - DAY_START) / DAY) * 100}%`,
  height: `${(minutes / DAY) * 100}%`,
})

const mark = (category: CategoryId) => (
  <span className={styles.mark} data-category={category} aria-hidden="true" />
)

function Done({ task }: { readonly task: Task }) {
  const tide = useTide()
  return (
    <Checkbox.Root
      className={styles.check}
      checked={task.done}
      aria-label={`${task.title}, done`}
      onCheckedChange={() => tide.toggle(task.id)}
    >
      <span className={styles.box}>
        <Checkbox.Indicator className={styles.tick}>
          <IconCheck aria-hidden="true" size={14} stroke={3} />
        </Checkbox.Indicator>
      </span>
    </Checkbox.Root>
  )
}

const VIEWS = [
  { id: "inbox", label: "Inbox", icon: IconInbox },
  { id: "day", label: "Day", icon: IconCalendar },
  { id: "focus", label: "Focus", icon: IconTarget },
  { id: "week", label: "Week", icon: IconTable },
] as const

function Inbox({
  grab,
  menu,
  lifted,
}: {
  readonly grab: ReturnType<typeof useTaskDrag>["grab"]
  readonly menu: ReturnType<typeof useTaskMenu>
  readonly lifted: string | undefined
}) {
  const tide = useTide()
  return (
    <section className={styles.inbox} aria-labelledby="g-inbox" data-view="inbox">
      <header className={styles.head}>
        <h2 id="g-inbox">Inbox</h2>
        <p>{tide.waiting.length} waiting</p>
      </header>
      <ul className={styles.list} data-tray="">
        {tide.waiting.map((task) => (
          <li key={task.id}>
            <div
              className={styles.row}
              data-block={task.id}
              data-done={task.done || undefined}
              data-lifted={lifted === task.id || undefined}
              onContextMenu={menu.onContextMenu(task.id)}
              {...grab(task)}
            >
              <Done task={task} />
              <div className={styles.rowText}>
                <h3>{task.title}</h3>
                <p>
                  {mark(task.category)}
                  {categoryName(task.category)}, {length(task.minutes)}
                </p>
              </div>
              <div className={styles.rowActions}>
                <button
                  type="button"
                  className={styles.icon}
                  title="Schedule"
                  aria-label={`Schedule ${task.title}`}
                  onClick={() => tide.place(task.id)}
                >
                  <IconCalendarPlus aria-hidden="true" size={18} stroke={1.5} />
                </button>
                <button
                  type="button"
                  className={styles.icon}
                  title="More actions"
                  aria-label={`More actions for ${task.title}`}
                  aria-haspopup="menu"
                  aria-expanded={menu.openId === task.id}
                  onClick={(event) => menu.openAt(task.id, event.currentTarget)}
                >
                  <IconDots aria-hidden="true" size={18} stroke={1.5} />
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {tide.waiting.length === 0 && (
        <p className={styles.empty}>Everything is scheduled. Add a task to plan more.</p>
      )}
    </section>
  )
}

function Day({
  grab,
  menu,
  lifted,
  scroller,
  track,
  onNow,
}: {
  readonly grab: ReturnType<typeof useTaskDrag>["grab"]
  readonly menu: ReturnType<typeof useTaskMenu>
  readonly lifted: string | undefined
  readonly scroller: React.RefObject<HTMLDivElement | null>
  readonly track: React.RefObject<HTMLDivElement | null>
  readonly onNow: () => void
}) {
  const tide = useTide()
  const { preview } = tide
  const ghost = tide.taskOf(preview?.id)
  const now = withinDay(tide.minute)
  return (
    <section className={styles.day} aria-labelledby="g-day" data-view="day">
      <header className={styles.head}>
        <h2 id="g-day">Day</h2>
        <button type="button" className={styles.link} onClick={onNow}>
          Jump to now
        </button>
      </header>
      <div ref={scroller} className={styles.scroller}>
        <div ref={track} className={styles.track}>
          {HOURS.map((hour) => (
            <div key={hour} className={styles.hour} style={slot(hour * 60, 60)} aria-hidden="true">
              <span hidden={Math.abs(hour * 60 - now) < 12}>{clock(hour * 60)}</span>
            </div>
          ))}
          {tide.elsewhere.map((session) => (
            <div
              key={`${session.taskId}-${session.start}`}
              className={styles.session}
              data-live={(tide.running && session === tide.sessions.at(-1)) || undefined}
              style={slot(session.start, session.end - session.start)}
              aria-hidden="true"
            />
          ))}
          <ol className={styles.blocks}>
            {tide.scheduled.map((task) => {
              const live = tide.timer?.taskId === task.id
              return (
                <li key={task.id}>
                  <div
                    className={styles.block}
                    style={slot(task.start, task.minutes)}
                    data-block={task.id}
                    data-done={task.done || undefined}
                    data-live={live || undefined}
                    data-selected={tide.focus?.id === task.id || undefined}
                    data-lifted={lifted === task.id || undefined}
                    data-short={task.minutes < 30 || undefined}
                    onContextMenu={menu.onContextMenu(task.id)}
                    {...grab(task)}
                  >
                    <span className={styles.progress} aria-hidden="true">
                      <span style={{ transform: `scaleY(${task.focused / 60 / task.minutes})` }} />
                    </span>
                    <Done task={task} />
                    <button
                      type="button"
                      className={styles.open}
                      aria-haspopup="menu"
                      aria-expanded={menu.openId === task.id}
                      onClick={(event) => {
                        tide.select(task.id)
                        menu.openAt(task.id, event.currentTarget)
                      }}
                    >
                      <span className={styles.title}>{task.title}</span>
                      <span className={styles.meta}>
                        <span className={styles.time}>{span(task.start, task.minutes)}</span>
                        <span className={styles.category}>
                          {mark(task.category)}
                          {categoryName(task.category)}
                        </span>
                      </span>
                    </button>
                  </div>
                </li>
              )
            })}
          </ol>
          {preview !== null && ghost !== undefined && (
            <div
              className={styles.ghost}
              style={slot(preview.start, ghost.minutes)}
              data-ghost=""
              aria-hidden="true"
            >
              <span className={styles.time}>{span(preview.start, ghost.minutes)}</span>
            </div>
          )}
          <div
            className={styles.now}
            style={{ top: `${((now - DAY_START) / DAY) * 100}%` }}
            data-now=""
          >
            <span>
              <span className="sr-only">Now, </span>
              {clockNow(tide.minute)}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

function Focus() {
  const tide = useTide()
  const { focus: task, timer, totals } = tide
  const mine = timer !== null && timer.taskId === task?.id
  const live = mine && tide.running
  const left = task === undefined ? 0 : task.minutes * 60 - task.focused
  const next = tide.scheduled.find(
    (other) => !other.done && other.id !== task?.id && other.start >= tide.minute,
  )
  return (
    <section className={styles.focus} aria-labelledby="g-focus" data-view="focus">
      <header className={styles.head}>
        <h2 id="g-focus">Focus</h2>
        <p>
          {live ? "Running" : mine ? (timer.status === "up" ? "Time is up" : "Paused") : "Ready"}
        </p>
      </header>
      {task === undefined ? (
        <p className={styles.empty}>Choose a task on the timeline to focus on it.</p>
      ) : (
        <div className={styles.panel}>
          <h3 className={styles.subject}>{task.title}</h3>
          <p className={styles.plan}>
            {task.start === null ? "Not scheduled yet" : span(task.start, task.minutes)}
          </p>
          <p
            className={styles.numerals}
            data-live={live || undefined}
            data-long={left >= 3600 || undefined}
          >
            {digits(left)}
          </p>
          <FocusMeter task={task} className={styles.bar} live={live}>
            <span style={{ transform: `scaleX(${task.focused / 60 / task.minutes})` }} />
          </FocusMeter>
          <p className={styles.plan}>
            {length(Math.floor(task.focused / 60))} focused of {length(task.minutes)}
          </p>
          <div className={styles.controls}>
            <button
              type="button"
              className="te-button te-primary"
              onClick={() => (live ? tide.pause() : tide.start(task.id))}
            >
              {live ? (
                <IconPlayerPause aria-hidden="true" size={18} />
              ) : (
                <IconPlayerPlay aria-hidden="true" size={18} />
              )}
              {live ? "Pause" : left <= 0 ? "Add 15 min" : mine ? "Resume" : "Start focus"}
            </button>
            <Button
              className="te-button"
              disabled={!mine}
              focusableWhenDisabled
              onClick={tide.stop}
            >
              <IconPlayerStop aria-hidden="true" size={18} />
              Stop
            </Button>
          </div>
          <TimeLapse />
        </div>
      )}
      <dl className={styles.totals}>
        <div>
          <dt>Planned today</dt>
          <dd>{length(totals.planned)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{length(Math.floor(totals.focused))}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {totals.done} of {totals.tasks}
          </dd>
        </div>
        <div>
          <dt>Next</dt>
          <dd>{next === undefined ? "Nothing more" : `${clock(next.start)} ${next.title}`}</dd>
        </div>
      </dl>
    </section>
  )
}

function Week() {
  const tide = useTide()
  const [week] = useState(() => pastWeek(tide.now))
  const longest = Math.max(...week.days.map((day) => day.planned))
  const top = week.categories[0]?.focused ?? 1
  return (
    <section className={styles.week} aria-labelledby="g-week" data-view="week">
      <div className={styles.weekTable}>
        <header className={styles.head}>
          <h2 id="g-week">Past week</h2>
          <p>Bar: focused time, on a line as long as the plan</p>
        </header>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles.barCell}>
                <span className="sr-only">Focused of planned, drawn</span>
              </th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.days.map((day, index) => (
              <tr key={day.key}>
                <th scope="row">
                  <span className={styles.long}>{day.date.weekday}</span>
                  <span className={styles.short}>{day.date.short}</span> {day.date.day}
                </th>
                <td className={styles.barCell}>
                  <span className="sr-only">
                    {Math.round((day.focused / day.planned) * 100)}% of the plan
                  </span>
                  <span
                    className={styles.weekPlan}
                    style={{ width: `${(day.planned / longest) * 100}%` }}
                  >
                    <span
                      style={{
                        width: `${(day.focused / day.planned) * 100}%`,
                        animationDelay: `${index * 30}ms`,
                      }}
                    />
                  </span>
                </td>
                <td>{length(day.focused)}</td>
                <td>{length(day.planned)}</td>
                <td>
                  {day.done} of {day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className={styles.barCell}>
                {Math.round((week.focused / week.planned) * 100)}% of the plan
              </td>
              <td>{length(week.focused)}</td>
              <td>{length(week.planned)}</td>
              <td>
                {week.done} of {week.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className={styles.where}>
        <header className={styles.head}>
          <h2>Where the focus went</h2>
        </header>
        <ul>
          {week.categories.map((category) => (
            <li key={category.id}>
              <span className={styles.category}>
                {mark(category.id)}
                {category.name}
              </span>
              <span>{length(category.focused)}</span>
              <span className={styles.share} aria-hidden="true">
                <span
                  data-category={category.id}
                  style={{ width: `${(category.focused / top) * 100}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Screen() {
  const tide = useTide()
  const { date, view } = tide
  const menu = useTaskMenu()
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)

  const toNow = (behavior: ScrollBehavior) => {
    const box = scroller.current
    const line = track.current
    if (box === null || line === null) return
    const top = ((withinDay(tide.minute) - DAY_START) / DAY) * line.offsetHeight
    box.scrollTo({ top: top - box.clientHeight / 3, behavior })
  }
  const shown = view !== "week"
  const dayShown = view === "day"
  useLayoutEffect(() => {
    toNow("instant")
    // The timeline opens at the present moment whenever it comes into view, and then stays put.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, dayShown])

  const { drag, layer, grab } = useTaskDrag({
    minuteAt: ({ x, y }) => {
      const box = scroller.current?.getBoundingClientRect()
      const line = track.current?.getBoundingClientRect()
      if (!box || !line || x < box.left || x > box.right || y < box.top - 24 || y > box.bottom + 24)
        return null
      return DAY_START + ((y - line.top) / line.height) * DAY
    },
    overTray: ({ x, y }) => {
      const box = document.querySelector("[data-view=inbox]")?.getBoundingClientRect()
      return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
    },
    scroller: () => scroller.current,
    onLift: () => {
      if (view !== "day") tide.setView("day")
    },
  })

  return (
    <main className={styles.screen} data-show={view}>
      <header className={styles.top}>
        <h1>
          {date.weekday} {date.day}
          <span>
            {date.month} {date.year}
          </span>
        </h1>
        <nav className={styles.modes} aria-label="Day or week">
          <button
            type="button"
            aria-current={shown || undefined}
            onClick={() => tide.setView("day")}
          >
            Day
          </button>
          <button
            type="button"
            aria-current={!shown || undefined}
            onClick={() => tide.setView("week")}
          >
            Week
          </button>
        </nav>
        <button type="button" className="te-button" onClick={() => tide.openEditor(null)}>
          <IconPlus aria-hidden="true" size={18} />
          Add task
        </button>
      </header>
      {shown ? (
        <div className={styles.columns}>
          <Inbox grab={grab} menu={menu} lifted={drag?.task.id} />
          <Day
            grab={grab}
            menu={menu}
            lifted={drag?.task.id}
            scroller={scroller}
            track={track}
            onNow={() => toNow(prefersStill() ? "instant" : "smooth")}
          />
          <Focus />
        </div>
      ) : (
        <Week />
      )}
      <nav className={styles.tabs} aria-label="Views">
        {VIEWS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id || undefined}
            onClick={() => tide.setView(id)}
          >
            <Icon aria-hidden="true" size={20} stroke={1.5} />
            {label}
            {id === "focus" && tide.timed !== undefined && (
              <span className={styles.tabTime}>
                {digits(tide.timed.minutes * 60 - tide.timed.focused)}
              </span>
            )}
          </button>
        ))}
      </nav>
      {drag !== null && (
        <div
          ref={layer}
          className={styles.layer}
          style={{ width: Math.min(drag.from.width, 320) }}
          aria-hidden="true"
        >
          {mark(drag.task.category)}
          {drag.task.title}
          <span className={styles.time}>{length(drag.task.minutes)}</span>
        </div>
      )}
      <Placer />
      <TaskMenu control={menu} />
      <TaskEditor lengthControl="choices" mark={mark} />
      <Messages />
    </main>
  )
}

export function Grid() {
  return (
    <TideProvider
      className={styles.root ?? ""}
      landing={{ duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }}
      views={["day", "inbox", "focus", "week"]}
    >
      <Screen />
    </TideProvider>
  )
}
