"use client"

import { Button } from "@base-ui/react/button"
import { Input } from "@base-ui/react/input"
import localFont from "next/font/local"
import { type KeyboardEvent, useEffect, useRef, useState } from "react"

import { actionsFor } from "../../tide/actions"
import { useCarry } from "../../tide/carry"
import { CATEGORY_NAME, TODAY } from "../../tide/data"
import { type Editing, FastClock, NoticeLine, PlacementBar, TaskDialog } from "../../tide/parts"
import {
  blankDraft,
  focusByCategory,
  secondsLeft,
  type Tide,
  totalsOf,
  useTide,
} from "../../tide/planner"
import {
  DAY_START,
  figureText,
  HOURS,
  lengthText,
  spanText,
  STEP,
  timerText,
} from "../../tide/time"
import { DayCard, punchedSlots, Shape, SmallCard } from "./card"
import { COMMANDS, runCommand } from "./command"

import styles from "./punch.module.css"

const archivo = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  variable: "--font-archivo",
  fallback: ["Arial Black", "Arial", "sans-serif"],
})

const courier = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2",
      weight: "700",
    },
  ],
  variable: "--font-courier",
  fallback: ["Courier New", "monospace"],
})

const theme = `${archivo.variable} ${courier.variable} ${styles["theme"]}`

type View = "day" | "week"

/** The line along the top that runs the whole day from typed phrases. */
function CommandLine({
  tide,
  show,
  line,
  setLine,
  inputRef,
}: {
  readonly tide: Tide
  readonly show: (view: View) => void
  readonly line: string
  readonly setLine: (line: string) => void
  readonly inputRef: React.RefObject<HTMLInputElement | null>
}) {
  const [past, setPast] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)

  const recall = (event: KeyboardEvent) => {
    const step = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0
    if (step === 0 || past.length === 0) return
    event.preventDefault()
    const next = Math.min(past.length, Math.max(0, back + step))
    setBack(next)
    setLine(next === 0 ? "" : (past[past.length - next] ?? ""))
  }

  return (
    <form
      className={styles["command"]}
      onSubmit={(event) => {
        event.preventDefault()
        if (!runCommand(line, tide, show)) return
        setPast([...past, line])
        setBack(0)
        setLine("")
      }}
    >
      <label htmlFor="command" className={styles["prompt"]}>
        Command
      </label>
      <Input
        id="command"
        ref={inputRef}
        className={styles["commandInput"]}
        value={line}
        onValueChange={setLine}
        onKeyDown={recall}
        placeholder="add water the plants 15m @13:30"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
      />
      <Button type="submit" className={styles["run-command"]}>
        Run
      </Button>
    </form>
  )
}

/** The timer: time left, and the slots punched out of the slots planned. */
function Timer({ tide }: { readonly tide: Tide }) {
  const { subject, running, open } = tide
  const slots = subject === null ? 0 : subject.duration / STEP
  const punched = subject === null ? 0 : punchedSlots(subject)
  const spent = subject !== null && !subject.done && secondsLeft(subject) === 0
  return (
    <section
      aria-labelledby="timer-title"
      className={styles["timerPanel"]}
      data-running={running || undefined}
    >
      <h2 id="timer-title" className={styles["panelTitle"]}>
        {running ? "Running" : open ? "Paused" : "Timer"}
      </h2>
      <p
        className={styles["timer"]}
        role="timer"
        aria-label={subject === null ? "Time left" : `Time left on ${subject.title}`}
      >
        {timerText(subject === null ? 0 : secondsLeft(subject))}
      </p>
      <p className={styles["count"]}>
        {subject === null ? "Select a task to time it." : `${punched} of ${slots} slots punched`}
      </p>
      <div className={styles["strip"]} aria-hidden="true">
        {Array.from({ length: slots }, (_, slot) => (
          <span key={slot} className={styles["slot"]} data-out={slot < punched || undefined} />
        ))}
      </div>
      <div className={styles["timerButtons"]}>
        {spent ? (
          <Button className={styles["primary"]} onClick={tide.extend}>
            Add 15 min
          </Button>
        ) : (
          <Button
            className={styles["primary"]}
            focusableWhenDisabled
            disabled={subject === null || subject.done}
            onClick={() => {
              if (running) tide.pause()
              else if (subject !== null) tide.start(subject.id)
            }}
          >
            {running ? "Pause" : open ? "Resume" : "Start"}
          </Button>
        )}
        <Button
          className={styles["secondary"]}
          focusableWhenDisabled
          disabled={!open}
          onClick={tide.stop}
        >
          Stop
        </Button>
      </div>
    </section>
  )
}

/** The week as a pile of cards, with its figures in a plain table. */
function Week({ tide }: { readonly tide: Tide }) {
  const days = tide.week.map((day) => ({ ...day, totals: totalsOf(day.tasks) }))
  const all = totalsOf(tide.week.flatMap((day) => day.tasks))
  return (
    <main className={styles["week"]}>
      <section aria-labelledby="cards-title" className={styles["cards"]}>
        <h2 id="cards-title" className={styles["panelTitle"]}>
          Seven cards
        </h2>
        <div className={styles["pile"]}>
          <ul>
            {days.map((day) => (
              <li key={day.id}>
                <SmallCard day={day} />
                <span className={styles["cardDay"]}>
                  {day.short} {day.date}
                </span>
                <span>{figureText(day.totals.focused)}</span>
              </li>
            ))}
          </ul>
          <p className={styles["legend"]}>
            <span data-kind="out">Focused</span>
            <span data-kind="planned">Planned only</span>
            <span>Free</span>
          </p>
        </div>
      </section>
      <section aria-labelledby="figures-title" className={styles["figures"]}>
        <h2 id="figures-title" className={styles["panelTitle"]}>
          Figures
        </h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.id}>
                <th scope="row">
                  {day.short} {day.date}
                </th>
                <td>{figureText(day.totals.planned)}</td>
                <td>{figureText(day.totals.focused)}</td>
                <td>
                  {day.totals.done}/{day.totals.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{figureText(all.planned)}</td>
              <td>{figureText(all.focused)}</td>
              <td>
                {all.done}/{all.count}
              </td>
            </tr>
          </tfoot>
        </table>
        <h2 className={styles["panelTitle"]}>By category</h2>
        <ul className={styles["kinds"]}>
          {focusByCategory(tide.week).map(({ category, minutes }) => (
            <li key={category}>
              <Shape category={category} />
              {CATEGORY_NAME[category]}
              <span>{figureText(minutes)}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}

/** Vision 4, Punch: the day as a punch card, driven by pointing or by a command line. */
export function Punch() {
  const tide = useTide()
  const [view, setView] = useState<View>("day")
  const [line, setLine] = useState("")
  const [editing, setEditing] = useState<Editing | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const matrix = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)

  const carrying = useCarry({
    tasks: tide.tasks,
    clock: tide.clock,
    match: "exact",
    hold: "start",
    locate: (x, y) => {
      const cells = matrix.current?.querySelectorAll("[data-cell]")
      const first = cells?.[0]?.getBoundingClientRect()
      const last = cells?.[cells.length - 1]?.getBoundingClientRect()
      if (!first || !last || x < first.left || x > last.right || y < first.top || y > last.bottom)
        return null
      const row = Math.floor(((y - first.top) / (last.bottom - first.top)) * HOURS.length)
      const column = ((x - first.left) / (last.right - first.left)) * 60
      return DAY_START + Math.min(row, HOURS.length - 1) * 60 + Math.min(column, 59)
    },
    waitingRef: queue,
    place: tide.place,
    shelve: tide.shelve,
    onLift: (by) => {
      setView("day")
      if (by === "keys") matrix.current?.scrollIntoView({ block: "nearest" })
    },
    landing: { duration: 110, easing: "steps(3, end)" },
  })
  const { carry } = carrying

  // A slash anywhere on the page goes to the command line.
  useEffect(() => {
    const jump = (event: globalThis.KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLInputElement || document.querySelector("[role=dialog]") !== null
      if (event.key !== "/" || event.ctrlKey || event.metaKey || typing) return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener("keydown", jump)
    return () => window.removeEventListener("keydown", jump)
  }, [])

  const { selectedTask, totals } = tide
  return (
    <div className={`${theme} ${styles["page"]}`}>
      <section aria-label="Command line">
        <CommandLine tide={tide} show={setView} line={line} setLine={setLine} inputRef={input} />
        <div className={styles["reply"]}>
          <NoticeLine
            tide={tide}
            className={styles["notice"]}
            buttonClassName={styles["textButton"]}
            idle={<span>Type a command, or press / to get here from anywhere.</span>}
          />
          <FastClock tide={tide} styles={styles} />
        </div>
      </section>

      <header className={styles["header"]}>
        <h1 className={styles["date"]}>
          {TODAY.short} {TODAY.date} {TODAY.monthShort}
        </h1>
        <dl className={styles["totals"]}>
          <div>
            <dt>Planned</dt>
            <dd>{figureText(totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{figureText(totals.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done}/{totals.count}
            </dd>
          </div>
        </dl>
        <nav aria-label="Day or week" className={styles["switch"]}>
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
      </header>

      {view === "week" ? (
        <Week tide={tide} />
      ) : (
        <main className={styles["day"]}>
          <div className={styles["left"]}>
            <section
              ref={queue}
              aria-labelledby="queue-title"
              className={styles["queue"]}
              data-over={carry?.overWaiting || undefined}
            >
              <div className={styles["panelHead"]}>
                <h2 id="queue-title" className={styles["panelTitle"]}>
                  Queue
                </h2>
                <Button
                  className={styles["add"]}
                  onClick={() => setEditing({ task: null, draft: blankDraft() })}
                >
                  Add task
                </Button>
              </div>
              {tide.waiting.length === 0 ? (
                <p className={styles["empty"]}>Empty. Drag a run of slots here to unpunch it.</p>
              ) : null}
              <ul>
                {tide.waiting.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      data-task={task.id}
                      data-lands={task.id}
                      data-held={carry?.task.id === task.id || undefined}
                      data-done={task.done || undefined}
                      className={styles["queued"]}
                      aria-pressed={tide.selected === task.id}
                      onPointerDown={(event) => carrying.press(event, task)}
                      onClick={() => tide.select(task.id)}
                    >
                      <Shape category={task.category} />
                      <span className={styles["queuedTitle"]}>{task.title}</span>
                      <span>{task.duration}m</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="commands-title" className={styles["commands"]}>
              <h2 id="commands-title" className={styles["panelTitle"]}>
                Commands
              </h2>
              <ul>
                {COMMANDS.map(({ phrase, does, fill }) => (
                  <li key={phrase}>
                    <Button
                      className={styles["phrase"]}
                      onClick={() => {
                        setLine(fill)
                        input.current?.focus()
                      }}
                    >
                      <code>{phrase}</code>
                      <span>{does}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section aria-label="The card of the day" className={styles["card"]}>
            <DayCard tide={tide} carrying={carrying} matrixRef={matrix} />
            <PlacementBar carrying={carrying} styles={styles} />
          </section>

          <div className={styles["right"]}>
            <Timer tide={tide} />
            <section aria-labelledby="selected-title" className={styles["selected"]}>
              <h2 id="selected-title" className={styles["selectedTitle"]}>
                {selectedTask === null ? "Nothing selected" : selectedTask.title}
              </h2>
              {selectedTask === null ? (
                <p className={styles["empty"]}>Select a run of slots or a task in the queue.</p>
              ) : (
                <>
                  <dl className={styles["facts"]}>
                    <div>
                      <dt>When</dt>
                      <dd>
                        {selectedTask.start === null
                          ? "In the queue"
                          : spanText(selectedTask.start, selectedTask.duration)}
                      </dd>
                    </div>
                    <div>
                      <dt>Length</dt>
                      <dd>{lengthText(selectedTask.duration)}</dd>
                    </div>
                    <div>
                      <dt>Kind</dt>
                      <dd>
                        <Shape category={selectedTask.category} />{" "}
                        {CATEGORY_NAME[selectedTask.category]}
                      </dd>
                    </div>
                  </dl>
                  <div className={styles["actions"]}>
                    {actionsFor(selectedTask, {
                      tide,
                      carrying,
                      edit: setEditing,
                      placeName: "Punch in",
                      shelveName: "To queue",
                    })
                      .filter(({ key }) => key !== "focus")
                      .map(({ key, label, disabled, run }) => (
                        <Button
                          key={key}
                          className={styles["action"]}
                          focusableWhenDisabled
                          disabled={disabled}
                          onClick={run}
                        >
                          {label}
                        </Button>
                      ))}
                  </div>
                </>
              )}
            </section>
          </div>
        </main>
      )}

      {carry?.by === "pointer" ? (
        <div ref={carrying.ghostRef} className={styles["ghost"]} aria-hidden="true">
          <Shape category={carry.task.category} />
          {carry.task.title}
        </div>
      ) : null}

      <TaskDialog
        editing={editing}
        tide={tide}
        mark={(category) => <Shape category={category} />}
        styles={styles}
        theme={theme}
        waitingName="Not yet, keep in the queue"
        onClose={() => setEditing(null)}
      />
    </div>
  )
}
