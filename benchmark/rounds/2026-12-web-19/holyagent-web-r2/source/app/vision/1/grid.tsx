"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowBackUp,
  IconCalendarPlus,
  IconCalendarWeek,
  IconCheck,
  IconClock,
  IconInbox,
  IconListDetails,
  IconPencil,
  IconPlayerPlay,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import {
  type MouseEvent,
  type RefObject,
  type SubmitEvent,
  useEffect,
  useRef,
  useState,
} from "react"

import {
  type Category,
  CATEGORY_NAMES,
  DAY_END,
  DAY_START,
  pastWeek,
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
import { reveal, scrollRegion, useOpenAt, useShift } from "../../tide/motion"
import { parsePhrase } from "../../tide/phrase"
import {
  describe,
  nearestFree,
  type Planner,
  progress,
  remaining,
  snap,
  usePlanner,
} from "../../tide/planner"
import { clock, countdown, fullDate, hours, length, month, span, weekday } from "../../tide/time"

import styles from "./grid.module.css"

const HOUR = 72
const MOVE = { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" }
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index)

const offset = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR

type View = "inbox" | "day" | "focus" | "week"

export function Grid() {
  return <Stage theme={styles.theme ?? ""} day={Day} />
}

function Square({ category }: { readonly category: Category }) {
  return <span className={styles.square} data-category={category} aria-hidden="true" />
}

const mark = (category: Category) => <Square category={category} />

function Day({ today }: { readonly today: Date }) {
  const planner = usePlanner(today)
  const editor = useEditor()
  const [view, setView] = useState<View>("day")
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)

  const startAt = (y: number, id: string) => {
    const task = planner.tasks.find((item) => item.id === id)
    const top = track.current?.getBoundingClientRect().top
    if (task === undefined || top === undefined) return null
    const start = snap(DAY_START + ((y - top) / HOUR) * 60, task.duration)
    return nearestFree(planner.tasks, id, task.duration, start)
  }

  const { drag, ghostRef, handle } = useTaskDrag({
    locate: (held, id) => {
      const box = scroller.current?.getBoundingClientRect()
      const inside =
        box !== undefined &&
        held.x > box.left &&
        held.x < box.right &&
        held.y > box.top &&
        held.y < box.bottom
      return inside ? startAt(held.top, id) : null
    },
    drop: planner.schedule,
    // On a narrow screen a task lifted from the inbox brings the day into view to be dropped on.
    lift: () => setView("day"),
    scroller,
    landing: MOVE,
  })
  const dragged = planner.tasks.find((task) => task.id === drag?.id)

  const place = (id: string) => {
    if (planner.beginPlacing(id)) setView("day")
  }
  const begin = (id: string) => {
    planner.start(id)
  }

  const slot =
    dragged !== undefined && drag !== null && drag.start !== null
      ? { task: dragged, start: drag.start }
      : planner.placing
  const subject = planner.active ?? planner.selected ?? planner.next
  const detail = planner.selected ?? subject

  return (
    <main className={styles.page} data-view={view}>
      <header className={styles.header}>
        <h1 className={styles.date}>
          {weekday(today)} {today.getDate()}
          <span>
            {month(today)} {today.getFullYear()}
          </span>
        </h1>
        <div className={styles.summary}>
          <Link href="/" prefetch={false} className={styles.brand}>
            Tide
          </Link>
          <ToggleGroup
            aria-label="View"
            className={styles.switch}
            value={[view === "week" ? "week" : "day"]}
            onValueChange={([next]) => next !== undefined && setView(next)}
          >
            <Toggle value="day" className={styles.switchItem}>
              Day
            </Toggle>
            <Toggle value="week" className={styles.switchItem}>
              Week
            </Toggle>
          </ToggleGroup>
          <dl className={styles.totals}>
            <div>
              <dt>Planned</dt>
              <dd>{hours(planner.stats.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{hours(planner.stats.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {planner.stats.done}/{planner.stats.total}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      {view === "week" ? (
        <Week today={today} />
      ) : (
        <div className={styles.columns} key="day">
          <Inbox
            planner={planner}
            dragged={drag?.id}
            handle={handle}
            onPlace={place}
            onStart={begin}
            onNew={editor.add}
          />
          <section className={cx(styles.column, styles.day)} aria-labelledby="day-title">
            <div className={styles.head}>
              <h2 id="day-title">Timeline</h2>
              <button
                type="button"
                className={styles.text}
                onClick={() =>
                  scrollRegion(scroller.current, {
                    top: offset(planner.now) - (scroller.current?.clientHeight ?? 0) / 3,
                  })
                }
              >
                <IconClock size={16} aria-hidden="true" /> Now
              </button>
            </div>
            <Timeline
              planner={planner}
              scroller={scroller}
              track={track}
              slot={slot}
              dragged={drag?.id}
              handle={handle}
              startAt={startAt}
            />
            <div className={styles.dock}>
              {planner.placing !== null ? (
                <PlaceBar planner={planner} key={planner.placing.task.id} />
              ) : (
                planner.selected !== undefined &&
                planner.selected.start !== null && (
                  <div className={styles.strip}>
                    <Actions
                      planner={planner}
                      task={planner.selected}
                      onPlace={place}
                      onEdit={editor.edit}
                      brief
                    />
                  </div>
                )
              )}
            </div>
          </section>
          <section className={cx(styles.column, styles.focus)} aria-labelledby="focus-title">
            <div className={styles.head}>
              <h2 id="focus-title">Focus</h2>
            </div>
            <div className={styles.panel}>
              {subject === undefined ? (
                <p className={styles.empty}>Schedule a task to start a focus session.</p>
              ) : (
                <Focus planner={planner} task={subject} />
              )}
              {detail !== undefined && (
                <div className={styles.detail}>
                  <h3>
                    <Square category={detail.category} />
                    {detail.title}
                  </h3>
                  <dl className={styles.facts}>
                    <dt>Category</dt>
                    <dd>{CATEGORY_NAMES[detail.category]}</dd>
                    <dt>Slot</dt>
                    <dd className={styles.mono}>
                      {detail.start === null ? "In the inbox" : span(detail.start, detail.duration)}
                    </dd>
                    <dt>Focused</dt>
                    <dd className={styles.mono}>
                      {hours(detail.focused / 60)} of {hours(detail.duration)}
                    </dd>
                  </dl>
                  <Actions
                    planner={planner}
                    task={detail}
                    onPlace={place}
                    onEdit={editor.edit}
                    brief={false}
                  />
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      <Tabs view={view} onView={setView} planner={planner} />
      {dragged !== undefined && (
        <div
          ref={ghostRef}
          className={styles.ghost}
          style={{ height: offset(DAY_START + dragged.duration) - 2 }}
          aria-hidden="true"
        >
          <Square category={dragged.category} />
          {dragged.title}
        </div>
      )}
      <Announcer planner={planner} />
      <TaskDialog planner={planner} editor={editor} mark={mark} />
    </main>
  )
}

type Handle = ReturnType<typeof useTaskDrag>["handle"]

function Inbox({
  planner,
  dragged,
  handle,
  onPlace,
  onStart,
  onNew,
}: {
  readonly planner: Planner
  readonly dragged: string | undefined
  readonly handle: Handle
  readonly onPlace: (id: string) => void
  readonly onStart: (id: string) => void
  readonly onNew: () => void
}) {
  const [phrase, setPhrase] = useState("")
  const list = useRef<HTMLUListElement>(null)
  const { waiting } = planner
  useShift(list, waiting.map(({ id }) => id).join(), MOVE)

  const add = (event: SubmitEvent) => {
    event.preventDefault()
    const draft = parsePhrase(phrase)
    if (draft.title === "") return
    planner.add({ ...draft, start: null })
    setPhrase("")
  }

  return (
    <section className={cx(styles.column, styles.inbox)} aria-labelledby="inbox-title">
      <div className={styles.head}>
        <h2 id="inbox-title">
          Inbox <span>{waiting.length}</span>
        </h2>
        <button type="button" className={styles.text} data-focus="home" onClick={onNew}>
          <IconPlus size={16} aria-hidden="true" /> New task
        </button>
      </div>
      <form className={styles.quick} onSubmit={add}>
        <label htmlFor="quick">
          <Hidden>Add a task to the inbox</Hidden>
        </label>
        <input
          id="quick"
          value={phrase}
          onChange={(event) => setPhrase(event.target.value)}
          placeholder="Type a task, 45 min"
          autoComplete="off"
        />
        <button type="submit" className={styles.text} disabled={phrase.trim() === ""}>
          Add
        </button>
      </form>
      {waiting.length === 0 && (
        <p className={styles.empty}>Nothing is waiting. Every task has its slot.</p>
      )}
      <ul className={styles.list} ref={list}>
        {waiting.map((task) => (
          <li
            key={task.id}
            className={styles.row}
            data-item={task.id}
            data-dragged={dragged === task.id || undefined}
            data-selected={planner.selected?.id === task.id || undefined}
            data-done={task.done || undefined}
            {...handle(task.id)}
          >
            <Tip label={task.done ? "Reopen" : "Mark done"}>
              <Checkbox.Root
                className={styles.check}
                checked={task.done}
                onCheckedChange={() => planner.toggleDone(task.id)}
                aria-label={`Done: ${task.title}`}
              >
                <Checkbox.Indicator className={styles.tick}>
                  <IconCheck size={14} stroke={3} aria-hidden="true" />
                </Checkbox.Indicator>
              </Checkbox.Root>
            </Tip>
            <button
              type="button"
              className={styles.name}
              data-focus={task.id}
              aria-pressed={planner.selected?.id === task.id}
              onClick={() => planner.select(task.id)}
            >
              <span>{task.title}</span>
              <small>
                <Square category={task.category} />
                {CATEGORY_NAMES[task.category]}, {length(task.duration)}
              </small>
            </button>
            <Tip label="Schedule">
              <button
                type="button"
                className={styles.icon}
                aria-label={`Schedule ${task.title}`}
                onClick={() => onPlace(task.id)}
              >
                <IconCalendarPlus size={18} aria-hidden="true" />
              </button>
            </Tip>
            <Tip label="Start focus">
              <button
                type="button"
                className={styles.icon}
                aria-label={`Start focus on ${task.title}`}
                onClick={() => onStart(task.id)}
              >
                <IconPlayerPlay size={18} aria-hidden="true" />
              </button>
            </Tip>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Timeline({
  planner,
  scroller,
  track,
  slot,
  dragged,
  handle,
  startAt,
}: {
  readonly planner: Planner
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly track: RefObject<HTMLDivElement | null>
  readonly slot: { readonly task: Task; readonly start: number } | null
  readonly dragged: string | undefined
  readonly handle: Handle
  readonly startAt: (y: number, id: string) => number | null
}) {
  const { placing, now } = planner
  useOpenAt(scroller, ({ clientHeight }) => ({ top: offset(now) - clientHeight / 3 }))

  const from = placing === null ? null : offset(placing.start)
  const size = placing === null ? 0 : offset(DAY_START + placing.task.duration)
  useEffect(() => {
    if (from !== null) reveal(scroller.current, "y", from, from + size)
  }, [from, size, scroller])

  const { selected } = planner
  // The task in hand stays clear of the row of actions over the foot of the hours.
  const top =
    selected?.start === undefined || selected.start === null ? null : offset(selected.start)
  const height = selected === undefined ? 0 : offset(DAY_START + selected.duration)
  useEffect(() => {
    if (top !== null) reveal(scroller.current, "y", top, top + height, 88)
  }, [top, height, scroller])

  const pick = (event: MouseEvent) => {
    if (placing === null) return
    const start = startAt(event.clientY - size / 2, placing.task.id)
    if (start !== null) planner.placeNear(start)
  }

  return (
    <div className={styles.scroller} ref={scroller}>
      {/* A press picks the slot while one is chosen; the bar's buttons and arrow keys do the same. */}
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events */}
      <div
        className={styles.track}
        ref={track}
        style={{ height: offset(DAY_END) }}
        data-placing={placing !== null || undefined}
        onClick={pick}
      >
        <div aria-hidden="true">
          {HOURS.filter((index) => Math.abs(now - DAY_START - index * 60) > 14).map((index) => (
            <span key={index} className={styles.hour} style={{ top: index * HOUR }}>
              {clock(DAY_START + index * 60)}
            </span>
          ))}
        </div>
        <ol className={styles.blocks}>
          {planner.scheduled.map((task) => {
            const running = planner.timer?.id === task.id
            return (
              <li
                key={task.id}
                className={styles.slot}
                style={{
                  top: offset(task.start ?? 0) + 1,
                  height: offset(DAY_START + task.duration) - 2,
                }}
              >
                <button
                  type="button"
                  className={styles.block}
                  data-block={task.id}
                  data-focus={task.id}
                  data-size={task.duration < 30 ? "small" : task.duration < 45 ? "medium" : "large"}
                  data-done={task.done || undefined}
                  data-running={running || undefined}
                  data-dragged={dragged === task.id || placing?.task.id === task.id || undefined}
                  aria-pressed={planner.selected?.id === task.id}
                  onClick={() => planner.select(task.id)}
                  {...handle(task.id)}
                >
                  <span className={styles.band} aria-hidden="true">
                    <span style={{ transform: `scaleY(${progress(task)})` }} />
                  </span>
                  <Square category={task.category} />
                  <span className={styles.title}>
                    {task.title}
                    <Hidden>{describe(task).slice(task.title.length)}</Hidden>
                  </span>
                  {task.done && <IconCheck size={14} stroke={2.5} aria-hidden="true" />}
                  <span className={styles.when} aria-hidden="true">
                    {running ? countdown(remaining(task)) : length(task.duration)}
                  </span>
                  <small aria-hidden="true">{span(task.start ?? 0, task.duration)}</small>
                </button>
              </li>
            )
          })}
        </ol>
        {slot !== null && (
          <div
            className={styles.outline}
            style={{
              transform: `translateY(${offset(slot.start)}px)`,
              height: offset(DAY_START + slot.task.duration),
            }}
            aria-hidden="true"
          >
            {span(slot.start, slot.task.duration)}
          </div>
        )}
        {now >= DAY_START && (
          <div className={styles.now} style={{ top: offset(now) }} aria-hidden="true">
            <span>{clock(now)}</span>
          </div>
        )}
      </div>
    </div>
  )
}

function Focus({ planner, task }: { readonly planner: Planner; readonly task: Task }) {
  const status = planner.timer?.id === task.id ? planner.timer.status : "idle"
  const words = {
    idle: task.done ? "Done" : "Ready",
    running: "In focus",
    paused: "Paused",
    up: "Time is up",
  }[status]
  return (
    <div className={styles.timer} data-status={status}>
      <p className={styles.state}>
        {words}: {task.title}
      </p>
      <Digits seconds={remaining(task)} className={styles.numerals} />
      <div className={styles.line} aria-hidden="true">
        <span style={{ transform: `scaleX(${progress(task)})` }} />
      </div>
      <div className={styles.controls}>
        <FocusControls
          planner={planner}
          task={task}
          primary={styles.primary}
          quiet={styles.secondary}
        />
      </div>
      <SpeedSwitch planner={planner} />
    </div>
  )
}

/** What can be done with a task: words in the panel, icons over words above the phone's tabs. */
function Actions({
  planner,
  task,
  onPlace,
  onEdit,
  brief,
}: {
  readonly planner: Planner
  readonly task: Task
  readonly onPlace: (id: string) => void
  readonly onEdit: (id: string) => void
  readonly brief: boolean
}) {
  const scheduled = task.start !== null
  const busy = planner.timer?.id === task.id
  return (
    <fieldset
      className={brief ? styles.brief : styles.actions}
      aria-label={`Actions for ${task.title}`}
    >
      {!busy && (brief || planner.active !== undefined) && !task.done && (
        <button type="button" className={styles.action} onClick={() => planner.start(task.id)}>
          <IconPlayerPlay size={18} aria-hidden="true" /> Focus
        </button>
      )}
      <button type="button" className={styles.action} onClick={() => planner.toggleDone(task.id)}>
        <IconCheck size={18} aria-hidden="true" /> {task.done ? "Reopen" : "Done"}
      </button>
      <button type="button" className={styles.action} onClick={() => onPlace(task.id)}>
        <IconCalendarPlus size={18} aria-hidden="true" /> {scheduled ? "Move" : "Schedule"}
      </button>
      {scheduled && (
        <button type="button" className={styles.action} onClick={() => planner.unschedule(task.id)}>
          <IconArrowBackUp size={18} aria-hidden="true" /> {brief ? "Inbox" : "To inbox"}
        </button>
      )}
      <button type="button" className={styles.action} onClick={() => onEdit(task.id)}>
        <IconPencil size={18} aria-hidden="true" /> Edit
      </button>
      <button type="button" className={styles.action} onClick={() => planner.remove(task.id)}>
        <IconTrash size={18} aria-hidden="true" /> Remove
      </button>
    </fieldset>
  )
}

function Week({ today }: { readonly today: Date }) {
  const days = pastWeek(today)
  const week = summarizeWeek(days)
  const longest = Math.max(...days.map((day) => day.planned))
  return (
    // The view scrolls on a small screen, so the keyboard has to reach it.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={styles.week} key="week" aria-label="Weekly review" tabIndex={0}>
      <section aria-labelledby="week-title">
        <div className={styles.head}>
          <h2 id="week-title">Past seven days</h2>
          <p className={styles.key}>
            <span data-kind="focused" /> Focused <span data-kind="planned" /> Planned
          </p>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
              <th scope="col">Share of plan</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date.getTime()} data-best={day === week.best || undefined}>
                <th scope="row" aria-label={fullDate(day.date)}>
                  <span className={styles.wide}>{weekday(day.date)}</span>
                  <span className={styles.narrow}>{weekday(day.date, "short")}</span>{" "}
                  {day.date.getDate()}
                </th>
                <td>{hours(day.planned)}</td>
                <td>{hours(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
                <td>
                  <Hidden>{Math.round((day.focused / day.planned) * 100)}%</Hidden>
                  <span
                    className={styles.bar}
                    style={{ width: `${(day.planned / longest) * 100}%` }}
                    aria-hidden="true"
                  >
                    <span style={{ width: `${(day.focused / day.planned) * 100}%` }} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{hours(week.planned)}</td>
              <td>{hours(week.focused)}</td>
              <td>
                {week.done}/{week.tasks}
              </td>
              <td>{Math.round((week.focused / week.planned) * 100)}% of the plan focused</td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <div className={styles.head}>
          <h2 id="where-title">Where the focus went</h2>
        </div>
        <ul className={styles.where}>
          {week.categories.map(({ category, focused }) => (
            <li key={category}>
              <Square category={category} />
              {CATEGORY_NAMES[category]}
              <span className={styles.mono}>{hours(focused)}</span>
            </li>
          ))}
        </ul>
        <p className={styles.note}>
          Most focused: {weekday(week.best.date)}, {length(week.best.focused)}
        </p>
      </section>
    </section>
  )
}

const TABS = [
  ["inbox", "Inbox", IconInbox],
  ["day", "Day", IconListDetails],
  ["focus", "Focus", IconClock],
  ["week", "Week", IconCalendarWeek],
] as const

function Tabs({
  view,
  onView,
  planner,
}: {
  readonly view: View
  readonly onView: (view: View) => void
  readonly planner: Planner
}) {
  const { active, running } = planner
  return (
    <ToggleGroup
      aria-label="Part of the planner"
      className={styles.tabs}
      value={[view]}
      onValueChange={([next]) => next !== undefined && onView(next)}
    >
      {TABS.map(([value, label, Icon]) => (
        <Toggle
          key={value}
          value={value}
          className={styles.tab}
          data-running={running || undefined}
        >
          <Icon size={20} aria-hidden="true" />
          <span>
            {label}
            {value === "focus" && active !== undefined && (
              <span className={styles.mono}> {countdown(remaining(active))}</span>
            )}
          </span>
        </Toggle>
      ))}
    </ToggleGroup>
  )
}
