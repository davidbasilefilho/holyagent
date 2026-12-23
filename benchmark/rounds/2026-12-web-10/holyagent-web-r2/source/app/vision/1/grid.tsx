"use client"

import { Button } from "@base-ui/react/button"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarPlus,
  IconCheck,
  IconGripVertical,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
} from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  type Task,
  TODAY,
} from "../../../lib/tide/data"
import { type Grab, previewOf, useRevealPlacing, useTaskDrag } from "../../../lib/tide/drag"
import {
  composeStyles,
  type Editing,
  FastClock,
  focusUndo,
  NoticeStrip,
  PlacingBar,
  PlanProgress,
  TaskDialog,
} from "../../../lib/tide/parts"
import { type Planner, useHashView, usePlanner } from "../../../lib/tide/planner"
import {
  bestDay,
  clockTime,
  countdown,
  duration,
  focusByCategory,
  hoursFigure,
  remainingOf,
  type ScheduledTask,
  shareOf,
  spanOf,
  totalsOf,
  weekTotals,
} from "../../../lib/tide/time"

import vision from "./grid.module.css"

const styles = composeStyles(vision)

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, index) => DAY_START + index * 60,
)
const SPAN = DAY_END - DAY_START

const topOf = (minute: number) => `${((minute - DAY_START) / SPAN) * 100}%`
const heightOf = (minutes: number) => `${(minutes / SPAN) * 100}%`

const mark = (category: CategoryId) => (
  <span className={styles.mark} data-category={category} aria-hidden="true" />
)

type Pane = "inbox" | "day" | "focus"

const InboxRow = ({
  task,
  planner,
  source,
  dragging,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly source: ReturnType<typeof useTaskDrag>["source"]
  readonly dragging: boolean
}) => {
  const { dispatch, selected } = planner
  return (
    <li
      className={styles.row}
      data-selected={selected?.id === task.id || undefined}
      data-dragging={dragging || undefined}
      {...source(task, false)}
    >
      <span className={styles.grip} data-grip="" aria-hidden="true">
        <IconGripVertical size={16} />
      </span>
      <Button
        className={styles.rowMain}
        data-focus-task={task.id}
        aria-pressed={selected?.id === task.id}
        onClick={() => dispatch({ type: "select", id: task.id })}
      >
        <span className={styles.rowTitle} data-done={task.done || undefined}>
          {mark(task.category)}
          {task.title}
        </span>
        <span className={styles.rowMeta}>
          {duration(task.minutes)}, {categoryName(task.category)}
          {task.done ? ", done" : ""}
        </span>
      </Button>
      <Button
        className={styles.iconButton}
        aria-label={`Set ${task.title} on the day`}
        title="Set on the day"
        onClick={() => dispatch({ type: "beginPlacing", id: task.id })}
      >
        <IconCalendarPlus aria-hidden="true" size={18} stroke={1.5} />
      </Button>
    </li>
  )
}

const Block = ({
  task,
  planner,
  source,
  dragging,
}: {
  readonly task: ScheduledTask
  readonly planner: Planner
  readonly source: ReturnType<typeof useTaskDrag>["source"]
  readonly dragging: boolean
}) => {
  const { dispatch, selected, state } = planner
  const running = state.timer?.taskId === task.id && state.timer.status === "running"
  return (
    <li
      className={styles.block}
      style={{ top: topOf(task.start), height: heightOf(task.minutes) }}
      data-day-task={task.id}
      data-selected={selected?.id === task.id || undefined}
      data-running={running || undefined}
      data-done={task.done || undefined}
      data-tall={task.minutes >= 45 || undefined}
      data-dragging={dragging || undefined}
      {...source(task, true)}
    >
      <span
        className={styles.band}
        style={{ transform: `scaleX(${shareOf(task)})` }}
        aria-hidden="true"
      />
      <Button
        className={styles.blockMain}
        data-focus-task={task.id}
        aria-pressed={selected?.id === task.id}
        onClick={() => dispatch({ type: "select", id: task.id })}
      >
        {mark(task.category)}
        <span className={styles.blockTitle}>{task.title}</span>
        <span className={styles.blockTime}>{spanOf(task.start, task.minutes)}</span>
        <span className={styles.blockMeta}>
          {categoryName(task.category)}, {Math.floor(task.focused / 60)} of {task.minutes} min
          <span className={styles.wide}> focused</span>
        </span>
      </Button>
      <span className={styles.blockGrip} data-grip="" aria-hidden="true">
        <IconGripVertical size={16} />
      </span>
      <Button
        className={styles.check}
        aria-pressed={task.done}
        aria-label={`${task.title} done`}
        onClick={() => dispatch({ type: "toggleDone", id: task.id })}
      >
        <span className={styles.checkBox}>
          {task.done ? <IconCheck aria-hidden="true" size={12} stroke={3} /> : null}
        </span>
      </Button>
    </li>
  )
}

const FocusPanel = ({
  planner,
  onEdit,
}: {
  readonly planner: Planner
  readonly onEdit: (task: Task) => void
}) => {
  const { state, dispatch, focusTask: focus, selected } = planner
  const { timer } = state
  const running = timer?.status === "running"
  const ended = timer?.status === "ended"
  const other = timer !== null && selected !== null && selected.id !== timer.taskId
  const left = focus === null ? 0 : remainingOf(focus)
  return (
    <>
      <div className={styles.timer} data-running={running || undefined}>
        <p className={styles.timerTask}>
          {focus === null ? (
            "No task selected"
          ) : (
            <>
              {mark(focus.category)}
              {focus.title}
            </>
          )}
        </p>
        <p className={styles.numerals} role="timer" aria-label="Time left">
          {focus === null ? "00:00" : countdown(left)}
        </p>
        <PlanProgress task={focus} className={styles.progress}>
          <span
            key={focus?.id}
            style={{ transform: `scaleX(${focus === null ? 0 : shareOf(focus)})` }}
          />
        </PlanProgress>
        <dl className={styles.facts}>
          <div>
            <dt>Focused</dt>
            <dd>{focus === null ? "–" : duration(Math.floor(focus.focused / 60))}</dd>
          </div>
          <div>
            <dt>Planned</dt>
            <dd>{focus === null ? "–" : duration(focus.minutes)}</dd>
          </div>
          <div>
            <dt>{running ? "Ends at" : "Would end"}</dt>
            <dd className={styles.mono}>
              {focus === null ? "–" : clockTime(planner.now + left / 60)}
            </dd>
          </div>
        </dl>
        <div className={styles.timerActions}>
          <Button
            className={styles.primary}
            disabled={focus === null}
            focusableWhenDisabled
            onClick={() => {
              if (focus === null) return
              dispatch(
                running
                  ? { type: "pause" }
                  : ended
                    ? { type: "extend" }
                    : { type: "start", id: focus.id },
              )
            }}
          >
            {running ? (
              <IconPlayerPause aria-hidden="true" size={18} />
            ) : ended ? (
              <IconPlus aria-hidden="true" size={18} />
            ) : (
              <IconPlayerPlay aria-hidden="true" size={18} />
            )}
            {running
              ? "Pause"
              : ended
                ? "15 min more"
                : timer === null
                  ? "Start focus"
                  : "Resume focus"}
          </Button>
          <Button
            className={styles.secondary}
            disabled={timer === null}
            focusableWhenDisabled
            onClick={() => dispatch({ type: "stop" })}
          >
            <IconPlayerStop aria-hidden="true" size={18} />
            Stop
          </Button>
        </div>
        <FastClock planner={planner} styles={styles} />
      </div>

      <h3 className={styles.subhead}>Selected task</h3>
      {selected === null ? (
        <p className={styles.empty}>Select a task in the inbox or on the day.</p>
      ) : (
        <div className={styles.detail}>
          <p className={styles.detailTitle}>
            {selected.title}
            <span className={styles.rowMeta}>
              {selected.start === null
                ? `In the inbox, ${duration(selected.minutes)}`
                : spanOf(selected.start, selected.minutes)}
            </span>
          </p>
          <div className={styles.actions}>
            {other ? (
              <Button
                className={styles.action}
                onClick={() => dispatch({ type: "start", id: selected.id })}
              >
                Focus on this instead
              </Button>
            ) : null}
            <Button
              className={styles.action}
              onClick={() => dispatch({ type: "toggleDone", id: selected.id })}
            >
              {selected.done ? "Reopen" : "Mark done"}
            </Button>
            <Button
              className={styles.action}
              onClick={() => dispatch({ type: "beginPlacing", id: selected.id })}
            >
              {selected.start === null ? "Set on the day" : "Move"}
            </Button>
            <Button className={styles.action} onClick={() => onEdit(selected)}>
              Edit
            </Button>
            <Button
              className={styles.action}
              disabled={selected.start === null}
              focusableWhenDisabled
              onClick={() => dispatch({ type: "unschedule", id: selected.id })}
            >
              Back to inbox
            </Button>
            <Button
              className={styles.action}
              onClick={() => {
                dispatch({ type: "remove", id: selected.id })
                focusUndo()
              }}
            >
              Remove
            </Button>
          </div>
        </div>
      )}
    </>
  )
}

const Week = ({ planner }: { readonly planner: Planner }) => {
  const { week } = planner
  const totals = weekTotals(week)
  const best = bestDay(week)
  const bestTotals = totalsOf(best?.tasks ?? [])
  const longest = Math.max(...week.map((record) => totalsOf(record.tasks).planned))
  const categories = focusByCategory(week)
  const most = Math.max(1, ...categories.map((category) => category.minutes))
  return (
    // It scrolls and holds nothing else that takes the focus, so the keyboard needs a way in.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <main className={styles.week} tabIndex={0}>
      <section className={styles.weekDays} aria-labelledby="week-days">
        <div className={styles.columnHead}>
          <h2 id="week-days">Focused and planned, by day</h2>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles.barHead}>
                <span className={styles.key} data-key="focused" aria-hidden="true" />
                Focused
                <span className={styles.key} data-key="planned" aria-hidden="true" />
                Planned
              </th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.map((record, index) => {
              const day = totalsOf(record.tasks)
              return (
                <tr key={record.id} data-today={record.id === TODAY.id || undefined}>
                  <th scope="row">
                    <span className={styles.dayName}>{record.weekday}</span>
                    <span className={styles.dayDate}>
                      {record.id === TODAY.id ? `${record.date}, so far` : record.date}
                    </span>
                  </th>
                  <td className={styles.barCell}>
                    <span className={styles.srOnly}>
                      {Math.round(day.share * 100)}% of the plan
                    </span>
                    <span className={styles.bar} aria-hidden="true">
                      <span
                        data-key="planned"
                        style={{ width: `${(day.planned / longest) * 100}%` }}
                      />
                      <span
                        data-key="focused"
                        style={{
                          width: `${(day.focused / longest) * 100}%`,
                          animationDelay: `${index * 30}ms`,
                        }}
                      />
                    </span>
                  </td>
                  <td>{hoursFigure(day.focused)}</td>
                  <td>{hoursFigure(day.planned)}</td>
                  <td>
                    {day.done} of {day.count}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">
                <span className={styles.dayName}>Seven days</span>
              </th>
              <td className={styles.barCell}>
                {Math.round(totals.share * 100)}%<span className={styles.wide}> of the plan</span>
              </td>
              <td>{hoursFigure(totals.focused)}</td>
              <td>{hoursFigure(totals.planned)}</td>
              <td>
                {totals.done} of {totals.count}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section className={styles.weekSide} aria-labelledby="week-focus">
        <div className={styles.columnHead}>
          <h2 id="week-focus">Where the focus went</h2>
        </div>
        <ul className={styles.categories}>
          {categories.map((category) => (
            <li key={category.id}>
              <span className={styles.categoryName}>
                {mark(category.id)}
                {category.name}
              </span>
              <span className={styles.mono}>{hoursFigure(category.minutes)}</span>
              <span className={styles.categoryBar} aria-hidden="true">
                <span style={{ width: `${(category.minutes / most) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
        {best === null ? null : (
          <p className={styles.note}>
            {best.weekday} had the most focus: {duration(bestTotals.focused)} of the{" "}
            {duration(bestTotals.planned)} planned.
          </p>
        )}
      </section>
    </main>
  )
}

/** Grid: the day as a page of three open columns, with one blue for what is in progress. */
export const GridVision = () => {
  const planner = usePlanner()
  const { state, scheduled, waiting, now } = planner
  const [view, setView] = useHashView(["day", "week"], "day")
  const [pane, setPane] = useState<Pane>("day")
  const [editing, setEditing] = useState<Editing>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const inboxRef = useRef<HTMLElement>(null)
  const totals = totalsOf(state.tasks)
  const running = state.timer?.status === "running"

  const { drag, ghostRef, source } = useTaskDrag({
    planner,
    scroller: () => scrollRef.current,
    locate: (x: number, y: number, grab: Grab) => {
      const inbox = inboxRef.current?.getBoundingClientRect()
      if (inbox !== undefined && inbox.width > 0 && x < inbox.right && y > inbox.top)
        return "waiting"
      const track = trackRef.current?.getBoundingClientRect()
      const frame = scrollRef.current?.getBoundingClientRect()
      if (track === undefined || frame === undefined) return null
      if (
        x < track.left - 16 ||
        x > track.right + 16 ||
        y < frame.top - 24 ||
        y > frame.bottom + 24
      )
        return null
      const top = y - (grab.fromDay ? grab.y : 10)
      return { minute: DAY_START + ((top - track.top) / track.height) * SPAN }
    },
    onDragStart: () => setPane("day"),
  })
  const preview = previewOf(planner, drag)
  const placingId = state.placing?.taskId

  const showNow = (behavior: ScrollBehavior) => {
    const scroller = scrollRef.current
    const track = trackRef.current
    if (scroller === null || track === null) return
    const at = ((planner.now - DAY_START) / SPAN) * track.offsetHeight
    scroller.scrollTo({ top: at - scroller.clientHeight * 0.25, behavior })
  }

  // The timeline opens at the present, and does again each time its tab is opened on a phone.
  const nowRef = useRef(showNow)
  useEffect(() => {
    nowRef.current = showNow
  })
  useEffect(() => {
    if (view === "day" && pane === "day") nowRef.current("instant")
  }, [view, pane])

  // A task placed from the inbox on a phone is placed on the day's own tab.
  const [placingSeen, setPlacingSeen] = useState<string | undefined>()
  if (placingId !== placingSeen) {
    setPlacingSeen(placingId)
    if (placingId !== undefined) setPane("day")
  }
  useRevealPlacing(planner)

  const open = (next: Pane | "week") => {
    if (next === "week") return setView("week")
    setView("day")
    return setPane(next)
  }
  const tabs: ReadonlyArray<{ id: Pane | "week"; label: string; note: string }> = [
    { id: "inbox", label: "Inbox", note: String(waiting.length) },
    { id: "day", label: "Day", note: clockTime(now) },
    {
      id: "focus",
      label: "Focus",
      note: planner.focusTask === null ? "–" : countdown(remainingOf(planner.focusTask)),
    },
    { id: "week", label: "Week", note: hoursFigure(weekTotals(planner.week).focused) },
  ]

  return (
    <div className={`${styles.theme} ${styles.root}`} data-view={view} data-pane={pane}>
      <header className={styles.header}>
        <h1 className={styles.date}>
          {view === "day" ? `${TODAY.weekday} ${TODAY.date}` : "Past seven days"}
          <span>
            {view === "day"
              ? `${TODAY.month} ${TODAY.year}`
              : `9 to ${TODAY.date} ${TODAY.month} ${TODAY.year}`}
          </span>
        </h1>
        <div className={styles.headTools}>
          <ToggleGroup
            className={styles.views}
            aria-label="View"
            value={[view]}
            onValueChange={([next]) => {
              if (next === "day" || next === "week") setView(next)
            }}
          >
            <Toggle className={styles.view} value="day">
              Day
            </Toggle>
            <Toggle className={styles.view} value="week">
              Week
            </Toggle>
          </ToggleGroup>
          <Button className={styles.secondary} onClick={() => setEditing("new")}>
            <IconPlus aria-hidden="true" size={18} stroke={1.5} />
            <span className={styles.wide}>Add task</span>
          </Button>
        </div>
      </header>

      {view === "week" ? (
        <Week planner={planner} />
      ) : (
        <main className={styles.columns}>
          <section
            className={styles.inbox}
            ref={inboxRef}
            aria-labelledby="inbox-title"
            data-target={(drag?.overWaiting && drag.task.start !== null) || undefined}
          >
            <div className={styles.columnHead}>
              <h2 id="inbox-title">Inbox</h2>
              <span>
                {waiting.length} waiting, {duration(waiting.reduce((sum, t) => sum + t.minutes, 0))}
              </span>
            </div>
            {waiting.length === 0 ? (
              <p className={styles.empty}>
                Nothing is waiting. Add a task, or drag one here from the day.
              </p>
            ) : (
              <ul className={styles.rows}>
                {waiting.map((task) => (
                  <InboxRow
                    key={task.id}
                    task={task}
                    planner={planner}
                    source={source}
                    dragging={drag?.task.id === task.id}
                  />
                ))}
              </ul>
            )}
          </section>

          <section className={styles.day} aria-labelledby="day-title">
            <div className={styles.columnHead}>
              <h2 id="day-title">Day</h2>
              <span>
                {hoursFigure(totals.focused)} of {hoursFigure(totals.planned)} focused
              </span>
              <Button className={styles.nowButton} onClick={() => showNow("smooth")}>
                Now
              </Button>
            </div>
            <div className={styles.scroll} ref={scrollRef}>
              <div className={styles.track} ref={trackRef}>
                {HOURS.map((hour) => (
                  <div key={hour} className={styles.hour} style={{ top: topOf(hour) }}>
                    <span>{clockTime(hour)}</span>
                  </div>
                ))}
                {state.sessions.map((session) => (
                  <span
                    key={`${session.taskId}-${session.from}`}
                    className={styles.session}
                    data-running={
                      (running && session === state.sessions[state.sessions.length - 1]) ||
                      undefined
                    }
                    style={{
                      top: topOf(session.from / 60),
                      height: heightOf((session.to - session.from) / 60),
                    }}
                    aria-hidden="true"
                  />
                ))}
                <ul aria-label="Tasks on the day">
                  {scheduled.map((task) => (
                    <Block
                      key={task.id}
                      task={task}
                      planner={planner}
                      source={source}
                      dragging={drag?.task.id === task.id || placingId === task.id}
                    />
                  ))}
                </ul>
                <div
                  className={styles.now}
                  data-running={running || undefined}
                  style={{ top: topOf(now) }}
                >
                  <span>{clockTime(now)}</span>
                </div>
                {preview === null ? null : (
                  <div
                    className={styles.preview}
                    data-preview=""
                    data-blocked={preview.reason !== null || undefined}
                    style={{ top: topOf(preview.start), height: heightOf(preview.task.minutes) }}
                    aria-hidden="true"
                  >
                    <span>{preview.reason ?? spanOf(preview.start, preview.task.minutes)}</span>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className={styles.focus} aria-labelledby="focus-title">
            <div className={styles.columnHead}>
              <h2 id="focus-title">Focus</h2>
              <span>
                {running
                  ? "Running"
                  : state.timer?.status === "paused"
                    ? "Paused"
                    : state.timer?.status === "ended"
                      ? "Time is up"
                      : "Ready"}
              </span>
            </div>
            <FocusPanel planner={planner} onEdit={setEditing} />
          </section>
        </main>
      )}

      <nav className={styles.tabs} aria-label="Sections">
        {tabs.map((tab) => {
          const current = view === "week" ? tab.id === "week" : tab.id === pane
          return (
            <Button
              key={tab.id}
              className={styles.tab}
              aria-current={current ? "page" : undefined}
              data-running={(running && tab.id === "focus") || undefined}
              onClick={() => open(tab.id)}
            >
              {tab.label}
              <span className={styles.mono}>{tab.note}</span>
            </Button>
          )
        })}
      </nav>

      <div className={styles.foot}>
        <PlacingBar planner={planner} styles={styles} />
        <NoticeStrip planner={planner} styles={styles} />
      </div>

      {drag === null ? null : (
        <div
          ref={ghostRef}
          className={styles.ghost}
          style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}
          aria-hidden="true"
        >
          <span className={styles.rowTitle}>
            {mark(drag.task.category)}
            {drag.task.title}
          </span>
          <span className={styles.rowMeta} data-blocked={drag.reason !== null || undefined}>
            {drag.reason ??
              (drag.start === null
                ? duration(drag.task.minutes)
                : spanOf(drag.start, drag.task.minutes))}
          </span>
        </div>
      )}

      <TaskDialog
        planner={planner}
        editing={editing}
        onClose={() => setEditing(null)}
        styles={styles}
        mark={mark}
      />
    </div>
  )
}
