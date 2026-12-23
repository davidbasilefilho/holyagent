"use client"

import { Switch } from "@base-ui/react/switch"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconGripVertical,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
} from "@tabler/icons-react"
import { type CSSProperties, type RefObject, type SubmitEvent, useRef, useState } from "react"

import { changeView } from "../../../tide/change-view"
import { categoryName, TODAY, WEEK_RANGE, WEEK_TOTALS } from "../../../tide/data"
import { Digits } from "../../../tide/digits"
import { Notices } from "../../../tide/notices"
import { type Planner, usePlanner } from "../../../tide/planner"
import { TaskEditor } from "../../../tide/task-editor"
import { countdown, DAY_END, DAY_START, duration, HOURS, SLOT, span } from "../../../tide/time"
import { Tip } from "../../../tide/tip"
import { useTaskDrag } from "../../../tide/use-task-drag"
import { Card, punchedOf, slotsOf } from "./card"
import { COMMANDS, runCommand } from "./commands"
import { Shape } from "./shape"
import { WEEK_PUNCHED, WeekPile } from "./week-pile"

import styles from "./punch.module.css"

type Drag = ReturnType<typeof useTaskDrag>

/** Vision 4: the day as a punch card that can be driven from a command line. */
export function Punch() {
  const planner = usePlanner()
  const [view, setView] = useState<"day" | "week">("day")
  const [line, setLine] = useState("")
  const [answer, setAnswer] = useState("Type a command, or drag a task onto the card.")
  const [past, setPast] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const slots = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)

  const drag = useTaskDrag({
    planner,
    home: queue,
    locate: (x, y) => {
      const rect = slots.current?.getBoundingClientRect()
      if (rect === undefined || rect.width === 0) return null
      if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) return null
      const row = Math.floor(((y - rect.top) / rect.height) * HOURS.length)
      const column = Math.floor(((x - rect.left) / rect.width) * 4)
      return Math.min(DAY_END - SLOT, DAY_START + row * 60 + column * SLOT)
    },
  })

  const show = (next: "day" | "week") => {
    if (next !== view) changeView(() => setView(next))
  }
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setAnswer(runCommand(planner, line, show))
    if (line.trim() !== "") setPast([line, ...past])
    setBack(0)
    setLine("")
  }
  const recall = (step: number) => {
    const next = Math.min(past.length, Math.max(0, back + step))
    setBack(next)
    setLine(next === 0 ? "" : (past[next - 1] ?? ""))
  }

  const { scheduled, totals, timerTask, running } = planner
  const punched = scheduled.reduce(
    (sum, task) => sum + (task.done ? slotsOf(task.minutes) : punchedOf(task.focused)),
    0,
  )

  return (
    <div className={styles.page} data-vision="4" data-view={view}>
      <form className={styles.line} onSubmit={submit}>
        <label htmlFor="command">Command</label>
        <input
          id="command"
          ref={input}
          value={line}
          onChange={(event) => setLine(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
            event.preventDefault()
            recall(event.key === "ArrowUp" ? 1 : -1)
          }}
          placeholder="add call Ana 30m 16:00"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        <button type="submit">Run</button>
        <output htmlFor="command">{answer}</output>
        {timerTask === undefined ? null : (
          <Tip
            label={`${running ? "Pause" : "Resume"} ${countdown(timerTask.minutes - timerTask.focused)}`}
            className={styles.lineTimer}
            popup={styles.tip}
            side="bottom"
            onClick={() => (running ? planner.pause() : planner.start(timerTask.id))}
          >
            {running ? <IconPlayerPauseFilled size={14} /> : <IconPlayerPlayFilled size={14} />}
            {countdown(timerTask.minutes - timerTask.focused)}
          </Tip>
        )}
      </form>

      <header className={styles.head}>
        <h1>
          {view === "week" ? `Week ${WEEK_RANGE}` : `${TODAY.weekday} ${TODAY.day} ${TODAY.month}`}
        </h1>
        <dl>
          <div>
            <dt>Planned</dt>
            <dd>
              {slotsOf(view === "week" ? WEEK_TOTALS.planned : totals.planned)} <small>slots</small>
            </dd>
          </div>
          <div>
            <dt>Punched</dt>
            <dd>
              {view === "week" ? WEEK_PUNCHED : punched} <small>slots</small>
            </dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {view === "week" ? WEEK_TOTALS.done : totals.done}{" "}
              <small>of {view === "week" ? WEEK_TOTALS.tasks : totals.tasks}</small>
            </dd>
          </div>
        </dl>
        <ToggleGroup
          className={styles.views}
          aria-label="View"
          value={[view]}
          onValueChange={([next]) => next !== undefined && show(next === "week" ? "week" : "day")}
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
      </header>

      {view === "week" ? (
        <WeekPile />
      ) : (
        <main className={styles.day}>
          <Queue planner={planner} drag={drag} home={queue} />
          <section className={styles.commands} aria-labelledby="commands-title">
            <h2 id="commands-title">Commands</h2>
            <ul>
              {COMMANDS.map(({ usage, what, fill }) => (
                <li key={usage}>
                  <button
                    type="button"
                    onClick={() => {
                      setLine(fill)
                      input.current?.focus()
                    }}
                  >
                    <code>{usage}</code>
                    <span>{what}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <Card planner={planner} drag={drag} slots={slots} />
          <Timer planner={planner} />
          <Chosen planner={planner} />
        </main>
      )}

      {drag.task === undefined ? null : (
        <div className={styles.ghost} ref={drag.ghost} aria-hidden="true">
          <Shape category={drag.task.category} />
          {drag.task.title}
          <span>{drag.overHome ? "to the queue" : `${slotsOf(drag.task.minutes)} slots`}</span>
        </div>
      )}
      <TaskEditor
        planner={planner}
        styles={styles}
        mark={(category) => <Shape category={category} size={16} />}
        size={(minutes) => (
          <span className={styles.sizeSlots}>
            {Array.from({ length: slotsOf(minutes) }, (_, index) => (
              <i key={index} />
            ))}
          </span>
        )}
      />
      <Notices planner={planner} styles={styles} />
    </div>
  )
}

function Queue({
  planner,
  drag,
  home,
}: {
  readonly planner: Planner
  readonly drag: Drag
  readonly home: RefObject<HTMLElement | null>
}) {
  return (
    <section
      ref={home}
      className={styles.queue}
      aria-labelledby="queue-title"
      data-target={drag.overHome ? "" : undefined}
    >
      <div className={styles.panelHead}>
        <h2 id="queue-title">Queue</h2>
        <button type="button" onClick={planner.add}>
          <IconPlus size={16} stroke={3} aria-hidden="true" />
          Add task
        </button>
      </div>
      {planner.waiting.length === 0 ? (
        <p className={styles.empty}>The queue is empty. All of it is on the card.</p>
      ) : (
        <ul>
          {planner.waiting.map((task) => (
            <li
              key={task.id}
              className={styles.queued}
              data-held={drag.task?.id === task.id ? "" : undefined}
              data-selected={planner.selectedId === task.id ? "" : undefined}
              onPointerDown={(event) => drag.grab(event, task)}
            >
              <span
                className={styles.grip}
                data-grip=""
                onPointerDown={(event) => {
                  event.stopPropagation()
                  drag.grab(event, task)
                }}
              >
                <IconGripVertical size={16} stroke={2.5} aria-hidden="true" />
              </span>
              <button
                type="button"
                className={styles.queuedName}
                data-task={task.id}
                data-done={task.done ? "" : undefined}
                aria-pressed={planner.selectedId === task.id}
                onClick={() => planner.select(task.id)}
              >
                <strong>{task.title}</strong>
                <span>
                  <Shape category={task.category} size={11} />
                  <span className="unseen">{categoryName(task.category)}, </span>
                  {slotsOf(task.minutes)} {task.minutes === SLOT ? "slot" : "slots"}
                </span>
              </button>
              <button
                type="button"
                className={styles.queuedPunch}
                aria-label={`Schedule ${task.title}: punch`}
                onClick={() => planner.beginPlacing(task.id)}
              >
                Punch
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Timer({ planner }: { readonly planner: Planner }) {
  const { focus: task, timer, running, preview, conflict } = planner
  const status = timer?.status
  if (preview?.via === "keys")
    return (
      <fieldset className={styles.timer} aria-label="Place the task">
        <h2 className={styles.timerTask}>{planner.previewTask?.title}</h2>
        <p className={styles.timerBig}>
          <Digits
            value={`${String(Math.floor(preview.start / 60)).padStart(2, "0")}:${String(preview.start % 60).padStart(2, "0")}`}
          />
        </p>
        <p className={styles.timerNote}>
          {conflict === undefined ? "These slots are free." : `Taken by ${conflict.title}.`}
        </p>
        <div className={styles.controls}>
          <button type="button" onClick={() => planner.nudge(-SLOT)}>
            Earlier
          </button>
          <button type="button" onClick={() => planner.nudge(SLOT)}>
            Later
          </button>
          <button
            type="button"
            className={styles.strong}
            disabled={conflict !== undefined}
            onClick={planner.confirm}
          >
            Punch here
          </button>
          <button type="button" onClick={planner.cancel}>
            Cancel
          </button>
        </div>
      </fieldset>
    )
  if (task === undefined)
    return (
      <section className={styles.timer} aria-labelledby="timer-title">
        <h2 id="timer-title" className={styles.timerTask}>
          Focus
        </h2>
        <p className={styles.empty}>Select a task to punch its slots.</p>
      </section>
    )
  const punched = task.done ? slotsOf(task.minutes) : punchedOf(task.focused)
  return (
    <section
      className={styles.timer}
      aria-labelledby="timer-title"
      data-running={running ? "" : undefined}
    >
      <div className={styles.timerTop}>
        <h2 id="timer-title" className={styles.timerTask}>
          <span className="unseen">Focus: </span>
          {task.title}
        </h2>
        <label className={styles.fast} htmlFor="fast-clock">
          Fast clock 60×
          <Switch.Root
            id="fast-clock"
            className={styles.switch}
            checked={planner.fast}
            onCheckedChange={planner.setFast}
          >
            <Switch.Thumb className={styles.thumb} />
          </Switch.Root>
        </label>
      </div>
      <div
        className={styles.timerBig}
        role="timer"
        aria-label="Time left"
        data-long={task.minutes - task.focused > 99 ? "" : undefined}
      >
        <Digits value={countdown(task.minutes - task.focused)} />
      </div>
      <div className={styles.punches} aria-hidden="true">
        {Array.from({ length: slotsOf(task.minutes) }, (_, index) => (
          <i
            key={index}
            data-punched={index < punched ? "" : undefined}
            data-next={running && index === punched ? "" : undefined}
            style={
              {
                "--part": Math.max(0, Math.min(1, task.focused / SLOT - index)),
              } as CSSProperties
            }
          />
        ))}
      </div>
      <p className={styles.timerNote}>
        {punched} of {slotsOf(task.minutes)} slots punched
      </p>
      <div className={styles.controls}>
        {status === "finished" ? (
          <>
            <button
              type="button"
              className={styles.strong}
              onClick={() => planner.toggleDone(task.id)}
            >
              Mark done
            </button>
            <button type="button" onClick={() => planner.extend(task.id)}>
              Add 15 min
            </button>
          </>
        ) : (
          <>
            {running ? (
              <button type="button" className={styles.strong} onClick={planner.pause}>
                Pause
              </button>
            ) : (
              <button
                type="button"
                className={styles.strong}
                disabled={task.done}
                onClick={() => planner.start(task.id)}
              >
                {status === "paused" ? "Resume" : "Start focus"}
              </button>
            )}
            <button type="button" disabled={status === undefined} onClick={planner.stop}>
              Stop
            </button>
          </>
        )}
      </div>
    </section>
  )
}

function Chosen({ planner }: { readonly planner: Planner }) {
  const { selected: task, timerTask } = planner
  if (task === undefined)
    return (
      <section className={styles.chosen} aria-labelledby="chosen-title">
        <h2 id="chosen-title">Selected</h2>
        <p className={styles.empty}>Nothing is selected.</p>
      </section>
    )
  return (
    <section className={styles.chosen} aria-labelledby="chosen-title">
      <h2 id="chosen-title">Selected</h2>
      <p className={styles.chosenName}>{task.title}</p>
      <dl>
        <dt>Kind</dt>
        <dd>
          <Shape category={task.category} size={12} /> {categoryName(task.category)}
        </dd>
        <dt>Time</dt>
        <dd>{task.start === null ? "In the queue" : span(task.start, task.minutes)}</dd>
        <dt>Length</dt>
        <dd>{duration(task.minutes)}</dd>
      </dl>
      <div className={styles.chosenActions}>
        {timerTask === undefined || timerTask.id === task.id || task.done ? null : (
          <button type="button" onClick={() => planner.start(task.id)}>
            Focus on this
          </button>
        )}
        <button type="button" onClick={() => planner.toggleDone(task.id)}>
          {task.done ? "Not done" : "Mark done"}
        </button>
        <button type="button" onClick={() => planner.beginPlacing(task.id)}>
          {task.start === null ? "Schedule" : "Move"}
        </button>
        <button type="button" onClick={() => planner.edit(task.id)}>
          Edit
        </button>
        {task.start === null ? null : (
          <button type="button" onClick={() => planner.unschedule(task.id)}>
            To the queue
          </button>
        )}
        <button type="button" onClick={() => planner.remove(task.id)}>
          Remove
        </button>
      </div>
    </section>
  )
}
