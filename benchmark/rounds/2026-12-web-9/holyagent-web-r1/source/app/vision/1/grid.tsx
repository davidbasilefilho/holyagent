"use client"

import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCalendarPlus,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import {
  type FormRequest,
  NoticeRegion,
  PlacingBar,
  TaskDialog,
  Tip,
  useFollow,
} from "../../tide/controls"
import {
  CATEGORY_NAMES,
  type CategoryId,
  DAY_END,
  DAY_START,
  SLOT,
  type Task,
} from "../../tide/data"
import { type DragPoint, prefersReducedMotion, useTaskDrag } from "../../tide/drag"
import { usePlacing } from "../../tide/placing"
import { focusSoon, nearestFree, type Planner, usePlanner } from "../../tide/planner"
import {
  clockTime,
  duration,
  lastWeekLabel,
  percent,
  span,
  timer,
  useToday,
  calendarDate,
} from "../../tide/time"
import { useView } from "../../tide/view"
import { Week } from "./week"

import styles from "./grid.module.css"

const VIEWS = ["inbox", "day", "focus", "week"] as const
const VIEW_NAMES = { inbox: "Inbox", day: "Day", focus: "Focus", week: "Week" } as const
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START + i * 60)

type Target = { readonly kind: "slot"; readonly start: number } | { readonly kind: "inbox" }

/** The small square that marks a category; its name always stands near it in words. */
export function Mark({ category }: { readonly category: CategoryId }) {
  return <i className={styles.mark} data-category={category} aria-hidden="true" />
}

const at = (start: number, minutes: number) =>
  ({ "--from": start - DAY_START, "--length": minutes }) as CSSProperties

const inside = (box: DOMRect | undefined, x: number, y: number) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

export function Grid({ builtOn, fonts }: { readonly builtOn: number; readonly fonts: string }) {
  const theme = `${fonts} ${styles.theme}`
  const planner = usePlanner()
  const placing = usePlacing(planner, "skip")
  const [view, open] = useView(VIEWS, "day")
  const [request, setRequest] = useState<FormRequest | null>(null)
  const today = useToday(builtOn)
  const date = calendarDate(today)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)
  const week = view === "week"

  const scrollTo = (minutes: number, smooth: boolean) => {
    const area = scroller.current
    const box = track.current
    if (area === null || box === null) return
    const y = ((minutes - DAY_START) / (DAY_END - DAY_START)) * box.offsetHeight
    area.scrollTo({
      top: y - area.clientHeight * 0.3,
      behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto",
    })
  }
  const toNow = (smooth: boolean) => scrollTo(planner.now / 60, smooth)

  const latestToNow = useRef(toNow)
  useEffect(() => {
    latestToNow.current = toNow
  })
  useEffect(() => {
    if (view === "day") latestToNow.current(false)
  }, [view])

  useFollow(placing.held?.start ?? null, (start) => scrollTo(start, true))

  const locate = (point: DragPoint, id: string): Target | null => {
    const task = planner.tasks.find((other) => other.id === id)
    if (task === undefined) return null
    const area = scroller.current?.getBoundingClientRect()
    const box = track.current?.getBoundingClientRect()
    if (box !== undefined && inside(area, point.x, point.y)) {
      const wanted = DAY_START + ((point.top - box.top) / box.height) * (DAY_END - DAY_START)
      const start = nearestFree(
        planner.tasks,
        Math.round(wanted / SLOT) * SLOT,
        task.minutes,
        task.id,
      )
      return start === null ? null : { kind: "slot", start }
    }
    if (task.start !== null && inside(inbox.current?.getBoundingClientRect(), point.x, point.y))
      return { kind: "inbox" }
    return null
  }

  const { drag, ghostRef, begin } = useTaskDrag<Target>({
    locate,
    scroller,
    axis: "y",
    settle: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    onStart: () => open("day"),
    onDrop: (id, target) => {
      if (target?.kind === "slot") planner.schedule(id, target.start)
      else if (target?.kind === "inbox") planner.unschedule(id)
    },
  })
  const dragged = planner.tasks.find((task) => task.id === drag?.id)
  const landing =
    placing.held !== null
      ? { start: placing.held.start, minutes: placing.held.task.minutes }
      : drag?.target?.kind === "slot" && dragged !== undefined
        ? { start: drag.target.start, minutes: dragged.minutes }
        : null

  const place = (id: string) => {
    open("day")
    placing.begin(id)
  }

  const task = planner.active ?? planner.selected
  const session = planner.running ? planner.sessions.at(-1) : undefined

  return (
    <Tooltip.Provider>
      <div className={`${theme} ${styles.page}`} data-view={view}>
        <header className={styles.header}>
          <div>
            <h1 className={styles.date}>
              {week ? lastWeekLabel(today) : `${date.weekday} ${date.day}`}
            </h1>
            <p className={styles.month}>{week ? "Last week" : `${date.month} ${date.year}`}</p>
          </div>
          <div className={styles.switches}>
            <nav aria-label="Day or week" className={styles.period}>
              <button type="button" aria-pressed={!week} onClick={() => open("day")}>
                Day
              </button>
              <button type="button" aria-pressed={week} onClick={() => open("week")}>
                Week
              </button>
            </nav>
            <button type="button" className={styles.add} onClick={() => setRequest({ task: null })}>
              <IconPlus size={18} stroke={1.75} aria-hidden="true" />
              Add task
            </button>
          </div>
        </header>

        {week ? (
          <Week today={today} />
        ) : (
          <main className={styles.columns}>
            <section
              className={styles.inbox}
              ref={inbox}
              aria-labelledby="grid-inbox"
              data-over={drag?.target?.kind === "inbox" ? "" : undefined}
            >
              <div className={styles.head}>
                <h2 id="grid-inbox">Inbox</h2>
                <span>{planner.waiting.filter((other) => !other.done).length} waiting</span>
              </div>
              {planner.waiting.length === 0 ? (
                <p className={styles.empty}>
                  Everything has a place in the day. Add a task or drag one back here.
                </p>
              ) : (
                <ul className={styles.list}>
                  {planner.waiting.map((waiting) => (
                    <li
                      key={waiting.id}
                      data-box={waiting.id}
                      data-done={waiting.done ? "" : undefined}
                      data-selected={planner.selected?.id === waiting.id ? "" : undefined}
                      data-lifted={drag?.id === waiting.id ? "" : undefined}
                    >
                      <Check task={waiting} planner={planner} />
                      <button
                        type="button"
                        className={styles.name}
                        data-task={waiting.id}
                        aria-pressed={planner.selected?.id === waiting.id}
                        onPointerDown={(event) => begin(event, waiting.id, "corner")}
                        onClick={() => planner.select(waiting.id)}
                      >
                        <span>{waiting.title}</span>
                        <small>
                          <Mark category={waiting.category} />
                          {CATEGORY_NAMES[waiting.category]}, {duration(waiting.minutes)}
                        </small>
                      </button>
                      <Tip label="Place on the day" className={`${theme} ${styles.tip}`}>
                        <button
                          type="button"
                          className={styles.icon}
                          aria-label={`Place ${waiting.title} on the day`}
                          disabled={waiting.done}
                          onClick={() => place(waiting.id)}
                        >
                          <IconCalendarPlus size={20} stroke={1.5} aria-hidden="true" />
                        </button>
                      </Tip>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.day} aria-labelledby="grid-day">
              <div className={styles.head}>
                <h2 id="grid-day">Day</h2>
                <span>
                  {duration(planner.totals.planned)} planned, {duration(planner.totals.focused)}{" "}
                  focused
                </span>
                <button type="button" className={styles.now} onClick={() => toNow(true)}>
                  Now
                </button>
              </div>
              <div className={styles.scroller} ref={scroller}>
                <div className={styles.track} ref={track} data-dragging={drag ? "" : undefined}>
                  {HOURS.map((hour) => (
                    <div key={hour} className={styles.hour} style={at(hour, 0)} aria-hidden="true">
                      {clockTime(hour)}
                    </div>
                  ))}
                  {session !== undefined && (
                    <div
                      className={styles.session}
                      style={at(session.from / 60, (planner.now - session.from) / 60)}
                    />
                  )}
                  <ol className={styles.blocks}>
                    {planner.scheduled.map((scheduled) => (
                      <Block
                        key={scheduled.id}
                        task={scheduled}
                        planner={planner}
                        lifted={drag?.id === scheduled.id || placing.held?.task.id === scheduled.id}
                        onPress={(event) => begin(event, scheduled.id, "exact")}
                      />
                    ))}
                  </ol>
                  {landing !== null && (
                    <div className={styles.landing} style={at(landing.start, landing.minutes)}>
                      <span>{span(landing.start, landing.minutes)}</span>
                    </div>
                  )}
                  <div
                    className={styles.present}
                    style={at(planner.now / 60, 0)}
                    data-running={planner.running ? "" : undefined}
                  >
                    <span>{clockTime(planner.now / 60)}</span>
                  </div>
                </div>
              </div>
              <PlacingBar
                placing={placing}
                className={styles.placing}
                axis="up and down"
                icons={[
                  <IconChevronUp key="up" size={20} aria-hidden="true" />,
                  <IconChevronDown key="down" size={20} aria-hidden="true" />,
                ]}
              />
            </section>

            <section className={styles.focus} aria-labelledby="grid-focus">
              <div className={styles.head}>
                <h2 id="grid-focus">Focus</h2>
                <span>
                  {planner.active === undefined
                    ? ""
                    : planner.running
                      ? "Running"
                      : planner.remaining(planner.active) > 0
                        ? "Paused"
                        : "Time is up"}
                </span>
              </div>
              {task === undefined ? (
                <p className={styles.empty}>Select a task to focus on it.</p>
              ) : (
                <Focus task={task} planner={planner} />
              )}
              {planner.selected !== undefined && (
                <Details
                  task={planner.selected}
                  planner={planner}
                  other={planner.selected.id !== task?.id}
                  onEdit={() => setRequest({ task: planner.selected ?? null })}
                  onMove={place}
                />
              )}
            </section>
          </main>
        )}

        {task !== undefined && !week && placing.held === null && (
          <div className={styles.strip}>
            <button type="button" className={styles.stripName} onClick={() => open("focus")}>
              <span>{task.title}</span>
              <small>{timer(planner.remaining(task))} left</small>
            </button>
            {!task.done && planner.remaining(task) > 0 && (
              <button
                type="button"
                className={styles.primary}
                onClick={() => (planner.running ? planner.pause() : planner.start(task.id))}
              >
                {planner.running ? "Pause" : planner.active === undefined ? "Start" : "Resume"}
              </button>
            )}
          </div>
        )}

        <nav className={styles.tabs} aria-label="Views">
          {VIEWS.map((name) => (
            <button
              key={name}
              type="button"
              aria-current={view === name ? "page" : undefined}
              onClick={() => open(name)}
            >
              {VIEW_NAMES[name]}
            </button>
          ))}
        </nav>

        {drag !== null && dragged !== undefined && (
          <div className={styles.ghost} ref={ghostRef} aria-hidden="true">
            <Mark category={dragged.category} />
            {dragged.title}
            <small>{duration(dragged.minutes)}</small>
          </div>
        )}

        <NoticeRegion planner={planner} className={styles.notice} />
        <TaskDialog
          planner={planner}
          request={request}
          onClose={() => setRequest(null)}
          theme={theme}
          styles={styles}
          mark={(category) => <Mark category={category} />}
        />
      </div>
    </Tooltip.Provider>
  )
}

function Check({ task, planner }: { readonly task: Task; readonly planner: Planner }) {
  return (
    <button
      type="button"
      className={styles.check}
      aria-pressed={task.done}
      aria-label={`${task.title}, done`}
      onClick={() => planner.toggle(task.id)}
    >
      <i>{task.done && <IconCheck size={14} stroke={3} aria-hidden="true" />}</i>
    </button>
  )
}

function Block({
  task,
  planner,
  lifted,
  onPress,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly lifted: boolean
  readonly onPress: (event: React.PointerEvent<Element>) => void
}) {
  if (task.start === null) return null
  const selected = planner.selected?.id === task.id
  const active = planner.active?.id === task.id
  return (
    <li
      className={styles.block}
      style={at(task.start, task.minutes)}
      data-box={task.id}
      data-short={task.minutes < 30 ? "" : undefined}
      data-tall={task.minutes >= 45 ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-selected={selected ? "" : undefined}
      data-active={active ? "" : undefined}
      data-lifted={lifted ? "" : undefined}
    >
      <button
        type="button"
        data-task={task.id}
        aria-pressed={selected}
        onPointerDown={onPress}
        onClick={() => planner.select(task.id)}
      >
        <i
          className={styles.band}
          style={{ "--share": planner.share(task) } as CSSProperties}
          aria-hidden="true"
        />
        <span className={styles.blockName}>
          <Mark category={task.category} />
          <b>{task.title}</b>
          <small>
            {clockTime(task.start)}
            <span className={styles.until}> to {clockTime(task.start + task.minutes)}</span>
          </small>
        </span>
      </button>
      {task.minutes >= 30 && <Check task={task} planner={planner} />}
    </li>
  )
}

function Focus({ task, planner }: { readonly task: Task; readonly planner: Planner }) {
  const active = planner.active?.id === task.id
  const readout = timer(planner.remaining(task))
  const over = planner.remaining(task) <= 0
  const share = planner.share(task)
  const focused = Math.floor(planner.focused(task.id) / 60)
  return (
    <div className={styles.timer} data-running={active && planner.running ? "" : undefined}>
      <h3>{task.title}</h3>
      <p className={styles.meta}>
        <Mark category={task.category} />
        {CATEGORY_NAMES[task.category]},{" "}
        {task.start === null ? "not scheduled" : span(task.start, task.minutes)}
      </p>
      <p
        className={styles.readout}
        role="timer"
        aria-label={`${readout} left`}
        style={{ "--chars": readout.length } as CSSProperties}
      >
        {readout}
      </p>
      <div
        className={styles.progress}
        style={{ "--share": share } as CSSProperties}
        aria-hidden="true"
      >
        <i />
      </div>
      <p className={styles.sum}>
        <span>
          {duration(focused)} of {duration(task.minutes)} focused
        </span>
        <span>{percent(share, 1)}%</span>
      </p>
      <div className={styles.controls}>
        {task.done ? (
          <p className={styles.closed}>
            <IconCheck size={18} aria-hidden="true" /> Done
          </p>
        ) : over ? (
          <>
            <button
              type="button"
              className={styles.primary}
              onClick={() => {
                planner.toggle(task.id)
                focusSoon(`[data-task="${CSS.escape(task.id)}"]`)
              }}
            >
              Mark done
            </button>
            <button
              type="button"
              className={styles.secondary}
              data-timer-main=""
              onClick={() => {
                planner.extend(task.id)
                focusSoon("[data-timer-main]")
              }}
            >
              Add 15 min
            </button>
          </>
        ) : active && planner.running ? (
          <button
            type="button"
            className={styles.primary}
            data-timer-main=""
            onClick={() => planner.pause()}
          >
            Pause
          </button>
        ) : (
          <button
            type="button"
            className={styles.primary}
            data-timer-main=""
            onClick={() => planner.start(task.id)}
          >
            {active ? "Resume" : "Start focus"}
          </button>
        )}
        {active && !over && (
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              planner.stop()
              focusSoon("[data-timer-main]")
            }}
          >
            Stop
          </button>
        )}
      </div>
    </div>
  )
}

function Details({
  task,
  planner,
  other,
  onEdit,
  onMove,
}: {
  readonly task: Task
  readonly planner: Planner
  /** Whether the timer above is on another task, so this one needs its name and a start. */
  readonly other: boolean
  readonly onEdit: () => void
  readonly onMove: (id: string) => void
}) {
  return (
    <div className={styles.details}>
      {other && (
        <>
          <h3>{task.title}</h3>
          <p className={styles.meta}>
            <Mark category={task.category} />
            {CATEGORY_NAMES[task.category]},{" "}
            {task.start === null ? duration(task.minutes) : span(task.start, task.minutes)}
          </p>
        </>
      )}
      <ul>
        {other && !task.done && planner.remaining(task) > 0 && (
          <li>
            <button type="button" onClick={() => planner.start(task.id)}>
              Focus on this instead
            </button>
          </li>
        )}
        <li>
          <button type="button" onClick={() => planner.toggle(task.id)}>
            <IconCheck size={18} stroke={1.5} aria-hidden="true" />
            {task.done ? "Mark as open" : "Mark as done"}
          </button>
        </li>
        <li>
          <button type="button" onClick={onEdit}>
            <IconPencil size={18} stroke={1.5} aria-hidden="true" />
            Edit
          </button>
        </li>
        {!task.done && (
          <li>
            <button type="button" onClick={() => onMove(task.id)}>
              {task.start === null ? (
                <IconCalendarPlus size={18} stroke={1.5} aria-hidden="true" />
              ) : (
                <IconArrowsMove size={18} stroke={1.5} aria-hidden="true" />
              )}
              {task.start === null ? "Place on the day" : "Move"}
            </button>
          </li>
        )}
        {task.start !== null && (
          <li>
            <button type="button" onClick={() => planner.unschedule(task.id)}>
              <IconArrowBackUp size={18} stroke={1.5} aria-hidden="true" />
              Back to the inbox
            </button>
          </li>
        )}
        <li>
          <button
            type="button"
            onClick={() => {
              planner.remove(task.id)
              focusSoon("[data-task]")
            }}
          >
            <IconTrash size={18} stroke={1.5} aria-hidden="true" />
            Remove
          </button>
        </li>
      </ul>
    </div>
  )
}
