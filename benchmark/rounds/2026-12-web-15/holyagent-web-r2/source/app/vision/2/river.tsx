"use client"

import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCurrentLocation,
  IconPlus,
  IconRipple,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { CATEGORY_NAMES, DAY_END, DAY_START, HOURS, type Task, TODAY } from "../../tide/data"
import { clockTime, cx, duration, spanOf, timer } from "../../tide/format"
import {
  prefersStill,
  reveal,
  useFlip,
  usePlanner,
  usePreviewInView,
  useTaskDrag,
} from "../../tide/hooks"
import { actionsOf, Messages, Placing, TimerControls } from "../../tide/parts"
import {
  byStart,
  focusTaskOf,
  progressOf,
  remainingOf,
  totalsOf,
  waitingOf,
  weekOf,
} from "../../tide/planner"
import { TaskDialog, useEditor } from "../../tide/task-dialog"
import { WithActions } from "../../tide/with-actions"
import { Kind } from "./kind"
import { WeekSheet } from "./week"

import base from "../../tide/base.module.css"
import styles from "./river.module.css"

const HOUR = 60
/** Shorter blocks are too narrow for their name, which then flies above them like a flag. */
const NARROW = 60

const place = (from: number, to: number) =>
  ({ "--at": (from - DAY_START) / HOUR, "--long": (to - from) / HOUR }) as CSSProperties

const Finished = () => (
  <>
    <IconCheck size={16} aria-hidden="true" />
    <span className={base.hidden}>Done</span>
  </>
)

/** Which row a narrow block's flag flies in, so two close ones never overlap. */
const flagRows = (tasks: ReadonlyArray<Task>) => {
  const rows = new Map<string, number>()
  let last = { end: 0, row: 1 }
  for (const task of byStart(tasks)) {
    if (task.minutes >= NARROW) continue
    const row = task.start < last.end ? 1 - last.row : 0
    rows.set(task.id, row)
    last = { end: task.start + HOUR, row }
  }
  return rows
}

/** The day as a river: tasks afloat along the hours, and a band that fills while one runs. */
export const River = () => {
  const { planner, state } = usePlanner()
  const editor = useEditor()
  const [reviewing, setReviewing] = useState(false)
  const band = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)
  useFlip(planner, state.tasks, { duration: 620, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" })
  usePreviewInView(state)

  const contains = (element: HTMLElement | null, { x, y }: { x: number; y: number }) => {
    const box = element?.getBoundingClientRect()
    return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
  }
  const { dragged, ghost, begin } = useTaskDrag({
    planner,
    scroller: band,
    minuteAt: (point) => {
      const box = track.current?.getBoundingClientRect()
      if (box === undefined || !contains(band.current, point)) return null
      return DAY_START + ((point.x - box.left) / box.width) * (DAY_END - DAY_START)
    },
    isShelf: (point) => contains(shelf.current, point),
  })

  useEffect(() => {
    const area = band.current
    const length = track.current?.offsetWidth ?? 0
    const at = (planner.getState().clock - DAY_START) / (DAY_END - DAY_START)
    area?.scrollTo({ left: at * length - area.clientWidth * 0.3, behavior: "instant" })
  }, [planner])

  const drift = (pages: number) =>
    band.current?.scrollBy({
      left: pages * band.current.clientWidth * 0.6,
      behavior: prefersStill() ? "instant" : "smooth",
    })
  const toNow = () => {
    const area = band.current
    if (area === null || track.current === null) return
    const at = (state.clock - DAY_START) / (DAY_END - DAY_START)
    area.scrollTo({
      left: at * track.current.offsetWidth - area.clientWidth * 0.3,
      behavior: prefersStill() ? "instant" : "smooth",
    })
  }

  const actions = (task: Task) =>
    actionsOf(planner, state, task, {
      edit: editor.edit,
      shelf: "the shelf",
      show: (part) => reveal(part === "timeline" ? "[data-drop]" : "[data-part=focus]"),
    })
  const { preview } = state
  const previewed = state.tasks.find((task) => task.id === preview?.id)
  const lifted = state.tasks.find((task) => task.id === dragged?.id)
  const waiting = waitingOf(state.tasks)
  const focus = focusTaskOf(state)
  const today = totalsOf(weekOf(state.tasks).slice(-1))
  const share = today.planned === 0 ? 0 : Math.min(1, today.focused / today.planned)
  const rows = flagRows(state.tasks)

  return (
    <div className={cx(base.app, styles.root)}>
      <header className={styles.header}>
        <h1>
          {TODAY.weekday}
          <span>
            {" "}
            {TODAY.day} {TODAY.month}
          </span>
        </h1>
        <button
          type="button"
          className={cx(base.button, styles.button, styles.open)}
          onClick={() => setReviewing(true)}
        >
          <IconRipple size={20} stroke={1.75} aria-hidden="true" />
          <span>The week</span>
        </button>
        <button
          type="button"
          className={cx(base.button, styles.button, styles.primary)}
          onClick={editor.add}
        >
          <IconPlus size={20} stroke={1.75} aria-hidden="true" />
          Add task
        </button>
        <div className={styles.share}>
          <span className={styles.shareLine} aria-hidden="true">
            <span style={{ scale: `${share} 1` }} />
          </span>
          <p>
            {duration(today.focused)} of {duration(today.planned)} focused, {today.done} of{" "}
            {today.count} tasks done
          </p>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.day} aria-labelledby="r-day">
          <div className={styles.head}>
            <h2 id="r-day">The day</h2>
            <div className={styles.steer}>
              <button type="button" onClick={() => drift(-1)}>
                <IconChevronLeft size={18} aria-hidden="true" />
                Earlier
              </button>
              <button type="button" onClick={toNow}>
                <IconCurrentLocation size={18} stroke={1.75} aria-hidden="true" />
                Now
              </button>
              <button type="button" onClick={() => drift(1)}>
                Later
                <IconChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div ref={band} data-drop="" className={styles.band}>
            <div ref={track} className={styles.track}>
              <div aria-hidden="true">
                {HOURS.map((hour) => (
                  <span
                    key={hour}
                    className={styles.hour}
                    style={place(hour * HOUR, hour * HOUR + HOUR)}
                  >
                    {clockTime(hour * HOUR)}
                  </span>
                ))}
              </div>
              <div className={styles.water} aria-hidden="true">
                <span className={styles.wave} />
                {state.sessions.map((session) => (
                  <span
                    key={`${session.taskId}-${session.from}`}
                    className={styles.session}
                    style={place(session.from, session.to)}
                  />
                ))}
              </div>
              <ol>
                {byStart(state.tasks).map((task) => (
                  <li
                    key={task.id}
                    data-flip={task.id}
                    data-kind={task.category}
                    data-lifted={dragged?.id === task.id ? "" : undefined}
                    data-done={task.done ? "" : undefined}
                    data-live={state.timer?.taskId === task.id ? "" : undefined}
                    data-row={rows.get(task.id)}
                    className={styles.block}
                    style={place(task.start, task.start + task.minutes)}
                    onPointerDown={(event) => begin(event, task)}
                  >
                    <span className={styles.fill}>
                      <span style={{ scale: `${progressOf(task)} 1` }} />
                    </span>
                    <WithActions
                      task={task}
                      actions={actions(task)}
                      styles={styles}
                      className={styles.blockMain}
                    >
                      <Kind category={task.category} named />
                      <span className={styles.words}>
                        <span className={styles.name}>{task.title}</span>
                        <span className={styles.meta}>
                          {task.done && <Finished />}
                          {task.minutes < NARROW
                            ? clockTime(task.start)
                            : spanOf(task.start, task.minutes)}
                        </span>
                      </span>
                    </WithActions>
                  </li>
                ))}
              </ol>
              <div className={styles.surface} aria-hidden="true">
                <span className={styles.wave} />
              </div>
              {preview !== null && previewed !== undefined && (
                <div
                  data-preview=""
                  data-clash={preview.clash === null ? undefined : ""}
                  className={styles.landing}
                  style={place(preview.start, preview.start + previewed.minutes)}
                  aria-hidden="true"
                >
                  <span>
                    <strong>{spanOf(preview.start, previewed.minutes)}</strong>
                    {preview.clash !== null && ` Taken by ${preview.clash.title}`}
                  </span>
                </div>
              )}
              <p className={styles.now} style={place(state.clock, state.clock)}>
                <span>
                  <span className={base.hidden}>Now </span>
                  {clockTime(state.clock)}
                </span>
              </p>
            </div>
          </div>
          <Placing planner={planner} state={state} styles={styles} />
        </section>

        <section ref={shelf} className={styles.shelf} aria-labelledby="r-shelf">
          <div className={styles.head}>
            <h2 id="r-shelf">On the shelf</h2>
            <span>{waiting.length} waiting</span>
          </div>
          {waiting.length === 0 ? (
            <p className={styles.empty}>The shelf is clear. Add a task to put something on it.</p>
          ) : (
            <ul className={styles.chips}>
              {waiting.map((task) => (
                <li
                  key={task.id}
                  data-flip={task.id}
                  data-kind={task.category}
                  data-lifted={dragged?.id === task.id ? "" : undefined}
                  data-done={task.done ? "" : undefined}
                  onPointerDown={(event) => begin(event, task)}
                >
                  <WithActions
                    task={task}
                    actions={actions(task)}
                    styles={styles}
                    className={styles.chip}
                  >
                    <Kind category={task.category} named />
                    <span className={styles.name}>{task.title}</span>
                    <span className={styles.meta}>
                      {task.done && <Finished />}
                      {duration(task.minutes)}
                    </span>
                  </WithActions>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section data-part="focus" className={styles.focus} aria-labelledby="r-focus">
          <h2 id="r-focus" className={base.hidden}>
            Focus
          </h2>
          {focus === null ? (
            <p className={styles.empty}>Every task is done. Add one to focus on it.</p>
          ) : (
            <>
              <div className={styles.focusHead}>
                <p className={styles.focusName}>{focus.title}</p>
                <p className={styles.focusMeta}>
                  <Kind category={focus.category} />
                  {CATEGORY_NAMES[focus.category]}
                  <span>
                    {focus.start === null ? "On the shelf" : spanOf(focus.start, focus.minutes)}
                  </span>
                </p>
              </div>
              <div
                className={styles.basin}
                data-running={state.timer?.running === true ? "" : undefined}
              >
                <span
                  className={styles.level}
                  style={{ translate: `${(progressOf(focus) - 1) * 100}% 0` }}
                  aria-hidden="true"
                />
                <p className={styles.numerals} role="timer" aria-label="Time left">
                  {timer(remainingOf(focus))}
                </p>
                <p className={styles.basinNote}>
                  {duration(focus.focused / 60)} of {duration(focus.minutes)}
                </p>
              </div>
              <TimerControls planner={planner} state={state} task={focus} styles={styles} />
            </>
          )}
        </section>
      </main>

      {dragged !== null && lifted !== undefined && (
        <div
          ref={ghost}
          data-ghost={lifted.id}
          data-kind={lifted.category}
          className={cx(base.ghost, styles.ghost)}
          style={{
            left: dragged.at.x + dragged.grip.x - 32,
            top: dragged.at.y + dragged.grip.y - 24,
          }}
          aria-hidden="true"
        >
          <span className={styles.chip}>
            <Kind category={lifted.category} />
            <span className={styles.name}>{lifted.title}</span>
            <span className={styles.meta}>{duration(lifted.minutes)}</span>
          </span>
        </div>
      )}

      <WeekSheet tasks={state.tasks} open={reviewing} onOpenChange={setReviewing} />
      <TaskDialog
        planner={planner}
        tasks={state.tasks}
        editor={editor}
        styles={styles}
        mark={(category) => <Kind category={category} />}
      />
      <Messages planner={planner} styles={styles} />
    </div>
  )
}
