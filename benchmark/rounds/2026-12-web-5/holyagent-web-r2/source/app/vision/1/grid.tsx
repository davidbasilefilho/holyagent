"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import { useReview, useToday } from "../../lib/calendar"
import { CATEGORY_NAMES, DAY_END, DAY_START, SLOT, type Task } from "../../lib/data"
import { clock, clockOfSeconds, countdown, length, span } from "../../lib/format"
import { prefersReducedMotion } from "../../lib/motion"
import { type Point, usePlacement } from "../../lib/placement"
import { progressOf, remainingOf, usePlanner } from "../../lib/planner"
import { NoticeBar } from "../../ui/notice"
import { PaceSwitch } from "../../ui/pace-switch"
import { PlacingBar } from "../../ui/placing-bar"
import { CLOSED, type Editor, TaskDialog } from "../../ui/task-dialog"
import { TaskMenu } from "./task-menu"
import { Week } from "./week"

import styles from "./grid.module.css"

/** Height of an hour in px, so a quarter is tall enough to press. */
const HOUR = 96
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START + i * 60)
const yOf = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR

const TABS = [
  { id: "inbox", label: "Inbox" },
  { id: "day", label: "Day" },
  { id: "focus", label: "Focus" },
] as const
type Tab = (typeof TABS)[number]["id"]

const inside = (element: Element | null, { x, y }: Point) => {
  const rect = element?.getBoundingClientRect()
  return (
    rect !== undefined && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  )
}

/** Vision 1: three open columns under a large date, hairlines and one signal blue. */
export function Grid() {
  const planner = usePlanner()
  const review = useReview(planner.tasks)
  const today = useToday()
  const [mode, setMode] = useState<"day" | "week">("day")
  const [tab, setTab] = useState<Tab>("day")
  const [selected, setSelected] = useState<string | null>(null)
  const [editor, setEditor] = useState<Editor>(CLOSED)
  const inbox = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const hours = useRef<HTMLDivElement>(null)

  const placement = usePlacement({
    planner,
    fit: "nearest",
    settle: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    locate: (point) => {
      if (inside(inbox.current, point)) return "tray"
      const top = hours.current?.getBoundingClientRect().top
      return top !== undefined && inside(scroller.current, point)
        ? DAY_START + ((point.y - top) / HOUR) * 60
        : null
    },
    scroller: () => (scroller.current === null ? null : { element: scroller.current, axis: "y" }),
    onLift: () => setTab("day"),
  })
  const { target, lift } = placement

  const showNow = (behavior: ScrollBehavior) =>
    scroller.current?.scrollTo({ top: yOf(planner.now / 60) - 140, behavior })
  const opening = useRef(yOf(planner.now / 60) - 140)
  useEffect(() => {
    if (mode === "day") scroller.current?.scrollTo({ top: opening.current })
  }, [mode])

  const { focus } = planner
  const next = planner.scheduled.find(
    (task) =>
      !task.done && task.id !== focus?.task.id && task.start + task.duration > planner.now / 60,
  )
  const shown = planner.find(selected) ?? focus?.task ?? next
  const inFocus = shown !== undefined && shown.id === focus?.task.id
  const running = inFocus && focus?.running === true
  const held = planner.find(target?.id ?? null)

  const startTask = (id: string) => {
    planner.start(id)
    setSelected(null)
  }
  const select = (task: Task) => {
    setSelected(task.id)
    setTab("focus")
  }
  const upcoming = planner.scheduled.filter(
    (task) => !task.done && task.id !== shown?.id && task.start > planner.now / 60,
  )

  const check = (task: Task) => (
    <Checkbox.Root
      className={styles["check"]}
      checked={task.done}
      onCheckedChange={() => planner.toggleDone(task.id)}
      aria-label={`Done: ${task.title}`}
      data-nodrag=""
    >
      <Checkbox.Indicator>
        <IconCheck size={14} stroke={3} aria-hidden="true" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
  const category = (task: Task) => (
    <span className={styles["category"]}>
      <i className={styles["square"]} data-category={task.category} aria-hidden="true" />
      {CATEGORY_NAMES[task.category]}
    </span>
  )
  const menu = (task: Task) => (
    <TaskMenu
      task={task}
      planner={planner}
      placement={placement}
      onEdit={(id) => setEditor({ open: true, id })}
      onStart={startTask}
    />
  )

  return (
    <main className={`${styles["theme"]} ${styles["page"]}`} data-mode={mode} data-tab={tab}>
      <header className={styles["header"]}>
        <h1>
          {today.weekday} {today.day}
          <span>{today.month}</span>
        </h1>
        <dl className={styles["totals"]}>
          <div>
            <dt>Planned</dt>
            <dd>{length(planner.totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{length(planner.totals.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {planner.totals.done} of {planner.totals.count}
            </dd>
          </div>
        </dl>
        <ToggleGroup
          className={styles["modes"]}
          value={[mode]}
          onValueChange={([value]) => {
            if (value === "day" || value === "week") setMode(value)
          }}
          aria-label="View"
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
      </header>

      {mode === "week" ? (
        <Week review={review} />
      ) : (
        <div className={styles["columns"]}>
          <section
            className={styles["inbox"]}
            ref={inbox}
            aria-labelledby="inbox-title"
            data-over={target?.tray === true && held?.start !== null ? "" : undefined}
          >
            <div className={styles["head"]}>
              <h2 id="inbox-title">Inbox</h2>
              <span className={styles["count"]}>{planner.waiting.length} waiting</span>
              <button
                type="button"
                className={styles["textButton"]}
                onClick={() => setEditor({ open: true, id: null })}
              >
                <IconPlus size={16} aria-hidden="true" /> Add task
              </button>
            </div>
            {planner.waiting.length === 0 && (
              <p className={styles["empty"]}>
                Nothing is waiting. Add a task, or drag one back from the day.
              </p>
            )}
            <ul className={styles["list"]}>
              {planner.waiting.map((task) => (
                <li
                  key={task.id}
                  data-task={task.id}
                  data-done={task.done || undefined}
                  data-lifted={target?.id === task.id || undefined}
                  data-selected={shown?.id === task.id || undefined}
                  onPointerDown={(event) => placement.grab(event, task)}
                >
                  {check(task)}
                  <button
                    type="button"
                    className={styles["name"]}
                    data-main=""
                    onClick={() => select(task)}
                  >
                    <span>{task.title}</span>
                    <small>
                      {category(task)} <span>{length(task.duration)}</span>
                    </small>
                  </button>
                  {menu(task)}
                </li>
              ))}
            </ul>
          </section>

          <section className={styles["day"]} aria-labelledby="day-title">
            <div className={styles["head"]}>
              <h2 id="day-title">Day</h2>
              <span className={styles["count"]}>{planner.scheduled.length} scheduled</span>
              <button
                type="button"
                className={styles["textButton"]}
                onClick={() => showNow(prefersReducedMotion() ? "auto" : "smooth")}
              >
                Go to now
              </button>
            </div>
            {/* The day scrolls, so the keyboard needs a stop on it. */}
            <section
              className={styles["scroller"]}
              ref={scroller}
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
              aria-label="Timeline, 06:00 to 23:00"
            >
              <div className={styles["hours"]} ref={hours} style={{ height: yOf(DAY_END) }}>
                {HOURS.map((minutes) => (
                  <div
                    key={minutes}
                    className={styles["hour"]}
                    style={{ top: yOf(minutes) }}
                    aria-hidden="true"
                  >
                    {clock(minutes)}
                  </div>
                ))}
                <ol>
                  {planner.scheduled.map((task) => {
                    const live = focus?.task.id === task.id
                    return (
                      <li
                        key={task.id}
                        className={styles["entry"]}
                        style={{ top: yOf(task.start), height: (task.duration / 60) * HOUR }}
                        data-task={task.id}
                        data-short={task.duration === SLOT || undefined}
                        data-done={task.done || undefined}
                        data-live={live || undefined}
                        data-lifted={target?.id === task.id || undefined}
                        data-selected={shown?.id === task.id || undefined}
                        onPointerDown={(event) => placement.grab(event, task)}
                      >
                        <i
                          className={styles["band"]}
                          style={{ transform: `scaleY(${progressOf(task)})` }}
                          aria-hidden="true"
                        />
                        {check(task)}
                        <button
                          type="button"
                          className={styles["name"]}
                          data-main=""
                          onClick={() => select(task)}
                        >
                          <span>{task.title}</span>
                          <small>
                            <time>{span(task.start, task.duration)}</time> {category(task)}
                          </small>
                        </button>
                        {menu(task)}
                      </li>
                    )
                  })}
                </ol>
                {held !== undefined && target !== null && target.start !== null && (
                  <div
                    className={styles["slot"]}
                    data-preview=""
                    data-blocked={target.blocked === undefined ? undefined : ""}
                    style={{ height: (held.duration / 60) * HOUR, top: yOf(target.start) }}
                  >
                    {target.blocked === undefined
                      ? span(target.start, held.duration)
                      : `No room: ${target.blocked.title}`}
                  </div>
                )}
                <div
                  className={styles["now"]}
                  data-running={focus?.running || undefined}
                  style={{ transform: `translateY(${yOf(planner.now / 60)}px)` }}
                >
                  <span>
                    <span className={styles["hidden"]}>Now </span>
                    {clockOfSeconds(planner.now)}
                  </span>
                </div>
              </div>
            </section>
          </section>

          <section className={styles["focus"]} aria-labelledby="focus-title">
            <div className={styles["head"]}>
              <h2 id="focus-title">Focus</h2>
              <span className={styles["count"]}>
                {running ? "Running" : inFocus ? "Paused" : shown === undefined ? "Idle" : "Ready"}
              </span>
            </div>
            {shown === undefined ? (
              <p className={styles["empty"]}>
                The day is clear. Pick a task from the inbox to focus on it.
              </p>
            ) : (
              <>
                <div className={styles["timer"]} data-running={running || undefined} role="timer">
                  <span className={styles["hidden"]}>Time left </span>
                  {countdown(remainingOf(shown))}
                </div>
                <div className={styles["progress"]} aria-hidden="true">
                  <i
                    style={{ transform: `scaleX(${progressOf(shown)})` }}
                    data-live={inFocus || undefined}
                  />
                </div>
                <h3>{shown.title}</h3>
                <div className={styles["controls"]}>
                  {running ? (
                    <button type="button" className={styles["primary"]} onClick={planner.pause}>
                      <IconPlayerPauseFilled size={18} aria-hidden="true" /> Pause
                    </button>
                  ) : shown.done ? (
                    <button
                      type="button"
                      className={styles["primary"]}
                      onClick={() => planner.toggleDone(shown.id)}
                    >
                      Open it again
                    </button>
                  ) : remainingOf(shown) === 0 ? (
                    <button
                      type="button"
                      className={styles["primary"]}
                      onClick={() => {
                        planner.toggleDone(shown.id)
                        setSelected(null)
                      }}
                    >
                      <IconCheck size={18} aria-hidden="true" /> Mark done
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles["primary"]}
                      onClick={() => startTask(shown.id)}
                    >
                      <IconPlayerPlayFilled size={18} aria-hidden="true" />
                      {inFocus ? "Resume" : "Start focus"}
                    </button>
                  )}
                  {inFocus && remainingOf(shown) === 0 && (
                    <button type="button" className={styles["second"]} onClick={planner.extend}>
                      Add 15 min
                    </button>
                  )}
                  {inFocus && (
                    <button type="button" className={styles["second"]} onClick={planner.stop}>
                      <IconPlayerStopFilled size={18} aria-hidden="true" /> Stop
                    </button>
                  )}
                </div>
                {focus !== null && !inFocus && (
                  <button
                    type="button"
                    className={styles["elsewhere"]}
                    onClick={() => setSelected(null)}
                  >
                    {focus.running ? "Running" : "Paused"}: {focus.task.title}
                    <time>{countdown(remainingOf(focus.task))}</time>
                  </button>
                )}
                <dl className={styles["facts"]}>
                  <div>
                    <dt>Category</dt>
                    <dd>{category(shown)}</dd>
                  </div>
                  <div>
                    <dt>Planned</dt>
                    <dd>
                      {shown.start === null
                        ? `${length(shown.duration)}, not scheduled`
                        : span(shown.start, shown.duration)}
                    </dd>
                  </div>
                  <div>
                    <dt>Focused</dt>
                    <dd>
                      {length(Math.floor(shown.focused / 60))} of {length(shown.duration)}
                    </dd>
                  </div>
                  {!shown.done && remainingOf(shown) > 0 && (
                    <div>
                      <dt>{running ? "Ends at" : "Would end at"}</dt>
                      <dd>{clockOfSeconds(Math.min(86_340, planner.now + remainingOf(shown)))}</dd>
                    </div>
                  )}
                </dl>
              </>
            )}
            {upcoming.length > 0 && (
              <div className={styles["upcoming"]}>
                <h3>Next</h3>
                <ol>
                  {upcoming.slice(0, 3).map((task) => (
                    <li key={task.id}>
                      <button type="button" onClick={() => select(task)}>
                        <time>{clock(task.start)}</time> {task.title}
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <PaceSwitch planner={planner} className={styles["pace"]} />
          </section>
        </div>
      )}

      {mode === "day" && (
        <nav className={styles["tabs"]} aria-label="Columns">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? "true" : undefined}
              onClick={() => setTab(id)}
            >
              {label}
              {id === "inbox" && <small>{planner.waiting.length}</small>}
              {id === "focus" && focus !== null && (
                <small data-running={focus.running || undefined}>
                  {countdown(remainingOf(focus.task))}
                </small>
              )}
            </button>
          ))}
        </nav>
      )}

      {lift !== null && held !== undefined && target?.via === "pointer" && (
        <div
          ref={placement.ghost}
          className={styles["ghost"]}
          style={{
            transform: `translate(${lift.x}px, ${lift.y}px)`,
            width: lift.width,
            height: lift.height,
          }}
          aria-hidden="true"
        >
          <span>{held.title}</span>
          <small>{length(held.duration)}</small>
        </div>
      )}
      <PlacingBar planner={planner} placement={placement} theme={styles["theme"]} />
      <NoticeBar planner={planner} theme={styles["theme"]} />
      <TaskDialog
        planner={planner}
        editor={editor}
        setEditor={(value) => {
          setEditor(value)
        }}
        theme={styles["theme"]}
      />
    </main>
  )
}
