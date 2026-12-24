"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconGridDots,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react"

import { WEEK_TOTAL } from "../../tide/example"
import {
  byStart,
  type Category,
  CATEGORY_NAMES,
  clock,
  DAY_START,
  duration,
  HOURS,
  type Scheduled,
  span,
  STEP,
  stopwatch,
  type Task,
  totalsOf,
  waitingOf,
} from "../../tide/model"
import {
  dayNumber,
  isoDate,
  lastWeekOf,
  shortMonth,
  shortWeekday,
  useMinute,
  useNow,
  useReady,
  useToday,
  useView,
} from "../../tide/time"
import {
  cx,
  IconButton,
  Notice,
  placerProps,
  PlacingBar,
  placingOf,
  type Tools,
  ToolsLayer,
  useTimer,
  useTools,
} from "../../tide/ui"
import { type Dragging, useDrag } from "../../tide/use-drag"
import { type Planner, readingOf, usePlanner } from "../../tide/use-planner"
import { COMMANDS, run, suggest } from "./commands"
import { longest, slotsIn, stretches } from "./slots"
import { Week } from "./week"

import styles from "./punch.module.css"

const archivo = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  weight: "100 900",
  variable: "--font-block",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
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
  variable: "--font-typewriter",
})

const theme = cx(styles.theme, archivo.variable, courier.variable)

const WORDS = { schedule: "Punch in", move: "Move", back: "Back to the queue" }
const VIEWS = ["day", "week"] as const

const SHAPES: Readonly<Record<Category, string>> = {
  deep: "M1 1H15V15H1Z",
  admin: "M8 1L15.5 15H.5Z",
  health: "M8 .5A7.5 7.5 0 1 1 8 15.5A7.5 7.5 0 1 1 8 .5Z",
  home: "M8 0L16 8L8 16L0 8Z",
  learning: "M5.5 1H10.5V5.5H15V10.5H10.5V15H5.5V10.5H1V5.5H5.5Z",
}

/** The small shape that stands for a category. */
export function Shape({ category }: { readonly category: Category }) {
  return (
    <svg className={styles.shape} viewBox="0 0 16 16" aria-hidden="true">
      <path d={SHAPES[category]} />
    </svg>
  )
}

/** The day as a punch card. */
export function Punch() {
  return useReady() ? <Machine /> : <main className={cx(theme, styles.page)} />
}

function Machine() {
  const planner = usePlanner()
  const tools = useTools()
  const [view, setView] = useView(VIEWS)
  const card = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const line = useRef<HTMLInputElement>(null)
  const [text, setText] = useState("")
  const week = view === "week"

  const dragging = useDrag({
    planner,
    scroller: card,
    settling: { duration: 130, easing: "steps(3, jump-start)" },
    locate: ({ x, y }) => {
      const inside = (box: DOMRect | undefined) =>
        box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
      const cells = card.current?.querySelector("[data-cells]")?.getBoundingClientRect()
      if (cells !== undefined && inside(card.current?.getBoundingClientRect()) && inside(cells)) {
        const row = Math.floor(((y - cells.top) / cells.height) * HOURS.length)
        const column = Math.floor(((x - cells.left) / cells.width) * 4)
        return DAY_START + row * 60 + column * STEP
      }
      return inside(queue.current?.getBoundingClientRect()) ? "shelf" : null
    },
  })
  const { drag } = dragging

  useEffect(() => {
    const toLine = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement && event.target.matches("input, [role=combobox]")
      if (event.key !== "/" || typing || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      line.current?.focus()
    }
    window.addEventListener("keydown", toLine)
    return () => window.removeEventListener("keydown", toLine)
  }, [])

  return (
    <Tooltip.Provider>
      <main className={cx(theme, styles.page)} data-view={view}>
        <CommandLine planner={planner} line={line} text={text} setText={setText} show={setView}>
          <nav aria-label="Day or week">
            <button
              type="button"
              aria-current={week ? undefined : "page"}
              onClick={() => setView("day")}
            >
              Day
            </button>
            <button
              type="button"
              aria-current={week ? "page" : undefined}
              onClick={() => setView("week")}
            >
              Week
            </button>
          </nav>
          <button type="button" data-add="" onClick={() => tools.openForm(null)}>
            <IconPlus aria-hidden="true" size={20} stroke={3} />
            Add
          </button>
        </CommandLine>
        <Heading planner={planner} week={week} />
        {week ? (
          <Week />
        ) : (
          <>
            <Queue planner={planner} tools={tools} dragging={dragging} area={queue} />
            <Card planner={planner} tools={tools} dragging={dragging} scroller={card} />
            <section className={styles.commands} aria-labelledby="commands-title">
              <h2 id="commands-title">Commands</h2>
              <ul>
                {COMMANDS.slice(0, 6).map(({ verb, example, does }) => (
                  <li key={verb}>
                    <button
                      type="button"
                      onClick={() => {
                        setText(example)
                        line.current?.focus()
                      }}
                    >
                      <b>{verb}</b> {does}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <Timer planner={planner} />
            <Selected planner={planner} tools={tools} />
          </>
        )}
        <ToolsLayer
          planner={planner}
          tools={tools}
          theme={theme}
          words={WORDS}
          mark={(category) => <Shape category={category} />}
        />
        {drag !== null && (
          <div ref={dragging.ghost} className={styles.ghost}>
            <Shape category={drag.task.category} />
            <strong>{drag.task.title}</strong>
          </div>
        )}
      </main>
    </Tooltip.Provider>
  )
}

function CommandLine({
  planner,
  line,
  text,
  setText,
  show,
  children,
}: {
  readonly planner: Planner
  readonly line: RefObject<HTMLInputElement | null>
  readonly text: string
  readonly setText: (text: string) => void
  readonly show: (view: "day" | "week") => void
  readonly children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  // A closed list is an empty one, so Enter runs the line and not a suggestion nobody sees.
  const items = open ? suggest(text, planner.tasks) : []
  return (
    <div className={styles.command}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          setOpen(false)
          if (run(text, planner, show)) setText("")
        }}
      >
        <Autocomplete.Root
          items={items}
          mode="none"
          value={text}
          onValueChange={(next, { reason }) => {
            if (reason === "item-press") return
            setText(next)
            setOpen(true)
          }}
          inline
          open
        >
          <span aria-hidden="true">&gt;</span>
          <Autocomplete.Input
            ref={line}
            aria-label="Command line"
            placeholder="Type a command"
            aria-expanded={items.length > 0}
            onClick={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpen(false)
              if (event.key === "ArrowDown") setOpen(true)
            }}
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
          />
          <div className={styles.suggestions} hidden={items.length === 0}>
            <Autocomplete.List aria-label="Commands and tasks">
              {(item: string) => (
                <Autocomplete.Item
                  key={item}
                  value={item}
                  // Keeps the focus in the line while a suggestion is pressed.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setText(item)
                    setOpen(false)
                  }}
                >
                  {item}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </div>
        </Autocomplete.Root>
        <button type="submit">Run</button>
      </form>
      <Notice planner={planner} className={styles.output} />
      {children}
    </div>
  )
}

function Heading({ planner, week }: { readonly planner: Planner; readonly week: boolean }) {
  const now = useNow()
  const today = useToday()
  const dates = lastWeekOf(today)
  const day = totalsOf(planner.tasks, (task) => planner.focusedAt(task, now))
  const totals = week ? WEEK_TOTAL : day
  return (
    <header className={styles.heading}>
      <h1>
        {week ? (
          `${dayNumber(dates[0] ?? today)}\u2013${dayNumber(dates[6] ?? today)} ${shortMonth(dates[6] ?? today)}`
        ) : (
          <time dateTime={isoDate(today)}>
            {shortWeekday(today)} {dayNumber(today)} {shortMonth(today)}
          </time>
        )}
      </h1>
      <dl>
        <div>
          <dt>Planned</dt>
          <dd>{duration(totals.planned)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{duration(totals.focused)}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {totals.done}/{totals.count}
          </dd>
        </div>
      </dl>
    </header>
  )
}

function Queue({
  planner,
  tools,
  dragging,
  area,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
  readonly area: RefObject<HTMLElement | null>
}) {
  const waiting = waitingOf(planner.tasks)
  const { drag } = dragging
  return (
    <section
      ref={area}
      className={styles.queue}
      aria-labelledby="queue-title"
      data-over={(drag?.overShelf === true && drag.task.start !== null) || undefined}
    >
      <h2 id="queue-title">
        Queue <span>{waiting.length}</span>
      </h2>
      {waiting.length === 0 ? (
        <p className={styles.empty}>
          The queue is empty. Type add and a name, or drag a task here.
        </p>
      ) : (
        <ul>
          {waiting.map((task) => (
            <li
              key={task.id}
              {...dragging.bind(task, { x: 20, y: 16 })}
              data-selected={planner.selectedId === task.id || undefined}
              data-done={task.done || undefined}
              data-lifted={drag?.task.id === task.id || undefined}
            >
              <button
                type="button"
                data-waiting={task.id}
                aria-pressed={planner.selectedId === task.id}
                onClick={() => planner.select(task.id)}
                onContextMenu={tools.menuAt(task.id)}
              >
                <Shape category={task.category} />
                <strong>{task.title}</strong>
                <small>
                  {duration(task.minutes)}
                  <span className={styles.hidden}>
                    , {CATEGORY_NAMES[task.category]}
                    {task.done && ", done"}
                  </span>
                </small>
              </button>
              <IconButton
                label={`Punch in ${task.title}`}
                theme={theme}
                data-no-drag=""
                onClick={() => planner.beginPlacing(task.id)}
              >
                <IconGridDots aria-hidden="true" size={20} stroke={2.5} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const cellStyle = (row: number, column: number, slots: number) =>
  ({ "--row": row, "--column": column, "--slots": slots }) as CSSProperties

function Card({
  planner,
  tools,
  dragging,
  scroller,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
  readonly scroller: RefObject<HTMLDivElement | null>
}) {
  const minute = useMinute()
  const { drag } = dragging
  const placing = placingOf(planner)
  const outline =
    drag?.place === undefined || drag.place === null
      ? placing
      : { task: drag.task, start: drag.place.start, clash: drag.place.clash }
  const preview = useRef<HTMLDivElement>(null)
  const placingStart = planner.placing?.start
  const first = useRef(minute)

  useEffect(() => {
    const element = scroller.current
    if (element === null) return
    const row = element.scrollHeight / (HOURS.length + 1)
    element.scrollTo({ top: ((first.current - DAY_START) / 60 - 1.2) * row, behavior: "instant" })
  }, [scroller])
  useEffect(() => {
    if (placingStart !== undefined) preview.current?.scrollIntoView({ block: "nearest" })
  }, [placingStart])

  return (
    <section className={styles.card} aria-label="Today's card">
      <div className={styles.scroller} ref={scroller}>
        <div className={styles.quarters} aria-hidden="true">
          <span />
          {[":00", ":15", ":30", ":45"].map((quarter) => (
            <span key={quarter}>{quarter}</span>
          ))}
        </div>
        <div className={styles.matrix}>
          <ol className={styles.hours} aria-hidden="true">
            {HOURS.map((hour) => {
              const here = Math.floor(minute / 60) === hour
              return (
                <li key={hour} data-now={here || undefined}>
                  {here ? clock(minute) : String(hour).padStart(2, "0")}
                </li>
              )
            })}
          </ol>
          <div className={styles.cells} data-cells="">
            <div aria-hidden="true">
              {HOURS.flatMap((hour, row) =>
                [0, 1, 2, 3].map((column) => (
                  <span
                    key={`${hour}-${column}`}
                    className={styles.cell}
                    style={cellStyle(row, column, 1)}
                  />
                )),
              )}
            </div>
            <ol aria-label="Scheduled tasks">
              {byStart(planner.tasks).map((task) => (
                <Run
                  key={task.id}
                  task={task}
                  planner={planner}
                  tools={tools}
                  dragging={dragging}
                />
              ))}
            </ol>
            {minute >= DAY_START && (
              <span
                className={styles.now}
                aria-hidden="true"
                style={{
                  ...cellStyle(Math.floor((minute - DAY_START) / 60), (minute % 60) / STEP, 0),
                }}
              />
            )}
            {placing !== undefined && (
              <button
                type="button"
                tabIndex={-1}
                className={styles.aim}
                aria-label="Move the outline here"
                onClick={(event) => {
                  const box = event.currentTarget.getBoundingClientRect()
                  const row = Math.floor(((event.clientY - box.top) / box.height) * HOURS.length)
                  const column = Math.floor(((event.clientX - box.left) / box.width) * 4)
                  planner.movePlacing(DAY_START + row * 60 + column * STEP)
                }}
              />
            )}
            {outline !== undefined && (
              <div
                className={styles.outlines}
                data-clash={outline.clash !== undefined || undefined}
              >
                {stretches(outline.start, outline.task.minutes).map((stretch, index) => (
                  <div
                    key={index}
                    className={styles.outline}
                    style={cellStyle(stretch.row, stretch.column, stretch.slots)}
                    {...(index === 0
                      ? { ref: preview, ...(drag === null ? placerProps(planner, 60) : {}) }
                      : {})}
                  >
                    {index === 0 && (
                      <span>{outline.clash === undefined ? clock(outline.start) : "Taken"}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <PlacingBar planner={planner} className={styles.placing} />
    </section>
  )
}

/** A task as a run of slots, with a hole for each quarter of an hour that has been focused. */
function Run({
  task,
  planner,
  tools,
  dragging,
}: {
  readonly task: Scheduled
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
}) {
  const parts = stretches(task.start, task.minutes)
  const main = longest(parts)
  const selected = planner.selectedId === task.id
  const handlers = dragging.bind(task, { x: 20, y: 16 })
  return (
    <li
      className={styles.run}
      data-selected={selected || undefined}
      data-done={task.done || undefined}
      data-lifted={dragging.drag?.task.id === task.id || undefined}
    >
      {parts.map((part, index) => {
        const shared = {
          className: styles.stretch,
          style: cellStyle(part.row, part.column, part.slots),
          "data-first": index === 0 || undefined,
          "data-single": part.slots === 1 || undefined,
          "data-last": index === parts.length - 1 || undefined,
        }
        return part === main ? (
          <button
            key={part.row}
            type="button"
            {...handlers}
            {...shared}
            data-task={task.id}
            data-block={task.id}
            aria-pressed={selected}
            onClick={() => planner.select(task.id)}
            onContextMenu={tools.menuAt(task.id)}
          >
            <Shape category={task.category} />
            <strong>{task.title}</strong>
            {task.done && <IconCheck aria-hidden="true" size={16} stroke={3.5} />}
            <span className={styles.hidden}>
              {span(task.start, task.minutes)}, {CATEGORY_NAMES[task.category]}
              {task.done && ", done"}
            </span>
          </button>
        ) : (
          // The rest of the run answers the pointer; the keyboard has the button above.
          <span
            key={part.row}
            {...handlers}
            {...shared}
            aria-hidden="true"
            onClick={() => planner.select(task.id)}
            onContextMenu={tools.menuAt(task.id)}
          />
        )
      })}
      <Holes planner={planner} task={task} />
    </li>
  )
}

/** How far each slot of a task is punched, from 0 to 1 in steps of a minute. */
const punched = (task: Task, focused: number) =>
  Array.from({ length: slotsIn(task.minutes) }, (_, index) =>
    Math.min(1, Math.max(0, (Math.floor(focused / 60) - index * STEP) / STEP)),
  )

function Holes({ planner, task }: { readonly planner: Planner; readonly task: Scheduled }) {
  const reading = readingOf(planner, task, useNow())
  const first = (task.start - DAY_START) / STEP
  return (
    <>
      {punched(task, reading.focused).map((depth, index) => {
        const slot = first + index
        return (
          <span
            key={slot}
            className={styles.hole}
            aria-hidden="true"
            data-out={depth === 1 || undefined}
            style={{
              ...cellStyle(Math.floor(slot / 4), slot % 4, 1),
              ...({ "--depth": depth } as CSSProperties),
            }}
          />
        )
      })}
    </>
  )
}

function Timer({ planner }: { readonly planner: Planner }) {
  const timer = useTimer(planner)
  if (timer === undefined)
    return (
      <section className={styles.timer} aria-label="Timer">
        <h2>Timer</h2>
        <p className={styles.empty}>Every task is done. Type add to go on.</p>
      </section>
    )
  const { task, state } = timer
  const holes = punched(task, timer.focused)
  const readout = stopwatch(timer.over > 0 ? timer.over : timer.left)
  return (
    <section className={styles.timer} aria-label="Timer" data-state={state}>
      <h2>
        Timer
        <span>
          {timer.over > 0
            ? "over"
            : state === "running"
              ? "running"
              : state === "paused"
                ? "on hold"
                : "ready"}
        </span>
      </h2>
      <div className={styles.readout}>
        <p role="timer" style={{ "--chars": readout.length } as CSSProperties}>
          {readout}
          <span className={styles.hidden}>{timer.over > 0 ? " over" : " left"}</span>
        </p>
        <strong>{task.title}</strong>
      </div>
      <div className={styles.strip}>
        <div aria-hidden="true">
          {holes.map((depth, index) => (
            <span
              key={index}
              data-out={depth === 1 || undefined}
              style={{ "--depth": depth } as CSSProperties}
            />
          ))}
        </div>
        <p>
          {holes.filter((depth) => depth === 1).length} of {holes.length} slots punched
        </p>
      </div>
      <div className={styles.keys}>
        <button type="button" data-timer="" data-main="" onClick={timer.press}>
          {state === "running" ? (
            <IconPlayerPauseFilled aria-hidden="true" size={20} />
          ) : (
            <IconPlayerPlayFilled aria-hidden="true" size={20} />
          )}
          {state === "running" ? "Pause" : state === "paused" ? "Resume" : "Start"}
        </button>
        <button type="button" disabled={state === "idle"} onClick={planner.stop}>
          <IconPlayerStopFilled aria-hidden="true" size={20} />
          Stop
        </button>
      </div>
    </section>
  )
}

function Selected({ planner, tools }: { readonly planner: Planner; readonly tools: Tools }) {
  const task = planner.selected
  return (
    <section className={styles.selected} aria-labelledby="selected-title">
      <h2 id="selected-title">Selected</h2>
      {task === undefined ? (
        <p className={styles.empty}>Pick a task from the card or the queue.</p>
      ) : (
        <>
          <div className={styles.about}>
            <strong>{task.title}</strong>
            <p>
              <Shape category={task.category} />
              {CATEGORY_NAMES[task.category]}
            </p>
            <p>
              {task.start === null
                ? `In the queue, ${duration(task.minutes)}`
                : span(task.start, task.minutes)}
            </p>
          </div>
          <div className={styles.keys}>
            {planner.session !== null && planner.session.taskId !== task.id && (
              <button type="button" onClick={() => planner.start(task.id)}>
                <IconPlayerPlayFilled aria-hidden="true" size={18} />
                Start
              </button>
            )}
            <button type="button" onClick={() => planner.toggleDone(task.id)}>
              <IconCheck aria-hidden="true" size={20} stroke={2.5} />
              {task.done ? "Undo" : "Done"}
            </button>
            <button type="button" onClick={() => planner.beginPlacing(task.id)}>
              <IconArrowsMove aria-hidden="true" size={20} stroke={2.5} />
              {task.start === null ? "Punch in" : "Move"}
            </button>
            {task.start !== null && (
              <button
                type="button"
                onClick={() => {
                  planner.unschedule(task.id)
                  planner.focusOn(task.id)
                }}
              >
                <IconArrowBackUp aria-hidden="true" size={20} stroke={2.5} />
                Queue
              </button>
            )}
            <button type="button" onClick={() => tools.openForm(task.id)}>
              <IconPencil aria-hidden="true" size={20} stroke={2.5} />
              Edit
            </button>
            <button type="button" onClick={() => planner.remove(task.id)}>
              <IconTrash aria-hidden="true" size={20} stroke={2.5} />
              Remove
            </button>
          </div>
        </>
      )}
    </section>
  )
}
