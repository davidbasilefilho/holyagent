"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCornerDownLeft } from "@tabler/icons-react"
import { type KeyboardEvent, type SubmitEvent, useRef, useState } from "react"

import { useReview, useToday } from "../../lib/calendar"
import { CATEGORY_NAMES, DAY_START, SLOT } from "../../lib/data"
import { countdown, length, span } from "../../lib/format"
import { usePlacement } from "../../lib/placement"
import { remainingOf, usePlanner } from "../../lib/planner"
import { Digits } from "../../ui/digits"
import { PaceSwitch } from "../../ui/pace-switch"
import { PlacingBar } from "../../ui/placing-bar"
import { CLOSED, type Editor, TaskDialog } from "../../ui/task-dialog"
import { Card, HOURS, punchedOf } from "./card"
import { readCommand } from "./commands"
import { Shape } from "./shape"
import { Week } from "./week"

import styles from "./punch.module.css"

const HINTS = [
  { phrase: "add call mum 30m at 15:00", does: "New task" },
  { phrase: "start grant", does: "Run the timer" },
  { phrase: "stop", does: "Stop it" },
  { phrase: "move swim to 18:00", does: "Other slots" },
  { phrase: "done noor", does: "Finish" },
  { phrase: "undo", does: "Take it back" },
]

const HELP =
  "add, start, pause, stop, done, move, queue, remove, undo, day, week, fast, slow. Name a task by any part of it."

/** Vision 4: a punch card of quarter hours in hard black frames, with a command line on top. */
export function Punch({ fonts }: { readonly fonts: string }) {
  const planner = usePlanner()
  const review = useReview(planner.tasks)
  const today = useToday()
  const [mode, setMode] = useState<"day" | "week">("day")
  const [selectedId, setSelectedId] = useState<string | null>("grant")
  const [editor, setEditor] = useState<Editor>(CLOSED)
  const [phrase, setPhrase] = useState("")
  const [typed, setTyped] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)
  const line = useRef<HTMLInputElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const theme = `${fonts} ${styles["theme"]}`

  const placement = usePlacement({
    planner,
    fit: "strict",
    settle: { duration: 180, easing: "steps(4, end)" },
    locate: ({ x, y }) => {
      const tray = queue.current?.getBoundingClientRect()
      if (
        tray !== undefined &&
        x >= tray.left &&
        x <= tray.right &&
        y >= tray.top &&
        y <= tray.bottom
      )
        return "tray"
      const rect = body.current?.getBoundingClientRect()
      if (rect === undefined || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom)
        return null
      const gutter = body.current?.firstElementChild?.getBoundingClientRect().width ?? 0
      const row = Math.min(HOURS - 1, Math.floor(((y - rect.top) / rect.height) * HOURS))
      const column = Math.max(0, Math.floor(((x - rect.left - gutter) / (rect.width - gutter)) * 4))
      return DAY_START + row * 60 + Math.min(3, column) * SLOT
    },
    scroller: () =>
      document.scrollingElement === null ? null : { element: document.scrollingElement, axis: "y" },
    onLift: () => setMode("day"),
  })
  const { target, lift } = placement

  const { focus, totals, notice } = planner
  const held = planner.find(target?.id ?? null)
  const selected = planner.find(selectedId)
  const timed = focus?.task ?? selected
  const running = focus?.running === true
  const select = (id: string) => setSelectedId(selectedId === id ? null : id)

  const run = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const command = readCommand(phrase, planner.tasks, selectedId)
    setTyped([phrase, ...typed].slice(0, 20))
    setBack(0)
    if (command.type === "error") return planner.say(command.text)
    setPhrase("")
    if ("id" in command) setSelectedId(command.type === "remove" ? null : command.id)
    switch (command.type) {
      case "add":
        return planner.add(command.draft)
      case "move":
        return planner.place(command.id, command.start)
      case "start":
        return planner.start(command.id)
      case "done":
        return planner.toggleDone(command.id)
      case "queue":
        return placement.shelve(command.id)
      case "remove":
        return planner.remove(command.id)
      case "fast":
      case "slow":
        return planner.setFast(command.type === "fast")
      case "day":
      case "week":
        setMode(command.type)
        return planner.say(command.type === "day" ? "Today’s card." : "Seven cards.")
      case "help":
        return planner.say(HELP)
      case "pause":
      case "stop":
        return focus === null ? planner.say("Nothing is running.") : planner[command.type]()
      case "undo":
        return planner.undo()
    }
  }

  /** The arrows bring back what was typed before. */
  const recall = (event: KeyboardEvent) => {
    const step = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0
    const next = back + step
    if (step === 0 || next < 0 || next > typed.length) return
    event.preventDefault()
    setBack(next)
    setPhrase(next === 0 ? "" : (typed[next - 1] ?? ""))
  }

  return (
    <main className={`${theme} ${styles["page"]}`} data-mode={mode}>
      <form className={styles["command"]} onSubmit={run}>
        <label>
          <span aria-hidden="true">&gt;</span>
          <span className={styles["hidden"]}>Command</span>
          <input
            ref={line}
            value={phrase}
            onChange={(event) => setPhrase(event.target.value)}
            onKeyDown={recall}
            placeholder="add call mum 30m at 15:00"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
          />
        </label>
        <button type="submit">
          Run <IconCornerDownLeft size={18} stroke={2.6} aria-hidden="true" />
        </button>
      </form>
      <div className={styles["reply"]}>
        <output>
          {notice?.text ?? "Ready. Type a command, or drag a task from the queue onto the card."}
        </output>
        {notice?.undo === true && (
          <button type="button" onClick={planner.undo}>
            Undo
          </button>
        )}
      </div>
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

      <header className={styles["date"]}>
        <h1>
          {today.weekday} <span>{today.day}</span>
        </h1>
      </header>
      <dl className={styles["totals"]}>
        <div>
          <dt>Planned</dt>
          <dd>{length(totals.planned)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{length(totals.focused)}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {totals.done}/{totals.count}
          </dd>
        </div>
      </dl>

      {mode === "week" ? (
        <Week review={review} />
      ) : (
        <>
          <section
            className={styles["queue"]}
            ref={queue}
            aria-labelledby="queue-title"
            data-over={(target?.tray === true && held?.start !== null) || undefined}
          >
            <div className={styles["panelHead"]}>
              <h2 id="queue-title">
                Queue <span>{planner.waiting.length}</span>
              </h2>
              <button type="button" onClick={() => setEditor({ open: true, id: null })}>
                Add
              </button>
            </div>
            {planner.waiting.length === 0 && <p>Empty. Add a task or drag one off the card.</p>}
            <ul>
              {planner.waiting.map((task) => (
                <li
                  key={task.id}
                  data-task={task.id}
                  data-done={task.done || undefined}
                  data-lifted={target?.id === task.id || undefined}
                  onPointerDown={(event) => placement.grab(event, task)}
                >
                  <button
                    type="button"
                    data-main=""
                    aria-pressed={selectedId === task.id}
                    onClick={() => select(task.id)}
                  >
                    <Shape category={task.category} />
                    <span>{task.title}</span>
                    <small>{task.duration}m</small>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className={styles["commands"]} aria-labelledby="commands-title">
            <h2 id="commands-title">Commands</h2>
            <ul>
              {HINTS.map(({ phrase: example, does }) => (
                <li key={example}>
                  <button
                    type="button"
                    onClick={() => {
                      setPhrase(example)
                      line.current?.focus()
                    }}
                  >
                    <code>{example}</code>
                    <small>{does}</small>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className={styles["day"]} aria-label="Card of the day, 06:00 to 23:00">
            <Card
              body={body}
              planner={planner}
              selected={selectedId}
              target={target}
              held={held}
              onGrab={placement.grab}
              onSelect={select}
            />
          </section>

          <section
            className={styles["timer"]}
            aria-labelledby="timer-title"
            data-running={running || undefined}
          >
            <h2 id="timer-title">
              Timer <span>{running ? "Running" : focus === null ? "Off" : "Paused"}</span>
            </h2>
            {timed === undefined ? (
              <p>Select a task, or type start and its name.</p>
            ) : (
              <>
                <div className={styles["time"]} role="timer">
                  <span className={styles["hidden"]}>Time left </span>
                  <Digits value={countdown(remainingOf(timed))} />
                </div>
                <p className={styles["timed"]}>{timed.title}</p>
                <p className={styles["count"]}>
                  <b>{punchedOf(timed)}</b> of {timed.duration / SLOT} slots punched
                </p>
                <div className={styles["strip"]} aria-hidden="true">
                  {Array.from({ length: timed.duration / SLOT }, (_, slot) => (
                    <i
                      key={slot}
                      data-punched={slot < punchedOf(timed) || undefined}
                      data-punching={(running && slot === punchedOf(timed)) || undefined}
                    />
                  ))}
                </div>
                <div className={styles["timerActions"]}>
                  {timed.done || remainingOf(timed) === 0 ? (
                    <button
                      type="button"
                      className={styles["loud"]}
                      onClick={() => planner.toggleDone(timed.id)}
                    >
                      {timed.done ? "Reopen" : "Done"}
                    </button>
                  ) : running ? (
                    <button type="button" className={styles["loud"]} onClick={planner.pause}>
                      Pause
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles["loud"]}
                      onClick={() => planner.start(timed.id)}
                    >
                      Start
                    </button>
                  )}
                  {focus !== null &&
                    (remainingOf(timed) === 0 ? (
                      <button type="button" onClick={planner.extend}>
                        +15m
                      </button>
                    ) : (
                      <button type="button" onClick={planner.stop}>
                        Stop
                      </button>
                    ))}
                </div>
              </>
            )}
            <PaceSwitch planner={planner} className={styles["pace"]} />
          </section>

          <section
            className={styles["selected"]}
            aria-labelledby="selected-title"
            data-empty={selected === undefined || undefined}
          >
            {selected === undefined ? (
              <>
                <h2 id="selected-title">No task selected</h2>
                <p>Press one on the card or in the queue.</p>
              </>
            ) : (
              <>
                <h2 id="selected-title">{selected.title}</h2>
                <p>
                  <Shape category={selected.category} labelled />{" "}
                  {CATEGORY_NAMES[selected.category]},{" "}
                  {selected.start === null
                    ? `${selected.duration}m, queued`
                    : span(selected.start, selected.duration)}
                </p>
                <div className={styles["actions"]}>
                  {focus !== null && focus.task.id !== selected.id && !selected.done && (
                    <button type="button" onClick={() => planner.start(selected.id)}>
                      Start
                    </button>
                  )}
                  <button type="button" onClick={() => planner.toggleDone(selected.id)}>
                    {selected.done ? "Reopen" : "Done"}
                  </button>
                  <button type="button" onClick={() => placement.pickUp(selected)}>
                    {selected.start === null ? "Punch in" : "Move"}
                  </button>
                  {selected.start !== null && (
                    <button type="button" onClick={() => placement.shelve(selected.id)}>
                      Queue
                    </button>
                  )}
                  <button type="button" onClick={() => setEditor({ open: true, id: selected.id })}>
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      planner.remove(selected.id)
                      setSelectedId(null)
                    }}
                  >
                    Remove
                  </button>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {lift !== null && held !== undefined && target?.via === "pointer" && (
        <div
          ref={placement.ghost}
          className={styles["ghost"]}
          style={{
            transform: `translate(${lift.x}px, ${lift.y}px)`,
            width: Math.min(lift.width, 260),
            height: lift.height,
            marginLeft: Math.max(0, lift.grip.x - lift.x - 200),
          }}
          aria-hidden="true"
        >
          <Shape category={held.category} />
          {held.title}
        </div>
      )}
      <PlacingBar planner={planner} placement={placement} theme={theme} />
      <TaskDialog planner={planner} editor={editor} setEditor={setEditor} theme={theme} />
    </main>
  )
}
