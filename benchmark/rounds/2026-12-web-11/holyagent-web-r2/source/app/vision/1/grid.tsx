"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Tabs } from "@base-ui/react/tabs"
import { IconCheck } from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  type Opening,
  type Task,
} from "../../tide/data"
import { type Spot, useDrag, useSettle } from "../../tide/drag"
import { Messages, NudgeHint, nudgeKeys, PlacingBar, smooth, TaskDialog } from "../../tide/parts"
import { type Planner, useOpening, usePlanner } from "../../tide/planner"
import { dayTotals, nearestFree, snap } from "../../tide/store"
import {
  clock,
  countdown,
  dateParts,
  hours,
  lastWeek,
  length,
  rangeName,
  span,
} from "../../tide/time"
import { Week } from "./week"

import css from "./grid.module.css"

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 + 1 },
  (_, index) => DAY_START + index * 60,
)
const DAY_LENGTH = DAY_END - DAY_START

/** A length of the day as a share of the timeline's height. */
const share = (minutes: number) => `${(minutes / DAY_LENGTH) * 100}%`
const at = (minutes: number) => share(minutes - DAY_START)

const SETTLE: KeyframeAnimationOptions = { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }

export function Square({ category }: { readonly category: CategoryId }) {
  return <span className={css["square"]} data-category={category} aria-hidden="true" />
}

const mark = (category: CategoryId) => <Square category={category} />

function DoneBox({ planner, task }: { readonly planner: Planner; readonly task: Task }) {
  return (
    <Checkbox.Root
      className={css["check"]}
      data-no-drag=""
      checked={task.done}
      onCheckedChange={() => planner.toggle(task.id)}
      aria-label={`Done: ${task.title}`}
    >
      <Checkbox.Indicator>
        <IconCheck size={12} stroke={3} aria-hidden="true" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}

function FocusPanel({
  planner,
  onPlace,
}: {
  readonly planner: Planner
  readonly onPlace: (task: Task) => void
}) {
  const { focusTask: task, status } = planner
  const detail = planner.selected ?? task
  const left = task === undefined ? 0 : task.minutes * 60 - task.focused
  const running = status === "running"
  const sessions = planner.sessions.filter(
    (session, index) =>
      session.to - session.from >= 60 ||
      (status !== "idle" && index === planner.sessions.length - 1),
  )
  return (
    <>
      <div className={css["timer"]}>
        {task === undefined ? (
          <p className={css["empty"]}>Pick a task from the day or the inbox to focus on it.</p>
        ) : (
          <>
            <h3 className={css["focusTitle"]}>{task.title}</h3>
            <p className={css["quietLine"]}>
              {running ? "Running" : status === "paused" ? "Paused" : "Ready"}
              {task.start === null ? "" : `, planned ${span(task.start, task.minutes)}`}
            </p>
            <p
              className={css["numerals"]}
              role="timer"
              aria-label="Time left"
              data-running={running || undefined}
            >
              {countdown(left)}
            </p>
            <div className={css["progress"]} key={task.id} aria-hidden="true">
              <span
                style={{ scale: `${Math.min(1, task.focused / (task.minutes * 60))} 1` }}
                data-live={status !== "idle" || undefined}
              />
            </div>
            <div className={css["controls"]}>
              <button
                type="button"
                className={css["primary"]}
                data-focus-start=""
                onClick={() => (running ? planner.pause() : planner.start(task.id))}
              >
                {running ? "Pause" : status === "paused" ? "Resume" : "Start focus"}
              </button>
              {status === "idle" ? null : (
                <button type="button" className={css["secondary"]} onClick={planner.stop}>
                  Stop
                </button>
              )}
            </div>
          </>
        )}
      </div>
      {detail === undefined ? null : (
        <div className={css["detail"]}>
          {detail.id === task?.id ? null : <h3 className={css["detailTitle"]}>{detail.title}</h3>}
          <dl className={css["facts"]}>
            <div>
              <dt>Category</dt>
              <dd>
                <Square category={detail.category} /> {categoryName(detail.category)}
              </dd>
            </div>
            <div>
              <dt>Planned</dt>
              <dd>{length(detail.minutes)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{length(Math.floor(detail.focused / 60))}</dd>
            </div>
          </dl>
          <div className={css["links"]}>
            {detail.id === task?.id ? null : (
              <button type="button" onClick={() => planner.start(detail.id)}>
                Focus on this
              </button>
            )}
            <button type="button" onClick={() => planner.toggle(detail.id)}>
              {detail.done ? "Reopen" : "Mark done"}
            </button>
            <button type="button" onClick={() => onPlace(detail)}>
              {detail.start === null ? "Schedule" : "Move"}
            </button>
            {detail.start === null ? null : (
              <button type="button" onClick={() => planner.unplace(detail.id)}>
                Back to inbox
              </button>
            )}
            <button type="button" onClick={() => planner.openEdit(detail)}>
              Edit
            </button>
            <button type="button" onClick={() => planner.remove(detail.id)}>
              Remove
            </button>
          </div>
        </div>
      )}
      <div className={css["log"]}>
        <h3>Focused today</h3>
        <ol>
          {sessions.toReversed().map((session) => (
            <li key={`${session.taskId}-${session.from}`}>
              <span className={css["mono"]}>
                {clock(session.from / 60)}–{clock(session.to / 60)}
              </span>
              <span>
                {planner.tasks.find(({ id }) => id === session.taskId)?.title ?? "Removed task"}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </>
  )
}

type Column = "inbox" | "day" | "focus"

function App({ opening, live }: { readonly opening: Opening; readonly live: boolean }) {
  const planner = usePlanner(opening)
  const [view, setView] = useState<"day" | "week">("day")
  const [column, setColumn] = useState<Column>("day")
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const hoursRef = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)

  const date = dateParts(opening.date)
  const totals = dayTotals(planner.tasks)
  const now = planner.now / 60

  const locate = (
    point: { x: number; y: number },
    task: Task,
    grab: { x: number; y: number },
  ): Spot | null => {
    const tray = inbox.current?.getBoundingClientRect()
    if (
      tray &&
      getComputedStyle(inbox.current ?? document.body).visibility === "visible" &&
      point.x < tray.right
    )
      return task.start === null ? null : { kind: "tray" }
    const box = hoursRef.current?.getBoundingClientRect()
    const view = scroller.current?.getBoundingClientRect()
    if (!box || !view || point.x < view.left || point.x > view.right || point.y < view.top)
      return null
    const held = task.start === null ? 0 : grab.y * task.minutes
    const start = DAY_START + ((point.y - box.top) / box.height) * DAY_LENGTH - held
    const free = nearestFree(planner.tasks, task.id, snap(start), task.minutes)
    return free === null ? null : { kind: "slot", start: free }
  }

  const drag = useDrag({
    locate,
    scroller,
    onPick: () => setColumn("day"),
    onDrop: (task, spot) =>
      spot.kind === "tray" ? planner.unplace(task.id) : planner.place(task.id, spot.start),
  })
  useSettle(
    root,
    planner.tasks.map((task) => `${task.id}:${task.start}:${task.minutes}`).join(),
    SETTLE,
    drag.origin,
  )

  const scrollTo = (minutes: number, behavior: ScrollBehavior) => {
    const box = scroller.current
    if (box === null) return
    const y = ((minutes - DAY_START) / DAY_LENGTH) * (hoursRef.current?.offsetHeight ?? 0)
    box.scrollTo({ top: y - box.clientHeight * 0.3, behavior })
  }

  const openedAt = opening.now / 60
  useEffect(() => {
    const box = scroller.current
    const height = hoursRef.current?.offsetHeight ?? 0
    if (box) box.scrollTop = ((openedAt - DAY_START) / DAY_LENGTH) * height - box.clientHeight * 0.3
  }, [openedAt])

  // Keeps the outline of a task being placed in view.
  const placingStart = planner.placing?.start
  useEffect(() => {
    if (placingStart !== undefined)
      document.querySelector(`.${css["outline"]}`)?.scrollIntoView({ block: "center" })
  }, [placingStart])

  const place = (task: Task) => {
    setColumn("day")
    planner.beginPlacing(task)
  }

  const slot = drag.dragging?.spot
  const preview =
    drag.dragging !== null && slot?.kind === "slot"
      ? { start: slot.start, minutes: drag.dragging.task.minutes }
      : planner.placing !== null && planner.placingTask !== undefined
        ? { start: planner.placing.start, minutes: planner.placingTask.minutes }
        : null
  const week = lastWeek(opening.date)
  const timerLeft =
    planner.timerTask === undefined
      ? undefined
      : countdown(planner.timerTask.minutes * 60 - planner.timerTask.focused)

  const rowOf = (task: Task) => (
    <li
      key={task.id}
      className={css["row"]}
      data-flip={task.id}
      data-selected={planner.selectedId === task.id || undefined}
      data-done={task.done || undefined}
      data-lifted={drag.dragging?.task.id === task.id || undefined}
      {...drag.grip(task)}
    >
      <button
        type="button"
        className={css["rowMain"]}
        data-task={task.id}
        aria-pressed={planner.selectedId === task.id}
        onClick={() => planner.select(task.id)}
      >
        <span className={css["rowTitle"]}>{task.title}</span>
        <span className={css["rowMeta"]}>
          <Square category={task.category} /> {categoryName(task.category)}, {length(task.minutes)}
        </span>
      </button>
      <button
        type="button"
        className={css["rowAction"]}
        data-no-drag=""
        aria-label={`Schedule ${task.title}`}
        onClick={() => place(task)}
      >
        Schedule
      </button>
      <DoneBox planner={planner} task={task} />
    </li>
  )

  return (
    <Tabs.Root
      ref={root}
      className={`${css["theme"]} ${css["root"]}`}
      data-live={live || undefined}
      data-column={column}
      value={view}
      onValueChange={(value: "day" | "week") => setView(value)}
    >
      <header className={css["head"]}>
        <p className={css["name"]}>Tide</p>
        <Tabs.List className={css["views"]} aria-label="View">
          <Tabs.Tab value="day">Day</Tabs.Tab>
          <Tabs.Tab value="week">Week</Tabs.Tab>
        </Tabs.List>
        <button type="button" className={css["new"]} onClick={() => planner.openNew()}>
          New task
        </button>
        <h1 className={css["date"]}>
          {view === "day" ? (
            <>
              {date.weekday} {date.day}
              <span>
                {date.month} {date.year}
              </span>
            </>
          ) : (
            <>
              Last week<span>{rangeName(week)}</span>
            </>
          )}
        </h1>
        {view === "day" ? (
          <dl className={css["totals"]}>
            <div>
              <dt>Planned</dt>
              <dd>{hours(totals.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{hours(totals.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {totals.done}/{totals.count}
              </dd>
            </div>
          </dl>
        ) : null}
      </header>

      <main className={css["main"]}>
        <Tabs.Panel value="day" keepMounted className={css["day"]}>
          <section
            ref={inbox}
            className={css["column"]}
            data-name="inbox"
            data-target={slot?.kind === "tray" || undefined}
            aria-labelledby="grid-inbox"
          >
            <div className={css["columnHead"]}>
              <h2 id="grid-inbox" tabIndex={-1} data-focus-home="">
                Inbox
              </h2>
              <span>{planner.waiting.length}</span>
            </div>
            <div className={css["columnBody"]}>
              {planner.waiting.length === 0 ? (
                <p className={css["empty"]}>
                  Everything is on the day. Add a task, or drag one back here.
                </p>
              ) : (
                <ul className={css["rows"]}>{planner.waiting.map(rowOf)}</ul>
              )}
            </div>
          </section>

          <section className={css["column"]} data-name="day" aria-labelledby="grid-day">
            <div className={css["columnHead"]}>
              <h2 id="grid-day">Day</h2>
              <button type="button" className={css["link"]} onClick={() => scrollTo(now, smooth())}>
                Jump to now, <span className={css["mono"]}>{clock(now)}</span>
              </button>
            </div>
            <div className={css["scroller"]} ref={scroller}>
              <div className={css["hours"]} ref={hoursRef}>
                {HOURS.map((hour) => (
                  <div
                    key={hour}
                    className={css["hour"]}
                    style={{ top: at(hour) }}
                    aria-hidden="true"
                  >
                    {Math.abs(hour - now) < 11 ? null : <span>{clock(hour)}</span>}
                  </div>
                ))}
                {planner.sessions.map((session, index) => (
                  <span
                    key={`${session.taskId}-${session.from}`}
                    className={css["band"]}
                    data-live={
                      (planner.status !== "idle" && index === planner.sessions.length - 1) ||
                      undefined
                    }
                    style={{
                      top: at(session.from / 60),
                      height: share((session.to - session.from) / 60),
                    }}
                    aria-hidden="true"
                  />
                ))}
                {preview === null ? null : (
                  <div
                    className={css["outline"]}
                    style={{ top: at(preview.start), height: share(preview.minutes) }}
                    aria-hidden="true"
                  >
                    <span>{span(preview.start, preview.minutes)}</span>
                  </div>
                )}
                <ol className={css["blocks"]} aria-label="Scheduled tasks">
                  {planner.scheduled.map((task) => (
                    <li
                      key={task.id}
                      className={css["block"]}
                      data-flip={task.id}
                      data-short={task.minutes < 30 || undefined}
                      data-selected={planner.selectedId === task.id || undefined}
                      data-done={task.done || undefined}
                      data-timer={planner.timerId === task.id || undefined}
                      data-lifted={
                        drag.dragging?.task.id === task.id ||
                        planner.placing?.id === task.id ||
                        undefined
                      }
                      style={{ top: at(task.start), height: share(task.minutes) }}
                      {...drag.grip(task)}
                    >
                      <button
                        type="button"
                        className={css["blockMain"]}
                        data-task={task.id}
                        aria-pressed={planner.selectedId === task.id}
                        aria-describedby="nudge-hint"
                        onClick={() => planner.select(task.id)}
                        onKeyDown={nudgeKeys(planner, task)}
                      >
                        <span className={css["blockTitle"]}>
                          <Square category={task.category} />
                          {task.title}
                        </span>
                        <span className={css["blockMeta"]}>
                          {categoryName(task.category)}{" "}
                          <span className={css["mono"]}>{span(task.start, task.minutes)}</span>
                        </span>
                      </button>
                      <DoneBox planner={planner} task={task} />
                    </li>
                  ))}
                </ol>
                <div className={css["now"]} style={{ top: at(now) }} aria-hidden="true">
                  <span>{clock(now)}</span>
                </div>
              </div>
            </div>
            <PlacingBar planner={planner} />
          </section>

          <section className={css["column"]} data-name="focus" aria-labelledby="grid-focus">
            <div className={css["columnHead"]}>
              <h2 id="grid-focus">Focus</h2>
            </div>
            <div className={css["columnBody"]}>
              <FocusPanel planner={planner} onPlace={place} />
            </div>
          </section>
        </Tabs.Panel>

        <Tabs.Panel value="week" className={css["week"]}>
          <Week days={week} />
        </Tabs.Panel>
      </main>

      <nav className={css["bar"]} aria-label="Sections">
        {(
          [
            ["inbox", `Inbox ${planner.waiting.length}`],
            ["day", "Day"],
            ["focus", timerLeft === undefined ? "Focus" : timerLeft],
          ] as const
        ).map(([name, label]) => (
          <button
            key={name}
            type="button"
            aria-current={view === "day" && column === name ? "true" : undefined}
            aria-label={
              name === "focus" && timerLeft !== undefined ? `Focus, ${label} left` : undefined
            }
            onClick={() => {
              setView("day")
              setColumn(name)
            }}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          aria-current={view === "week" ? "true" : undefined}
          onClick={() => setView("week")}
        >
          Week
        </button>
      </nav>

      {drag.dragging === null ? null : (
        <div className={css["ghost"]} ref={drag.ghostRef} aria-hidden="true">
          <Square category={drag.dragging.task.category} />
          {drag.dragging.task.title}
        </div>
      )}
      <NudgeHint />
      <Messages planner={planner} />
      <TaskDialog planner={planner} theme={css["theme"] ?? ""} mark={mark} />
    </Tabs.Root>
  )
}

export function Grid() {
  const { opening, live } = useOpening()
  return <App key={String(live)} opening={opening} live={live} />
}
