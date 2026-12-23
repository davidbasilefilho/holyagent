"use client"

import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconBrain,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconHome,
  IconMail,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconSwimming,
  IconTrash,
  IconUsers,
} from "@tabler/icons-react"
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react"

import { type Category, categoryName, type Task } from "../../tide/data"
import { ExampleDay, NoticeBar, PlacementBar } from "../../tide/parts"
import { scrollBehavior } from "../../tide/scroll"
import { cx } from "../../tide/styles"
import { type Editor, TaskDialog, useEditor } from "../../tide/task-dialog"
import {
  calendarDay,
  clock,
  countdown,
  DAY_END,
  DAY_START,
  duration,
  HOURS,
  span,
  spokenCountdown,
} from "../../tide/time"
import { type PlacementControls, usePlacement } from "../../tide/use-placement"
import { progressOf, type Tide, useTide } from "../../tide/use-tide"
import { percent, useToday } from "../../tide/week"
import { WeekSheet } from "./week-sheet"

import styles from "./river.module.css"

const ICONS = {
  deep: IconBrain,
  admin: IconMail,
  people: IconUsers,
  home: IconHome,
  health: IconSwimming,
} as const

function CategoryIcon({ category, size = 18 }: { category: Category; size?: number }) {
  const Icon = ICONS[category]
  return <Icon size={size} stroke={1.75} aria-hidden="true" />
}

/** A place along the river: the hour's width is set in CSS, so it can differ on a phone. */
const along = (minutes: number) => `calc(var(--hour) * ${(minutes - DAY_START) / 60})`
const wide = (minutes: number) => `calc(var(--hour) * ${minutes / 60})`

interface Tools {
  readonly tide: Tide
  readonly editor: Editor
  readonly controls: PlacementControls
}

/** Vision 2: the day as a river, with the tide coming in. */
export function River({ fonts }: { readonly fonts: string }) {
  const tide = useTide({ duration: 700, easing: "cubic-bezier(0.22, 0.7, 0.2, 1)" })
  const editor = useEditor()
  const today = useToday()
  const [weekOpen, setWeekOpen] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const date = calendarDay(today)
  const theme = cx(styles["theme"], fonts)
  const share = percent(tide.focused, tide.planned)

  const pixels = (minutes: number) =>
    (((canvas.current?.offsetWidth ?? 0) - 2 * sideOf(canvas.current)) * (minutes - DAY_START)) /
    (DAY_END - DAY_START)

  const reveal = (minutes: number, behavior: ScrollBehavior = scrollBehavior()) => {
    const element = scroller.current
    element?.scrollTo({ left: pixels(minutes) - element.clientWidth * 0.24, behavior })
  }
  const drift = (direction: -1 | 1) => {
    const element = scroller.current
    element?.scrollBy({ left: direction * element.clientWidth * 0.6, behavior: scrollBehavior() })
  }

  const controls = usePlacement({
    tide,
    scroller,
    axis: "x",
    onOccupied: "nearest",
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const water = canvas.current?.getBoundingClientRect()
      // The strip below the water takes a task too, so a hasty drop still lands.
      if (box && water && y > box.top && y < box.bottom + 48) {
        const side = sideOf(canvas.current)
        const share = (x - water.left - side) / (water.width - 2 * side)
        return DAY_START + share * (DAY_END - DAY_START)
      }
      const home = shelf.current?.getBoundingClientRect()
      return home && x > home.left && x < home.right && y > home.top && y < home.bottom
        ? "home"
        : null
    },
    onReveal: (start) => {
      scroller.current?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() })
      reveal(start)
    },
  })

  const opened = useRef(tide.now)
  useLayoutEffect(() => {
    const element = scroller.current
    const water = canvas.current
    if (!element || !water) return
    const hour = (water.offsetWidth - 2 * sideOf(water)) / HOURS.length
    element.scrollLeft = ((opened.current / 60 - DAY_START) / 60) * hour - element.clientWidth * 0.3
  }, [])

  const afloat = tide.selected?.start === null ? undefined : tide.selected

  return (
    <div
      className={cx("app-root", theme, styles["root"])}
      ref={tide.rootRef}
      style={{ "--tick": `${tide.tickMs}ms` } as CSSProperties}
    >
      <header className={styles["header"]}>
        <h1 className={styles["date"]}>
          {date.weekday}, {date.day} {date.month}
        </h1>
        <button type="button" className={styles["soft"]} onClick={() => setWeekOpen(true)}>
          Look back at the week
        </button>
        <div className={styles["plan"]}>
          <div className={styles["planLine"]} aria-hidden="true">
            <span style={{ transform: `scaleX(${Math.min(1, share / 100)})` }} />
          </div>
          <p>
            {duration(Math.floor(tide.focused))} focused of {duration(tide.planned)} planned
          </p>
          <div className={styles["drift"]}>
            <button type="button" className={styles["soft"]} onClick={() => drift(-1)}>
              <IconChevronLeft size={18} aria-hidden="true" /> Earlier
            </button>
            <button type="button" className={styles["soft"]} onClick={() => reveal(tide.now / 60)}>
              Now
            </button>
            <button type="button" className={styles["soft"]} onClick={() => drift(1)}>
              Later <IconChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className={styles["main"]}>
        <section aria-labelledby="day-title" className={styles["day"]}>
          <h2 id="day-title" className="visually-hidden">
            The day
          </h2>
          <div className={styles["river"]}>
            <div className={styles["waveBack"]} aria-hidden="true" />
            <div className={styles["water"]} aria-hidden="true" />
            <div className={styles["scroller"]} ref={scroller}>
              <Water canvasRef={canvas} {...{ tide, controls }} />
            </div>
            <div className={styles["waveFront"]} aria-hidden="true" />
          </div>
          <div className={styles["strip"]}>
            {controls.placement?.by === "keys" ? (
              <PlacementBar controls={controls} styles={styles} />
            ) : afloat ? (
              <TaskActions task={afloat} {...{ tide, editor, controls }} />
            ) : (
              <p className={styles["hint"]}>Choose a task on the water to do something with it.</p>
            )}
          </div>
        </section>

        <div className={styles["bank"]}>
          <section
            className={styles["shelf"]}
            aria-labelledby="shelf-title"
            ref={shelf}
            data-home={controls.placement?.home === true || undefined}
          >
            <h2 id="shelf-title">Waiting on the bank</h2>
            <ul className={styles["chips"]}>
              {tide.waiting.map((task) => (
                <li key={task.id} data-glide={task.id}>
                  <button
                    type="button"
                    className={styles["chip"]}
                    data-task={task.id}
                    data-category={task.category}
                    data-lifted={controls.dragging === task.id || undefined}
                    data-done={task.done || undefined}
                    aria-pressed={tide.selectedId === task.id}
                    onPointerDown={controls.drag(task)}
                    onClick={() => tide.select(tide.selectedId === task.id ? null : task.id)}
                  >
                    <span className={styles["chipIcon"]}>
                      <CategoryIcon category={task.category} />
                    </span>
                    <span className={styles["name"]}>{task.title}</span>
                    <span className="visually-hidden">, {categoryName(task.category)}, </span>
                    <span className={styles["length"]}>{duration(task.minutes)}</span>
                  </button>
                </li>
              ))}
              <li>
                <button type="button" className={styles["addChip"]} onClick={editor.add}>
                  <IconPlus size={18} aria-hidden="true" /> Add a task
                </button>
              </li>
            </ul>
            <div className={styles["shelfFoot"]}>
              {tide.selected?.start === null ? (
                <TaskActions task={tide.selected} {...{ tide, editor, controls }} />
              ) : (
                <p className={styles["hint"]}>
                  {tide.waiting.length === 0
                    ? "Nothing is waiting. Drag a task back here to take it off the day."
                    : "Drag a task onto the water, or choose one to see what you can do with it."}
                </p>
              )}
            </div>
          </section>

          <FocusCard tide={tide} />
        </div>
      </main>

      <ExampleDay tide={tide} styles={styles} />
      <NoticeBar tide={tide} styles={styles} />

      {controls.placement?.by === "pointer" ? (
        <div
          className={styles["ghost"]}
          ref={controls.ghostRef}
          data-glide-ghost={controls.placement.task.id}
          aria-hidden="true"
        >
          <span className={styles["chip"]} data-category={controls.placement.task.category}>
            <span className={styles["chipIcon"]}>
              <CategoryIcon category={controls.placement.task.category} />
            </span>
            <span className={styles["name"]}>{controls.placement.task.title}</span>
          </span>
        </div>
      ) : null}

      <WeekSheet open={weekOpen} onOpenChange={setWeekOpen} today={today} theme={theme} />
      <TaskDialog
        {...{ tide, editor, styles, theme }}
        length="choices"
        waitingLabel="Later, leave it on the bank"
        renderCategory={(category) => <CategoryIcon category={category} />}
      />
    </div>
  )
}

/** The empty bank at either end of the river, which the hours do not cover. */
const sideOf = (element: HTMLElement | null) =>
  element ? Number.parseFloat(getComputedStyle(element).paddingLeft) : 0

function Water({
  tide,
  controls,
  canvasRef,
}: Omit<Tools, "editor"> & { readonly canvasRef: React.RefObject<HTMLDivElement | null> }) {
  const { placement } = controls
  const now = tide.now / 60
  const running = tide.phase === "running"
  return (
    <div className={styles["canvas"]} ref={canvasRef}>
      <div className={styles["reach"]}>
        {HOURS.map((hour) => (
          <span
            key={hour}
            className={styles["hour"]}
            style={{ left: along(hour * 60) }}
            data-hidden={Math.abs(hour * 60 - now) < 18 || undefined}
            aria-hidden="true"
          >
            {clock(hour * 60)}
          </span>
        ))}

        {tide.sessions.map((session, index) => (
          <span
            key={`${session.taskId}-${session.from}`}
            className={styles["deep"]}
            data-live={(running && index === tide.sessions.length - 1) || undefined}
            aria-hidden="true"
            style={{
              left: along(session.from / 60),
              width: wide((session.to - session.from) / 60),
            }}
          />
        ))}

        <div
          className={styles["now"]}
          style={{ transform: `translateX(calc(var(--hour) * ${(now - DAY_START) / 60}))` }}
        >
          <span>
            <span className="visually-hidden">Now </span>
            {clock(now)}
          </span>
        </div>

        <ol className={styles["blocks"]}>
          {tide.scheduled.map((task) => (
            <li
              key={task.id}
              data-glide={task.id}
              className={styles["berth"]}
              style={{ left: along(task.start), width: wide(task.minutes) }}
            >
              <button
                type="button"
                className={styles["block"]}
                title={task.title}
                data-task={task.id}
                data-category={task.category}
                data-size={task.minutes < 30 ? "slim" : task.minutes < 45 ? "small" : "full"}
                data-done={task.done || undefined}
                data-live={tide.timer?.taskId === task.id || undefined}
                data-lifted={placement?.task.id === task.id || undefined}
                aria-pressed={tide.selectedId === task.id}
                onPointerDown={controls.drag(task)}
                onClick={() => tide.select(tide.selectedId === task.id ? null : task.id)}
              >
                <span className={styles["blockIcon"]}>
                  {task.done ? (
                    <IconCheck size={18} stroke={2.25} aria-hidden="true" />
                  ) : (
                    <CategoryIcon category={task.category} />
                  )}
                </span>
                <span className={styles["name"]}>{task.title}</span>
                <span className="visually-hidden">
                  , {categoryName(task.category)}
                  {task.done ? ", done" : ""},{" "}
                </span>
                <span className={styles["length"]}>{span(task.start, task.minutes)}</span>
              </button>
            </li>
          ))}
        </ol>

        {placement && placement.start !== null ? (
          <div
            className={styles["mooring"]}
            aria-hidden="true"
            style={{ left: along(placement.start), width: wide(placement.task.minutes) }}
          >
            <span>{clock(placement.start)}</span>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function TaskActions({ task, tide, editor, controls }: Tools & { readonly task: Task }) {
  const running = tide.phase === "running" && tide.timer?.taskId === task.id
  const waiting = task.start === null
  return (
    <fieldset className={styles["actions"]} aria-label={`Actions for “${task.title}”`}>
      <p className={styles["actionsTitle"]}>
        <strong>{task.title}</strong>
        {task.start === null ? null : <span>{span(task.start, task.minutes)}</span>}
      </p>
      <button
        type="button"
        className={styles["soft"]}
        onClick={() => tide.setDone(task.id, !task.done)}
      >
        <IconCheck size={18} aria-hidden="true" /> {task.done ? "Reopen" : "Done"}
      </button>
      <button
        type="button"
        className={styles["soft"]}
        onClick={() => (running ? tide.pause() : tide.start(task.id))}
      >
        {running ? (
          <IconPlayerPause size={18} aria-hidden="true" />
        ) : (
          <IconPlayerPlay size={18} aria-hidden="true" />
        )}
        {running ? "Pause" : "Start focus"}
      </button>
      <button type="button" className={styles["soft"]} onClick={() => controls.pickUp(task)}>
        <IconArrowsHorizontal size={18} aria-hidden="true" /> {waiting ? "Set afloat" : "Move"}
      </button>
      {waiting ? null : (
        <button type="button" className={styles["soft"]} onClick={() => tide.unschedule(task.id)}>
          <IconArrowBackUp size={18} aria-hidden="true" /> To the bank
        </button>
      )}
      <button type="button" className={styles["soft"]} onClick={() => editor.edit(task)}>
        <IconPencil size={18} aria-hidden="true" /> Edit
      </button>
      <button type="button" className={styles["soft"]} onClick={() => tide.remove(task.id)}>
        <IconTrash size={18} aria-hidden="true" /> Remove
      </button>
    </fieldset>
  )
}

const PHASES = {
  ready: "Ready when you are",
  running: "The tide is coming in",
  paused: "Paused, the water holds its level",
  up: "High tide: the time is up",
} as const

function FocusCard({ tide }: { readonly tide: Tide }) {
  const task = tide.focus
  const { phase, left } = tide
  return (
    <section className={styles["focus"]} aria-labelledby="focus-title">
      <div className={styles["focusHead"]}>
        <h2 id="focus-title">{task ? task.title : "Focus"}</h2>
        <output>{task ? PHASES[phase] : "Choose a task to focus on"}</output>
        <p>
          {task
            ? task.start === null
              ? `${duration(task.minutes)}, no time yet`
              : `Planned ${span(task.start, task.minutes)}`
            : null}
        </p>
      </div>
      <p className={styles["timer"]} role="timer" aria-label={spokenCountdown(left)}>
        {countdown(left)}
      </p>
      <div className={styles["basin"]} aria-hidden="true">
        <span
          className={styles["fill"]}
          data-flowing={phase === "running" || undefined}
          style={{ transform: `translateX(${(task ? progressOf(task) : 0) * 100 - 100}%)` }}
        />
        <span className={styles["basinText"]}>
          {task ? `${duration(Math.floor(task.focused / 60))} of ${duration(task.minutes)}` : ""}
        </span>
      </div>
      <div className={styles["focusButtons"]}>
        {task === undefined ? null : phase === "running" ? (
          <button type="button" className={styles["primary"]} onClick={tide.pause}>
            <IconPlayerPause size={20} aria-hidden="true" /> Pause
          </button>
        ) : phase === "up" ? (
          <>
            <button
              type="button"
              className={styles["primary"]}
              onClick={() => tide.setDone(task.id, true)}
            >
              <IconCheck size={20} aria-hidden="true" /> Mark done
            </button>
            <button type="button" className={styles["secondary"]} onClick={tide.extend}>
              15 more minutes
            </button>
          </>
        ) : (
          <button type="button" className={styles["primary"]} onClick={() => tide.start(task.id)}>
            <IconPlayerPlay size={20} aria-hidden="true" />{" "}
            {phase === "paused" ? "Carry on" : "Start focus"}
          </button>
        )}
        {phase === "ready" || phase === "up" ? null : (
          <button type="button" className={styles["secondary"]} onClick={tide.stop}>
            <IconPlayerStop size={20} aria-hidden="true" /> Stop
          </button>
        )}
      </div>
    </section>
  )
}
