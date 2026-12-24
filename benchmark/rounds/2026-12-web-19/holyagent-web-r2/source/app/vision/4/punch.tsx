"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowBackUp,
  IconArrowRight,
  IconCards,
  IconCheck,
  IconClock,
  IconGridDots,
  IconList,
  IconPencil,
  IconPlayerPlay,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type MouseEvent, type SubmitEvent, useEffect, useRef, useState } from "react"

import {
  type Category,
  CATEGORY_NAMES,
  DAY_END,
  DAY_START,
  type PastDay,
  pastWeek,
  STEP,
  summarizeWeek,
  type Task,
} from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import {
  Announcer,
  cx,
  Digits,
  FocusControls,
  Hidden,
  PlaceBar,
  SpeedSwitch,
  Stage,
  TaskDialog,
  Tip,
  useEditor,
} from "../../tide/kit"
import { useShift } from "../../tide/motion"
import { conflictAt, describe, type Planner, remaining, snap, usePlanner } from "../../tide/planner"
import { clock, countdown, fullDate, hours, length, month, span, weekday } from "../../tide/time"
import { EXAMPLES, run, suggest, type View } from "./commands"

import styles from "./punch.module.css"

const SNAP = { duration: 120, easing: "steps(3, end)" }
const ROWS = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, index) => index)
const QUARTERS = [0, 1, 2, 3] as const
/** Up, down, left and right move across the card: a row is an hour, a column a quarter of it. */
const CARD_KEYS = {
  ArrowUp: -60,
  ArrowDown: 60,
  ArrowLeft: -STEP,
  ArrowRight: STEP,
  PageUp: -60,
  PageDown: 60,
}

export function Punch({ fonts }: { readonly fonts: string }) {
  return <Stage theme={cx(styles.theme, fonts)} day={Day} />
}

const SHAPES: Readonly<Record<Category, string>> = {
  deep: "M2 2h12v12H2z",
  admin: "M8 1.5 15 14.5H1z",
  body: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13z",
  home: "M8 .5 15.5 8 8 15.5.5 8z",
  learn: "M5.5 1.5h5v4h4v5h-4v4h-5v-4h-4v-5h4z",
}

/** Categories are told apart by shape alone. */
function Shape({ category }: { readonly category: Category }) {
  return (
    <svg className={styles.shape} viewBox="0 0 16 16" aria-hidden="true">
      <path d={SHAPES[category]} />
    </svg>
  )
}

const mark = (category: Category) => <Shape category={category} />

interface Segment {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** How many of the task's slots come before this stretch. */
  readonly before: number
}

/** The stretches of the card a task covers, one for each hour it touches. */
const segmentsOf = (start: number, duration: number): ReadonlyArray<Segment> => {
  const segments: Array<Segment> = []
  for (let slot = 0; slot < duration / STEP;) {
    const place = (start - DAY_START) / STEP + slot
    const column = place % 4
    const slots = Math.min(4 - column, duration / STEP - slot)
    segments.push({ row: Math.floor(place / 4), column, slots, before: slot })
    slot += slots
  }
  return segments
}

const area = ({ row, column, slots }: Segment) => ({
  gridRow: row + 2,
  gridColumn: `${column + 2} / span ${slots}`,
})

/** The slots of a task that are punched out, and how far along the next one is, in hard fifths. */
const punched = (task: Pick<Task, "focused">) => {
  const slots = task.focused / 60 / STEP
  return { whole: Math.floor(slots), part: Math.floor((slots % 1) * 5) / 5 }
}

function Slit({ index, task }: { readonly index: number; readonly task: Task }) {
  const { whole, part } = punched(task)
  return (
    <span className={styles.slit} data-punched={index < whole || undefined}>
      {index === whole && part > 0 && <span style={{ width: `${part * 100}%` }} />}
    </span>
  )
}

function Day({ today }: { readonly today: Date }) {
  const planner = usePlanner(today)
  const editor = useEditor()
  const [view, setView] = useState<View>("card")
  const [typed, setTyped] = useState("")
  const [reply, setReply] = useState({ text: "", count: 0 })
  const command = useRef<HTMLInputElement>(null)
  const card = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.target instanceof HTMLInputElement) return
      if (command.current === null || document.querySelector("[role=dialog]") !== null) return
      event.preventDefault()
      command.current.focus()
    }
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [])

  /** The slot under a point, as the start of a task of this length. */
  const startAt = (x: number, y: number, duration: number) => {
    const cells = card.current?.querySelectorAll("[data-corner]")
    const first = cells?.[0]?.getBoundingClientRect()
    const last = cells?.[1]?.getBoundingClientRect()
    if (first === undefined || last === undefined || last.width === 0) return null
    if (x < first.left || x > last.right || y < first.top || y > last.bottom) return null
    const column = Math.floor(((x - first.left) / (last.right - first.left)) * 4)
    const row = Math.floor(((y - first.top) / (last.bottom - first.top)) * ROWS.length)
    return snap(DAY_START + row * 60 + column * STEP, duration)
  }

  const { drag, ghostRef, handle } = useTaskDrag({
    locate: (held, id) => {
      const task = planner.tasks.find((item) => item.id === id)
      return task === undefined ? null : startAt(held.x, held.y, task.duration)
    },
    drop: planner.schedule,
    lift: () => setView("card"),
    landing: SNAP,
  })
  const dragged = planner.tasks.find((task) => task.id === drag?.id)

  const place = (id: string) => {
    if (planner.beginPlacing(id)) setView("card")
  }

  const send = (event: SubmitEvent) => {
    event.preventDefault()
    if (typed.trim() === "") return
    const text = run(typed, planner, setView)
    setReply(({ count }) => ({ text, count: count + 1 }))
    setTyped("")
  }

  const target =
    dragged !== undefined && drag !== null && drag.start !== null
      ? { task: dragged, start: drag.start }
      : planner.placing
  const { stats } = planner
  const subject = planner.active ?? planner.selected ?? planner.next
  const detail = planner.selected ?? subject

  return (
    <main className={styles.page} data-view={view}>
      <div className={styles.top}>
        <Link href="/" prefetch={false} className={styles.brand}>
          Tide
        </Link>
        <form className={styles.command} onSubmit={send}>
          <Command
            planner={planner}
            typed={typed}
            onTyped={setTyped}
            input={command}
            reply={reply.text}
          />
          <button type="submit" className={styles.runButton}>
            Run
          </button>
        </form>
        <ToggleGroup
          aria-label="View"
          className={styles.switch}
          value={[view === "week" ? "week" : "card"]}
          onValueChange={([next]) => next !== undefined && setView(next)}
        >
          <Toggle value="card" className={styles.switchItem}>
            Day
          </Toggle>
          <Toggle value="week" className={styles.switchItem}>
            Week
          </Toggle>
        </ToggleGroup>
        <button type="button" className={styles.new} data-focus="home" onClick={editor.add}>
          <IconPlus size={18} stroke={3} aria-hidden="true" /> New task
        </button>
      </div>
      <output className={styles.reply}>
        <span key={reply.count}>{reply.text}</span>
      </output>

      <header className={styles.header}>
        <h1 aria-label={fullDate(today)}>
          {weekday(today, "short")} {today.getDate()} {month(today, "short")}
        </h1>
        <dl className={styles.totals}>
          <div>
            <dt>Planned</dt>
            <dd>{hours(stats.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{hours(stats.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {stats.done}/{stats.total}
            </dd>
          </div>
        </dl>
      </header>

      {view === "week" ? (
        <Week today={today} />
      ) : (
        <div className={styles.panels}>
          <div className={styles.left}>
            <Queue planner={planner} dragged={drag?.id} handle={handle} onPlace={place} />
            <section className={styles.commands} aria-labelledby="commands-title">
              <h2 id="commands-title">Commands</h2>
              <ul>
                {EXAMPLES.map((example) => (
                  <li key={example}>
                    <button
                      type="button"
                      onClick={() => {
                        setTyped(example)
                        command.current?.focus()
                      }}
                    >
                      {example}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className={styles.card} aria-label="Today’s card">
            <Card
              planner={planner}
              card={card}
              target={target}
              dragged={drag?.id}
              handle={handle}
              startAt={startAt}
            />
          </section>

          <div className={styles.right}>
            {subject !== undefined && <Timer planner={planner} task={subject} />}
            {planner.placing !== null ? (
              <div className={styles.dock}>
                <PlaceBar
                  planner={planner}
                  key={planner.placing.task.id}
                  keys={CARD_KEYS}
                  className={styles.placeBar}
                />
              </div>
            ) : (
              detail !== undefined && (
                <Detail
                  planner={planner}
                  task={detail}
                  chosen={planner.selected !== undefined}
                  onPlace={place}
                  onEdit={editor.edit}
                />
              )
            )}
          </div>
        </div>
      )}

      <Bar view={view} onView={setView} planner={planner} />
      {dragged !== undefined && (
        <div ref={ghostRef} className={styles.ghost} aria-hidden="true">
          <Shape category={dragged.category} /> {dragged.title}
        </div>
      )}
      <Announcer planner={planner} />
      <TaskDialog planner={planner} editor={editor} mark={mark} />
    </main>
  )
}

function Command({
  planner,
  typed,
  onTyped,
  input,
  reply,
}: {
  readonly planner: Planner
  readonly typed: string
  readonly onTyped: (typed: string) => void
  readonly input: React.RefObject<HTMLInputElement | null>
  /** The answer to the last command, which the empty line shows until the next is typed. */
  readonly reply: string
}) {
  const [listing, setListing] = useState(false)
  const items = listing ? suggest(typed, planner.tasks) : []
  return (
    // The list is drawn here and not in a popup, which would hide the rest of the page from a
    // screen reader for as long as someone types.
    <Autocomplete.Root
      inline
      open
      items={items}
      filter={null}
      value={typed}
      onValueChange={(value) => {
        onTyped(value)
        setListing(value !== "")
      }}
    >
      <span className={styles.prompt} aria-hidden="true">
        &gt;
      </span>
      <Autocomplete.Input
        ref={input}
        className={styles.commandInput}
        aria-label="Command line"
        aria-keyshortcuts="/"
        placeholder={reply === "" ? "Press / and type: add Read 45m at 14:00" : reply}
        autoCapitalize="off"
        spellCheck={false}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") setListing(true)
          if (event.key !== "Escape" || !listing) return
          event.preventBaseUIHandler()
          setListing(false)
        }}
      />
      <Autocomplete.List
        className={styles.suggestions}
        aria-label="Suggestions"
        data-empty={items.length === 0 || undefined}
      >
        {(item: string) => (
          <Autocomplete.Item key={item} value={item} className={styles.suggestion}>
            {item}
          </Autocomplete.Item>
        )}
      </Autocomplete.List>
    </Autocomplete.Root>
  )
}

type Handle = ReturnType<typeof useTaskDrag>["handle"]

function Queue({
  planner,
  dragged,
  handle,
  onPlace,
}: {
  readonly planner: Planner
  readonly dragged: string | undefined
  readonly handle: Handle
  readonly onPlace: (id: string) => void
}) {
  const list = useRef<HTMLUListElement>(null)
  const { selected, waiting } = planner
  useShift(list, waiting.map(({ id }) => id).join(), SNAP)
  return (
    <section className={styles.queue} aria-labelledby="queue-title">
      <h2 id="queue-title">
        Queue <span>{waiting.length}</span>
      </h2>
      {waiting.length === 0 && <p className={styles.empty}>Empty. Type “add” and a name.</p>}
      <ul ref={list}>
        {waiting.map((task) => (
          <li
            key={task.id}
            className={styles.row}
            data-item={task.id}
            data-dragged={dragged === task.id || undefined}
            data-selected={selected?.id === task.id || undefined}
            {...handle(task.id)}
          >
            <button
              type="button"
              className={styles.pick}
              data-focus={task.id}
              data-done={task.done || undefined}
              aria-pressed={selected?.id === task.id}
              onClick={() => planner.select(task.id)}
            >
              <Shape category={task.category} />
              <strong>{task.title}</strong>
              <span>
                #{task.number} {task.duration}m
              </span>
              <Hidden>
                {CATEGORY_NAMES[task.category]}
                {task.done && ", done"}
              </Hidden>
            </button>
            <Tip label="Punch in">
              <button
                type="button"
                className={styles.square}
                aria-label={`Punch in ${task.title}`}
                onClick={() => onPlace(task.id)}
              >
                <IconArrowRight size={18} stroke={2.5} aria-hidden="true" />
              </button>
            </Tip>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The day as a matrix: a row for each hour, a column for each quarter, tasks over their slots. */
function Card({
  planner,
  card,
  target,
  dragged,
  handle,
  startAt,
}: {
  readonly planner: Planner
  readonly card: React.RefObject<HTMLDivElement | null>
  readonly target: { readonly task: Task; readonly start: number } | null
  readonly dragged: string | undefined
  readonly handle: Handle
  readonly startAt: (x: number, y: number, duration: number) => number | null
}) {
  const { now, placing, selected } = planner
  const row = Math.floor((now - DAY_START) / 60)
  const shown = placing?.start ?? null

  useEffect(() => {
    if (shown === null) return
    card.current
      ?.querySelector(`[data-hour="${Math.floor(shown / 60)}"]`)
      ?.scrollIntoView({ block: "nearest" })
  }, [shown, card])

  const pick = (event: MouseEvent) => {
    if (placing === null) return
    const start = startAt(event.clientX, event.clientY, placing.task.duration)
    if (start !== null) planner.placeNear(start)
  }
  const blocked =
    target !== null &&
    conflictAt(planner.tasks, target.task.id, target.start, target.task.duration) !== undefined

  return (
    // A press picks the slot while one is chosen; the bar's buttons and arrow keys do the same.
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
    <div className={styles.matrix} ref={card} onClick={pick}>
      <span className={styles.corner} aria-hidden="true" />
      {QUARTERS.map((quarter) => (
        <span key={quarter} className={styles.quarter} aria-hidden="true">
          :{String(quarter * STEP).padStart(2, "0")}
        </span>
      ))}
      {ROWS.map((index) => (
        <span
          key={index}
          className={styles.hour}
          data-now={index === row || undefined}
          data-hour={DAY_START / 60 + index}
          style={{ gridRow: index + 2 }}
          aria-hidden="true"
        >
          {String(DAY_START / 60 + index).padStart(2, "0")}
        </span>
      ))}
      {ROWS.flatMap((index) =>
        QUARTERS.map((quarter) => (
          <span
            key={`${index}:${quarter}`}
            className={styles.cell}
            data-corner={
              (index === 0 && quarter === 0) ||
              (index === ROWS.length - 1 && quarter === 3) ||
              undefined
            }
            style={{ gridRow: index + 2, gridColumn: quarter + 2 }}
            aria-hidden="true"
          >
            <span className={styles.slit} />
          </span>
        )),
      )}
      <ol className={styles.tasks}>
        {planner.scheduled.map((task) => {
          const segments = segmentsOf(task.start ?? 0, task.duration)
          const main = segments.reduce((best, segment) =>
            segment.slots > best.slots ? segment : best,
          )
          const state = {
            "data-selected": selected?.id === task.id || undefined,
            "data-done": task.done || undefined,
            "data-dragged": dragged === task.id || placing?.task.id === task.id || undefined,
          }
          return (
            <li key={task.id}>
              {segments.map((segment) => (
                <div
                  key={segment.before}
                  className={styles.segment}
                  style={area(segment)}
                  {...state}
                  data-from={segment.before === 0 || undefined}
                  data-to={segment.before + segment.slots === task.duration / STEP || undefined}
                >
                  {segment === main ? (
                    <button
                      type="button"
                      className={styles.task}
                      data-block={task.id}
                      data-focus={task.id}
                      aria-pressed={selected?.id === task.id}
                      onClick={() => planner.select(task.id)}
                      {...handle(task.id)}
                    >
                      <Shape category={task.category} />
                      <strong>{task.title}</strong>
                      {task.done && <IconCheck size={16} stroke={3} aria-hidden="true" />}
                      <Hidden>
                        {describe(task).slice(task.title.length)}, {CATEGORY_NAMES[task.category]}
                      </Hidden>
                    </button>
                  ) : (
                    // The rest of the task's slots answer to a pointer as its button does.
                    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
                    <span
                      className={styles.task}
                      onClick={() => planner.select(task.id)}
                      {...handle(task.id)}
                    />
                  )}
                  <span className={styles.slits} aria-hidden="true">
                    {Array.from(
                      { length: segment.slots },
                      (_, index) => segment.before + index,
                    ).map((index) => (
                      <Slit key={index} index={index} task={task} />
                    ))}
                  </span>
                </div>
              ))}
            </li>
          )
        })}
      </ol>
      {target !== null &&
        segmentsOf(target.start, target.task.duration).map((segment) => (
          <span
            key={segment.before}
            className={styles.target}
            data-blocked={blocked || undefined}
            style={area(segment)}
            aria-hidden="true"
          >
            {segment.before === 0 && (blocked ? "Taken" : clock(target.start))}
          </span>
        ))}
      {row >= 0 && (
        <span className={styles.nowRow} style={{ gridRow: row + 2 }} aria-hidden="true">
          <span style={{ left: `${((now % 60) / 60) * 100}%` }} />
        </span>
      )}
    </div>
  )
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

function Timer({ planner, task }: { readonly planner: Planner; readonly task: Task }) {
  const status = planner.timer?.id === task.id ? planner.timer.status : "idle"
  const slots = task.duration / STEP
  return (
    <section className={styles.timer} data-status={status} aria-labelledby="timer-title">
      <h2 id="timer-title">Timer</h2>
      <p className={styles.timerTask}>{task.title}</p>
      <Digits seconds={remaining(task)} className={styles.numerals} />
      <div className={styles.strip} aria-hidden="true">
        {Array.from({ length: slots }, (_, index) => index).map((index) => (
          <Slit key={index} index={index} task={task} />
        ))}
      </div>
      <p className={styles.count}>
        {punched(task).whole} of {plural(slots, "slot")} punched
      </p>
      <div className={styles.controls}>
        <FocusControls
          planner={planner}
          task={task}
          primary={styles.primary}
          quiet={styles.secondary}
        />
      </div>
      <SpeedSwitch planner={planner} />
    </section>
  )
}

function Detail({
  planner,
  task,
  chosen,
  onPlace,
  onEdit,
}: {
  readonly planner: Planner
  readonly task: Task
  /** Whether the person selected the task, which on a phone opens its actions over the card. */
  readonly chosen: boolean
  readonly onPlace: (id: string) => void
  readonly onEdit: (id: string) => void
}) {
  const scheduled = task.start !== null
  const icon = { size: 18, stroke: 2.25, "aria-hidden": true } as const
  return (
    <section
      className={styles.detail}
      data-chosen={chosen || undefined}
      aria-labelledby="task-title"
    >
      <h2 id="task-title">Task #{task.number}</h2>
      <p className={styles.taskName}>{task.title}</p>
      <dl className={styles.facts}>
        <dt>Kind</dt>
        <dd>
          <Shape category={task.category} /> {CATEGORY_NAMES[task.category]}
        </dd>
        <dt>Slots</dt>
        <dd>
          {task.start === null
            ? `${length(task.duration)}, queued`
            : span(task.start, task.duration)}
        </dd>
      </dl>
      <fieldset className={styles.actions} aria-label={`Actions for ${task.title}`}>
        {planner.timer?.id !== task.id && (
          <button type="button" onClick={() => planner.start(task.id)}>
            <IconPlayerPlay {...icon} /> Start
          </button>
        )}
        <button type="button" onClick={() => planner.toggleDone(task.id)}>
          <IconCheck {...icon} /> {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => onPlace(task.id)}>
          <IconArrowRight {...icon} /> {scheduled ? "Move" : "Punch in"}
        </button>
        {scheduled && (
          <button type="button" onClick={() => planner.unschedule(task.id)}>
            <IconArrowBackUp {...icon} /> Queue
          </button>
        )}
        <button type="button" onClick={() => onEdit(task.id)}>
          <IconPencil {...icon} /> Edit
        </button>
        <button type="button" onClick={() => planner.remove(task.id)}>
          <IconTrash {...icon} /> Remove
        </button>
      </fieldset>
    </section>
  )
}

/** One past day as a small card: planned slots in yellow, the focused ones punched out. */
function SmallCard({ day }: { readonly day: PastDay }) {
  const slots = new Map(
    day.tasks.flatMap((task) =>
      Array.from(
        { length: task.planned / STEP },
        (_, index) =>
          [
            (task.start - DAY_START) / STEP + index,
            index < Math.round(task.focused / STEP) ? "punched" : "planned",
          ] as const,
      ),
    ),
  )
  const holes = [...slots.values()].filter((kind) => kind === "punched").length
  return (
    <li className={styles.small}>
      <h3>
        {weekday(day.date, "short")} {day.date.getDate()}
      </h3>
      <div className={styles.miniature} aria-hidden="true">
        {ROWS.flatMap((row) =>
          QUARTERS.map((quarter) => (
            <span key={`${row}:${quarter}`} data-kind={slots.get(row * 4 + quarter)} />
          )),
        )}
      </div>
      <p>
        <strong>{holes}</strong> of {slots.size} punched
      </p>
    </li>
  )
}

function Week({ today }: { readonly today: Date }) {
  const days = pastWeek(today)
  const week = summarizeWeek(days)
  return (
    // The view scrolls on a small screen, so the keyboard has to reach it.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={styles.week} aria-label="Weekly review" tabIndex={0}>
      <section aria-labelledby="cards-title">
        <h2 id="cards-title">Past seven cards</h2>
        <ul className={styles.pile}>
          {days.map((day) => (
            <SmallCard key={day.date.getTime()} day={day} />
          ))}
          <li className={styles.sum}>
            <h3>Total</h3>
            <p>
              <strong>{Math.round((week.focused / week.planned) * 100)}%</strong> of the plan
              focused
            </p>
          </li>
        </ul>
      </section>
      <section aria-labelledby="figures-title">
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
            {days.map((day) => (
              <tr key={day.date.getTime()} data-best={day === week.best || undefined}>
                <th scope="row">
                  {weekday(day.date, "short")} {day.date.getDate()}
                </th>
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
                {week.done}/{week.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <table>
          <thead>
            <tr>
              <th scope="col">Kind</th>
              <th scope="col">Focus</th>
            </tr>
          </thead>
          <tbody>
            {week.categories.map(({ category, focused }) => (
              <tr key={category}>
                <th scope="row">
                  <Shape category={category} /> {CATEGORY_NAMES[category]}
                </th>
                <td>{hours(focused)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </section>
  )
}

const VIEWS = [
  ["card", "Card", IconGridDots],
  ["queue", "Queue", IconList],
  ["timer", "Timer", IconClock],
  ["week", "Week", IconCards],
] as const

function Bar({
  view,
  onView,
  planner,
}: {
  readonly view: View
  readonly onView: (view: View) => void
  readonly planner: Planner
}) {
  return (
    <ToggleGroup
      aria-label="Part of the planner"
      className={styles.bar}
      value={[view]}
      onValueChange={([next]) => next !== undefined && onView(next)}
    >
      {VIEWS.map(([value, name, Icon]) => (
        <Toggle key={value} value={value} className={styles.barItem}>
          <Icon size={20} stroke={2.25} aria-hidden="true" />
          {value === "timer" && planner.active !== undefined ? (
            <span>
              <Hidden>{name} </Hidden>
              {countdown(remaining(planner.active))}
            </span>
          ) : (
            name
          )}
        </Toggle>
      ))}
    </ToggleGroup>
  )
}
