"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCards,
  IconCheck,
  IconChevronRight,
  IconCircleFilled,
  IconDiamondsFilled,
  IconGridDots,
  IconHexagonFilled,
  IconInbox,
  IconMinus,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconSquareFilled,
  IconStopwatch,
  IconTableImport,
  IconTriangleFilled,
  IconX,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type FormEvent, useEffect, useRef, useState } from "react"

import { actionsFor, changeView } from "../../lib/actions"
import { useDrag, useShift } from "../../lib/drag"
import {
  clockTime,
  countdown,
  duration,
  remainingSeconds,
  spokenDuration,
  timeSpan,
} from "../../lib/format"
import {
  type CategoryId,
  categoryName,
  DAY_START,
  landing,
  type ScheduledTask,
  STEP,
  type Task,
} from "../../lib/model"
import { PlaceSlider, type Placing, usePlacing } from "../../lib/placing"
import { focusSoon, focusTask, type Planner, usePlanner } from "../../lib/planner"
import { type Editing, TaskDialog } from "../../lib/task-dialog"
import {
  Announcer,
  Hidden,
  IconButton,
  useMedia,
  usePortal,
  useView,
  VisionRoot,
} from "../../lib/ui"
import { type Week, weekOf } from "../../lib/week"
import { type Desk, type Reply, runCommand, suggest, VERBS } from "./commands"

import styles from "./vision.module.css"

const archivo = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  weight: "100 900",
  variable: "--archivo",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  fallback: ["Arial Black", "sans-serif"],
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
  variable: "--courier",
  fallback: ["Courier New", "monospace"],
})

const SETTLE = { duration: 180, easing: "steps(4)" }
const ROWS = 18
const COLUMNS = 4

const SHAPES: Readonly<Record<CategoryId, typeof IconCircleFilled>> = {
  deep: IconTriangleFilled,
  admin: IconSquareFilled,
  people: IconCircleFilled,
  health: IconDiamondsFilled,
  home: IconHexagonFilled,
}

const Mark = ({
  category,
  size = 14,
}: {
  readonly category: CategoryId
  readonly size?: number
}) => {
  const Shape = SHAPES[category]
  return <Shape aria-hidden="true" size={size} className={styles.shape} />
}

interface Run {
  readonly row: number
  readonly column: number
  readonly span: number
  /** The place of the run's first slot within its task. */
  readonly from: number
}

/** Cuts a stretch of time into runs of slots, one for each row it touches. */
const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const runs: Array<Run> = []
  const first = (start - DAY_START) / STEP
  const count = minutes / STEP
  for (let from = 0; from < count;) {
    const column = (first + from) % COLUMNS
    const span = Math.min(COLUMNS - column, count - from)
    runs.push({ row: Math.floor((first + from) / COLUMNS), column, span, from })
    from += span
  }
  return runs
}

const cell = ({ row, column, span }: Run) => ({
  gridRow: row + 2,
  gridColumn: `${column + 2} / span ${span}`,
})

/** The run with the most room, which carries the name. */
const widest = (runs: ReadonlyArray<Run>) =>
  runs.reduce<Run | undefined>(
    (best, run) => (best && best.span >= run.span ? best : run),
    undefined,
  )

const slotsOf = (minutes: number) => Math.round(minutes / STEP)
const punchedOf = (task: Task) =>
  Math.min(slotsOf(task.minutes), Math.floor(task.focused / 60 / STEP))

/** How far a slot is punched: whole, not at all, or minute by minute for the one in work. */
const depthOf = (task: Task, slot: number) =>
  Math.min(1, Math.max(0, Math.floor(task.focused / 60 - slot * STEP) / STEP))

export const Vision = () => (
  <VisionRoot className={`${styles.root} ${archivo.variable} ${courier.variable}`}>
    {(now) => <Punch now={now} />}
  </VisionRoot>
)

type Panel = "card" | "queue" | "timer"

const Punch = ({ now }: { readonly now: number }) => {
  const planner = usePlanner(now)
  const placing = usePlacing(planner)
  const [view, setView] = useView(["day", "week"], "day")
  const [panel, setPanel] = useState<Panel>("card")
  const [editing, setEditing] = useState<Editing | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [phrase, setPhrase] = useState("")
  const [reply, setReply] = useState<Reply | null>(null)
  const isNarrow = useMedia("(max-width: 719px)")
  const card = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const line = useRef<HTMLInputElement>(null)
  const grip = useRef(0)

  /** The time of the slot under a point of the screen. */
  const slotAt = (x: number, y: number) => {
    const cells = card.current?.querySelectorAll("[data-cell]")
    const first = cells?.[0]?.getBoundingClientRect()
    const last = cells?.[cells.length - 1]?.getBoundingClientRect()
    if (first === undefined || last === undefined) return null
    const column = Math.floor(((x - first.left) / (last.right - first.left)) * COLUMNS)
    const row = Math.floor(((y - first.top) / (last.bottom - first.top)) * ROWS)
    if (column < -1 || column > COLUMNS || row < -1 || row > ROWS) return null
    const inRow = Math.min(ROWS - 1, Math.max(0, row))
    const inColumn = Math.min(COLUMNS - 1, Math.max(0, column))
    return DAY_START + (inRow * COLUMNS + inColumn) * STEP
  }

  const { dragging, ghostRef, lift } = useDrag({
    settle: SETTLE,
    grip: () => ({ x: 20, y: 20 }),
    onLift: (_, from) => {
      if (isNarrow && from === "list") setPanel("card")
    },
    resolve: (id, { x, y }, _, from) => {
      const task = planner.find(id)
      if (task === undefined) return null
      const at = slotAt(x, y)
      if (at !== null)
        return {
          kind: "slot",
          ...landing(planner.tasks, task, at - (from === "slot" ? grip.current : 0)),
        }
      const box = queue.current?.getBoundingClientRect()
      const isQueue =
        box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
      return isQueue ? { kind: "list" } : null
    },
    onDrop: (id, target) => {
      if (target.kind === "list") planner.unschedule(id)
      else if (target.valid) planner.schedule(id, target.start)
      else planner.refuse(id, target.start)
    },
  })

  if (placing.current !== null && isNarrow && panel !== "card") setPanel("card")

  const toNow = () => card.current?.querySelector("[data-now]")?.scrollIntoView({ block: "center" })
  useEffect(() => {
    // A late hour can be below the fold of a small screen.
    card.current?.querySelector("[data-now]")?.scrollIntoView({ block: "nearest" })
  }, [])

  // A slash goes to the command line from anywhere but a field.
  useEffect(() => {
    const go = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.target instanceof HTMLInputElement) return
      event.preventDefault()
      line.current?.focus()
    }
    window.addEventListener("keydown", go)
    return () => window.removeEventListener("keydown", go)
  }, [])

  const show = (next: "day" | "week") => changeView(() => setView(next))
  const desk: Desk = { planner, show, toNow, pick: setChosen }
  const enter = (event: FormEvent) => {
    event.preventDefault()
    const answer = runCommand(phrase, desk)
    setReply(answer)
    if (answer.ok) setPhrase("")
    else planner.say(answer.text)
  }
  const type = (text: string) => {
    setPhrase(text)
    setReply(null)
    line.current?.focus()
  }

  const picked = planner.tasks.find((task) => task.id === chosen)
  const subject = planner.active ?? (picked?.done ? undefined : picked) ?? planner.upNext
  const held = dragging === null ? undefined : planner.find(dragging.id)
  const date = new Date(now)
  const week = weekOf(now, planner.tasks)
  const totals = view === "day" ? planner.totals : { ...week, count: week.total }

  return (
    <main className={styles.page} data-view={view} data-panel={panel}>
      <div className={styles.top}>
        <CommandLine
          phrase={phrase}
          reply={reply}
          tasks={planner.tasks}
          inputRef={line}
          onType={(text) => {
            setPhrase(text)
            setReply(null)
          }}
          onEnter={enter}
        />
        <ToggleGroup
          className={styles.switch}
          aria-label="View"
          value={[view]}
          onValueChange={([next]) => {
            if (next === "day" || next === "week") show(next)
          }}
        >
          <Toggle value="day">
            <IconGridDots aria-hidden="true" size={18} />
            Day
          </Toggle>
          <Toggle value="week">
            <IconCards aria-hidden="true" size={18} />
            Week
          </Toggle>
        </ToggleGroup>
        <button
          type="button"
          className={styles.add}
          data-add=""
          onClick={() => setEditing({ kind: "new" })}
        >
          <IconPlus aria-hidden="true" size={18} stroke={3} />
          Add task
        </button>
      </div>

      <header className={styles.header}>
        <h1 className={styles.date}>
          {view === "day"
            ? date
                .toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
                .replace(",", "")
            : "The week"}
        </h1>
        <dl className={styles.totals}>
          <div>
            <dt>Planned</dt>
            <dd>{hours(totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{hours(Math.floor(totals.focused))}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done}/{totals.count}
            </dd>
          </div>
        </dl>
      </header>

      {view === "week" ? (
        <WeekView week={week} />
      ) : (
        <>
          <ToggleGroup
            className={styles.tabs}
            aria-label="Panel"
            value={[panel]}
            onValueChange={([next]) => {
              if (next === "card" || next === "queue" || next === "timer") setPanel(next)
            }}
          >
            <Toggle value="card" data-home="">
              <IconGridDots aria-hidden="true" size={18} />
              Card
            </Toggle>
            <Toggle value="queue">
              <IconInbox aria-hidden="true" size={18} />
              Queue {planner.waiting.length}
            </Toggle>
            <Toggle value="timer">
              <IconStopwatch aria-hidden="true" size={18} />
              {planner.active === null
                ? "Timer"
                : `Timer ${countdown(remainingSeconds(planner.active))}`}
            </Toggle>
          </ToggleGroup>
          <div className={styles.desk}>
            <section
              ref={queue}
              className={styles.queue}
              aria-labelledby="queue-title"
              data-over={dragging?.target?.kind === "list" ? "" : undefined}
            >
              <h2 id="queue-title">
                Queue <span>{planner.waiting.length}</span>
              </h2>
              <Queue
                planner={planner}
                placing={placing}
                chosen={chosen}
                heldId={dragging?.id ?? null}
                onPick={(id) => setChosen(chosen === id ? null : id)}
                lift={lift}
              />
            </section>

            <section className={styles.commands} aria-labelledby="commands-title">
              <h2 id="commands-title">Commands</h2>
              <ul>
                {VERBS.slice(0, 7).map(({ verb, example }) => (
                  <li key={verb}>
                    <button type="button" onClick={() => type(example)}>
                      {example}
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className={styles.cardPanel} aria-label="Today’s card">
              <Card
                cardRef={card}
                planner={planner}
                placing={placing}
                chosen={chosen}
                heldId={dragging?.id ?? null}
                preview={
                  held !== undefined && dragging?.target?.kind === "slot"
                    ? { ...dragging.target, minutes: held.minutes }
                    : null
                }
                slotAt={slotAt}
                onPick={(id) => setChosen(chosen === id ? null : id)}
                onGrip={(minutes) => {
                  grip.current = minutes
                }}
                lift={lift}
              />
              {placing.current !== null && <PlacingBar placing={placing} />}
            </section>

            <Timer planner={planner} task={subject ?? null} />
            <TaskPanel
              task={picked ?? subject ?? null}
              isPicked={picked !== undefined}
              planner={planner}
              placing={placing}
              onEdit={(task) => setEditing({ kind: "edit", task })}
              onClose={() => {
                setChosen(null)
                if (picked !== undefined) focusTask(picked.id)
              }}
            />
          </div>
        </>
      )}

      {dragging !== null && held !== undefined && (
        <div ref={ghostRef} className={styles.ghost} aria-hidden="true">
          <Mark category={held.category} />
          {held.title}
        </div>
      )}
      <TaskDialog
        planner={planner}
        editing={editing}
        onClose={() => setEditing(null)}
        mark={(category) => <Mark category={category} />}
      />
      <Announcer message={planner.message} />
    </main>
  )
}

/** Hours and minutes as "5:15". */
const hours = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(Math.round(minutes) % 60).padStart(2, "0")}`

const CommandLine = ({
  phrase,
  reply,
  tasks,
  inputRef,
  onType,
  onEnter,
}: {
  readonly phrase: string
  readonly reply: Reply | null
  readonly tasks: ReadonlyArray<Task>
  readonly inputRef: React.RefObject<HTMLInputElement | null>
  readonly onType: (text: string) => void
  readonly onEnter: (event: FormEvent) => void
}) => {
  const host = usePortal()
  const items = suggest(phrase, tasks)
  return (
    <form className={styles.line} onSubmit={onEnter}>
      <label htmlFor="command">
        <IconChevronRight aria-hidden="true" size={22} stroke={3} />
        <Hidden>Command</Hidden>
      </label>
      <Autocomplete.Root items={items} mode="none" value={phrase} onValueChange={onType}>
        <Autocomplete.Input
          id="command"
          ref={inputRef}
          placeholder="add Pay rent 15m at 18:00"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-keyshortcuts="/"
        />
        <Autocomplete.Portal container={host}>
          <Autocomplete.Positioner className={styles.over} align="start" sideOffset={3}>
            <Autocomplete.Popup
              className={styles.hints}
              data-empty={items.length === 0 ? "" : undefined}
            >
              <Autocomplete.List>
                {(item: string) => (
                  <Autocomplete.Item key={item} value={item} className={styles.hint}>
                    {item}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      {reply !== null && (
        <p className={styles.reply} data-ok={reply.ok ? "" : undefined}>
          {reply.text}
        </p>
      )}
      <button type="submit">Run</button>
    </form>
  )
}

const Queue = ({
  planner,
  placing,
  chosen,
  heldId,
  onPick,
  lift,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly chosen: string | null
  readonly heldId: string | null
  readonly onPick: (id: string) => void
  readonly lift: ReturnType<typeof useDrag>["lift"]
}) => {
  const list = useShift(SETTLE)
  if (planner.waiting.length === 0)
    return <p className={styles.empty}>Queue empty. Type add, or drag a task here.</p>
  return (
    <ul ref={list} className={styles.rows}>
      {planner.waiting.map((task) => (
        <li
          key={task.id}
          data-settle={task.id}
          data-held={heldId === task.id ? "" : undefined}
          data-done={task.done ? "" : undefined}
        >
          <button
            type="button"
            className={styles.row}
            data-task={task.id}
            aria-pressed={chosen === task.id}
            onClick={() => onPick(task.id)}
            onPointerDown={lift(task.id, "list")}
          >
            <span className={styles.name}>{task.title}</span>
            <span className={styles.meta}>
              <Mark category={task.category} size={11} />
              {categoryName(task.category)}
              <span>{duration(task.minutes)}</span>
            </span>
          </button>
          <IconButton
            label={`Punch ${task.title} into the card`}
            className={styles.punch}
            disabled={task.done}
            onClick={() => placing.begin(task.id)}
          >
            <IconTableImport aria-hidden="true" size={20} />
          </IconButton>
        </li>
      ))}
    </ul>
  )
}

const Holes = ({ run, task }: { readonly run: Run; readonly task: Task }) => (
  <span
    className={styles.holes}
    style={{ gridTemplateColumns: `repeat(${run.span}, 1fr)` }}
    aria-hidden="true"
  >
    {Array.from({ length: run.span }, (_, index) => (
      <span key={index} className={styles.hole}>
        <span style={{ transform: `scaleX(${depthOf(task, run.from + index)})` }} />
      </span>
    ))}
  </span>
)

const Card = ({
  cardRef,
  planner,
  placing,
  chosen,
  heldId,
  preview,
  slotAt,
  onPick,
  onGrip,
  lift,
}: {
  readonly cardRef: React.RefObject<HTMLDivElement | null>
  readonly planner: Planner
  readonly placing: Placing
  readonly chosen: string | null
  readonly heldId: string | null
  readonly preview: {
    readonly start: number
    readonly minutes: number
    readonly valid: boolean
  } | null
  readonly slotAt: (x: number, y: number) => number | null
  readonly onPick: (id: string) => void
  readonly onGrip: (minutes: number) => void
  readonly lift: ReturnType<typeof useDrag>["lift"]
}) => {
  const { minute, scheduled, running } = planner
  const row = Math.floor((minute - DAY_START) / 60)
  const place = placing.current
  return (
    <div
      ref={cardRef}
      className={styles.card}
      data-placing={place === null ? undefined : ""}
      onPointerUp={(event) => {
        if (place === null || event.button !== 0) return
        const at = slotAt(event.clientX, event.clientY)
        if (at === null) return
        const { start, valid } = landing(planner.tasks, place.task, at)
        if (valid) placing.put(start)
        else planner.refuse(place.task.id, start)
      }}
    >
      {[0, 15, 30, 45].map((quarter, index) => (
        <span
          key={quarter}
          className={styles.quarter}
          style={{ gridRow: 1, gridColumn: index + 2 }}
          aria-hidden="true"
        >
          :{String(quarter).padStart(2, "0")}
        </span>
      ))}
      {Array.from({ length: ROWS }, (_, index) => (
        <span
          key={index}
          className={styles.hour}
          style={{ gridRow: index + 2 }}
          data-now={index === row ? "" : undefined}
          aria-hidden="true"
        >
          {String(index + 6).padStart(2, "0")}
        </span>
      ))}
      {Array.from({ length: ROWS * COLUMNS }, (_, index) => (
        <span
          key={index}
          data-cell=""
          className={styles.cell}
          style={{
            gridRow: Math.floor(index / COLUMNS) + 2,
            gridColumn: (index % COLUMNS) + 2,
          }}
          aria-hidden="true"
        />
      ))}
      <ol className={styles.tasks}>
        {scheduled.map((task) => (
          <CardTask
            key={task.id}
            task={task}
            isPicked={chosen === task.id}
            isHeld={heldId === task.id}
            isRunning={running && planner.active?.id === task.id}
            onPick={() => onPick(task.id)}
            onPointerDown={(event) => {
              onGrip((slotAt(event.clientX, event.clientY) ?? task.start) - task.start)
              lift(task.id, "slot")(event)
            }}
          />
        ))}
      </ol>
      {preview !== null &&
        runsOf(preview.start, preview.minutes).map((run, index) => (
          <span
            key={run.row}
            className={styles.preview}
            data-clash={preview.valid ? undefined : ""}
            style={cell(run)}
          >
            {index === 0 && (preview.valid ? clockTime(preview.start) : "No room")}
          </span>
        ))}
      {place !== null &&
        runsOf(place.start, place.task.minutes).map((run, index) =>
          index === 0 ? (
            <PlaceSlider
              key="slider"
              placing={placing}
              className={styles.preview}
              style={cell(run)}
            >
              {clockTime(place.start)}
            </PlaceSlider>
          ) : (
            <span key={run.row} className={styles.preview} style={cell(run)} />
          ),
        )}
      {row >= 0 && (
        <span className={styles.present} style={{ gridRow: row + 2 }}>
          <span style={{ left: `${(((minute - DAY_START) % 60) / 60) * 100}%` }}>
            <Hidden>Now {clockTime(minute)}</Hidden>
          </span>
        </span>
      )}
    </div>
  )
}

const CardTask = ({
  task,
  isPicked,
  isHeld,
  isRunning,
  onPick,
  onPointerDown,
}: {
  readonly task: ScheduledTask
  readonly isPicked: boolean
  readonly isHeld: boolean
  readonly isRunning: boolean
  readonly onPick: () => void
  readonly onPointerDown: (event: React.PointerEvent<Element>) => void
}) => {
  const runs = runsOf(task.start, task.minutes)
  const main = widest(runs)
  const flags = {
    "data-picked": isPicked ? "" : undefined,
    "data-held": isHeld ? "" : undefined,
    "data-running": isRunning ? "" : undefined,
    "data-done": task.done ? "" : undefined,
  }
  return (
    <li>
      {runs.map((run) =>
        run === main ? (
          <button
            key="main"
            type="button"
            className={styles.run}
            style={cell(run)}
            data-task={task.id}
            data-settle={task.id}
            aria-pressed={isPicked}
            onClick={onPick}
            onPointerDown={onPointerDown}
            {...flags}
          >
            <span className={styles.label}>
              {task.done ? (
                <IconCheck aria-hidden="true" size={14} stroke={4} className={styles.shape} />
              ) : (
                <Mark category={task.category} size={12} />
              )}
              <span className={styles.name}>{task.title}</span>
              <Hidden>
                , {clockTime(task.start)}, {spokenDuration(task.minutes)},{" "}
                {categoryName(task.category)}
                {task.done ? ", done" : ""}
              </Hidden>
            </span>
            <Holes run={run} task={task} />
          </button>
        ) : (
          // The same task again for the pointer; the button above carries it for the keyboard.
          <span
            key={run.row}
            className={styles.run}
            style={cell(run)}
            aria-hidden="true"
            onPointerDown={onPointerDown}
            onClick={onPick}
            {...flags}
          >
            <Holes run={run} task={task} />
          </span>
        ),
      )}
    </li>
  )
}

const PlacingBar = ({ placing }: { readonly placing: Placing }) => {
  if (placing.current === null) return null
  const { task, start } = placing.current
  return (
    <fieldset className={styles.bar} aria-label={`Punch ${task.title}`}>
      <span className={styles.barText}>
        <span className={styles.name}>{task.title}</span>
        <span>{timeSpan(start, task.minutes)}</span>
      </span>
      <IconButton label="Earlier" onClick={() => placing.move(-1)}>
        <IconMinus aria-hidden="true" size={20} stroke={3} />
      </IconButton>
      <IconButton label="Later" onClick={() => placing.move(1)}>
        <IconPlus aria-hidden="true" size={20} stroke={3} />
      </IconButton>
      <button type="button" onClick={placing.cancel}>
        Cancel
      </button>
      <button type="button" className={styles.main} onClick={placing.confirm}>
        Punch
      </button>
    </fieldset>
  )
}

const Timer = ({ planner, task }: { readonly planner: Planner; readonly task: Task | null }) => {
  const { active, running } = planner
  if (task === null)
    return (
      <section className={styles.timer} aria-labelledby="timer-title">
        <h2 id="timer-title">Timer</h2>
        <p className={styles.empty}>All punched out. Add a task to go on.</p>
      </section>
    )
  const seconds = remainingSeconds(task)
  const slots = slotsOf(task.minutes)
  return (
    <section className={styles.timer} aria-labelledby="timer-title">
      <h2 id="timer-title">
        Timer{" "}
        <span>
          {active === null ? "Ready" : running ? (seconds < 0 ? "Over" : "Running") : "Paused"}
        </span>
      </h2>
      <p
        className={styles.numerals}
        role="timer"
        aria-label={`${spokenDuration(Math.abs(seconds) / 60)} ${seconds < 0 ? "over" : "left"} on ${task.title}`}
      >
        {countdown(seconds)}
      </p>
      <p className={styles.subject}>{task.title}</p>
      <div className={styles.strip} data-running={running ? "" : undefined} aria-hidden="true">
        {Array.from({ length: slots }, (_, slot) => (
          <span key={slot} className={styles.hole}>
            <span style={{ transform: `scaleX(${depthOf(task, slot)})` }} />
          </span>
        ))}
      </div>
      <p className={styles.count}>
        {punchedOf(task)} of {slots} slots punched
      </p>
      <div className={styles.controls}>
        {running ? (
          <button type="button" className={styles.main} data-start="" onClick={planner.pause}>
            <IconPlayerPauseFilled aria-hidden="true" size={18} />
            Pause
          </button>
        ) : (
          <button
            type="button"
            className={styles.main}
            data-start=""
            onClick={() => planner.start(task.id)}
          >
            <IconPlayerPlayFilled aria-hidden="true" size={18} />
            {active === null ? "Start focus" : "Resume"}
          </button>
        )}
        <button
          type="button"
          disabled={active === null}
          onClick={() => {
            planner.stop()
            focusSoon("[data-start]")
          }}
        >
          <IconPlayerStopFilled aria-hidden="true" size={18} />
          Stop
        </button>
      </div>
    </section>
  )
}

const TaskPanel = ({
  task,
  isPicked,
  planner,
  placing,
  onEdit,
  onClose,
}: {
  readonly task: Task | null
  readonly isPicked: boolean
  readonly planner: Planner
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
  readonly onClose: () => void
}) => {
  if (task === null) return <div className={styles.task} />
  const actions = actionsFor({
    task,
    planner,
    placing,
    place: "Punch in",
    back: "To queue",
    onEdit,
  })
  return (
    <section
      className={styles.task}
      aria-labelledby="task-title"
      data-picked={isPicked ? "" : undefined}
    >
      <h2 id="task-title">{isPicked ? "Selected" : "Task"}</h2>
      {isPicked && (
        <IconButton label="Close selection" className={styles.close} onClick={onClose}>
          <IconX aria-hidden="true" size={20} stroke={3} />
        </IconButton>
      )}
      <p className={styles.taskName}>{task.title}</p>
      <p className={styles.facts}>
        <span>
          <Mark category={task.category} size={12} /> {categoryName(task.category)}
        </span>
        <span>{task.start === null ? "In queue" : timeSpan(task.start, task.minutes)}</span>
      </p>
      <div className={styles.actions}>
        {actions.map(({ key, label, icon: Icon, run }) => (
          <button key={key} type="button" onClick={run}>
            <Icon aria-hidden="true" size={18} stroke={2.4} />
            {label}
          </button>
        ))}
      </div>
    </section>
  )
}

const WeekView = ({ week }: { readonly week: Week }) => (
  <div className={styles.week}>
    <ul className={styles.pile} aria-label="One card for each day">
      {week.days.map((day, order) => (
        <li key={day.key} style={{ animationDelay: `${order * 60}ms` }}>
          <h2>
            {day.isToday ? "Today" : day.short} <span>{day.date.getDate()}</span>
          </h2>
          <MiniCard tasks={day.tasks} />
          <p>
            <b>{day.tasks.reduce((sum, { focused }) => sum + Math.floor(focused / STEP), 0)}</b> of{" "}
            {slotsOf(day.planned)} slots punched
          </p>
        </li>
      ))}
    </ul>
    <section className={styles.figures} aria-labelledby="figures-title">
      <h2 id="figures-title">Figures</h2>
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
          {week.days.map((day) => (
            <tr key={day.key}>
              <th scope="row">{day.isToday ? "Today" : day.short}</th>
              <td>{hours(day.planned)}</td>
              <td>{hours(day.focused)}</td>
              <td>
                {day.done}/{day.tasks.length}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Week</th>
            <td>{hours(week.planned)}</td>
            <td>{hours(week.focused)}</td>
            <td>
              {week.done}/{week.total}
            </td>
          </tr>
        </tfoot>
      </table>
      <h2>Focus by category</h2>
      <table>
        <tbody>
          {week.categories.map(({ id, name, focused }) => (
            <tr key={id}>
              <th scope="row">
                <Mark category={id} /> {name}
              </th>
              <td>{hours(focused)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  </div>
)

/** A day's card seen from afar: what was planned in yellow, what was focused punched out. */
const MiniCard = ({ tasks }: { readonly tasks: Week["days"][number]["tasks"] }) => {
  const slots = Array.from({ length: ROWS * COLUMNS }, () => "")
  for (const task of tasks)
    for (let slot = 0; slot < task.minutes / STEP; slot += 1)
      slots[(task.start - DAY_START) / STEP + slot] =
        slot < Math.floor(task.focused / STEP) ? "punched" : "planned"
  return (
    <div className={styles.mini} aria-hidden="true">
      {slots.map((state, index) => (
        <span key={index} data-state={state} />
      ))}
    </div>
  )
}
