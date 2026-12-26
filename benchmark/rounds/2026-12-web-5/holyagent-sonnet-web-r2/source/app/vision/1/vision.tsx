"use client"

import { Button } from "@base-ui/react/button"
import { Checkbox } from "@base-ui/react/checkbox"
import { ScrollArea } from "@base-ui/react/scroll-area"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowBackUp,
  IconArrowsVertical,
  IconCheck,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import {
  BEST_DAY,
  CATEGORIES,
  type CategoryId,
  DAY_LENGTH,
  DAY_START,
  DAYS,
  HOURS,
  type Task,
  TODAY,
  WEEK_CATEGORIES,
  WEEK_LABEL,
  WEEK_TOTALS,
} from "../../tide/data"
import { Announcer, FastSwitch, Hidden, Now, Placer, WithToasts } from "../../tide/parts"
import type { ScheduledTask } from "../../tide/planner"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { clock, countdown, figures, length, span } from "../../tide/time"
import {
  isSeen,
  isStill,
  minuteAt,
  type Placing,
  SHELF,
  useLanding,
  usePlacement,
} from "../../tide/use-placement"
import { mainControl, type Planner, progress, remaining, usePlanner } from "../../tide/use-planner"

import styles from "./vision.module.css"

const vars = (values: Readonly<Record<`--${string}`, string | number>>) => values as CSSProperties

const Square = ({ category }: { readonly category: CategoryId }) => (
  <span className={styles.square} data-category={category} aria-hidden="true" />
)

const Category = ({ category }: { readonly category: CategoryId }) => (
  <span className={styles.category}>
    <Square category={category} />
    {CATEGORIES[category]}
  </span>
)

type Pane = "inbox" | "day" | "focus" | "week"

const PANES: ReadonlyArray<{ readonly id: Pane; readonly label: string }> = [
  { id: "inbox", label: "Inbox" },
  { id: "day", label: "Day" },
  { id: "focus", label: "Focus" },
  { id: "week", label: "Week" },
]

/** Vision 1, Grid: the day as a page in the Swiss manner. */
export function Vision() {
  return (
    <WithToasts look={styles}>
      <Grid />
    </WithToasts>
  )
}

function Grid() {
  const planner = usePlanner()
  const [pane, setPane] = useState<Pane>("day")
  const [editing, setEditing] = useState<Editing>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)

  const placing = usePlacement({
    planner,
    rule: "nearest",
    scroller: () => scroller.current,
    onBegin: () => setPane("day"),
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const line = track.current?.getBoundingClientRect()
      if (box === undefined || line === undefined || line.height === 0) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return minuteAt((y - line.top) / line.height)
    },
  })

  const week = pane === "week"
  const { focusTask, running } = planner

  return (
    <div className={styles.app} data-pane={pane} data-running={running || undefined}>
      <header className={styles.header}>
        <h1 className={styles.date}>
          {week ? "Last week" : `${TODAY.weekday} ${TODAY.day}`}
          <span>{week ? WEEK_LABEL : `${TODAY.month} ${TODAY.year}`}</span>
        </h1>
        <div className={styles.tools}>
          <button
            type="button"
            className={styles.textButton}
            onClick={() => setEditing({ task: null })}
          >
            <IconPlus size={18} aria-hidden="true" /> Add task
          </button>
          <ToggleGroup
            className={styles.switch}
            aria-label="View"
            value={[week ? "week" : "day"]}
            onValueChange={([next]) => next !== undefined && setPane(next as Pane)}
          >
            <Toggle value="day">Day</Toggle>
            <Toggle value="week">Week</Toggle>
          </ToggleGroup>
        </div>
      </header>

      <main className={styles.main}>
        {week ? (
          <Week />
        ) : (
          <div className={styles.columns}>
            <Inbox planner={planner} placing={placing} />
            <Day planner={planner} placing={placing} scroller={scroller} track={track} />
            <Focus planner={planner} placing={placing} onEdit={(task) => setEditing({ task })} />
          </div>
        )}
      </main>

      <nav className={styles.tabs} aria-label="Parts of the day">
        {PANES.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-current={pane === id ? "page" : undefined}
            onClick={() => setPane(id)}
          >
            {label}
            {id === "focus" && planner.timer !== null && (
              <span className={styles.tabTimer}>{countdown(remaining(focusTask))}</span>
            )}
          </button>
        ))}
      </nav>

      {placing.carried !== null && (
        <div ref={placing.ghostRef} className={styles.ghost} aria-hidden="true">
          <Square category={placing.carried.category} />
          {placing.carried.title}
        </div>
      )}
      <TaskDialog
        planner={planner}
        editing={editing}
        look={styles}
        mark={(category) => <Square category={category} />}
        onClose={() => setEditing(null)}
      />
      <Announcer planner={planner} />
    </div>
  )
}

function Inbox({ planner, placing }: { readonly planner: Planner; readonly placing: Placing }) {
  return (
    <section
      className={styles.inbox}
      aria-labelledby="inbox-title"
      data-target={placing.placement?.overShelf || undefined}
      {...SHELF}
    >
      <div className={styles.head}>
        <h2 id="inbox-title">Inbox</h2>
        <p>{planner.waiting.filter((task) => !task.done).length} waiting</p>
      </div>
      {planner.waiting.length === 0 ? (
        <p className={styles.empty}>
          Every task has its time. Drag one back here to take it off the day.
        </p>
      ) : (
        <ul className={styles.rows}>
          {planner.waiting.map((task) => (
            <InboxRow key={task.id} task={task} planner={planner} placing={placing} />
          ))}
        </ul>
      )}
    </section>
  )
}

function InboxRow({
  task,
  planner,
  placing,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly placing: Placing
}) {
  return (
    <li
      className={styles.row}
      data-done={task.done || undefined}
      data-carried={placing.placement?.task.id === task.id || undefined}
    >
      <Checkbox.Root
        className={styles.check}
        checked={task.done}
        onCheckedChange={() => planner.toggleDone(task)}
        aria-label={`Done: ${task.title}`}
      >
        <Checkbox.Indicator>
          <IconCheck size={14} stroke={3} aria-hidden="true" />
        </Checkbox.Indicator>
      </Checkbox.Root>
      <button
        type="button"
        className={styles.rowTask}
        data-task={task.id}
        aria-pressed={planner.selected?.id === task.id}
        onPointerDown={(event) => placing.grab(event, task)}
        onClick={() => planner.select(task.id)}
      >
        <span className={styles.name}>{task.title}</span>
        <span className={styles.meta}>
          <Category category={task.category} />
          <span>{length(task.duration)}</span>
        </span>
      </button>
      <button
        type="button"
        className={styles.link}
        aria-label={`Schedule ${task.title}`}
        onClick={() => placing.begin(task)}
      >
        Schedule
      </button>
    </li>
  )
}

const top = (minutes: number) => `${((minutes - DAY_START) / DAY_LENGTH) * 100}%`
const tall = (minutes: number) => `${(minutes / DAY_LENGTH) * 100}%`

/** Brings a minute of the day to the upper third of the timeline. */
const scrollToMinute = (area: HTMLElement | null, minutes: number, behavior: ScrollBehavior) => {
  const line = area?.firstElementChild
  if (area === null || !(line instanceof HTMLElement)) return
  const y = ((minutes - DAY_START) / DAY_LENGTH) * line.offsetHeight
  area.scrollTo({ top: y - area.clientHeight * 0.3, behavior: isStill() ? "instant" : behavior })
}

function Day({
  planner,
  placing,
  scroller,
  track,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly scroller: React.RefObject<HTMLDivElement | null>
  readonly track: React.RefObject<HTMLDivElement | null>
}) {
  const { preview } = placing
  const { minute } = planner
  const opened = useRef(minute)

  useEffect(() => {
    scrollToMinute(scroller.current, opened.current, "instant")
  }, [scroller])

  // The preview of a task placed by keyboard stays in sight.
  const followed = preview?.via === "keys" ? preview.start : null
  useEffect(() => {
    if (followed !== null) scrollToMinute(scroller.current, followed, "smooth")
  }, [followed, scroller])

  // A task that gets a time out of sight, from the dialog say, is brought into view.
  const { selected } = planner
  const from = selected?.start ?? null
  const to = from === null || selected === undefined ? null : from + selected.duration
  useEffect(() => {
    const area = scroller.current
    const height = area?.firstElementChild?.clientHeight ?? 0
    if (area === null || from === null || to === null) return
    const y = (minutes: number) => ((minutes - DAY_START) / DAY_LENGTH) * height
    if (!isSeen(y(from), y(to), area.scrollTop, area.clientHeight))
      scrollToMinute(area, from, "smooth")
  }, [from, to, scroller])

  return (
    <section className={styles.day} aria-labelledby="day-title">
      <div className={styles.head}>
        <h2 id="day-title">Day</h2>
        <button
          type="button"
          className={styles.link}
          onClick={() => scrollToMinute(scroller.current, minute, "smooth")}
        >
          Go to now, {clock(minute)}
        </button>
      </div>
      {/* The wide list scrolls by itself, and its tasks take keyboard focus. */}
      <div ref={scroller} className={styles.scroller}>
        <div ref={track} className={styles.track} onPointerDown={placing.pick}>
          {HOURS.map((hour) => (
            <div key={hour} className={styles.hour} style={{ top: top(hour) }}>
              {clock(hour)}
            </div>
          ))}
          <div
            className={styles.nowLine}
            style={{ top: top(planner.now / 60) }}
            aria-hidden="true"
          />
          <ol className={styles.blocks}>
            {planner.agenda.map((task) => (
              <Block key={task.id} task={task} planner={planner} placing={placing} />
            ))}
          </ol>
          {preview !== null && (
            <div
              className={styles.preview}
              style={{ top: top(preview.start), height: tall(preview.task.duration) }}
              data-blocked={preview.blocker !== null || undefined}
              aria-hidden="true"
            >
              <span>
                {preview.blocker === null
                  ? preview.task.title
                  : `No room, “${preview.blocker}” is in the way`}
              </span>
              <span className={styles.mono}>{span(preview.start, preview.task.duration)}</span>
            </div>
          )}
          <div className={styles.now} style={{ top: top(planner.now / 60) }}>
            <Hidden>Now</Hidden>
            <Now planner={planner} className={styles.nowTime} />
          </div>
        </div>
      </div>
      <Placer placing={placing} look={styles} />
    </section>
  )
}

function Block({
  task,
  planner,
  placing,
}: {
  readonly task: ScheduledTask
  readonly planner: Planner
  readonly placing: Placing
}) {
  const element = useRef<HTMLLIElement>(null)
  useLanding(element, task.id, task.start, placing.landing, {
    duration: 180,
    easing: "cubic-bezier(0.2, 0, 0, 1)",
  })
  const live = planner.timer?.taskId === task.id
  return (
    <li
      ref={element}
      className={styles.block}
      style={{ top: top(task.start), height: tall(task.duration) }}
      data-size={task.duration >= 45 ? "tall" : task.duration >= 30 ? "medium" : "short"}
      data-done={task.done || undefined}
      data-live={live || undefined}
      data-carried={placing.placement?.task.id === task.id || undefined}
    >
      <button
        type="button"
        data-task={task.id}
        aria-pressed={planner.selected?.id === task.id}
        onPointerDown={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          placing.grab(event, task, ((event.clientY - box.top) / box.height) * task.duration)
        }}
        onClick={() => planner.select(task.id)}
      >
        <span className={styles.band} style={vars({ "--done": progress(task) })} />
        <span className={styles.blockName}>
          <span className={styles.name}>
            {task.done && <IconCheck size={14} stroke={3} aria-label="Done:" />}
            {task.title}
          </span>
          <Category category={task.category} />
        </span>
        <span className={styles.mono}>
          {clock(task.start)}
          <span className={styles.end}>–{clock(task.start + task.duration)}</span>
        </span>
      </button>
    </li>
  )
}

function Focus({
  planner,
  placing,
  onEdit,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
}) {
  const { focusTask, selected, timer } = planner
  const main = mainControl(planner)
  const other = selected !== undefined && selected.id !== focusTask?.id
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <div className={styles.head}>
        <h2 id="focus-title">Focus</h2>
        <p>
          {timer === null
            ? "Not running"
            : { running: "Running", paused: "Paused", finished: "Time is up" }[timer.status]}
        </p>
      </div>
      <div className={styles.timer} role="timer" aria-label="Time remaining">
        {countdown(remaining(focusTask))}
      </div>
      <div className={styles.line} aria-hidden="true">
        <span style={vars({ "--done": progress(focusTask) })} />
      </div>
      <h3 className={styles.focusName}>{focusTask?.title ?? "Choose a task to focus on"}</h3>
      <dl className={styles.facts}>
        <div>
          <dt>Planned</dt>
          <dd>
            {focusTask === undefined
              ? "–"
              : focusTask.start === null
                ? length(focusTask.duration)
                : span(focusTask.start, focusTask.duration)}
          </dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{length(Math.floor((focusTask?.focused ?? 0) / 60))}</dd>
        </div>
        <div>
          <dt>Category</dt>
          <dd>{focusTask === undefined ? "–" : <Category category={focusTask.category} />}</dd>
        </div>
      </dl>
      <div className={styles.controls}>
        <Button
          className={styles.start}
          focusableWhenDisabled
          disabled={main.disabled}
          onClick={main.run}
        >
          {main.kind === "pause" ? (
            <IconPlayerPauseFilled size={18} aria-hidden="true" />
          ) : main.kind === "done" ? (
            <IconCheck size={18} aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled size={18} aria-hidden="true" />
          )}
          {main.label}
        </Button>
        {timer?.status === "finished" && focusTask !== undefined ? (
          <Button className={styles.stop} onClick={() => planner.extend(focusTask)}>
            Add 15 min
          </Button>
        ) : (
          <Button
            className={styles.stop}
            focusableWhenDisabled
            disabled={timer === null}
            onClick={planner.stop}
          >
            Stop
          </Button>
        )}
      </div>
      <FastSwitch planner={planner} look={styles} />

      {selected !== undefined && (
        <div className={styles.taskActions}>
          <h3>{other ? selected.title : "This task"}</h3>
          <ul>
            {other && (
              <li>
                <button type="button" onClick={() => planner.focus(selected)}>
                  <IconPlayerPlayFilled size={18} aria-hidden="true" /> Focus on this
                </button>
              </li>
            )}
            <li>
              <button type="button" onClick={() => planner.toggleDone(selected)}>
                <IconCheck size={18} aria-hidden="true" />
                {selected.done ? "Reopen" : "Mark done"}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => placing.begin(selected)}>
                <IconArrowsVertical size={18} aria-hidden="true" />
                {selected.start === null ? "Schedule" : "Move"}
              </button>
            </li>
            {selected.start !== null && (
              <li>
                <button type="button" onClick={() => planner.unschedule(selected)}>
                  <IconArrowBackUp size={18} aria-hidden="true" /> Back to inbox
                </button>
              </li>
            )}
            <li>
              <button type="button" onClick={() => onEdit(selected)}>
                <IconPencil size={18} aria-hidden="true" /> Edit
              </button>
            </li>
            <li>
              <button type="button" onClick={() => planner.remove(selected)}>
                <IconTrash size={18} aria-hidden="true" /> Remove
              </button>
            </li>
          </ul>
        </div>
      )}
    </section>
  )
}

const LONGEST = Math.max(...DAYS.map((day) => day.totals.planned))

function Week() {
  return (
    <ScrollArea.Root className={styles.weekArea}>
      <ScrollArea.Viewport className={styles.week}>
        <section aria-labelledby="days-title">
          <div className={styles.head}>
            <h2 id="days-title">Days</h2>
            <p>
              <span className={styles.keyFocused} /> Focused <span className={styles.keyPlanned} />{" "}
              Planned
            </p>
          </div>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col" className={styles.barCell}>
                  <Hidden>Focused of planned</Hidden>
                </th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {DAYS.map(({ weekday, short, day, totals }, index) => (
                <tr key={day}>
                  <th scope="row">
                    <span className={styles.long}>{weekday}</span>
                    <span className={styles.short}>{short}</span> <span>{day}</span>
                  </th>
                  <td className={styles.barCell}>
                    <Hidden>{Math.round((totals.focused / totals.planned) * 100)}%</Hidden>
                    <div
                      className={styles.bar}
                      style={vars({
                        "--planned": totals.planned / LONGEST,
                        "--focused": totals.focused / LONGEST,
                        "--wait": `${index * 25}ms`,
                      })}
                    />
                  </td>
                  <td>{figures(totals.focused)}</td>
                  <td>{figures(totals.planned)}</td>
                  <td>
                    {totals.done}/{totals.count}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Week</th>
                <td className={styles.barCell}>
                  <Hidden>All seven days</Hidden>
                </td>
                <td>{figures(WEEK_TOTALS.focused)}</td>
                <td>{figures(WEEK_TOTALS.planned)}</td>
                <td>
                  {WEEK_TOTALS.done}/{WEEK_TOTALS.count}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
        <section aria-labelledby="where-title">
          <div className={styles.head}>
            <h2 id="where-title">Where the focus went</h2>
          </div>
          <dl className={styles.where}>
            {WEEK_CATEGORIES.map(({ id, focused }) => (
              <div key={id}>
                <dt>
                  <Category category={id} />
                </dt>
                <dd>{figures(focused)}</dd>
              </div>
            ))}
          </dl>
          <p className={styles.note}>
            {Math.round((WEEK_TOTALS.focused / WEEK_TOTALS.planned) * 100)}% of the planned time was
            focused. {BEST_DAY.weekday} had the most, {length(BEST_DAY.totals.focused)}.
          </p>
        </section>
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar className={styles.scrollbar}>
        <ScrollArea.Thumb className={styles.thumb} />
      </ScrollArea.Scrollbar>
    </ScrollArea.Root>
  )
}
