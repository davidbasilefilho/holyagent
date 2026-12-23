"use client"

import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { categoryName, DAY_END, DAY_START, type Task } from "../../tide/data"
import { type Placement, PlacingBar, usePlacement } from "../../tide/placement"
import { Messages, Stage } from "../../tide/stage"
import { scrollBehavior, type Tide, useTide } from "../../tide/store"
import { TaskDialog, useEditor } from "../../tide/task-form"
import { clockTime, dayOfMonth, length, monthName, span, timerText, weekday } from "../../tide/time"
import { WeekSheet } from "./week-sheet"

import styles from "./river.module.css"

export function RiverVision() {
  return <Stage className={styles["ground"]} render={(live) => <River live={live} />} />
}

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, index) => index + 6)

/** A stretch of the day as an offset and a width, which the stylesheet turns into pixels. */
const along = (from: number, duration = 0) =>
  ({ "--at": from - DAY_START, "--for": duration }) as CSSProperties

const within = (box: DOMRect | undefined, x: number, y: number) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

function River({ live }: { readonly live: boolean }) {
  const tide = useTide(live)
  const editor = useEditor()
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const stream = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)

  const placement = usePlacement({
    tide,
    scroller,
    minuteAt: (x, y) => {
      const box = stream.current?.getBoundingClientRect()
      if (box === undefined || !within(scroller.current?.getBoundingClientRect(), x, y)) return null
      return DAY_START + ((x - box.left) / box.width) * (DAY_END - DAY_START)
    },
    pileAt: (x, y) => within(shelf.current?.getBoundingClientRect(), x, y),
  })
  const { draft } = placement

  const drift = (minute: number, behavior: ScrollBehavior) => {
    const area = scroller.current
    if (area === null || stream.current === null) return
    const x = ((minute - DAY_START) / (DAY_END - DAY_START)) * stream.current.offsetWidth
    area.scrollTo({ left: x - area.clientWidth * 0.3, behavior })
  }
  const drift3 = (direction: number) =>
    scroller.current?.scrollBy({
      left: direction * scroller.current.clientWidth * 0.6,
      behavior: scrollBehavior(),
    })

  const [openedAt] = useState(tide.now)
  useEffect(() => drift(openedAt, "instant"), [openedAt])

  const movedTo = draft?.by === "keys" ? draft.start : null
  useEffect(() => {
    if (movedTo === null) return
    drift(movedTo, scrollBehavior())
    scroller.current?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() })
  }, [movedTo])

  const { totals, selected, timed, timer } = tide
  const share = totals.planned === 0 ? 0 : Math.min(1, totals.focused / 60 / totals.planned)

  return (
    <div ref={setRoot} className={styles["page"]} data-timing={timer === null ? undefined : ""}>
      <header className={styles["header"]}>
        <div className={styles["heading"]}>
          <Link href="/" prefetch={false} className={styles["brand"]}>
            Tide
          </Link>
          <h1>
            {weekday(tide.today)}, {dayOfMonth(tide.today)} {monthName(tide.today)}
          </h1>
        </div>
        <div className={styles["tools"]}>
          <button type="button" className={styles["soft"]} onClick={() => setReviewing(true)}>
            Week in review
          </button>
          <button type="button" className={styles["soft"]} onClick={editor.add}>
            <IconPlus aria-hidden="true" size={18} /> New task
          </button>
        </div>
        <div className={styles["plan"]}>
          <div className={styles["line"]}>
            <i style={{ "--share": share } as CSSProperties} />
          </div>
          <p>
            {length(totals.focused / 60)} focused of {length(totals.planned)} planned, {totals.done}{" "}
            of {totals.count} tasks done
          </p>
        </div>
      </header>

      <main className={styles["main"]}>
        <section className={styles["river"]} aria-labelledby="river-day">
          <div className={styles["bank"]}>
            <h2 id="river-day">The day</h2>
            <div className={styles["steer"]}>
              <button type="button" onClick={() => drift3(-1)}>
                <IconChevronLeft aria-hidden="true" size={18} /> Earlier
              </button>
              <button type="button" onClick={() => drift(tide.now, scrollBehavior())}>
                Now
              </button>
              <button type="button" onClick={() => drift3(1)}>
                Later <IconChevronRight aria-hidden="true" size={18} />
              </button>
            </div>
          </div>

          <div ref={scroller} className={styles["scroller"]}>
            <div ref={stream} className={styles["stream"]}>
              <div className={styles["hours"]} aria-hidden="true">
                {HOURS.map((hour) => (
                  <span key={hour} style={along(hour * 60)}>
                    {clockTime(hour * 60)}
                  </span>
                ))}
              </div>
              <div className={styles["water"]} aria-hidden="true">
                <i className={styles["swell"]} />
                {tide.sessions.map((session) => (
                  <i
                    key={`${session.taskId}-${session.from}`}
                    className={styles["deep"]}
                    style={along(session.from, session.to - session.from)}
                  />
                ))}
              </div>
              <i className={styles["now"]} style={along(tide.now)} aria-hidden="true" />
              <ol className={styles["blocks"]} aria-label="Scheduled tasks">
                {tide.scheduled.map((task) => (
                  <Block key={task.id} task={task} tide={tide} placement={placement} />
                ))}
                {draft === null || draft.start === null ? null : (
                  <li
                    className={styles["landing"]}
                    style={along(draft.start, draft.task.duration)}
                    aria-hidden="true"
                  >
                    {clockTime(draft.start)}
                  </li>
                )}
              </ol>
              <i className={styles["ripple"]} aria-hidden="true" />
              <span className={styles["clock"]} style={along(tide.now)} aria-hidden="true">
                {clockTime(tide.now)}
              </span>
            </div>
          </div>

          <div className={styles["row"]}>
            {draft?.by === "keys" ? (
              <PlacingBar
                placement={placement}
                className={styles["placing"]}
                backLabel="To shelf"
                dropLabel="Set afloat"
                earlier="Earlier"
                later="Later"
              />
            ) : selected === undefined ? (
              <p className={styles["next"]}>
                {tide.next === undefined
                  ? "Nothing more is planned today."
                  : `Next is ${tide.next.title} at ${clockTime(tide.next.start ?? 0)}.`}
              </p>
            ) : (
              <section
                key={selected.id}
                className={styles["actions"]}
                aria-label={`Actions for ${selected.title}`}
              >
                <p>
                  <strong>{selected.title}</strong>
                  <span>
                    {selected.start === null
                      ? `${length(selected.duration)}, on the shelf`
                      : span(selected.start, selected.duration)}
                  </span>
                </p>
                <div>
                  <button type="button" onClick={() => tide.toggle(selected)}>
                    <IconCheck aria-hidden="true" size={18} /> {selected.done ? "Reopen" : "Done"}
                  </button>
                  {timed?.id === selected.id ? null : (
                    <button type="button" onClick={() => tide.start(selected)}>
                      <IconPlayerPlay aria-hidden="true" size={18} /> Focus on it
                    </button>
                  )}
                  <button type="button" onClick={() => placement.lift(selected)}>
                    <IconArrowsHorizontal aria-hidden="true" size={18} />
                    {selected.start === null ? "Set afloat" : "Move"}
                  </button>
                  {selected.start === null ? null : (
                    <button type="button" onClick={() => tide.place(selected, null)}>
                      <IconArrowBackUp aria-hidden="true" size={18} /> To shelf
                    </button>
                  )}
                  <button type="button" onClick={() => editor.edit(selected)}>
                    <IconPencil aria-hidden="true" size={18} /> Edit
                  </button>
                  <button type="button" onClick={() => tide.remove(selected)}>
                    <IconTrash aria-hidden="true" size={18} /> Remove
                  </button>
                </div>
              </section>
            )}
          </div>
        </section>

        <section
          ref={shelf}
          className={styles["shelf"]}
          aria-labelledby="river-shelf"
          data-target={draft?.overPile && draft.task.start !== null ? "" : undefined}
        >
          <h2 id="river-shelf">On the shelf</h2>
          {tide.waiting.length === 0 ? (
            <p className={styles["empty"]}>
              The shelf is clear. Drag a block back here to let it wait.
            </p>
          ) : (
            <ul>
              {tide.waiting.map((task) => (
                <li key={task.id}>
                  <button
                    type="button"
                    className={styles["chip"]}
                    data-category={task.category}
                    data-lift={task.id}
                    data-done={task.done ? "" : undefined}
                    data-moving={draft?.task.id === task.id ? "" : undefined}
                    aria-pressed={selected?.id === task.id}
                    onPointerDown={(event) => placement.carry(event, task)}
                    onClick={() => tide.select(task.id)}
                  >
                    <CategoryIcon category={task.category} />
                    {task.title}
                    <span>{length(task.duration)}</span>
                    <span className={styles["spoken"]}>
                      {categoryName(task.category)}
                      {task.done ? ", done" : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <FocusCard tide={tide} />
      </main>

      {timed === undefined ? null : (
        <div className={styles["float"]}>
          <span>{timed.title}</span>
          <strong>{timerText(tide.remainingOf(timed))}</strong>
          <button
            type="button"
            aria-label={timer?.running ? "Pause the timer" : "Resume the timer"}
            onClick={() => (timer?.running ? tide.pause() : tide.start(timed))}
          >
            {timer?.running ? (
              <IconPlayerPause aria-hidden="true" size={20} />
            ) : (
              <IconPlayerPlay aria-hidden="true" size={20} />
            )}
          </button>
        </div>
      )}

      {draft?.by === "pointer" ? (
        <div
          ref={placement.ghost}
          className={styles["ghost"]}
          data-category={draft.task.category}
          aria-hidden="true"
        >
          <CategoryIcon category={draft.task.category} />
          {draft.task.title}
        </div>
      ) : null}
      <WeekSheet
        open={reviewing}
        onClose={() => setReviewing(false)}
        today={tide.today}
        container={root}
      />
      <TaskDialog
        tide={tide}
        editor={editor}
        container={root}
        theme={styles["form"]}
        mark={(category) => <CategoryIcon category={category} />}
        lengths="slider"
        unscheduled="On the shelf"
      />
      <Messages tide={tide} container={root} />
    </div>
  )
}

interface BlockProps {
  readonly task: Task
  readonly tide: Tide
  readonly placement: Placement
}

/** A task afloat on the day, as wide as it is long, darker as far as it has been focused. */
function Block({ task, tide, placement }: BlockProps) {
  const start = task.start ?? DAY_START
  return (
    <li
      className={styles["block"]}
      style={{ ...along(start, task.duration), "--share": tide.shareOf(task) } as CSSProperties}
      data-category={task.category}
      data-size={task.duration < 30 ? "tiny" : task.duration < 45 ? "small" : undefined}
      data-moving={placement.draft?.task.id === task.id ? "" : undefined}
    >
      <button
        type="button"
        data-lift={task.id}
        aria-pressed={tide.selected?.id === task.id}
        title={task.duration < 45 ? task.title : undefined}
        onPointerDown={(event) => placement.carry(event, task)}
        onClick={() => tide.select(task.id)}
      >
        <i className={styles["filled"]} aria-hidden="true" />
        <span className={styles["kind"]}>
          {task.done ? (
            <IconCheck aria-hidden="true" size={18} stroke={2.25} />
          ) : (
            <CategoryIcon category={task.category} />
          )}
          <span>{task.done ? "Done" : categoryName(task.category)}</span>
        </span>
        <strong>{task.title}</strong>
        <span className={styles["span"]}>{span(start, task.duration)}</span>
      </button>
    </li>
  )
}

/** The focus timer: a band that fills with water from left to right as the planned time passes. */
function FocusCard({ tide }: { readonly tide: Tide }) {
  const { timer, timed, selected } = tide
  const task = timed ?? selected
  if (task === undefined)
    return (
      <section className={styles["focus"]} aria-labelledby="river-focus">
        <h2 id="river-focus">Focus</h2>
        <p className={styles["empty"]}>
          Select a task on the water or on the shelf to focus on it.
        </p>
      </section>
    )
  const remaining = tide.remainingOf(task)
  const text = timerText(remaining)
  return (
    <section className={styles["focus"]} aria-labelledby="river-focus">
      <div className={styles["subject"]}>
        <h2 id="river-focus">
          <span className={styles["spoken"]}>Focus: </span>
          {task.title}
        </h2>
        <p>
          {task.start === null
            ? `${length(task.duration)}, not on the day yet`
            : span(task.start, task.duration)}
        </p>
      </div>
      <div
        className={styles["band"]}
        data-running={timer?.running ? "" : undefined}
        style={{ "--share": tide.shareOf(task) } as CSSProperties}
      >
        <div className={styles["tide"]} aria-hidden="true">
          <i />
        </div>
        <p role="timer" aria-label={`${text} ${remaining < 0 ? "over the plan" : "left"}`}>
          {text}
        </p>
        <span>
          {length(tide.focusedOn(task) / 60)} of {length(task.duration)}
        </span>
      </div>
      <div className={styles["controls"]}>
        {timer?.running ? (
          <button type="button" className={styles["primary"]} onClick={tide.pause}>
            <IconPlayerPause aria-hidden="true" size={20} /> Pause
          </button>
        ) : (
          <button type="button" className={styles["primary"]} onClick={() => tide.start(task)}>
            <IconPlayerPlay aria-hidden="true" size={20} />
            {timer === null ? "Start focus" : "Resume"}
          </button>
        )}
        <button
          type="button"
          className={styles["soft"]}
          disabled={timer === null}
          onClick={tide.stop}
        >
          <IconPlayerStop aria-hidden="true" size={20} /> Stop
        </button>
      </div>
    </section>
  )
}
