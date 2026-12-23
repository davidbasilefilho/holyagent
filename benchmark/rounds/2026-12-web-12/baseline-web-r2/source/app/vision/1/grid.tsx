"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Slider } from "@base-ui/react/slider"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconCheck,
  IconClockPlay,
  IconFocusCentered,
  IconInbox,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
  IconTimeline,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react"

import { FastClock, type FormTarget, NoticeBar, PlacingBar, TaskForm } from "../../lib/parts"
import {
  byStart,
  type CategoryId,
  categoryName,
  clockTime,
  countdown,
  cx,
  DAY_MINUTES,
  DAY_START,
  focusByCategory,
  HOURS,
  isScheduled,
  lengthText,
  progressOf,
  secondsLeft,
  spanText,
  summarize,
  type Task,
  TODAY,
  WEEK_LABEL,
  weekOf,
} from "../../lib/tide"
import { near, type Planner, prefersStill, usePlanner } from "../../lib/use-planner"
import { focusControl, type Tide, useTide } from "../../lib/use-tide"

import styles from "./grid.module.css"

type Column = "inbox" | "day" | "focus"

const COLUMNS = [
  { id: "inbox", name: "Inbox", Icon: IconInbox },
  { id: "day", name: "Day", Icon: IconTimeline },
  { id: "focus", name: "Focus", Icon: IconFocusCentered },
] as const

const share = (minutes: number) => `${((minutes - DAY_START) / DAY_MINUTES) * 100}%`

function Square({ category }: { readonly category: CategoryId }) {
  return <span className={styles["square"]} data-category={category} aria-hidden="true" />
}

function Done({ tide, task }: { readonly tide: Tide; readonly task: Task }) {
  return (
    <Checkbox.Root
      className={styles["check"]}
      checked={task.done}
      onCheckedChange={() => tide.toggleDone(task.id)}
      aria-label={`${task.title}: done`}
    >
      <span className={styles["box"]}>
        <Checkbox.Indicator className={styles["tick"]}>
          <IconCheck size={12} stroke={3} aria-hidden="true" />
        </Checkbox.Indicator>
      </span>
    </Checkbox.Root>
  )
}

export function GridVision() {
  const tide = useTide()
  const [column, setColumn] = useState<Column>("day")
  const [form, setForm] = useState<FormTarget>(null)
  const inbox = useRef<HTMLElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const focusTitle = useRef<HTMLHeadingElement>(null)

  const planner = usePlanner(tide, {
    list: inbox,
    scroller,
    landing: { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    locate: ({ x, y, top }) => {
      if (surface.current === null || !near(scroller.current, x, y, 24)) return null
      const box = surface.current.getBoundingClientRect()
      return DAY_START + ((top + 2 - box.top) / box.height) * DAY_MINUTES
    },
    onBegin: () => setColumn("day"),
  })

  const choose = (task: Task) => {
    tide.select(task.id)
    if (!window.matchMedia("(max-width: 719px)").matches) return
    setColumn("focus")
    requestAnimationFrame(() => focusTitle.current?.focus())
  }

  return (
    <Tabs.Root
      defaultValue="day"
      className={cx(styles["tokens"], styles["root"])}
      style={{ "--tick": tide.tickLength } as CSSProperties}
    >
      <header>
        <Tabs.List className={styles["views"]} aria-label="View">
          <Tabs.Tab value="day" className={styles["view"]}>
            Day
          </Tabs.Tab>
          <Tabs.Tab value="week" className={styles["view"]}>
            Week
          </Tabs.Tab>
          <Tabs.Indicator className={styles["viewMark"]} />
        </Tabs.List>
      </header>
      <main className={styles["main"]}>
        <Tabs.Panel value="day" className={styles["panel"]}>
          <header className={styles["head"]}>
            <h1>
              {TODAY.weekday} {TODAY.date}
            </h1>
            <p>
              {TODAY.month} {TODAY.year}
            </p>
          </header>
          <div className={styles["columns"]} data-column={column}>
            <section ref={inbox} className={styles["inbox"]} aria-labelledby="grid-inbox">
              <Inbox
                tide={tide}
                planner={planner}
                choose={choose}
                add={() => setForm({ task: null })}
              />
            </section>
            <section className={styles["day"]} aria-labelledby="grid-day">
              <Timeline
                tide={tide}
                planner={planner}
                choose={choose}
                surface={surface}
                scroller={scroller}
              />
            </section>
            <section className={styles["focus"]} aria-labelledby="grid-focus">
              <div className={styles["columnHead"]}>
                <h2 id="grid-focus" ref={focusTitle} tabIndex={-1}>
                  Focus
                </h2>
              </div>
              <Focus tide={tide} planner={planner} edit={(task) => setForm({ task })} />
            </section>
          </div>
          <nav className={styles["tabBar"]} aria-label="Columns">
            {COLUMNS.map(({ id, name, Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={column === id ? "true" : undefined}
                onClick={() => setColumn(id)}
              >
                <Icon size={20} stroke={1.5} aria-hidden="true" />
                {name}
              </button>
            ))}
          </nav>
        </Tabs.Panel>
        <Tabs.Panel value="week" className={styles["panel"]}>
          <Week tide={tide} />
        </Tabs.Panel>
      </main>

      {planner.ghost !== null && <Ghost tide={tide} planner={planner} />}
      <NoticeBar tide={tide} styles={styles} />
      <TaskForm
        tide={tide}
        target={form}
        onClose={() => setForm(null)}
        styles={styles}
        rootClass={styles["tokens"]}
        waiting="Leave in the inbox"
        categoryIcon={(category) => <Square category={category} />}
        length={(minutes, onChange, labelId) => (
          <Slider.Root
            className={styles["slider"]}
            min={15}
            max={180}
            step={15}
            value={minutes}
            onValueChange={(value) => onChange(value)}
            aria-labelledby={labelId}
          >
            <Slider.Control className={styles["sliderControl"]}>
              <Slider.Track className={styles["sliderTrack"]}>
                <Slider.Indicator className={styles["sliderFill"]} />
                <Slider.Thumb
                  className={styles["sliderThumb"]}
                  aria-labelledby={labelId}
                  getAriaValueText={(_, value) => lengthText(value)}
                />
              </Slider.Track>
            </Slider.Control>
          </Slider.Root>
        )}
      />
    </Tabs.Root>
  )
}

function Ghost({ tide, planner }: { readonly tide: Tide; readonly planner: Planner }) {
  const { ghost, ghostRef } = planner
  const task = tide.tasks.find((item) => item.id === ghost?.id)
  if (ghost === null || task === undefined) return null
  return (
    <div
      ref={ghostRef}
      className={styles["ghost"]}
      aria-hidden="true"
      style={{
        width: Math.min(ghost.width, 280),
        transform: `translate3d(${ghost.left}px, ${ghost.top}px, 0)`,
      }}
    >
      <Square category={task.category} />
      {task.title}
    </div>
  )
}

interface ColumnProps {
  readonly tide: Tide
  readonly planner: Planner
  readonly choose: (task: Task) => void
}

function Inbox({ tide, planner, choose, add }: ColumnProps & { readonly add: () => void }) {
  const waiting = tide.tasks.filter((task) => task.start === null)
  return (
    <>
      <div className={styles["columnHead"]}>
        <h2 id="grid-inbox">
          Inbox <span className={styles["count"]}>{waiting.length}</span>
        </h2>
        <button type="button" className={styles["text"]} onClick={add}>
          <IconPlus size={16} stroke={1.75} aria-hidden="true" />
          Add task
        </button>
      </div>
      <div className={styles["scroll"]}>
        {waiting.length === 0 && (
          <p className={styles["empty"]}>
            Everything is on the timeline. Drag a task here to take it off.
          </p>
        )}
        <ul className={styles["rows"]}>
          {waiting.map((task) => (
            <li
              key={task.id}
              data-landing={task.id}
              className={cx(
                styles["row"],
                task.done && styles["isDone"],
                planner.preview?.id === task.id && styles["isMoving"],
              )}
            >
              <Done tide={tide} task={task} />
              <button
                type="button"
                className={styles["rowName"]}
                data-task-button={task.id}
                aria-pressed={tide.selected?.id === task.id}
                onPointerDown={(event) => planner.grab(event, task, "list")}
                onClick={() => choose(task)}
              >
                <span className={styles["name"]}>{task.title}</span>
                <span className={styles["meta"]}>
                  <Square category={task.category} />
                  {categoryName(task.category)}, {lengthText(task.minutes)}
                </span>
              </button>
              {!task.done && (
                <button
                  type="button"
                  className={styles["text"]}
                  aria-label={`Schedule ${task.title}`}
                  onClick={() => planner.place(task)}
                >
                  Schedule
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className={styles["preview"]}>
          <FastClock tide={tide} styles={styles} />
        </div>
      </div>
    </>
  )
}

function Timeline({
  tide,
  planner,
  choose,
  surface,
  scroller,
}: ColumnProps & {
  readonly surface: React.RefObject<HTMLDivElement | null>
  readonly scroller: React.RefObject<HTMLDivElement | null>
}) {
  const slot = useRef<HTMLDivElement>(null)
  const { preview, placing } = planner
  const previewTask = tide.tasks.find((task) => task.id === preview?.id)
  const { now } = tide

  const toNow = (behavior: ScrollBehavior) => {
    const view = scroller.current
    if (view === null) return
    const line = ((now - DAY_START) / DAY_MINUTES) * view.scrollHeight
    view.scrollTo({ top: line - view.clientHeight * 0.36, behavior })
  }
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow("instant")
  })

  const placingStart = placing?.start
  useEffect(() => {
    if (placingStart !== undefined)
      slot.current?.scrollIntoView({
        block: "nearest",
        behavior: prefersStill() ? "instant" : "smooth",
      })
  }, [placingStart])

  return (
    <>
      <div className={styles["columnHead"]}>
        <h2 id="grid-day">Day</h2>
        <button
          type="button"
          className={styles["text"]}
          onClick={() => toNow(prefersStill() ? "instant" : "smooth")}
        >
          <IconClockPlay size={16} stroke={1.75} aria-hidden="true" />
          Go to now, <span className={styles["mono"]}>{clockTime(now)}</span>
        </button>
      </div>
      <div ref={scroller} className={styles["scroll"]} data-timeline="">
        <div
          ref={surface}
          className={styles["surface"]}
          onPointerUp={(event) => {
            if (placing === null) return
            const box = event.currentTarget.getBoundingClientRect()
            planner.pointAt(DAY_START + ((event.clientY - box.top) / box.height) * DAY_MINUTES)
          }}
        >
          <div aria-hidden="true">
            {HOURS.map((hour) => (
              <div key={hour} className={styles["hour"]} style={{ top: share(hour * 60) }}>
                <span>{clockTime(hour * 60)}</span>
              </div>
            ))}
            <div
              className={cx(styles["nowLine"], tide.timer?.running === true && styles["isRunning"])}
              style={{ top: share(now) }}
            />
          </div>
          <ol className={styles["blocks"]} aria-label="Scheduled tasks">
            {byStart(tide.tasks.filter(isScheduled)).map((task) => {
              const active = tide.timer?.taskId === task.id
              return (
                <li
                  key={task.id}
                  data-landing={task.id}
                  className={cx(
                    styles["block"],
                    task.done && styles["isDone"],
                    active && styles["isActive"],
                    tide.selected?.id === task.id && styles["isChosen"],
                    preview?.id === task.id && styles["isMoving"],
                    task.minutes < 45 && styles["isShort"],
                  )}
                  style={{
                    top: share(task.start),
                    height: `${(task.minutes / DAY_MINUTES) * 100}%`,
                  }}
                >
                  <span className={styles["band"]} aria-hidden="true">
                    <span style={{ transform: `scaleY(${progressOf(task)})` }} />
                  </span>
                  <button
                    type="button"
                    className={styles["blockName"]}
                    data-task-button={task.id}
                    aria-pressed={tide.selected?.id === task.id}
                    onPointerDown={(event) => planner.grab(event, task, "timeline")}
                    onClick={() => placing === null && choose(task)}
                  >
                    <span className={styles["name"]}>{task.title}</span>
                    <span className={styles["meta"]}>
                      <Square category={task.category} />
                      <span className={styles["categoryWord"]}>{categoryName(task.category)}</span>
                      <span className={styles["mono"]}>{spanText(task.start, task.minutes)}</span>
                    </span>
                  </button>
                  <Done tide={tide} task={task} />
                </li>
              )
            })}
          </ol>
          {preview !== null && preview.start !== null && previewTask !== undefined && (
            <div
              className={styles["slot"]}
              aria-hidden="true"
              style={{
                top: share(preview.start),
                height: `${(previewTask.minutes / DAY_MINUTES) * 100}%`,
              }}
            >
              <span className={styles["mono"]}>{spanText(preview.start, previewTask.minutes)}</span>
            </div>
          )}
          {/* The outline slides, so the view follows this instead: it is there at once. */}
          {placing !== null && placing.start !== null && (
            <div
              ref={slot}
              className={styles["anchor"]}
              aria-hidden="true"
              style={{
                top: share(placing.start),
                height: `${(placing.task.minutes / DAY_MINUTES) * 100}%`,
              }}
            />
          )}
          <div
            className={cx(styles["now"], tide.timer?.running === true && styles["isRunning"])}
            aria-hidden="true"
            style={{ top: share(now) }}
          >
            <span>{clockTime(now)}</span>
          </div>
        </div>
      </div>
      <PlacingBar planner={planner} styles={styles} />
    </>
  )
}

function Focus({
  tide,
  planner,
  edit,
}: {
  readonly tide: Tide
  readonly planner: Planner
  readonly edit: (task: Task) => void
}) {
  const task = tide.focusTask
  const control = focusControl(tide, task)
  const other = tide.selected !== null && tide.selected.id !== task?.id ? tide.selected : null
  const about = other ?? task
  if (task === null)
    return <p className={styles["empty"]}>Choose a task in the inbox or the day to focus on it.</p>
  const left = countdown(secondsLeft(task))
  return (
    <div className={styles["scroll"]}>
      <p className={styles["focusName"]}>{task.title}</p>
      <p className={styles["meta"]}>
        <Square category={task.category} />
        {categoryName(task.category)},{" "}
        {task.start === null ? (
          "not scheduled"
        ) : (
          <span className={styles["mono"]}>{spanText(task.start, task.minutes)}</span>
        )}
      </p>
      <p
        role="timer"
        className={cx(styles["numerals"], control.running && styles["isRunning"])}
        style={{ "--chars": left.length } as CSSProperties}
      >
        {left}
      </p>
      <div className={styles["progress"]} aria-hidden="true">
        <span
          className={cx(control.active && styles["isActive"])}
          style={{ transform: `scaleX(${progressOf(task)})` }}
        />
      </div>
      <p className={styles["under"]}>
        <span>{lengthText(task.focused / 60)} focused</span>
        <span>{lengthText(task.minutes)} planned</span>
      </p>
      <div className={styles["controls"]}>
        <button type="button" className={styles["primary"]} onClick={control.press}>
          {control.running ? (
            <IconPlayerPauseFilled size={16} aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled size={16} aria-hidden="true" />
          )}
          {control.label}
        </button>
        <button
          type="button"
          className={styles["secondary"]}
          aria-disabled={!control.active}
          onClick={() => control.active && tide.stop()}
        >
          Stop
        </button>
      </div>
      {about !== null && (
        <div className={styles["actions"]}>
          <h3>{other === null ? "This task" : other.title}</h3>
          <ul>
            {other !== null && !other.done && (
              <li>
                <button type="button" onClick={() => tide.start(other.id)}>
                  Switch focus to this
                </button>
              </li>
            )}
            <li>
              <button type="button" onClick={() => tide.toggleDone(about.id)}>
                {about.done ? "Reopen" : "Mark done"}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => planner.place(about)}>
                {about.start === null ? "Schedule" : "Move to another time"}
              </button>
            </li>
            {about.start !== null && (
              <li>
                <button type="button" onClick={() => tide.unschedule(about.id)}>
                  Return to inbox
                </button>
              </li>
            )}
            <li>
              <button type="button" onClick={() => edit(about)}>
                Edit
              </button>
            </li>
            <li>
              <button type="button" onClick={() => tide.remove(about.id)}>
                Remove
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  )
}

function Week({ tide }: { readonly tide: Tide }) {
  const days = weekOf(tide.tasks).map((day) => ({ ...day, ...summarize(day.tasks) }))
  const all = summarize(days.flatMap((day) => day.tasks))
  const longest = Math.max(...days.map((day) => day.planned), 60)
  const categories = focusByCategory(days.flatMap((day) => day.tasks))
  const most = Math.max(...categories.map((category) => category.minutes), 1)
  return (
    <div className={styles["week"]}>
      <header className={styles["head"]}>
        <h1>3 to 9</h1>
        <p>
          {TODAY.month} {TODAY.year}
        </p>
      </header>
      <div className={styles["weekGrid"]}>
        <section aria-labelledby="grid-days">
          <div className={styles["columnHead"]}>
            <h2 id="grid-days">Days</h2>
          </div>
          <table>
            <caption className="sr-only">
              Planned and focused time and tasks done for each day, {WEEK_LABEL}
            </caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Planned</th>
                <th scope="col">Focused</th>
                <th scope="col">Done</th>
                <th scope="col">Focused of planned</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day, index) => (
                <tr key={day.id} className={cx(day.isToday && styles["isToday"])}>
                  <th scope="row">
                    <span className={styles["longDay"]}>{day.weekday}</span>
                    <span className={styles["shortDay"]}>{day.weekday.slice(0, 3)}</span> {day.date}
                  </th>
                  <td>{lengthText(day.planned)}</td>
                  <td>{lengthText(day.focused)}</td>
                  <td>
                    {day.done}/{day.total}
                  </td>
                  <td>
                    <span className={styles["barTrack"]}>
                      <span
                        className={styles["barPlan"]}
                        style={{ width: `${(day.planned / longest) * 100}%` }}
                      >
                        <span
                          className={styles["barFill"]}
                          style={{
                            width: `${day.share * 100}%`,
                            animationDelay: `${index * 30}ms`,
                          }}
                        />
                      </span>
                    </span>
                    <span className={styles["percent"]}>{Math.round(day.share * 100)}%</span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Week</th>
                <td>{lengthText(all.planned)}</td>
                <td>{lengthText(all.focused)}</td>
                <td>
                  {all.done}/{all.total}
                </td>
                <td>
                  <span className={styles["barTrack"]} />
                  <span className={styles["percent"]}>{Math.round(all.share * 100)}%</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
        <section aria-labelledby="grid-went">
          <div className={styles["columnHead"]}>
            <h2 id="grid-went">Where the focus went</h2>
          </div>
          <ul className={styles["went"]}>
            {categories.map((category) => (
              <li key={category.id}>
                <span className={styles["wentName"]}>
                  <Square category={category.id} />
                  {category.name}
                </span>
                <span>{lengthText(category.minutes)}</span>
                <span className={styles["wentBar"]} aria-hidden="true">
                  <span
                    className={styles["barFill"]}
                    style={{ width: `${(category.minutes / most) * 100}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
