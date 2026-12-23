"use client"

import {
  IconArrowBackUp,
  IconArrowsMove,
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

import { categoryName, DAY_START, STEP, type Task } from "../../tide/data"
import { type Placement, PlacingBar, usePlacement } from "../../tide/placement"
import { Messages, Stage } from "../../tide/stage"
import { scrollBehavior, type Tide, useTide } from "../../tide/store"
import { type Editor, TaskDialog, useEditor } from "../../tide/task-form"
import { clockTime, dayOfMonth, length, monthName, span, timerText, weekday } from "../../tide/time"
import { Card } from "./card"
import { CommandLine, type CommandLineHandle } from "./command-line"
import { COMMANDS } from "./commands"
import { Shape } from "./shape"
import { COLUMNS, hoursMinutes, ROWS } from "./slots"
import { WeekPile } from "./week-pile"

import styles from "./punch.module.css"

export function PunchVision() {
  return <Stage className={styles["ground"]} render={(live) => <Punch live={live} />} />
}

const within = (box: DOMRect | undefined, x: number, y: number) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

function Punch({ live }: { readonly live: boolean }) {
  const tide = useTide(live)
  const editor = useEditor()
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const [view, setView] = useState<"day" | "week">("day")
  const matrix = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const line = useRef<CommandLineHandle>(null)

  const placement = usePlacement({
    tide,
    strict: true,
    minuteAt: (x, y) => {
      const box = matrix.current?.getBoundingClientRect()
      if (box === undefined || !within(box, x, y)) return null
      const row = Math.min(ROWS - 1, Math.floor(((y - box.top) / box.height) * ROWS))
      const column = Math.floor(((x - box.left) / box.width) * COLUMNS)
      return DAY_START + row * 60 + Math.min(COLUMNS - 1, column) * STEP
    },
    pileAt: (x, y) => within(queue.current?.getBoundingClientRect(), x, y),
  })
  const { draft } = placement

  /** Scrolls the page only when an hour of the card is out of sight. */
  const bring = (minute: number, below: number, behavior: ScrollBehavior) => {
    if (matrix.current === null) return
    const box = matrix.current.getBoundingClientRect()
    const y = box.top + ((minute - DAY_START) / 60 / ROWS) * box.height
    if (y < 96 || y > window.innerHeight - below)
      window.scrollBy({ top: y - window.innerHeight * 0.4, behavior })
  }
  const [openedAt] = useState(tide.now)
  useEffect(() => {
    if (live) bring(openedAt, 110, "instant")
  }, [live, openedAt])
  const movedTo = draft?.by === "keys" ? draft.start : null
  useEffect(() => {
    if (movedTo !== null) bring(movedTo, 220, scrollBehavior())
  }, [movedTo])

  const { totals, timed, selected } = tide
  const subject = timed ?? selected
  const date = `${weekday(tide.today).slice(0, 3)} ${dayOfMonth(tide.today)} ${monthName(tide.today).slice(0, 3)}`

  return (
    <div
      ref={setRoot}
      className={styles["page"]}
      data-view={view}
      data-placing={draft?.by === "keys" ? "" : undefined}
    >
      <header className={styles["top"]}>
        <Link href="/" prefetch={false} className={styles["brand"]}>
          Tide
        </Link>
        <CommandLine ref={line} tide={tide} show={setView} />
        <nav className={styles["views"]} aria-label="Views">
          {(["day", "week"] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-current={view === id ? "page" : undefined}
              onClick={() => setView(id)}
            >
              {id === "day" ? "Day" : "Week"}
            </button>
          ))}
        </nav>
      </header>

      <section className={styles["masthead"]} aria-labelledby="punch-date">
        <h1 id="punch-date">{date}</h1>
        <dl>
          <div>
            <dt>Planned</dt>
            <dd>{hoursMinutes(totals.planned)}</dd>
          </div>
          <div>
            <dt>Punched</dt>
            <dd>{hoursMinutes(totals.focused / 60)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done}/{totals.count}
            </dd>
          </div>
        </dl>
      </section>

      {view === "week" ? (
        <WeekPile today={tide.today} />
      ) : (
        <main className={styles["main"]}>
          <div className={styles["left"]}>
            <section
              ref={queue}
              className={styles["queue"]}
              aria-labelledby="punch-queue"
              data-target={draft?.overPile && draft.task.start !== null ? "" : undefined}
            >
              <div className={styles["bar"]}>
                <h2 id="punch-queue">Queue</h2>
                <button type="button" onClick={editor.add}>
                  <IconPlus aria-hidden="true" size={18} stroke={3} /> Add
                </button>
              </div>
              {tide.waiting.length === 0 ? (
                <p className={styles["note"]}>
                  Queue empty. Drag a task here to take it off the card.
                </p>
              ) : (
                <ul>
                  {tide.waiting.map((task) => (
                    <li
                      key={task.id}
                      data-selected={selected?.id === task.id ? "" : undefined}
                      data-moving={draft?.task.id === task.id ? "" : undefined}
                      data-done={task.done ? "" : undefined}
                      onPointerDown={(event) => placement.carry(event, task)}
                    >
                      <button
                        type="button"
                        className={styles["job"]}
                        aria-pressed={selected?.id === task.id}
                        onClick={() => tide.select(task.id)}
                      >
                        <Shape category={task.category} />
                        <span>
                          <strong>{task.title}</strong>
                          <small>{length(task.duration)}</small>
                        </span>
                      </button>
                      <button
                        type="button"
                        className={styles["grip"]}
                        data-grip=""
                        data-lift={task.id}
                        aria-label={`Punch ${task.title} into the card`}
                        onClick={() => placement.lift(task)}
                      >
                        <IconGripVertical aria-hidden="true" size={18} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles["commands"]} aria-labelledby="punch-commands">
              <div className={styles["bar"]}>
                <h2 id="punch-commands">Commands</h2>
              </div>
              <ul>
                {COMMANDS.map((command) => (
                  <li key={command.name}>
                    <button type="button" onClick={() => line.current?.write(command.writes)}>
                      <b>{command.name}</b> {command.rest}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
          <Card ref={matrix} tide={tide} placement={placement} />
          <div className={styles["side"]}>
            <TimerPanel tide={tide} task={subject} />
            <SelectedPanel tide={tide} editor={editor} placement={placement} />
          </div>
        </main>
      )}

      {subject === undefined || view === "week" ? null : (
        <section className={styles["dock"]} aria-label="Timer at hand">
          <strong>{subject.title}</strong>
          <span>{timerText(tide.remainingOf(subject))}</span>
          <button
            type="button"
            aria-label={tide.timer?.running ? "Pause the timer" : "Start the timer"}
            onClick={() => (tide.timer?.running ? tide.pause() : tide.start(subject))}
          >
            {tide.timer?.running ? (
              <IconPlayerPauseFilled aria-hidden="true" size={20} />
            ) : (
              <IconPlayerPlayFilled aria-hidden="true" size={20} />
            )}
          </button>
        </section>
      )}

      <PlacingBar
        placement={placement}
        className={styles["placing"]}
        backLabel="To queue"
        dropLabel="Punch it in"
        earlier="Earlier"
        later="Later"
      />
      {draft?.by === "pointer" ? (
        <div ref={placement.ghost} className={styles["ghost"]} aria-hidden="true">
          <Shape category={draft.task.category} />
          <strong>{draft.task.title}</strong>
          {draft.task.duration / STEP} slots
        </div>
      ) : null}
      <TaskDialog
        tide={tide}
        editor={editor}
        container={root}
        theme={styles["form"]}
        mark={(category) => <Shape category={category} />}
        lengths="steps"
        unscheduled="In the queue"
      />
      <Messages tide={tide} container={root} />
    </div>
  )
}

/** The timer: the time left, and the task's slots, each a block of fifteen minutes to punch. */
function TimerPanel({ tide, task }: { readonly tide: Tide; readonly task: Task | undefined }) {
  const { timer } = tide
  if (task === undefined)
    return (
      <section className={styles["timer"]} aria-labelledby="punch-timer">
        <div className={styles["bar"]}>
          <h2 id="punch-timer">Timer</h2>
        </div>
        <p className={styles["note"]}>Select a task on the card or in the queue to time it.</p>
      </section>
    )
  const remaining = tide.remainingOf(task)
  const text = timerText(remaining)
  const minutes = Math.floor(tide.focusedOn(task) / 60)
  const slots = task.duration / STEP
  const punched = Math.min(slots, Math.floor(minutes / STEP))
  return (
    <section className={styles["timer"]} aria-labelledby="punch-timer">
      <div className={styles["bar"]} data-running={timer?.running ? "" : undefined}>
        <h2 id="punch-timer">Timer</h2>
        <span>{timer === null ? "Ready" : timer.running ? "Punching" : "Paused"}</span>
      </div>
      <div className={styles["clock"]}>
        <p
          role="timer"
          aria-label={`${text} ${remaining < 0 ? "over the plan" : "left"}`}
          style={{ "--chars": text.length } as CSSProperties}
        >
          {text}
        </p>
        <h3>{task.title}</h3>
      </div>
      <div className={styles["tally"]}>
        <p>
          <strong>
            {punched}/{slots}
          </strong>{" "}
          slots punched
        </p>
        <div aria-hidden="true">
          {Array.from({ length: slots }, (_, slot) => (
            <span key={slot} data-full={slot < punched ? "" : undefined}>
              {Array.from({ length: STEP }, (__, minute) => (
                <i key={minute} data-out={slot * STEP + minute < minutes ? "" : undefined} />
              ))}
            </span>
          ))}
        </div>
      </div>
      <div className={styles["controls"]}>
        {timer?.running ? (
          <button type="button" className={styles["go"]} onClick={tide.pause}>
            <IconPlayerPauseFilled aria-hidden="true" size={20} /> Pause
          </button>
        ) : (
          <button type="button" className={styles["go"]} onClick={() => tide.start(task)}>
            <IconPlayerPlayFilled aria-hidden="true" size={20} />
            {timer === null ? "Start" : "Resume"}
          </button>
        )}
        <button type="button" disabled={timer === null} onClick={tide.stop}>
          <IconPlayerStopFilled aria-hidden="true" size={20} /> Stop
        </button>
      </div>
    </section>
  )
}

interface SelectedPanelProps {
  readonly tide: Tide
  readonly editor: Editor
  readonly placement: Placement
}

function SelectedPanel({ tide, editor, placement }: SelectedPanelProps) {
  const task = tide.selected
  return (
    <section className={styles["selected"]} aria-labelledby="punch-selected">
      <div className={styles["bar"]}>
        <h2 id="punch-selected">Selected</h2>
      </div>
      {task === undefined ? (
        <p className={styles["note"]}>Nothing selected.</p>
      ) : (
        <>
          <h3>{task.title}</h3>
          <p className={styles["facts"]}>
            <Shape category={task.category} /> {categoryName(task.category)}
            <span>
              {task.start === null ? length(task.duration) : span(task.start, task.duration)}
            </span>
          </p>
          <div className={styles["actions"]}>
            {tide.timed === undefined || tide.timed.id === task.id ? null : (
              <button type="button" onClick={() => tide.start(task)}>
                <IconPlayerPlayFilled aria-hidden="true" size={18} /> Time this
              </button>
            )}
            <button type="button" onClick={() => tide.toggle(task)}>
              <IconCheck aria-hidden="true" size={18} stroke={3} /> {task.done ? "Reopen" : "Done"}
            </button>
            <button type="button" onClick={() => placement.lift(task)}>
              <IconArrowsMove aria-hidden="true" size={18} />
              {task.start === null ? "Punch in" : "Move"}
            </button>
            {task.start === null ? null : (
              <button type="button" onClick={() => tide.place(task, null)}>
                <IconArrowBackUp aria-hidden="true" size={18} /> To queue
              </button>
            )}
            <button type="button" onClick={() => editor.edit(task)}>
              <IconPencil aria-hidden="true" size={18} /> Edit
            </button>
            <button type="button" onClick={() => tide.remove(task)}>
              <IconTrash aria-hidden="true" size={18} /> Remove
            </button>
          </div>
        </>
      )}
      <p className={styles["next"]}>
        {tide.next === undefined
          ? "Nothing else on the card"
          : `Next ${clockTime(tide.next.start ?? 0)} ${tide.next.title}`}
      </p>
    </section>
  )
}
