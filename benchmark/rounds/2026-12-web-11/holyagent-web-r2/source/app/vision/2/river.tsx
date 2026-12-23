"use client"

import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  type Opening,
  type Task,
} from "../../tide/data"
import { type Point, type Spot, useDrag, useSettle } from "../../tide/drag"
import {
  CategoryIcon,
  Messages,
  NudgeHint,
  nudgeKeys,
  PlacingBar,
  smooth,
  TaskDialog,
} from "../../tide/parts"
import { type Planner, useOpening, usePlanner } from "../../tide/planner"
import { dayTotals, nearestFree, snap } from "../../tide/store"
import { clock, countdown, dateParts, lastWeek, length, span } from "../../tide/time"
import { WeekSheet } from "./week-sheet"

import css from "./river.module.css"

const DAY_LENGTH = DAY_END - DAY_START
const HOURS = Array.from({ length: DAY_LENGTH / 60 + 1 }, (_, index) => DAY_START + index * 60)

const share = (minutes: number) => `${(minutes / DAY_LENGTH) * 100}%`
const at = (minutes: number) => share(minutes - DAY_START)

/** A block floats to its place and settles, without a bounce. */
const SETTLE: KeyframeAnimationOptions = {
  duration: 620,
  easing: "cubic-bezier(0.25, 0.1, 0.15, 1)",
}

function Actions({ planner, task }: { readonly planner: Planner; readonly task: Task }) {
  const running = planner.status === "running" && planner.timerId === task.id
  return (
    <div className={css["actions"]}>
      <p className={css["actionsName"]}>{task.title}</p>
      <div className={css["actionList"]}>
        <button type="button" onClick={() => planner.toggle(task.id)}>
          <IconCheck size={18} aria-hidden="true" /> {task.done ? "Not done" : "Done"}
        </button>
        <button type="button" onClick={() => (running ? planner.pause() : planner.start(task.id))}>
          {running ? (
            <IconPlayerPause size={18} aria-hidden="true" />
          ) : (
            <IconPlayerPlay size={18} aria-hidden="true" />
          )}{" "}
          {running ? "Pause focus" : "Start focus"}
        </button>
        <button type="button" onClick={() => planner.beginPlacing(task)}>
          <IconArrowsMove size={18} aria-hidden="true" />{" "}
          {task.start === null ? "Set afloat" : "Move"}
        </button>
        {task.start === null ? null : (
          <button type="button" onClick={() => planner.unplace(task.id)}>
            <IconArrowBackUp size={18} aria-hidden="true" /> To the shelf
          </button>
        )}
        <button type="button" onClick={() => planner.openEdit(task)}>
          <IconPencil size={18} aria-hidden="true" /> Edit
        </button>
        <button type="button" onClick={() => planner.remove(task.id)}>
          <IconTrash size={18} aria-hidden="true" /> Remove
        </button>
      </div>
    </div>
  )
}

function FocusCard({ planner }: { readonly planner: Planner }) {
  const { focusTask: task, status } = planner
  const running = status === "running"
  if (task === undefined)
    return (
      <p className={css["empty"]}>
        Choose a task on the water or the shelf, and its focus time waits here.
      </p>
    )
  const filled = Math.min(1, task.focused / (task.minutes * 60))
  return (
    <>
      <div className={css["focusHead"]}>
        <div>
          <h3>{task.title}</h3>
          <p>
            {task.start === null
              ? `${length(task.minutes)}, not on the day yet`
              : `Planned ${span(task.start, task.minutes)}`}
          </p>
        </div>
        <p className={css["state"]}>
          {running
            ? "The tide is coming in"
            : status === "paused"
              ? "Paused"
              : "Ready when you are"}
        </p>
      </div>
      <div className={css["basin"]}>
        <div
          key={task.id}
          className={css["fill"]}
          style={{ translate: filled === 0 ? "calc(-100% - 18px) 0" : `${(filled - 1) * 100}% 0` }}
          data-running={running || undefined}
          aria-hidden="true"
        >
          <span />
        </div>
        <p className={css["timer"]} role="timer" aria-label="Time left">
          {countdown(task.minutes * 60 - task.focused)}
        </p>
        <p className={css["basinNote"]}>
          {length(Math.floor(task.focused / 60))} of {length(task.minutes)} focused
        </p>
      </div>
      <div className={css["focusControls"]}>
        <button
          type="button"
          className={css["primary"]}
          data-focus-start=""
          onClick={() => (running ? planner.pause() : planner.start(task.id))}
        >
          {running ? (
            <IconPlayerPause size={20} aria-hidden="true" />
          ) : (
            <IconPlayerPlay size={20} aria-hidden="true" />
          )}
          {running ? "Pause" : status === "paused" ? "Carry on" : "Start"}
        </button>
        {status === "idle" ? null : (
          <button type="button" className={css["soft"]} onClick={planner.stop}>
            <IconPlayerStop size={20} aria-hidden="true" />
            Stop
          </button>
        )}
        <button type="button" className={css["soft"]} onClick={() => planner.toggle(task.id)}>
          <IconCheck size={20} aria-hidden="true" />
          {task.done ? "Mark not done" : "Mark done"}
        </button>
      </div>
    </>
  )
}

const mark = (category: CategoryId) => (
  <span className={css["mark"]} data-category={category}>
    <CategoryIcon category={category} />
  </span>
)

function App({
  opening,
  live,
  fonts,
}: {
  readonly opening: Opening
  readonly live: boolean
  readonly fonts: string
}) {
  const planner = usePlanner(opening)
  const [weekOpen, setWeekOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const river = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const focusCard = useRef<HTMLElement>(null)
  const theme = `${css["theme"]} ${fonts}`

  const date = dateParts(opening.date)
  const totals = dayTotals(planner.tasks)
  const now = planner.now / 60

  const locate = (point: Point, task: Task, grab: Point): Spot | null => {
    const bank = shelf.current?.getBoundingClientRect()
    if (bank && point.y > bank.top && point.x < bank.right && point.y < bank.bottom)
      return task.start === null ? null : { kind: "tray" }
    const box = river.current?.getBoundingClientRect()
    if (!box || point.y < box.top - 20 || point.y > box.bottom + 20) return null
    const held = (task.start === null ? 0.3 : grab.x) * task.minutes
    const start = DAY_START + ((point.x - box.left) / box.width) * DAY_LENGTH - held
    const free = nearestFree(planner.tasks, task.id, snap(start), task.minutes)
    return free === null ? null : { kind: "slot", start: free }
  }
  const drag = useDrag({
    locate,
    scroller,
    onDrop: (task, spot) =>
      spot.kind === "tray" ? planner.unplace(task.id) : planner.place(task.id, spot.start),
  })
  useSettle(
    root,
    planner.tasks.map((task) => `${task.id}:${task.start}:${task.minutes}`).join(),
    SETTLE,
    drag.origin,
  )

  const xOf = (minutes: number) =>
    ((minutes - DAY_START) / DAY_LENGTH) * (river.current?.offsetWidth ?? 0)
  const sail = (hours: number) => {
    const hour = xOf(DAY_START + 60)
    scroller.current?.scrollBy({ left: hours * hour, behavior: smooth() })
  }
  const showNow = () =>
    scroller.current?.scrollTo({
      left: xOf(now) - scroller.current.clientWidth * 0.3,
      behavior: smooth(),
    })

  const openedAt = opening.now / 60
  useEffect(() => {
    const box = scroller.current
    const width = river.current?.offsetWidth ?? 0
    if (box) box.scrollLeft = ((openedAt - DAY_START) / DAY_LENGTH) * width - box.clientWidth * 0.3
  }, [openedAt])

  const placingStart = planner.placing?.start
  useEffect(() => {
    const box = scroller.current
    if (placingStart === undefined || box === null) return
    const width = river.current?.offsetWidth ?? 0
    const x = ((placingStart - DAY_START) / DAY_LENGTH) * width
    if (x < box.scrollLeft + 24 || x > box.scrollLeft + box.clientWidth * 0.75)
      box.scrollTo({ left: x - box.clientWidth * 0.3, behavior: smooth() })
    // On a phone the band may have scrolled away above the buttons that place the task.
    box.parentElement?.scrollIntoView({ block: "nearest" })
  }, [placingStart])

  const slot = drag.dragging?.spot
  const preview =
    drag.dragging !== null && slot?.kind === "slot"
      ? { start: slot.start, minutes: drag.dragging.task.minutes }
      : planner.placing !== null && planner.placingTask !== undefined
        ? { start: planner.placing.start, minutes: planner.placingTask.minutes }
        : null

  // A quarter of an hour is too narrow for a name, so it flies a flag, at one of two heights.
  const shorts = planner.scheduled.filter((task) => task.minutes < 30)
  return (
    <div ref={root} className={`${theme} ${css["root"]}`} data-live={live || undefined}>
      <header className={css["head"]}>
        <h1>
          {date.weekday},{" "}
          <span>
            {date.day} {date.month}
          </span>
        </h1>
        <div className={css["headActions"]}>
          <button type="button" className={css["soft"]} onClick={() => setWeekOpen(true)}>
            <IconRipple size={20} aria-hidden="true" />
            Last week
          </button>
          <button type="button" className={css["primary"]} onClick={() => planner.openNew()}>
            <IconPlus size={20} aria-hidden="true" />
            Add a task
          </button>
        </div>
        <div className={css["tideline"]}>
          <span aria-hidden="true">
            <span
              style={{ scale: `${Math.min(1, totals.focused / Math.max(1, totals.planned))} 1` }}
            />
          </span>
          <p>
            {length(Math.floor(totals.focused))} focused of {length(totals.planned)} planned
          </p>
        </div>
      </header>

      <main>
        <section className={css["band"]} aria-labelledby="river-day">
          <div className={css["bandHead"]}>
            <h2 id="river-day">The day</h2>
            {planner.timerTask === undefined ? null : (
              <button
                type="button"
                className={css["timerPill"]}
                onClick={() =>
                  focusCard.current?.scrollIntoView({ block: "center", behavior: smooth() })
                }
              >
                {countdown(planner.timerTask.minutes * 60 - planner.timerTask.focused)} left
              </button>
            )}
            <div className={css["sail"]}>
              <button type="button" onClick={() => sail(-3)}>
                <IconChevronLeft size={18} aria-hidden="true" />
                Earlier
              </button>
              <button type="button" onClick={showNow}>
                Now
              </button>
              <button type="button" onClick={() => sail(3)}>
                Later
                <IconChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className={css["scroller"]} ref={scroller}>
            <div className={css["river"]} ref={river}>
              {HOURS.filter((hour) => Math.abs(hour - now) > 16).map((hour) => (
                <span
                  key={hour}
                  className={css["hour"]}
                  style={{ left: at(hour) }}
                  aria-hidden="true"
                >
                  {clock(hour)}
                </span>
              ))}
              <div className={css["water"]} aria-hidden="true">
                <span className={css["wave"]} data-layer="far" />
                <span className={css["wave"]} data-layer="near" />
              </div>
              {planner.sessions.map((session) => (
                <span
                  key={`${session.taskId}-${session.from}`}
                  className={css["deep"]}
                  style={{
                    left: at(session.from / 60),
                    width: share((session.to - session.from) / 60),
                  }}
                  aria-hidden="true"
                />
              ))}
              <div className={css["now"]} style={{ left: at(now) }} aria-hidden="true">
                <span>{clock(now)}</span>
              </div>
              {preview === null ? null : (
                <div
                  className={css["outline"]}
                  style={{ left: at(preview.start), width: share(preview.minutes) }}
                  aria-hidden="true"
                >
                  <span>{span(preview.start, preview.minutes)}</span>
                </div>
              )}
              <ol className={css["blocks"]} aria-label="Tasks on the day">
                {planner.scheduled.map((task) => {
                  const short = task.minutes < 30
                  return (
                    <li
                      key={task.id}
                      className={css["block"]}
                      data-flip={task.id}
                      data-category={task.category}
                      data-short={short || undefined}
                      data-selected={planner.selectedId === task.id || undefined}
                      data-timer={planner.timerId === task.id || undefined}
                      data-done={task.done || undefined}
                      data-lifted={
                        drag.dragging?.task.id === task.id ||
                        planner.placing?.id === task.id ||
                        undefined
                      }
                      style={
                        {
                          left: at(task.start),
                          width: share(task.minutes),
                          "--flag": shorts.indexOf(task) % 2,
                        } as CSSProperties
                      }
                      {...drag.grip(task)}
                    >
                      <button
                        type="button"
                        data-task={task.id}
                        aria-pressed={planner.selectedId === task.id}
                        aria-describedby="nudge-hint"
                        onClick={() => planner.select(task.id)}
                        onKeyDown={nudgeKeys(planner, task)}
                      >
                        <span className={css["blockIcon"]}>
                          {task.done ? (
                            <IconCheck size={18} stroke={2.25} aria-hidden="true" />
                          ) : (
                            <CategoryIcon category={task.category} />
                          )}
                        </span>
                        <span className={css["blockTitle"]}>{task.title}</span>
                        <span className={css["blockTime"]}>
                          {clock(task.start)}
                          <span className={css["blockEnd"]}>
                            –{clock(task.start + task.minutes)}
                          </span>
                          <span className="sr-only">
                            , {categoryName(task.category)}
                            {task.done ? ", done" : ""}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
              <span className={css["swell"]} aria-hidden="true" />
            </div>
          </div>
        </section>

        <section className={css["deck"]} aria-label="Selected task">
          {planner.placing !== null ? (
            <PlacingBar planner={planner} />
          ) : planner.selected !== undefined ? (
            <Actions planner={planner} task={planner.selected} />
          ) : (
            <p className={css["deckHint"]}>
              {planner.upNext === undefined
                ? "Nothing else is on the water today."
                : `Next is “${planner.upNext.title}” at ${clock(planner.upNext.start)}.`}
            </p>
          )}
        </section>

        <div className={css["shore"]}>
          <section
            className={css["shelf"]}
            ref={shelf}
            aria-labelledby="river-shelf"
            data-target={slot?.kind === "tray" || undefined}
          >
            <h2 id="river-shelf" tabIndex={-1} data-focus-home="">
              On the shelf
            </h2>
            {planner.waiting.length === 0 ? (
              <p className={css["empty"]}>
                The shelf is clear. Add a task, or drag one back from the water.
              </p>
            ) : (
              <ul>
                {planner.waiting.map((task) => (
                  <li
                    key={task.id}
                    data-flip={task.id}
                    data-done={task.done || undefined}
                    data-lifted={drag.dragging?.task.id === task.id || undefined}
                    {...drag.grip(task)}
                  >
                    <button
                      type="button"
                      className={css["chip"]}
                      data-task={task.id}
                      data-category={task.category}
                      aria-pressed={planner.selectedId === task.id}
                      onClick={() => planner.select(task.id)}
                    >
                      {task.done ? (
                        <IconCheck size={18} stroke={2.25} aria-hidden="true" />
                      ) : (
                        <CategoryIcon category={task.category} />
                      )}
                      <span className={css["chipTitle"]}>{task.title}</span>
                      <span className={css["chipLength"]}>{length(task.minutes)}</span>
                      <span className="sr-only">
                        {categoryName(task.category)}
                        {task.done ? ", done" : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className={css["focus"]} ref={focusCard} aria-labelledby="river-focus">
            <h2 id="river-focus" className="sr-only">
              Focus
            </h2>
            <FocusCard planner={planner} />
          </section>
        </div>
      </main>

      {drag.dragging === null ? null : (
        <div
          className={css["ghost"]}
          data-category={drag.dragging.task.category}
          ref={drag.ghostRef}
          aria-hidden="true"
        >
          <CategoryIcon category={drag.dragging.task.category} />
          {drag.dragging.task.title}
        </div>
      )}
      <NudgeHint />
      <Messages planner={planner} />
      <TaskDialog planner={planner} theme={theme} mark={mark} />
      <WeekSheet
        open={weekOpen}
        onOpenChange={setWeekOpen}
        theme={theme}
        days={lastWeek(opening.date)}
      />
    </div>
  )
}

export function River({ fonts }: { readonly fonts: string }) {
  const { opening, live } = useOpening()
  return <App key={String(live)} opening={opening} live={live} fonts={fonts} />
}
