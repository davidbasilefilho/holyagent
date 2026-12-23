"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Menu } from "@base-ui/react/menu"
import { IconArrowRight, IconCheck, IconDots, IconPlus } from "@tabler/icons-react"
import { type CSSProperties, type FormEvent, useLayoutEffect, useRef, useState } from "react"

import { type Category, categoryName, type Task } from "../../tide/data"
import { ExampleDay, NoticeBar, PlacementBar } from "../../tide/parts"
import { scrollBehavior } from "../../tide/scroll"
import { cx } from "../../tide/styles"
import { type Editor, TaskDialog, useEditor } from "../../tide/task-dialog"
import {
  calendarDay,
  clock,
  countdown,
  DAY_START,
  duration,
  HOURS,
  span,
  spokenCountdown,
} from "../../tide/time"
import { type PlacementControls, usePlacement } from "../../tide/use-placement"
import { progressOf, type Tide, useTide } from "../../tide/use-tide"
import { useToday } from "../../tide/week"
import { Week } from "./week"

import styles from "./grid.module.css"

/** Pixels an hour takes on the timeline. */
const HOUR = 80
const yOf = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR

const TABS = [
  { id: "inbox", label: "Inbox" },
  { id: "day", label: "Day" },
  { id: "focus", label: "Focus" },
] as const
type Tab = (typeof TABS)[number]["id"]

/** The square that marks a category; its name always stands beside it. */
export function Square({ category }: { readonly category: Category }) {
  return <span className={styles["square"]} data-category={category} aria-hidden="true" />
}

/** Vision 1: the day as a Swiss page of three open columns. */
export function Grid() {
  const tide = useTide({ duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" })
  const editor = useEditor()
  const today = useToday()
  const [view, setView] = useState<"day" | "week">("day")
  const [tab, setTab] = useState<Tab>("day")
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)
  const date = calendarDay(today)

  const reveal = (minutes: number, behavior: ScrollBehavior = scrollBehavior()) => {
    const element = scroller.current
    if (element) element.scrollTo({ top: yOf(minutes) - element.clientHeight * 0.3, behavior })
  }

  const controls = usePlacement({
    tide,
    scroller,
    onOccupied: "nearest",
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const top = canvas.current?.getBoundingClientRect().top
      if (
        box &&
        top !== undefined &&
        x > box.left &&
        x < box.right &&
        y > box.top &&
        y < box.bottom
      )
        return DAY_START + ((y - top) / HOUR) * 60
      const home = inbox.current?.getBoundingClientRect()
      return home && x > home.left && x < home.right && y > home.top && y < home.bottom
        ? "home"
        : null
    },
    onReveal: (start) => {
      setTab("day")
      requestAnimationFrame(() => reveal(start))
    },
  })

  // A column that was hidden forgets how far it was scrolled, so it opens at the present again.
  const present = useRef(tide.now)
  useLayoutEffect(() => {
    present.current = tide.now
  })
  useLayoutEffect(() => {
    if (view !== "day" || tab !== "day") return
    const element = scroller.current
    if (element) element.scrollTop = yOf(present.current / 60) - element.clientHeight * 0.3
  }, [view, tab])

  const placeOnDay = (task: Task) => {
    setView("day")
    controls.pickUp(task)
  }

  return (
    <div className={cx("app-root", styles["theme"], styles["root"])} ref={tide.rootRef}>
      <header className={styles["header"]}>
        <h1 className={styles["date"]}>
          {date.weekday} {date.day}
          <span className={styles["month"]}>
            {date.month} {date.year}
          </span>
        </h1>
        <div className={styles["headSide"]}>
          <nav className={styles["views"]} aria-label="Views">
            <button
              type="button"
              aria-current={view === "day" ? "page" : undefined}
              onClick={() => setView("day")}
            >
              Day
            </button>
            <button
              type="button"
              aria-current={view === "week" ? "page" : undefined}
              onClick={() => setView("week")}
            >
              Week
            </button>
          </nav>
          <dl className={styles["figures"]}>
            <div>
              <dt>Planned</dt>
              <dd>{duration(tide.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{duration(tide.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {tide.done} of {tide.counted}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      <main className={styles["main"]}>
        {view === "week" ? (
          <Week today={today} />
        ) : (
          <div className={styles["columns"]} data-tab={tab}>
            <section
              className={cx(styles["column"], styles["inbox"])}
              aria-labelledby="inbox-title"
              ref={inbox}
              data-home={controls.placement?.home === true || undefined}
            >
              <div className={styles["columnHead"]}>
                <h2 id="inbox-title">Inbox</h2>
                <button type="button" className={styles["headAction"]} onClick={editor.add}>
                  <IconPlus size={14} aria-hidden="true" /> New task
                </button>
              </div>
              <QuickAdd tide={tide} />
              {tide.waiting.length === 0 ? (
                <p className={styles["empty"]}>
                  Everything has a time. Add a task, or drag one back here to take it off the day.
                </p>
              ) : (
                <ul className={styles["inboxList"]}>
                  {tide.waiting.map((task) => (
                    <li
                      key={task.id}
                      data-glide={task.id}
                      className={styles["inboxRow"]}
                      data-lifted={controls.dragging === task.id || undefined}
                      data-selected={tide.selectedId === task.id || undefined}
                      onPointerDown={controls.drag(task)}
                    >
                      <DoneBox task={task} tide={tide} />
                      <button
                        type="button"
                        className={styles["title"]}
                        data-task={task.id}
                        aria-pressed={tide.selectedId === task.id}
                        onClick={() => tide.select(task.id)}
                      >
                        <span className={styles["titleText"]}>{task.title}</span>
                        <span className={styles["meta"]}>
                          <Square category={task.category} />
                          {categoryName(task.category)}, {duration(task.minutes)}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={styles["iconButton"]}
                        data-no-drag=""
                        aria-label={`Place “${task.title}” on the day`}
                        onClick={() => placeOnDay(task)}
                      >
                        <IconArrowRight size={16} aria-hidden="true" />
                      </button>
                      <TaskMenu task={task} {...{ tide, editor, controls }} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={cx(styles["column"], styles["day"])} aria-labelledby="day-title">
              <div className={styles["columnHead"]}>
                <h2 id="day-title">Day</h2>
                <button
                  type="button"
                  className={styles["headAction"]}
                  onClick={() => reveal(tide.now / 60)}
                >
                  Go to now, {clock(tide.now / 60)}
                </button>
              </div>
              <PlacementBar controls={controls} styles={styles} />
              <div className={styles["scroller"]} ref={scroller}>
                <Timeline canvasRef={canvas} {...{ tide, editor, controls }} />
              </div>
            </section>

            <section
              className={cx(styles["column"], styles["focus"])}
              aria-labelledby="focus-title"
            >
              <div className={styles["columnHead"]}>
                <h2 id="focus-title">Focus</h2>
                <output className={styles["phase"]}>{PHASES[tide.phase]}</output>
              </div>
              <FocusPanel {...{ tide, editor, controls }} />
            </section>
          </div>
        )}
      </main>

      <ExampleDay tide={tide} styles={styles} />

      <nav className={styles["tabs"]} aria-label="Columns">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-current={view === "day" && tab === id ? "page" : undefined}
            onClick={() => {
              setView("day")
              setTab(id)
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      <NoticeBar tide={tide} styles={styles} />
      {controls.placement?.by === "pointer" ? (
        <div
          className={styles["ghost"]}
          ref={controls.ghostRef}
          data-glide-ghost={controls.placement.task.id}
          aria-hidden="true"
        >
          <Square category={controls.placement.task.category} />
          {controls.placement.task.title}
        </div>
      ) : null}
      <TaskDialog
        {...{ tide, editor, styles }}
        theme={styles["theme"] ?? ""}
        length="stepper"
        waitingLabel="No time yet, keep in the inbox"
        renderCategory={(category) => <Square category={category} />}
      />
    </div>
  )
}

const PHASES = {
  ready: "Ready",
  running: "In progress",
  paused: "Paused",
  up: "Time is up",
} as const

function QuickAdd({ tide }: { readonly tide: Tide }) {
  const [title, setTitle] = useState("")
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (title.trim() === "") return
    tide.add({ title: title.trim(), category: "admin", minutes: 30, start: null })
    setTitle("")
  }
  return (
    <form className={styles["quick"]} onSubmit={submit}>
      <input
        aria-label="Add a 30 minute task"
        placeholder="Add a 30 minute task"
        value={title}
        maxLength={60}
        autoComplete="off"
        onChange={(event) => setTitle(event.target.value)}
      />
      <button type="submit" className={styles["quickSubmit"]} disabled={title.trim() === ""}>
        Add
      </button>
    </form>
  )
}

function DoneBox({ task, tide }: { readonly task: Task; readonly tide: Tide }) {
  return (
    <Checkbox.Root
      className={styles["check"]}
      checked={task.done}
      data-no-drag=""
      aria-label={`Done: ${task.title}`}
      onCheckedChange={(done) => tide.setDone(task.id, done)}
    >
      <Checkbox.Indicator className={styles["checkMark"]}>
        <IconCheck size={12} stroke={3} aria-hidden="true" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}

interface Tools {
  readonly tide: Tide
  readonly editor: Editor
  readonly controls: PlacementControls
}

function TaskMenu({ task, tide, editor, controls }: Tools & { readonly task: Task }) {
  const running = tide.phase === "running" && tide.timer?.taskId === task.id
  return (
    <Menu.Root>
      <Menu.Trigger
        className={styles["iconButton"]}
        data-no-drag=""
        aria-label={`Actions for “${task.title}”`}
      >
        <IconDots size={16} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal className={styles["theme"]}>
        <Menu.Positioner className={styles["menuPositioner"]} align="end" sideOffset={4}>
          <Menu.Popup className={styles["menu"]}>
            <Menu.Item
              className={styles["menuItem"]}
              onClick={() => (running ? tide.pause() : tide.start(task.id))}
            >
              {running ? "Pause focus" : "Start focus"}
            </Menu.Item>
            <Menu.Item className={styles["menuItem"]} onClick={() => controls.pickUp(task)}>
              {task.start === null ? "Place on the day" : "Move to another time"}
            </Menu.Item>
            {task.start === null ? null : (
              <Menu.Item className={styles["menuItem"]} onClick={() => tide.unschedule(task.id)}>
                Back to the inbox
              </Menu.Item>
            )}
            <Menu.Item className={styles["menuItem"]} onClick={() => editor.edit(task)}>
              Edit
            </Menu.Item>
            <Menu.Item className={styles["menuItem"]} onClick={() => tide.remove(task.id)}>
              Remove
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function Timeline({
  tide,
  editor,
  controls,
  canvasRef,
}: Tools & { readonly canvasRef: React.RefObject<HTMLDivElement | null> }) {
  const { placement } = controls
  const now = tide.now / 60
  const running = tide.phase === "running"
  return (
    <div
      className={styles["timeline"]}
      ref={canvasRef}
      style={{ height: HOURS.length * HOUR, "--tick": `${tide.tickMs}ms` } as CSSProperties}
    >
      {HOURS.map((hour) => (
        <div
          key={hour}
          className={styles["hour"]}
          style={{ top: yOf(hour * 60) }}
          aria-hidden="true"
        >
          <span data-hidden={Math.abs(hour * 60 - now) < 13 || undefined}>{clock(hour * 60)}</span>
        </div>
      ))}

      {tide.sessions.map((session, index) => (
        <div
          key={`${session.taskId}-${session.from}`}
          className={styles["session"]}
          data-live={(running && index === tide.sessions.length - 1) || undefined}
          aria-hidden="true"
          style={{
            top: yOf(session.from / 60),
            height: Math.max(1, ((session.to - session.from) / 3600) * HOUR),
          }}
        />
      ))}

      <ol className={styles["blocks"]}>
        {tide.scheduled.map((task) => {
          const live = tide.timer?.taskId === task.id
          return (
            <li
              key={task.id}
              data-glide={task.id}
              className={styles["block"]}
              data-short={task.minutes < 30 || undefined}
              data-done={task.done || undefined}
              data-live={live || undefined}
              data-selected={tide.selectedId === task.id || undefined}
              data-lifted={placement?.task.id === task.id || undefined}
              // One pixel more, so neighbours share a rule instead of doubling it.
              style={{ top: yOf(task.start), height: (task.minutes / 60) * HOUR + 1 }}
              onPointerDown={controls.drag(task)}
            >
              <DoneBox task={task} tide={tide} />
              <button
                type="button"
                className={styles["title"]}
                data-task={task.id}
                aria-pressed={tide.selectedId === task.id}
                onClick={() => tide.select(task.id)}
              >
                <span className={styles["titleText"]}>{task.title}</span>
                <span className={styles["meta"]}>
                  <Square category={task.category} />
                  {categoryName(task.category)}
                  <span className={styles["times"]}>{span(task.start, task.minutes)}</span>
                </span>
              </button>
              <TaskMenu task={task} {...{ tide, editor, controls }} />
            </li>
          )
        })}
      </ol>

      {placement && placement.start !== null ? (
        <div
          className={styles["slot"]}
          aria-hidden="true"
          style={{ top: yOf(placement.start), height: (placement.task.minutes / 60) * HOUR }}
        >
          {span(placement.start, placement.task.minutes)}
        </div>
      ) : null}

      <div
        className={styles["now"]}
        data-live={running || undefined}
        style={{ transform: `translateY(${yOf(now)}px)` }}
      >
        <span>
          <span className="visually-hidden">Now </span>
          {clock(now)}
        </span>
      </div>
    </div>
  )
}

function FocusPanel({ tide, editor, controls }: Tools) {
  const task = tide.focus
  if (!task)
    return (
      <p className={styles["empty"]}>Choose a task in the inbox or on the day to focus on it.</p>
    )
  const { phase, left } = tide
  const digits = countdown(left)
  return (
    <div className={styles["focusBody"]}>
      <div className={styles["numerals"]}>
        <p
          className={styles["timer"]}
          data-live={phase === "running" || undefined}
          style={{ "--digits": digits.length } as CSSProperties}
          role="timer"
          aria-label={spokenCountdown(left)}
        >
          {digits}
        </p>
      </div>
      <div className={styles["band"]} aria-hidden="true">
        <span
          style={{
            transform: `scaleX(${progressOf(task)})`,
            transitionDuration: `${tide.tickMs}ms`,
          }}
          data-live={phase !== "ready" || undefined}
        />
      </div>
      <h3 className={styles["focusTask"]}>{task.title}</h3>
      <dl className={styles["facts"]}>
        <div>
          <dt>Category</dt>
          <dd>
            <Square category={task.category} /> {categoryName(task.category)}
          </dd>
        </div>
        <div>
          <dt>On the day</dt>
          <dd className={styles["times"]}>
            {task.start === null ? "No time yet" : span(task.start, task.minutes)}
          </dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>
            {duration(Math.floor(task.focused / 60))} of {duration(task.minutes)}
          </dd>
        </div>
      </dl>
      <div className={styles["focusButtons"]}>
        {phase === "running" ? (
          <button type="button" className={styles["primary"]} onClick={tide.pause}>
            Pause
          </button>
        ) : phase === "up" ? (
          <button
            type="button"
            className={styles["primary"]}
            onClick={() => tide.setDone(task.id, true)}
          >
            Mark done
          </button>
        ) : (
          <button type="button" className={styles["primary"]} onClick={() => tide.start(task.id)}>
            {phase === "paused" ? "Resume focus" : "Start focus"}
          </button>
        )}
        {phase === "up" ? (
          <button type="button" className={styles["secondary"]} onClick={tide.extend}>
            Add 15 min
          </button>
        ) : null}
        {phase === "ready" || phase === "up" ? null : (
          <button type="button" className={styles["secondary"]} onClick={tide.stop}>
            Stop
          </button>
        )}
      </div>
      <div className={styles["focusTools"]}>
        <button type="button" onClick={() => tide.setDone(task.id, !task.done)}>
          {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => controls.pickUp(task)}>
          {task.start === null ? "Place" : "Move"}
        </button>
        <button type="button" onClick={() => editor.edit(task)}>
          Edit
        </button>
        <button type="button" onClick={() => tide.remove(task.id)}>
          Remove
        </button>
      </div>
    </div>
  )
}
