"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import {
  IconArrowBackUp,
  IconArrowDown,
  IconArrowsVertical,
  IconArrowUp,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { type CategoryId, categoryName, DAY_END, DAY_START, type Task } from "../../tide/data"
import { type Placement, PlacingBar, usePlacement } from "../../tide/placement"
import { Messages, Stage } from "../../tide/stage"
import { scrollBehavior, type Tide, useMedia, useTide } from "../../tide/store"
import { type Editor, TaskDialog, useEditor } from "../../tide/task-form"
import { clockTime, dayOfMonth, length, monthName, span, timerText, weekday } from "../../tide/time"
import { Week } from "./week"

import styles from "./grid.module.css"

export function GridVision() {
  return <Stage className={styles["ground"]} render={(live) => <Grid live={live} />} />
}

type View = "inbox" | "day" | "focus" | "week"

const VIEWS: ReadonlyArray<{ readonly id: View; readonly label: string }> = [
  { id: "inbox", label: "Inbox" },
  { id: "day", label: "Day" },
  { id: "focus", label: "Focus" },
  { id: "week", label: "Week" },
]

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index + 6)

/** A minute of the day as the timeline's own offset, which the stylesheet turns into pixels. */
const place = (from: number, duration = 0) =>
  ({ "--at": from - DAY_START, "--for": duration }) as CSSProperties

const within = (box: DOMRect | undefined, x: number, y: number) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

function Grid({ live }: { readonly live: boolean }) {
  const tide = useTide(live)
  const editor = useEditor()
  const narrow = useMedia("(max-width: 719px)")
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const [view, setView] = useState<View>("day")
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLOListElement>(null)

  const placement = usePlacement({
    tide,
    scroller,
    minuteAt: (x, y) => {
      const box = track.current?.getBoundingClientRect()
      if (box === undefined || !within(scroller.current?.getBoundingClientRect(), x, y)) return null
      return DAY_START + ((y - box.top) / box.height) * (DAY_END - DAY_START)
    },
    pileAt: (x, y) =>
      [...(root?.querySelectorAll("[data-pile]") ?? [])].some((pile) =>
        within(pile.getBoundingClientRect(), x, y),
      ),
    onLift: () => setView("day"),
  })
  const { draft } = placement

  const showMinute = (minute: number, behavior: ScrollBehavior) => {
    const area = scroller.current
    if (area === null || track.current === null) return
    const y = ((minute - DAY_START) / (DAY_END - DAY_START)) * track.current.offsetHeight
    area.scrollTo({ top: y - area.clientHeight * 0.35, behavior })
  }

  const [openedAt] = useState(tide.now)
  const showsDay = narrow ? view === "day" : view !== "week"
  useEffect(() => {
    if (showsDay) showMinute(openedAt, "instant")
  }, [showsDay, openedAt])

  const movedTo = draft?.by === "keys" ? draft.start : null
  useEffect(() => {
    if (movedTo !== null) showMinute(movedTo, scrollBehavior())
  }, [movedTo])

  const pick = (task: Task) => {
    tide.select(task.id)
    if (narrow) setView("focus")
  }
  const shows = (id: View) => (narrow ? view === id : view !== "week" && id !== "week")
  const { totals, timer, timed } = tide

  return (
    <div
      ref={setRoot}
      className={styles["page"]}
      data-placing={draft?.by === "keys" ? "" : undefined}
    >
      <header className={styles["header"]}>
        <h1 className={styles["date"]}>
          {weekday(tide.today)} {dayOfMonth(tide.today)}
          <span>{monthName(tide.today)}</span>
        </h1>
        <div className={styles["aside"]}>
          <Link href="/" prefetch={false} className={styles["brand"]}>
            Tide
          </Link>
          <dl className={styles["totals"]}>
            <div>
              <dt>Planned</dt>
              <dd>{length(totals.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{length(totals.focused / 60)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {totals.done} of {totals.count}
              </dd>
            </div>
          </dl>
        </div>
        <nav className={styles["switch"]} aria-label="Day or week">
          {(["day", "week"] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-current={(view === "week") === (id === "week") ? "page" : undefined}
              onClick={() => setView(id)}
            >
              {id === "day" ? "Day" : "Week"}
            </button>
          ))}
        </nav>
      </header>

      <main className={styles["main"]} data-week={view === "week" ? "" : undefined}>
        <section
          className={styles["inbox"]}
          aria-labelledby="grid-inbox"
          hidden={!shows("inbox")}
          data-pile=""
          data-target={draft?.overPile && draft.task.start !== null ? "" : undefined}
        >
          <div className={styles["head"]}>
            <h2 id="grid-inbox">Inbox</h2>
            <button type="button" className={styles["text"]} onClick={editor.add}>
              <IconPlus aria-hidden="true" size={16} /> Add task
            </button>
          </div>
          {tide.waiting.length === 0 ? (
            <p className={styles["empty"]}>
              Everything is on the day. Drag a task back here to take it off.
            </p>
          ) : (
            <ul className={styles["waiting"]}>
              {tide.waiting.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  tide={tide}
                  placement={placement}
                  onPick={pick}
                  className={styles["row"]}
                />
              ))}
            </ul>
          )}
        </section>

        <section className={styles["day"]} aria-labelledby="grid-day" hidden={!shows("day")}>
          <div className={styles["head"]}>
            <h2 id="grid-day">Day</h2>
            <button
              type="button"
              className={styles["text"]}
              onClick={() => showMinute(tide.now, scrollBehavior())}
            >
              Now {clockTime(tide.now)}
            </button>
          </div>
          <div ref={scroller} className={styles["scroller"]}>
            <div className={styles["hours"]} aria-hidden="true">
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  style={place(hour * 60)}
                  data-under={
                    tide.now > hour * 60 - 9 && tide.now < hour * 60 + 23 ? "" : undefined
                  }
                >
                  {clockTime(hour * 60)}
                </span>
              ))}
              {tide.sessions.map((session) => (
                <i
                  key={`${session.taskId}-${session.from}`}
                  className={styles["trace"]}
                  style={place(session.from, session.to - session.from)}
                />
              ))}
            </div>
            <div
              className={styles["now"]}
              style={place(tide.now)}
              data-running={timer?.running ? "" : undefined}
              aria-hidden="true"
            >
              <span>{clockTime(tide.now)}</span>
            </div>
            <ol ref={track} className={styles["track"]} aria-label="Scheduled tasks">
              {tide.scheduled.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  tide={tide}
                  placement={placement}
                  onPick={pick}
                  className={styles["slot"]}
                />
              ))}
              {draft === null || draft.start === null ? null : (
                <li
                  className={styles["draft"]}
                  style={place(draft.start, draft.task.duration)}
                  aria-hidden="true"
                >
                  <span>{clockTime(draft.start)}</span> {draft.task.title}
                </li>
              )}
            </ol>
          </div>
        </section>

        <FocusPanel tide={tide} editor={editor} placement={placement} hidden={!shows("focus")} />

        {view === "week" ? <Week today={tide.today} /> : null}
      </main>

      <nav className={styles["tabs"]} aria-label="Views">
        {VIEWS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            data-pile={id === "inbox" ? "" : undefined}
            onClick={() => setView(id)}
          >
            {label}
            {id === "focus" && timed !== undefined ? (
              <span className={styles["ticking"]}>{timerText(tide.remainingOf(timed))}</span>
            ) : null}
          </button>
        ))}
      </nav>

      <PlacingBar
        placement={placement}
        className={styles["placing"]}
        backLabel="Back to inbox"
        dropLabel="Place here"
        earlier={
          <>
            <IconArrowUp aria-hidden="true" size={16} /> Earlier
          </>
        }
        later={
          <>
            <IconArrowDown aria-hidden="true" size={16} /> Later
          </>
        }
      />
      {draft?.by === "pointer" ? (
        <div ref={placement.ghost} className={styles["ghost"]} aria-hidden="true">
          <Mark category={draft.task.category} />
          {draft.task.title}
          <span>{length(draft.task.duration)}</span>
        </div>
      ) : null}
      <TaskDialog
        tide={tide}
        editor={editor}
        container={root}
        theme={styles["form"]}
        mark={(category) => <Mark category={category} />}
        lengths="steps"
        unscheduled="In the inbox"
      />
      <Messages tide={tide} container={root} />
    </div>
  )
}

/** The small square of a category's tone. Its name always stands beside it. */
export function Mark({ category }: { readonly category: CategoryId }) {
  return <i className={styles["mark"]} data-category={category} aria-hidden="true" />
}

interface TaskRowProps {
  readonly task: Task
  readonly tide: Tide
  readonly placement: Placement
  readonly onPick: (task: Task) => void
  readonly className: string | undefined
}

/** One task, in the inbox or on the timeline: done, open, and a grip to move it. */
function TaskRow({ task, tide, placement, onPick, className }: TaskRowProps) {
  const focused = Math.floor(tide.focusedOn(task) / 60)
  const { start } = task
  return (
    <li
      className={className}
      style={start === null ? undefined : place(start, task.duration)}
      data-size={task.duration < 30 ? "small" : task.duration < 45 ? "medium" : undefined}
      data-done={task.done ? "" : undefined}
      data-selected={tide.selected?.id === task.id ? "" : undefined}
      data-running={tide.timer?.taskId === task.id ? "" : undefined}
      data-moving={placement.draft?.task.id === task.id ? "" : undefined}
      onPointerDown={(event) => placement.carry(event, task)}
    >
      <Checkbox.Root
        className={styles["check"] ?? ""}
        checked={task.done}
        onCheckedChange={() => tide.toggle(task)}
        aria-label={`Done: ${task.title}`}
        data-nodrag=""
      >
        <Checkbox.Indicator className={styles["tick"] ?? ""}>
          <IconCheck aria-hidden="true" size={14} stroke={2.5} />
        </Checkbox.Indicator>
      </Checkbox.Root>
      <button
        type="button"
        className={styles["name"]}
        aria-pressed={tide.selected?.id === task.id}
        onClick={() => onPick(task)}
      >
        <strong>{task.title}</strong>
        <span className={styles["meta"]}>
          <span className={styles["time"]}>
            {start === null ? length(task.duration) : span(start, task.duration)}
          </span>
          <span className={styles["kind"]}>
            <Mark category={task.category} />
            {categoryName(task.category)}
          </span>
          {focused > 0 ? <span className={styles["spent"]}>{length(focused)} focused</span> : null}
        </span>
      </button>
      <button
        type="button"
        className={styles["grip"]}
        data-grip=""
        data-lift={task.id}
        aria-label={`Move ${task.title}`}
        onClick={() => placement.lift(task)}
      >
        <IconGripVertical aria-hidden="true" size={16} />
      </button>
      {start !== null && tide.now > start && tide.now < start + task.duration ? (
        <i className={styles["through"]} style={{ "--at": tide.now - start } as CSSProperties} />
      ) : null}
      <i
        className={styles["band"]}
        style={{ "--share": tide.shareOf(task) } as CSSProperties}
        aria-hidden="true"
      />
    </li>
  )
}

interface FocusPanelProps {
  readonly tide: Tide
  readonly editor: Editor
  readonly placement: Placement
  readonly hidden: boolean
}

function FocusPanel({ tide, editor, placement, hidden }: FocusPanelProps) {
  const { timer, timed, selected } = tide
  const task = timed ?? selected
  const text = task === undefined ? "00:00" : timerText(tide.remainingOf(task))
  const over = task !== undefined && tide.remainingOf(task) < 0
  return (
    <section className={styles["focus"]} aria-labelledby="grid-focus" hidden={hidden}>
      <div className={styles["head"]}>
        <h2 id="grid-focus">Focus</h2>
        <span className={styles["state"]}>
          {timer === null ? "Ready" : timer.running ? "Running" : "Paused"}
        </span>
      </div>
      {task === undefined ? (
        <p className={styles["empty"]}>Select a task on the day or in the inbox to focus on it.</p>
      ) : (
        <>
          <h3 className={styles["subject"]}>{task.title}</h3>
          <p
            className={styles["numerals"]}
            style={{ "--chars": text.length } as CSSProperties}
            role="timer"
            aria-label={`${text} ${over ? "over the plan" : "left"}`}
            data-running={timer?.running ? "" : undefined}
          >
            {text}
          </p>
          <div className={styles["progress"]} data-running={timer === null ? undefined : ""}>
            <i style={{ "--share": tide.shareOf(task) } as CSSProperties} />
          </div>
          <dl className={styles["facts"]}>
            <div>
              <dt>{over ? "Over the plan" : "Focused"}</dt>
              <dd>
                {length(tide.focusedOn(task) / 60)} of {length(task.duration)}
              </dd>
            </div>
            <div>
              <dt>Scheduled</dt>
              <dd>{task.start === null ? "Not yet" : span(task.start, task.duration)}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>
                <Mark category={task.category} /> {categoryName(task.category)}
              </dd>
            </div>
          </dl>
          <div className={styles["controls"]}>
            {timer?.running ? (
              <button type="button" className={styles["primary"]} onClick={tide.pause}>
                <IconPlayerPauseFilled aria-hidden="true" size={18} /> Pause
              </button>
            ) : (
              <button type="button" className={styles["primary"]} onClick={() => tide.start(task)}>
                <IconPlayerPlayFilled aria-hidden="true" size={18} />
                {timer === null ? "Start focus" : "Resume"}
              </button>
            )}
            <button
              type="button"
              className={styles["secondary"]}
              disabled={timer === null}
              onClick={tide.stop}
            >
              <IconPlayerStopFilled aria-hidden="true" size={18} /> Stop
            </button>
          </div>
        </>
      )}
      {selected === undefined ? null : (
        <div className={styles["actions"]}>
          {timed === undefined || timed.id === selected.id ? null : (
            <>
              <h3 className={styles["subject"]}>{selected.title}</h3>
              <button type="button" onClick={() => tide.start(selected)}>
                <IconPlayerPlayFilled aria-hidden="true" size={16} /> Focus on this instead
              </button>
            </>
          )}
          <button type="button" onClick={() => tide.toggle(selected)}>
            <IconCheck aria-hidden="true" size={16} /> {selected.done ? "Reopen" : "Complete"}
          </button>
          <button type="button" onClick={() => editor.edit(selected)}>
            <IconPencil aria-hidden="true" size={16} /> Edit
          </button>
          <button type="button" onClick={() => placement.lift(selected)}>
            <IconArrowsVertical aria-hidden="true" size={16} />
            {selected.start === null ? "Schedule" : "Move"}
          </button>
          {selected.start === null ? null : (
            <button type="button" onClick={() => tide.place(selected, null)}>
              <IconArrowBackUp aria-hidden="true" size={16} /> Back to inbox
            </button>
          )}
          <button type="button" onClick={() => tide.remove(selected)}>
            <IconTrash aria-hidden="true" size={16} /> Remove
          </button>
        </div>
      )}
    </section>
  )
}
