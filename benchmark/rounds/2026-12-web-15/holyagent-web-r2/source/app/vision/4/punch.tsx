"use client"

import {
  IconCalendarPlus,
  IconCards,
  IconGridDots,
  IconPlayerPlayFilled,
  IconPlus,
  IconStack3,
  IconStopwatch,
} from "@tabler/icons-react"
import { useRef, useState } from "react"

import { CATEGORY_NAMES, DAY_START, HOURS, SLOT, type Task, TODAY } from "../../tide/data"
import { cx, duration, spanOf, timer } from "../../tide/format"
import { focusSoon, useFlip, usePlanner, usePreviewInView, useTaskDrag } from "../../tide/hooks"
import {
  actionsOf,
  IconButton,
  Placing,
  STEPS,
  TIMER_BUTTON,
  TimerControls,
} from "../../tide/parts"
import { focusTaskOf, remainingOf, totalsOf, waitingOf, weekOf } from "../../tide/planner"
import { TaskDialog, useEditor } from "../../tide/task-dialog"
import { Card, Hole } from "./card"
import { CommandLine } from "./command-line"
import { COMMANDS, type View } from "./commands"
import { Shape } from "./shape"
import { Week } from "./week"

import base from "../../tide/base.module.css"
import styles from "./punch.module.css"

const VIEWS = [
  { id: "card", name: "Card", icon: IconGridDots },
  { id: "queue", name: "Queue", icon: IconStack3 },
  { id: "timer", name: "Timer", icon: IconStopwatch },
  { id: "week", name: "Week", icon: IconCards },
] as const

/** On the card an hour is a row, so the keys up and down move a task by a whole one. */
const CARD_STEPS = { ...STEPS, ArrowDown: 60, ArrowUp: -60 }

/** The day as a punch card, driven by pointing or from a command line. */
export const Punch = () => {
  const { planner, state } = usePlanner()
  const editor = useEditor()
  const [view, setView] = useState<View>("card")
  const [line, setLine] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  useFlip(planner, state.tasks, { duration: 130, easing: "steps(3, end)" })
  usePreviewInView(state)
  const { dragged, ghost, begin } = useTaskDrag({
    planner,
    minuteAt: ({ x, y }) => {
      const box = body.current?.getBoundingClientRect()
      if (box === undefined || x < box.left || x >= box.right || y < box.top || y >= box.bottom)
        return null
      const row = Math.floor(((y - box.top) / box.height) * HOURS.length)
      const quarter = Math.floor(((x - box.left) / box.width) * 4)
      return DAY_START + row * 60 + quarter * SLOT
    },
    isShelf: ({ x, y }) => {
      const box = queue.current?.getBoundingClientRect()
      return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
    },
    onBegin: (task) => {
      if (task.start === null) setView("card")
    },
    onTap: (task) => planner.select(task.id),
  })

  const waiting = waitingOf(state.tasks)
  const focus = focusTaskOf(state)
  const running = state.tasks.find((task) => task.id === state.timer?.taskId)
  const lifted = state.tasks.find((task) => task.id === dragged?.id)
  const today = totalsOf(weekOf(state.tasks).slice(-1))
  const slots = (minutes: number) => Math.floor(minutes / SLOT)
  const actions = (task: Task) =>
    actionsOf(planner, state, task, {
      edit: editor.edit,
      shelf: "queue",
      show: (part) => setView(part === "timeline" ? "card" : "timer"),
    })

  return (
    <div className={cx(base.app, styles.root)} data-view={view}>
      <CommandLine
        planner={planner}
        state={state}
        input={input}
        value={line}
        onValueChange={setLine}
        onShow={setView}
      />

      <header className={styles.header}>
        <h1>
          {TODAY.weekday.slice(0, 3)}
          <span className={base.hidden}>{TODAY.weekday.slice(3)}</span> {TODAY.day}{" "}
          <span>{TODAY.month}</span>
        </h1>
        <dl className={styles.totals}>
          <div>
            <dt>Slots planned</dt>
            <dd>{slots(today.planned)}</dd>
          </div>
          <div data-hot="">
            <dt>Slots punched</dt>
            <dd>{slots(today.focused)}</dd>
          </div>
          <div>
            <dt>Tasks done</dt>
            <dd>
              {today.done}/{today.count}
            </dd>
          </div>
        </dl>
        <nav aria-label="Views" className={styles.nav}>
          {VIEWS.map(({ id, name, icon: Icon }) => (
            <button
              key={id}
              type="button"
              data-view={id}
              aria-current={view === id ? "page" : undefined}
              onClick={() => setView(id)}
            >
              <Icon size={20} stroke={2.25} aria-hidden="true" />
              {id === "timer" && running !== undefined ? (
                <>
                  <span className={base.hidden}>Timer</span>
                  <span className={styles.ticking}>{timer(remainingOf(running))}</span>
                </>
              ) : (
                name
              )}
            </button>
          ))}
          <button type="button" className={styles.add} onClick={editor.add}>
            <IconPlus size={20} stroke={3} aria-hidden="true" />
            Add task
          </button>
        </nav>
      </header>

      <main className={styles.main}>
        <section ref={queue} className={cx(styles.frame, styles.queue)} aria-labelledby="p-queue">
          <h2 id="p-queue" className={styles.frameTitle}>
            Queue <span>{waiting.length}</span>
          </h2>
          {waiting.length === 0 ? (
            <p className={styles.empty}>The queue is empty. Type add and a name to fill it.</p>
          ) : (
            <ul className={styles.waiting}>
              {waiting.map((task) => (
                <li
                  key={task.id}
                  data-flip={task.id}
                  data-done={task.done ? "" : undefined}
                  data-lifted={dragged?.id === task.id ? "" : undefined}
                  onPointerDown={(event) => begin(event, task)}
                >
                  <button
                    type="button"
                    data-task={task.id}
                    aria-pressed={state.selected === task.id}
                    onClick={() => planner.select(task.id)}
                  >
                    <span className={styles.taskName}>{task.title}</span>
                    <span className={styles.mono}>
                      <Shape category={task.category} size={12} />
                      <span>
                        <span className={base.hidden}>{CATEGORY_NAMES[task.category]}, </span>
                        {task.done ? "done" : duration(task.minutes)}
                      </span>
                    </span>
                  </button>
                  <IconButton
                    data-nodrag=""
                    name={`Schedule ${task.title}`}
                    styles={styles}
                    onClick={() => {
                      setView("card")
                      planner.beginPlacing(task.id)
                    }}
                  >
                    <IconCalendarPlus size={20} stroke={2} aria-hidden="true" />
                  </IconButton>
                  <IconButton
                    data-nodrag=""
                    name={`Start focus on ${task.title}`}
                    styles={styles}
                    onClick={() => {
                      planner.startFocus(task.id)
                      setView("timer")
                      focusSoon(TIMER_BUTTON)
                    }}
                  >
                    <IconPlayerPlayFilled size={18} aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
          <h2 className={styles.frameTitle}>Commands</h2>
          <ul className={styles.commands}>
            {COMMANDS.map(({ verb, example }) => (
              <li key={verb}>
                <button
                  type="button"
                  onClick={() => {
                    setLine(example)
                    input.current?.focus()
                  }}
                >
                  {example}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className={cx(styles.frame, styles.cardFrame)} aria-label="Card of the day">
          <Card planner={planner} state={state} body={body} begin={begin} draggedId={dragged?.id} />
          <Placing planner={planner} state={state} styles={styles} steps={CARD_STEPS} />
        </section>

        <section className={cx(styles.frame, styles.timer)} aria-labelledby="p-timer">
          <h2 id="p-timer" className={styles.frameTitle}>
            Timer{" "}
            <span>
              {state.timer === null ? "ready" : state.timer.running ? "running" : "paused"}
            </span>
          </h2>
          {focus === null ? (
            <p className={styles.empty}>Every task is done. Add one to focus on it.</p>
          ) : (
            <div
              className={styles.timerBody}
              data-running={state.timer?.running === true ? "" : undefined}
            >
              <p className={styles.numerals} role="timer" aria-label="Time left">
                {timer(remainingOf(focus))}
              </p>
              <p className={styles.focusName}>{focus.title}</p>
              <p className={styles.mono}>
                <Shape category={focus.category} />
                <span>{CATEGORY_NAMES[focus.category]}</span>
                <span className={styles.span}>
                  {focus.start === null ? "in the queue" : spanOf(focus.start, focus.minutes)}
                </span>
              </p>
              <div className={styles.strip} aria-hidden="true">
                {Array.from({ length: slots(focus.minutes) }, (_, index) => (
                  <Hole key={index} index={index} focused={focus.focused} />
                ))}
              </div>
              <p className={styles.count}>
                <strong>
                  {slots(focus.focused / 60)}/{slots(focus.minutes)}
                </strong>{" "}
                slots punched
              </p>
              <TimerControls planner={planner} state={state} task={focus} styles={styles} />
              <ul className={styles.taskActions}>
                {actions(focus)
                  .filter(({ name }) => !["Mark done", "Reopen", "Start focus"].includes(name))
                  .map(({ name, icon: Icon, run: act }) => (
                    <li key={name}>
                      <button type="button" onClick={act}>
                        <Icon size={18} stroke={2.25} aria-hidden="true" />
                        {name}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </section>

        {view === "week" && <Week tasks={state.tasks} />}
      </main>

      {dragged !== null && lifted !== undefined && (
        <div
          ref={ghost}
          data-ghost={lifted.id}
          className={cx(base.ghost, styles.ghost)}
          style={{
            left: dragged.at.x + dragged.grip.x + 12,
            top: dragged.at.y + dragged.grip.y + 12,
          }}
          aria-hidden="true"
        >
          <Shape category={lifted.category} />
          <span className={styles.taskName}>{lifted.title}</span>
        </div>
      )}

      <TaskDialog
        planner={planner}
        tasks={state.tasks}
        editor={editor}
        styles={styles}
        mark={(category) => <Shape category={category} />}
      />
    </div>
  )
}
