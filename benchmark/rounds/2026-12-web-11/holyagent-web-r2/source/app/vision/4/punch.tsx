"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react"

import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  type Opening,
  STEP,
  type Task,
} from "../../tide/data"
import { type Point, type Spot, useDrag } from "../../tide/drag"
import { Messages, PlacingBar, TaskDialog } from "../../tide/parts"
import { type Planner, useOpening, usePlanner } from "../../tide/planner"
import { dayTotals, nearestFree } from "../../tide/store"
import { countdown, dateParts, hours, lastWeek, length, span } from "../../tide/time"
import { Card, Shape } from "./card"
import { COMMANDS, type Reply, run } from "./commands"
import { Pile } from "./pile"

import css from "./punch.module.css"

const mark = (category: CategoryId) => <Shape category={category} />

function CommandLine({
  planner,
  line,
  setLine,
  show,
}: {
  readonly planner: Planner
  readonly line: string
  readonly setLine: (line: string) => void
  readonly show: (view: "day" | "week") => void
}) {
  const [reply, setReply] = useState<Reply | null>(null)
  const [past, setPast] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (line.trim() === "") return
    const answer = run(planner, line, show)
    setReply(answer)
    if (!answer.ok) return
    setPast([...past, line])
    setBack(0)
    setLine("")
  }
  const recall = (event: KeyboardEvent) => {
    if (event.key === "Escape") setLine("")
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
    event.preventDefault()
    const next = Math.min(past.length, Math.max(0, back + (event.key === "ArrowUp" ? 1 : -1)))
    setBack(next)
    setLine(next === 0 ? "" : (past[past.length - next] ?? ""))
  }

  return (
    <form className={css["command"]} onSubmit={submit}>
      <label htmlFor="punch-command">
        <span aria-hidden="true">&gt;</span>
        <span className="sr-only">Command</span>
      </label>
      <input
        id="punch-command"
        value={line}
        onChange={(event) => setLine(event.target.value)}
        onKeyDown={recall}
        placeholder="add Call the bank 30m at 16:00"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-describedby="punch-reply"
      />
      <output id="punch-reply" data-bad={reply?.ok === false || undefined}>
        {reply?.text ?? "Type a command and press Enter"}
      </output>
      <button type="submit">Run</button>
    </form>
  )
}

function TimerPanel({ planner }: { readonly planner: Planner }) {
  const { focusTask: task, status } = planner
  const running = status === "running"
  const slots = task === undefined ? 0 : task.minutes / STEP
  const minutes = task === undefined ? 0 : Math.floor(task.focused / 60)
  const punched = Math.min(slots, Math.floor(minutes / STEP))
  return (
    <section
      className={css["timer"]}
      data-running={running || undefined}
      aria-labelledby="punch-timer"
    >
      <h2 id="punch-timer">{running ? "Running" : status === "paused" ? "Held" : "Timer"}</h2>
      {task === undefined ? (
        <p>Pick a task from the queue or the card.</p>
      ) : (
        <>
          <p className={css["timerTask"]}>{task.title}</p>
          <p className={css["digits"]} role="timer" aria-label="Time left">
            {countdown(task.minutes * 60 - task.focused)}
          </p>
          <div className={css["strip"]} aria-hidden="true">
            {Array.from({ length: slots }, (_, index) => index).map((index) => (
              <span key={index}>
                <span
                  style={{
                    width: `${(Math.min(STEP, Math.max(0, minutes - index * STEP)) / STEP) * 100}%`,
                  }}
                />
              </span>
            ))}
          </div>
          <p>
            {punched} of {slots} slots punched
          </p>
          <div className={css["pair"]}>
            <button
              type="button"
              className={css["go"]}
              data-focus-start=""
              onClick={() => (running ? planner.pause() : planner.start(task.id))}
            >
              {running ? "Pause" : status === "paused" ? "Go on" : "Start"}
            </button>
            {status === "idle" ? null : (
              <button type="button" className={css["halt"]} onClick={planner.stop}>
                Stop
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function SelectedPanel({
  planner,
  number,
}: {
  readonly planner: Planner
  readonly number: string
}) {
  const { selected: task, focusTask } = planner
  return (
    <section className={css["selected"]} aria-labelledby="punch-selected">
      <h2 id="punch-selected">Selected</h2>
      {planner.placing !== null ? (
        <PlacingBar planner={planner} />
      ) : task === undefined ? (
        <p>Pick a task from the queue or the card to change it.</p>
      ) : (
        <>
          <p className={css["selectedTitle"]}>
            <Shape category={task.category} /> <span className={css["mono"]}>{number}</span>{" "}
            {task.title}
          </p>
          <dl>
            <div>
              <dt>Kind</dt>
              <dd>{categoryName(task.category)}</dd>
            </div>
            <div>
              <dt>Slots</dt>
              <dd>{task.start === null ? "In the queue" : span(task.start, task.minutes)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>
                {length(Math.floor(task.focused / 60))} of {length(task.minutes)}
              </dd>
            </div>
          </dl>
          <div className={css["keys"]}>
            {focusTask?.id === task.id ? null : (
              <button type="button" onClick={() => planner.start(task.id)}>
                Start this
              </button>
            )}
            <button type="button" onClick={() => planner.toggle(task.id)}>
              {task.done ? "Reopen" : "Done"}
            </button>
            <button type="button" onClick={() => planner.beginPlacing(task)}>
              {task.start === null ? "Punch in" : "Move"}
            </button>
            {task.start === null ? null : (
              <button type="button" onClick={() => planner.unplace(task.id)}>
                To queue
              </button>
            )}
            <button type="button" onClick={() => planner.openEdit(task)}>
              Edit
            </button>
            <button type="button" onClick={() => planner.remove(task.id)}>
              Remove
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function App({
  opening,
  live,
  fonts,
}: {
  readonly opening: Opening
  readonly live: boolean
  readonly fonts: string
}) {
  const planner = usePlanner(opening)
  const [view, setView] = useState<"day" | "week">("day")
  const [line, setLine] = useState("")
  const body = useRef<HTMLTableSectionElement>(null)
  const queue = useRef<HTMLElement>(null)
  const theme = `${css["theme"]} ${fonts}`
  const date = dateParts(opening.date)
  const totals = dayTotals(planner.tasks)
  const numberOf = (task: Task) => String(planner.tasks.indexOf(task) + 1).padStart(2, "0")

  /** The slot under a point of the screen, or null off the card. */
  const slotAt = (point: Point) => {
    const box = body.current?.getBoundingClientRect()
    const first = body.current?.querySelector("td")?.getBoundingClientRect()
    if (
      !box ||
      !first ||
      point.x < box.left ||
      point.x > box.right ||
      point.y < box.top ||
      point.y > box.bottom
    )
      return null
    const row = Math.floor(((point.y - box.top) / box.height) * ((DAY_END - DAY_START) / 60))
    const column = Math.floor(((point.x - first.left) / (box.right - first.left)) * 4)
    return DAY_START + row * 60 + Math.min(3, Math.max(0, column)) * STEP
  }
  const locate = (point: Point, task: Task, _grab: Point, from: Point): Spot | null => {
    const tray = queue.current?.getBoundingClientRect()
    if (
      tray &&
      point.x > tray.left &&
      point.x < tray.right &&
      point.y > tray.top &&
      point.y < tray.bottom
    )
      return task.start === null ? null : { kind: "tray" }
    const slot = slotAt(point)
    if (slot === null) return null
    const held = task.start === null ? 0 : (slotAt(from) ?? task.start) - task.start
    const free = nearestFree(planner.tasks, task.id, slot - held, task.minutes)
    return free === null ? null : { kind: "slot", start: free }
  }
  const drag = useDrag({
    locate,
    onDrop: (task, spot) =>
      spot.kind === "tray" ? planner.unplace(task.id) : planner.place(task.id, spot.start),
  })

  const spot = drag.dragging?.spot
  const ghost =
    drag.dragging !== null && spot?.kind === "slot"
      ? { start: spot.start, minutes: drag.dragging.task.minutes }
      : planner.placing !== null && planner.placingTask !== undefined
        ? { start: planner.placing.start, minutes: planner.placingTask.minutes }
        : null

  // Keeps the slots of a task being placed in view.
  const placingStart = planner.placing?.start
  useEffect(() => {
    if (placingStart !== undefined)
      document.querySelector(`[data-slot="${placingStart}"]`)?.scrollIntoView({ block: "center" })
  }, [placingStart])

  const onFree = (start: number) => {
    const { placing, placingTask } = planner
    if (placing === null || placingTask === undefined) {
      planner.openNew(start)
      return
    }
    const free = nearestFree(planner.tasks, placing.id, start, placingTask.minutes)
    if (free !== null) planner.movePlacing(free)
  }

  return (
    <div className={`${theme} ${css["root"]}`} data-live={live || undefined}>
      <header className={css["top"]}>
        <CommandLine planner={planner} line={line} setLine={setLine} show={setView} />
        {planner.timerTask === undefined ? null : (
          <p className={css["mini"]} data-running={planner.status === "running" || undefined}>
            {countdown(planner.timerTask.minutes * 60 - planner.timerTask.focused)}
          </p>
        )}
        <ToggleGroup
          className={css["views"]}
          aria-label="View"
          value={[view]}
          onValueChange={(value: ReadonlyArray<"day" | "week">) => setView(value[0] ?? view)}
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
        <button type="button" className={css["new"]} onClick={() => planner.openNew()}>
          New task
        </button>
      </header>

      <main className={css["main"]}>
        {view === "week" ? (
          <Pile days={lastWeek(opening.date)} />
        ) : (
          <div className={css["day"]}>
            <section className={css["date"]} aria-label="Today">
              <h1>
                {date.weekday.slice(0, 3)} {date.day} {date.month.slice(0, 3)}
              </h1>
              <dl>
                <div>
                  <dt>Planned</dt>
                  <dd>{hours(totals.planned)}</dd>
                </div>
                <div>
                  <dt>Focused</dt>
                  <dd>{hours(totals.focused)}</dd>
                </div>
                <div>
                  <dt>Done</dt>
                  <dd>
                    {totals.done}/{totals.count}
                  </dd>
                </div>
              </dl>
            </section>

            <div className={css["left"]}>
              <section
                className={css["queue"]}
                ref={queue}
                aria-labelledby="punch-queue"
                data-target={spot?.kind === "tray" || undefined}
              >
                <h2 id="punch-queue" tabIndex={-1} data-focus-home="">
                  Queue
                </h2>
                {planner.waiting.length === 0 ? (
                  <p>Empty. Type add, or drag a task back here.</p>
                ) : (
                  <ul>
                    {planner.waiting.map((task) => (
                      <li
                        key={task.id}
                        data-selected={planner.selectedId === task.id || undefined}
                        data-done={task.done || undefined}
                        data-lifted={drag.dragging?.task.id === task.id || undefined}
                        {...drag.grip(task)}
                      >
                        <button
                          type="button"
                          data-task={task.id}
                          aria-pressed={planner.selectedId === task.id}
                          onClick={() => planner.select(task.id)}
                        >
                          <span className={css["mono"]}>{numberOf(task)}</span>
                          <Shape category={task.category} />
                          <span className={css["queueTitle"]}>{task.title}</span>
                          <span className={css["mono"]}>{task.minutes}m</span>
                          <span className="sr-only">
                            {categoryName(task.category)}
                            {task.done ? ", done" : ""}
                          </span>
                        </button>
                        <button
                          type="button"
                          data-no-drag=""
                          aria-label={`Punch in ${task.title}`}
                          onClick={() => planner.beginPlacing(task)}
                        >
                          Punch in
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className={css["help"]} aria-labelledby="punch-commands">
                <h2 id="punch-commands">Commands</h2>
                <ul>
                  {COMMANDS.map((command) => (
                    <li key={command.name}>
                      <button
                        type="button"
                        onClick={() => {
                          setLine(command.example)
                          document.querySelector<HTMLInputElement>("#punch-command")?.focus()
                        }}
                      >
                        <strong>{command.name}</strong> <span>{command.says}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section className={css["sheet"]} aria-label="Card">
              <Card
                tasks={planner.scheduled}
                numberOf={numberOf}
                now={planner.now / 60}
                selectedId={planner.selectedId}
                timerId={planner.timerId}
                liftedId={drag.dragging?.task.id ?? planner.placing?.id}
                ghost={ghost}
                bodyRef={body}
                grip={drag.grip}
                onPick={(task) => planner.select(task.id)}
                onFree={onFree}
              />
            </section>

            <div className={css["right"]}>
              <TimerPanel planner={planner} />
              <SelectedPanel
                planner={planner}
                number={planner.selected === undefined ? "" : numberOf(planner.selected)}
              />
            </div>
          </div>
        )}
      </main>

      {drag.dragging === null ? null : (
        <div className={css["chip"]} ref={drag.ghostRef} aria-hidden="true">
          <Shape category={drag.dragging.task.category} />
          {drag.dragging.task.title}
        </div>
      )}
      <Messages planner={planner} />
      <TaskDialog planner={planner} theme={theme} mark={mark} />
    </div>
  )
}

export function Punch({ fonts }: { readonly fonts: string }) {
  const { opening, live } = useOpening()
  return <App key={String(live)} opening={opening} live={live} fonts={fonts} />
}
