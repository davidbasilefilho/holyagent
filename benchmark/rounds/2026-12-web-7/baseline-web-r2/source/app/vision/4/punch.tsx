"use client"

import { type CSSProperties, type FormEvent, type KeyboardEvent, useRef, useState } from "react"

import { type Category, categoryName, type Task } from "../../tide/data"
import { ExampleDay, NoticeBar, PlacementBar } from "../../tide/parts"
import { cx } from "../../tide/styles"
import { type Editor, TaskDialog, useEditor } from "../../tide/task-dialog"
import {
  calendarDay,
  clock,
  countdown,
  DAY_START,
  HOURS,
  SLOT,
  span,
  spokenCountdown,
} from "../../tide/time"
import { type PlacementControls, usePlacement } from "../../tide/use-placement"
import { type Tide, useTide } from "../../tide/use-tide"
import { useToday } from "../../tide/week"
import { COMMANDS, runCommand } from "./commands"
import { WeekCards } from "./week-cards"

import styles from "./punch.module.css"

const SHAPES: Readonly<Record<Category, string>> = {
  deep: "M1 1H13V13H1Z",
  admin: "M7 0.5L14 13.5H0Z",
  people: "M7 0.5A6.5 6.5 0 1 1 7 13.5A6.5 6.5 0 1 1 7 0.5Z",
  home: "M7 0L14 7L7 14L0 7Z",
  health: "M4.5 0.5H9.5V4.5H13.5V9.5H9.5V13.5H4.5V9.5H0.5V4.5H4.5Z",
}

/** The small shape that stands for a category, in place of a colour. */
export function Shape({ category }: { readonly category: Category }) {
  return (
    <svg className={styles["shape"]} viewBox="0 0 14 14" aria-hidden="true">
      <path d={SHAPES[category]} />
    </svg>
  )
}

const slotsOf = (minutes: number) => Math.ceil(minutes / SLOT)
/** Slots of a task whose quarter of an hour has been focused in full. */
const punchedOf = (task: Task) =>
  Math.min(slotsOf(task.minutes), Math.floor(task.focused / (SLOT * 60)))
const plural = (count: number) => `${count} ${count === 1 ? "slot" : "slots"}`

interface Tools {
  readonly tide: Tide
  readonly editor: Editor
  readonly controls: PlacementControls
}

/** Vision 4: the day as a punch card of quarter hours. */
export function Punch({ fonts }: { readonly fonts: string }) {
  const tide = useTide({ duration: 160, easing: "steps(4, end)" })
  const editor = useEditor()
  const today = useToday()
  const [week, setWeek] = useState(false)
  const [line, setLine] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const date = calendarDay(today)
  const theme = cx(styles["theme"], fonts)

  const showHour = (minutes: number) =>
    requestAnimationFrame(() =>
      card.current
        ?.querySelector(`[data-hour="${Math.floor(minutes / 60)}"]`)
        ?.scrollIntoView({ block: "center", behavior: "instant" }),
    )

  const controls = usePlacement({
    tide,
    onOccupied: "nearest",
    locate: (x, y) => {
      const box = card.current?.getBoundingClientRect()
      const gutter = card.current?.querySelector("[data-hour]")?.getBoundingClientRect().width ?? 0
      if (box && x > box.left && x < box.right && y > box.top && y < box.bottom) {
        const row = Math.floor(((y - box.top) / box.height) * HOURS.length)
        const across = (x - box.left - gutter) / (box.width - gutter)
        return DAY_START + row * 60 + Math.max(0, Math.floor(across * 4)) * SLOT
      }
      const home = queue.current?.getBoundingClientRect()
      return home && x > home.left && x < home.right && y > home.top && y < home.bottom
        ? "home"
        : null
    },
    onReveal: showHour,
  })

  const pickUp = (task: Task) => {
    setWeek(false)
    controls.pickUp(task)
  }
  const tools: Tools = { tide, editor, controls: { ...controls, pickUp } }

  const run = (text: string) => {
    runCommand(text, tide, { showWeek: setWeek, showNow: () => showHour(tide.now / 60) })
    setLine("")
  }

  return (
    <div className={cx("app-root", theme, styles["root"])} ref={tide.rootRef}>
      <section aria-label="Command line">
        <CommandLine {...{ line, setLine, run }} inputRef={input} />
        <div className={styles["reply"]}>
          <NoticeBar tide={tide} styles={styles} />
          {tide.notice ? null : (
            <p>
              It is {clock(tide.now / 60)}.{" "}
              {tide.phase === "running" && tide.focus
                ? `Punching “${tide.focus.title}”.`
                : "Type a command, or drag a task onto the card."}
            </p>
          )}
        </div>
      </section>

      <header className={styles["header"]}>
        <div className={styles["dateBox"]}>
          <h1>
            <abbr title={date.weekday}>{date.weekday.slice(0, 3)}</abbr> {date.day}{" "}
            <abbr title={date.month}>{date.month.slice(0, 3)}</abbr>
          </h1>
        </div>
        <dl className={styles["totals"]}>
          <div>
            <dt>Slots planned</dt>
            <dd>{slotsOf(tide.planned)}</dd>
          </div>
          <div>
            <dt>Slots punched</dt>
            <dd>{tide.tasks.reduce((total, task) => total + punchedOf(task), 0)}</dd>
          </div>
          <div>
            <dt>Tasks done</dt>
            <dd>
              {tide.done}/{tide.counted}
            </dd>
          </div>
        </dl>
        <nav className={styles["views"]} aria-label="Views">
          <button
            type="button"
            aria-current={week ? undefined : "page"}
            onClick={() => setWeek(false)}
          >
            Day card
          </button>
          <button
            type="button"
            aria-current={week ? "page" : undefined}
            onClick={() => setWeek(true)}
          >
            Week pile
          </button>
        </nav>
      </header>

      <main className={styles["main"]} data-week={week || undefined}>
        {week ? (
          <WeekCards today={today} />
        ) : (
          <>
            <div className={styles["left"]}>
              <section
                className={styles["queue"]}
                aria-labelledby="queue-title"
                ref={queue}
                data-home={controls.placement?.home === true || undefined}
              >
                <div className={styles["panelHead"]}>
                  <h2 id="queue-title">Queue</h2>
                  <button type="button" onClick={editor.add}>
                    Add
                  </button>
                </div>
                {tide.waiting.length === 0 ? (
                  <p className={styles["empty"]}>
                    The queue is empty. Add a task, or drag one back from the card.
                  </p>
                ) : (
                  <ul>
                    {tide.waiting.map((task) => (
                      <li
                        key={task.id}
                        data-glide={task.id}
                        data-lifted={controls.dragging === task.id || undefined}
                        data-selected={tide.selectedId === task.id || undefined}
                        onPointerDown={controls.drag(task)}
                      >
                        <button
                          type="button"
                          className={styles["ticket"]}
                          data-task={task.id}
                          aria-pressed={tide.selectedId === task.id}
                          onClick={() => tide.select(task.id)}
                        >
                          <Shape category={task.category} />
                          <span className={styles["ticketName"]} data-done={task.done || undefined}>
                            {task.title}
                          </span>
                          <span className="visually-hidden">, {categoryName(task.category)}, </span>
                          <span className={styles["ticketSlots"]}>
                            {plural(slotsOf(task.minutes))}
                          </span>
                        </button>
                        <button
                          type="button"
                          className={styles["punchIn"]}
                          data-no-drag=""
                          aria-label={`Place “${task.title}” on the card`}
                          onClick={() => pickUp(task)}
                        >
                          Place
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className={styles["commands"]} aria-labelledby="commands-title">
                <div className={styles["panelHead"]}>
                  <h2 id="commands-title">Commands</h2>
                </div>
                <ul>
                  {COMMANDS.map(({ example, what }) => (
                    <li key={example}>
                      <button
                        type="button"
                        onClick={() => {
                          setLine(example)
                          input.current?.focus()
                        }}
                      >
                        <code>{example}</code>
                        <span>{what}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section className={styles["cardPanel"]} aria-labelledby="card-title">
              <h2 id="card-title" className="visually-hidden">
                Card of the day
              </h2>
              <Card cardRef={card} {...tools} />
            </section>

            <Station {...tools} />
          </>
        )}
      </main>

      <ExampleDay tide={tide} styles={styles} />
      {controls.placement?.by === "pointer" ? (
        <div
          className={styles["ghost"]}
          ref={controls.ghostRef}
          data-glide-ghost={controls.placement.task.id}
          aria-hidden="true"
        >
          <span>
            <Shape category={controls.placement.task.category} />
            {controls.placement.task.title}
          </span>
        </div>
      ) : null}
      <TaskDialog
        {...{ tide, editor, styles, theme }}
        length="stepper"
        waitingLabel="No time, leave in the queue"
        renderCategory={(category) => <Shape category={category} />}
      />
    </div>
  )
}

function CommandLine({
  line,
  setLine,
  run,
  inputRef,
}: {
  readonly line: string
  readonly setLine: (line: string) => void
  readonly run: (line: string) => void
  readonly inputRef: React.RefObject<HTMLInputElement | null>
}) {
  const [past, setPast] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (line.trim() === "") return
    setPast((lines) => [...lines, line])
    setBack(0)
    run(line)
  }
  /** The up and down keys go through the lines typed before. */
  const recall = (event: KeyboardEvent) => {
    const step = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0
    const next = back + step
    if (step === 0 || next < 0 || next > past.length) return
    event.preventDefault()
    setBack(next)
    setLine(past[past.length - next] ?? "")
  }
  return (
    <form className={styles["command"]} onSubmit={submit}>
      <label htmlFor="command">Command</label>
      <input
        id="command"
        ref={inputRef}
        value={line}
        placeholder="add water plants 15m @16:00"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onKeyDown={recall}
        onChange={(event) => setLine(event.target.value)}
      />
      <button type="submit">Run</button>
    </form>
  )
}

interface Segment {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** How many slots of the task come before this row of it. */
  readonly before: number
}

/** The rows of the card a run of slots covers. */
const segmentsOf = (start: number, minutes: number) => {
  const segments: Array<Segment> = []
  const total = slotsOf(minutes)
  let before = 0
  while (before < total) {
    const slot = (start - DAY_START) / SLOT + before
    const column = slot % 4
    const slots = Math.min(4 - column, total - before)
    segments.push({ row: Math.floor(slot / 4), column, slots, before })
    before += slots
  }
  return segments
}

const cellStyle = ({ row, column, slots }: Omit<Segment, "before">): CSSProperties => ({
  gridArea: `${row + 1} / ${column + 2} / auto / span ${slots}`,
})

const EMPTY_SLOTS = HOURS.flatMap((hour, row) =>
  [0, 1, 2, 3].map((column) => ({ id: `${hour}-${column}`, row, column, slots: 1 })),
)

function Card({
  tide,
  controls,
  cardRef,
}: Tools & { readonly cardRef: React.RefObject<HTMLDivElement | null> }) {
  const { placement } = controls
  const now = Math.floor((tide.now / 60 - DAY_START) / SLOT)
  return (
    <div className={styles["card"]}>
      <div className={styles["cardHead"]} aria-hidden="true">
        <span />
        <span>:00</span>
        <span>:15</span>
        <span>:30</span>
        <span>:45</span>
      </div>
      <div className={styles["placerDock"]}>
        <PlacementBar controls={controls} styles={styles} />
      </div>
      <div className={styles["matrix"]} ref={cardRef}>
        {HOURS.map((hour, row) => (
          <span
            key={hour}
            className={styles["hour"]}
            data-hour={hour}
            data-now={row === Math.floor(now / 4) || undefined}
            style={{ gridArea: `${row + 1} / 1` }}
            aria-hidden="true"
          >
            {String(hour).padStart(2, "0")}
          </span>
        ))}
        {EMPTY_SLOTS.map((slot) => (
          <span
            key={slot.id}
            className={styles["blank"]}
            style={cellStyle(slot)}
            aria-hidden="true"
          />
        ))}

        <ol className={styles["runs"]}>
          {tide.scheduled.map((task) => (
            <li key={task.id}>
              <Run task={task} {...{ tide, controls }} />
            </li>
          ))}
        </ol>

        {placement && placement.start !== null
          ? segmentsOf(placement.start, placement.task.minutes).map((segment) => (
              <span
                key={segment.before}
                className={styles["landing"]}
                style={cellStyle(segment)}
                aria-hidden="true"
              />
            ))
          : null}

        <span
          className={styles["now"]}
          style={cellStyle({ row: Math.floor(now / 4), column: now % 4, slots: 1 })}
        >
          <span className="visually-hidden">Now, {clock(tide.now / 60)}</span>
          <span
            className={styles["head"]}
            style={{ left: `${(Math.floor((tide.now / 60) % SLOT) / SLOT) * 100}%` }}
          />
        </span>
      </div>
    </div>
  )
}

/** A task on the card: a run of yellow slots, with a hole for each quarter hour focused. */
function Run({
  task,
  tide,
  controls,
}: Omit<Tools, "editor"> & { readonly task: Task & { readonly start: number } }) {
  const segments = segmentsOf(task.start, task.minutes)
  const widest = Math.max(...segments.map(({ slots }) => slots))
  const main = segments.findIndex(({ slots }) => slots === widest)
  const punched = punchedOf(task)
  const live = tide.timer?.taskId === task.id
  const marks = {
    "data-selected": tide.selectedId === task.id || undefined,
    "data-lifted": controls.placement?.task.id === task.id || undefined,
    "data-done": task.done || undefined,
  }
  return segments.map((segment, index) => {
    const holes = (
      <span className={styles["holes"]} aria-hidden="true">
        {Array.from({ length: segment.slots }, (_, slot) => {
          const place = segment.before + slot
          return (
            <span
              key={place}
              data-punched={place < punched || undefined}
              data-next={(live && tide.phase === "running" && place === punched) || undefined}
            />
          )
        })}
      </span>
    )
    const joins = {
      "data-first": index === 0 || undefined,
      "data-last": index === segments.length - 1 || undefined,
    }
    return index === main ? (
      <button
        key={segment.before}
        type="button"
        className={styles["run"]}
        style={{ ...cellStyle(segment), "--slots": segment.slots } as CSSProperties}
        data-glide={task.id}
        data-task={task.id}
        aria-pressed={tide.selectedId === task.id}
        title={task.title}
        onPointerDown={controls.drag(task)}
        onClick={() => tide.select(task.id)}
        {...marks}
        {...joins}
      >
        <span className={styles["runName"]}>
          <Shape category={task.category} />
          <span>{task.title}</span>
        </span>
        <span className="visually-hidden">
          , {categoryName(task.category)}, {span(task.start, task.minutes)}, {punched} of{" "}
          {plural(slotsOf(task.minutes))} punched{task.done ? ", done" : ""}
        </span>
        {holes}
      </button>
    ) : (
      // The rest of a run that turns a corner of the card. Its button is the widest piece.
      <span
        key={segment.before}
        className={styles["run"]}
        style={{ ...cellStyle(segment), "--slots": segment.slots } as CSSProperties}
        aria-hidden="true"
        onPointerDown={controls.drag(task)}
        onClick={() => tide.select(task.id)}
        {...marks}
        {...joins}
      >
        {holes}
      </span>
    )
  })
}

const PHASES = {
  ready: "Ready",
  running: "Running",
  paused: "Held",
  up: "Time is up",
} as const

/** The timer and the selected task. */
function Station({ tide, editor, controls }: Tools) {
  const { focus, phase, left, selected } = tide
  const slots = focus ? slotsOf(focus.minutes) : 0
  const punched = focus ? punchedOf(focus) : 0
  return (
    <div className={styles["right"]}>
      <section className={styles["timerPanel"]} aria-labelledby="timer-title">
        <div className={styles["panelHead"]}>
          <h2 id="timer-title">Timer</h2>
          <output data-live={phase === "running" || undefined}>{PHASES[phase]}</output>
        </div>
        {focus ? (
          <>
            <p className={styles["timer"]} role="timer" aria-label={spokenCountdown(left)}>
              {countdown(left)}
            </p>
            <p className={styles["timerTask"]}>{focus.title}</p>
            <div className={styles["tape"]} aria-hidden="true">
              {Array.from({ length: slots }, (_, slot) => (
                <span
                  key={slot}
                  data-punched={slot < punched || undefined}
                  data-next={(phase === "running" && slot === punched) || undefined}
                />
              ))}
            </div>
            <p className={styles["count"]}>
              {punched} of {plural(slots)} punched
            </p>
            <div className={styles["timerButtons"]}>
              {phase === "running" ? (
                <button type="button" className={styles["primary"]} onClick={tide.pause}>
                  Pause
                </button>
              ) : phase === "up" ? (
                <button
                  type="button"
                  className={styles["primary"]}
                  onClick={() => tide.setDone(focus.id, true)}
                >
                  Done
                </button>
              ) : (
                <button
                  type="button"
                  className={styles["primary"]}
                  onClick={() => tide.start(focus.id)}
                >
                  {phase === "paused" ? "Resume" : "Start"}
                </button>
              )}
              {phase === "up" ? (
                <button type="button" className={styles["secondary"]} onClick={tide.extend}>
                  +1 slot
                </button>
              ) : (
                <button
                  type="button"
                  className={styles["secondary"]}
                  disabled={phase === "ready"}
                  onClick={tide.stop}
                >
                  Stop
                </button>
              )}
            </div>
          </>
        ) : (
          <p className={styles["empty"]}>Pick a task on the card or in the queue to time it.</p>
        )}
      </section>

      <section className={styles["picked"]} aria-labelledby="picked-title">
        <div className={styles["panelHead"]}>
          <h2 id="picked-title">Selected</h2>
        </div>
        {selected ? (
          <>
            <p className={styles["pickedName"]}>{selected.title}</p>
            <dl>
              <div>
                <dt>Kind</dt>
                <dd>
                  <Shape category={selected.category} /> {categoryName(selected.category)}
                </dd>
              </div>
              <div>
                <dt>Time</dt>
                <dd>
                  {selected.start === null ? "In queue" : span(selected.start, selected.minutes)}
                </dd>
              </div>
              <div>
                <dt>Focus</dt>
                <dd>
                  {Math.floor(selected.focused / 60)} of {selected.minutes} min
                </dd>
              </div>
            </dl>
            <div className={styles["pickedButtons"]}>
              <button type="button" onClick={() => tide.setDone(selected.id, !selected.done)}>
                {selected.done ? "Reopen" : "Done"}
              </button>
              <button type="button" onClick={() => controls.pickUp(selected)}>
                {selected.start === null ? "Place" : "Move"}
              </button>
              <button type="button" onClick={() => editor.edit(selected)}>
                Edit
              </button>
              <button type="button" onClick={() => tide.remove(selected.id)}>
                Remove
              </button>
              {tide.timer?.taskId === selected.id || focus?.id === selected.id ? null : (
                <button type="button" onClick={() => tide.start(selected.id)}>
                  Start
                </button>
              )}
              {selected.start === null ? null : (
                <button type="button" onClick={() => tide.unschedule(selected.id)}>
                  To queue
                </button>
              )}
            </div>
          </>
        ) : (
          <p className={styles["empty"]}>Nothing is selected.</p>
        )}
      </section>
    </div>
  )
}
