"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Menu } from "@base-ui/react/menu"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck, IconDots, IconPlus } from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import {
  BEST_DAY,
  type Category,
  CATEGORY_LABEL,
  DAY_END,
  DAY_START,
  LAST_WEEK_LABEL,
  type Task,
  TODAY,
  WEEK_CATEGORIES,
  WEEK_DAYS,
  WEEK_TOTAL,
} from "../../tide/data"
import { type Editing, Editor } from "../../tide/editor"
import { Hidden, PlacementBar, TimerStatus, vars, WithNotices } from "../../tide/parts"
import {
  clock,
  countdown,
  dayFigures,
  length,
  progress,
  remaining,
  type Scheduled,
  scheduledOf,
  span,
  waitingOf,
} from "../../tide/plan"
import { TimerControls } from "../../tide/timer-controls"
import {
  flyFrom,
  type Placement,
  prefersReducedMotion,
  usePlacement,
} from "../../tide/use-placement"
import { type Tide, useTide } from "../../tide/use-tide"

import s from "./grid.module.css"

type Pane = "inbox" | "day" | "focus" | "week"

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START + i * 60)
const MINUTES = DAY_END - DAY_START

/** The small square that marks a category, always beside its name. */
function Square({ category }: { readonly category: Category }) {
  return <i className={s.square} data-category={category} aria-hidden="true" />
}

export function Grid() {
  return (
    <WithNotices className={s.theme ?? ""}>
      <Page />
    </WithNotices>
  )
}

function Page() {
  const tide = useTide()
  const [pane, setPane] = useState<Pane>("day")
  const [editing, setEditing] = useState<Editing>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)

  const scrollTo = (minute: number, behavior: ScrollBehavior) => {
    const view = scroller.current
    if (view === null) return
    const top = ((minute - DAY_START) / MINUTES) * view.scrollHeight - view.clientHeight * 0.3
    view.scrollTo({ top, behavior })
  }
  const toNow = (behavior: ScrollBehavior) =>
    scrollTo(tide.nowMinute, prefersReducedMotion() ? "instant" : behavior)

  const placement = usePlacement({
    tide,
    snap: true,
    scroller,
    holdAt: () => 8,
    minuteAt: (x, y) => {
      const box = track.current?.getBoundingClientRect()
      const view = scroller.current?.getBoundingClientRect()
      if (!box || !view || x < view.left || x > view.right || y < view.top || y > view.bottom)
        return null
      return DAY_START + ((y - box.top) / box.height) * MINUTES
    },
    isShelf: (x, y) => {
      const box = inbox.current?.getBoundingClientRect()
      return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
    },
    onLift: () => setPane("day"),
    reveal: (start) => scrollTo(start, prefersReducedMotion() ? "instant" : "smooth"),
    arrive: (element, from) => {
      if (from === null) element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140 })
      else flyFrom(element, from, { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" })
    },
  })

  // The day opens at the present moment, and again whenever its pane comes back into view.
  const opened = useRef<Pane | null>(null)
  useEffect(() => {
    if (pane === "day" && opened.current !== "day" && placement.landing === null) toNow("instant")
    opened.current = pane
  })

  const figures = dayFigures(tide.tasks)
  const timed = tide.find(tide.timer?.taskId)

  return (
    <main
      className={`${s.theme} ${s.page}`}
      data-pane={pane}
      data-dragging={placement.held !== null}
    >
      <header className={s.header}>
        <h1>
          {TODAY.weekday} {TODAY.day}
          <span>
            {TODAY.month} {TODAY.year}
          </span>
        </h1>
        <div className={s.top}>
          <ToggleGroup
            className={s.views}
            aria-label="View"
            value={[pane === "week" ? "week" : "day"]}
            onValueChange={(value) => {
              if (value[0] !== undefined) setPane(value[0] as Pane)
            }}
          >
            <Toggle value="day">Day</Toggle>
            <Toggle value="week">Week</Toggle>
          </ToggleGroup>
          <button type="button" className={s.primary} onClick={() => setEditing({ task: null })}>
            <IconPlus size={16} aria-hidden="true" />
            Add task
          </button>
          {pane === "week" && timed !== undefined ? (
            <p className={s.still}>
              {timed.title} <b>{countdown(remaining(timed))}</b>
            </p>
          ) : (
            <p className={s.still}>
              {length(figures.focused)} focused of {length(figures.planned)}, {figures.done} of{" "}
              {figures.tasks} done
            </p>
          )}
        </div>
      </header>

      {pane === "week" ? (
        <Week />
      ) : (
        <div className={s.columns}>
          <section className={s.inbox} ref={inbox} aria-labelledby="inbox-title">
            <Inbox tide={tide} placement={placement} onEdit={(task) => setEditing({ task })} />
          </section>

          <section className={s.day} aria-labelledby="day-title">
            <header className={s.head}>
              <h2 id="day-title">Day</h2>
              <button type="button" className={s.now} onClick={() => toNow("smooth")}>
                Now <b>{clock(Math.floor(tide.nowMinute))}</b>
              </button>
            </header>
            <div className={s.scroller} ref={scroller}>
              <div className={s.track} ref={track}>
                {HOURS.map((hour) => (
                  <div key={hour} className={s.hour} style={vars({ "--at": hour - DAY_START })}>
                    <span>{clock(hour)}</span>
                  </div>
                ))}
                <ol className={s.blocks}>
                  {scheduledOf(tide.tasks).map((task) => (
                    <Block
                      key={task.id}
                      task={task}
                      tide={tide}
                      placement={placement}
                      onEdit={() => setEditing({ task })}
                    />
                  ))}
                </ol>
                <Slot placement={placement} tide={tide} />
                <div
                  className={s.present}
                  style={vars({ "--at": tide.nowMinute - DAY_START })}
                  aria-hidden="true"
                >
                  <span>{clock(Math.floor(tide.nowMinute))}</span>
                </div>
              </div>
            </div>
          </section>

          <Focus tide={tide} />
        </div>
      )}

      <ToggleGroup
        className={s.tabs}
        aria-label="Section"
        value={[pane]}
        onValueChange={(value) => {
          if (value[0] !== undefined) setPane(value[0] as Pane)
        }}
      >
        <Toggle value="inbox">Inbox</Toggle>
        <Toggle value="day">Day</Toggle>
        <Toggle value="focus">Focus</Toggle>
        <Toggle value="week">Week</Toggle>
      </ToggleGroup>

      {placement.ghost === null ? null : (
        <div className={s.ghost} ref={placement.ghostRef} style={placement.ghost.rect}>
          <Square category={placement.ghost.task.category} />
          <b>{placement.ghost.task.title}</b>
          <span>{length(placement.ghost.task.minutes)}</span>
        </div>
      )}
      <PlacementBar placement={placement} className={s.theme ?? ""} />
      <Editor
        tide={tide}
        editing={editing}
        onClose={() => setEditing(null)}
        className={s.theme ?? ""}
        mark={(category) => <Square category={category} />}
        waiting="In the inbox"
        onSaved={tide.select}
      />
      <TimerStatus tide={tide} />
    </main>
  )
}

function Inbox({
  tide,
  placement,
  onEdit,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly onEdit: (task: Task) => void
}) {
  const waiting = waitingOf(tide.tasks)
  return (
    <>
      <header className={s.head}>
        <h2 id="inbox-title">Inbox</h2>
        <span>{length(waiting.reduce((sum, task) => sum + task.minutes, 0))}</span>
      </header>
      <ul className={s.waiting} data-over={placement.landing?.shelf === true}>
        {waiting.map((task) => (
          <li
            key={task.id}
            data-task={task.id}
            data-held={placement.held === task.id}
            data-done={task.done}
            data-selected={tide.selected?.id === task.id}
          >
            <button
              type="button"
              className={s.grip}
              aria-pressed={tide.selected?.id === task.id}
              onPointerDown={(event) => placement.grab(task, event)}
              onClick={() => tide.select(task.id)}
            >
              <b>{task.title}</b>
              <span className={s.meta}>
                <Square category={task.category} />
                {CATEGORY_LABEL[task.category]}, {length(task.minutes)}
              </span>
            </button>
            <Done task={task} tide={tide} />
            <Actions task={task} tide={tide} placement={placement} onEdit={() => onEdit(task)} />
          </li>
        ))}
      </ul>
      <p className={s.hint}>
        {waiting.length === 0
          ? "Nothing is waiting. Add a task, or drag one back here from the day."
          : "Drag a task onto the day, or choose Place on the day from its menu."}
      </p>
    </>
  )
}

function Done({ task, tide }: { readonly task: Task; readonly tide: Tide }) {
  return (
    <Checkbox.Root
      className={s.check}
      checked={task.done}
      onCheckedChange={() => tide.toggleDone(task.id)}
      aria-label={`Done: ${task.title}`}
    >
      <Checkbox.Indicator>
        <IconCheck size={14} stroke={3} aria-hidden="true" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}

function Actions({
  task,
  tide,
  placement,
  onEdit,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly placement: Placement
  readonly onEdit: () => void
}) {
  // Placing takes the focus to its own bar, so it waits until the menu has given the focus back.
  const next = useRef<(() => void) | null>(null)
  return (
    <Menu.Root
      onOpenChangeComplete={(open) => {
        if (open) return
        next.current?.()
        next.current = null
      }}
    >
      <Menu.Trigger className={s.more} aria-label={`Actions for ${task.title}`}>
        <IconDots size={16} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className={`${s.theme} ${s.over}`} align="end" sideOffset={4}>
          <Menu.Popup className={s.menu} finalFocus={() => next.current === null}>
            <Menu.Item onClick={() => tide.start(task.id)}>Start focus</Menu.Item>
            <Menu.Item
              onClick={() => {
                next.current = () => placement.begin(task.id)
              }}
            >
              {task.start === null ? "Place on the day" : "Move"}
            </Menu.Item>
            {task.start === null ? null : (
              <Menu.Item onClick={() => tide.unschedule(task.id)}>Return to inbox</Menu.Item>
            )}
            <Menu.Item
              onClick={() => {
                next.current = onEdit
              }}
            >
              Edit
            </Menu.Item>
            <Menu.Item onClick={() => tide.remove(task.id)}>Remove</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function Block({
  task,
  tide,
  placement,
  onEdit,
}: {
  readonly task: Scheduled
  readonly tide: Tide
  readonly placement: Placement
  readonly onEdit: () => void
}) {
  const active = tide.timer?.taskId === task.id
  const selected = tide.selected?.id === task.id
  return (
    <li
      className={s.block}
      data-task={task.id}
      data-held={placement.held === task.id || placement.placing?.id === task.id}
      data-done={task.done}
      data-active={active}
      data-selected={selected}
      data-short={task.minutes < 30}
      style={vars({ "--at": task.start - DAY_START, "--len": task.minutes })}
    >
      <i className={s.band} aria-hidden="true">
        <i style={{ transform: `scaleY(${progress(task)})` }} />
      </i>
      <button
        type="button"
        className={s.grip}
        aria-pressed={selected}
        onPointerDown={(event) => placement.grab(task, event)}
        onClick={() => tide.select(task.id)}
      >
        <b>{task.title}</b>
        <span className={s.meta}>
          <Square category={task.category} />
          {CATEGORY_LABEL[task.category]}
          {task.focused === 0 ? null : `, ${Math.floor(task.focused / 60)} of ${task.minutes} min`}
        </span>
        <span className={s.time}>
          <Hidden>{span(task.start, task.minutes)}</Hidden>
          <span aria-hidden="true">
            {clock(task.start)}–{clock(task.start + task.minutes)}
          </span>
        </span>
      </button>
      <Done task={task} tide={tide} />
      <Actions task={task} tide={tide} placement={placement} onEdit={onEdit} />
    </li>
  )
}

/** The dashed outline of where the task would land. */
function Slot({ placement, tide }: { readonly placement: Placement; readonly tide: Tide }) {
  const { landing } = placement
  const task = tide.find(landing?.id)
  if (task === undefined || landing === null || landing.start === null) return null
  return (
    <div
      className={s.slot}
      data-blocked={landing.reason !== null}
      style={vars({ "--at": landing.start - DAY_START, "--len": task.minutes })}
      aria-hidden="true"
    >
      <span>
        {landing.reason ?? `${clock(landing.start)}–${clock(landing.start + task.minutes)}`}
      </span>
    </div>
  )
}

function Focus({ tide }: { readonly tide: Tide }) {
  const task = tide.subject
  const left = task === null ? 0 : remaining(task)
  const status = tide.timer?.status
  const digits = countdown(left)
  const next = scheduledOf(tide.tasks).find(
    (other) => !other.done && other.id !== task?.id && other.start > tide.nowMinute,
  )
  return (
    <section className={s.focus} aria-labelledby="focus-title" data-status={status ?? "idle"}>
      <header className={s.head}>
        <h2 id="focus-title">Focus</h2>
        <span>
          {status === undefined
            ? "Ready"
            : { running: "Running", paused: "Paused", over: "Time is up" }[status]}
        </span>
      </header>
      {task === null ? (
        <p className={s.hint}>Choose a task to focus on.</p>
      ) : (
        <>
          <h3>{task.title}</h3>
          <div className={s.numerals} style={vars({ "--chars": digits.length })}>
            <p role="timer" aria-label="Time left">
              {digits}
            </p>
          </div>
          <div className={s.line} aria-hidden="true">
            <i style={{ transform: `scaleX(${progress(task)})` }} />
          </div>
          <TimerControls tide={tide} task={task} className={s.controls} />
          <dl className={s.facts}>
            <div>
              <dt>Planned</dt>
              <dd>
                {task.start === null
                  ? `${task.minutes} min, no time yet`
                  : `${clock(task.start)}–${clock(task.start + task.minutes)}`}
              </dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>
                {Math.floor(task.focused / 60)} of {task.minutes} min
              </dd>
            </div>
            <div>
              <dt>{status === "running" ? "Finishes" : "Would finish"}</dt>
              <dd>
                {left === 0
                  ? "Plan used"
                  : clock(Math.min(DAY_END - 1, Math.ceil(tide.nowMinute + left / 60)))}
              </dd>
            </div>
            <div>
              <dt>Next</dt>
              <dd className={s.next}>
                {next === undefined ? "Nothing more today" : `${clock(next.start)} ${next.title}`}
              </dd>
            </div>
          </dl>
          <button type="button" className={s.finish} onClick={() => tide.toggleDone(task.id)}>
            {task.done ? "Mark as not done" : "Mark done"}
          </button>
        </>
      )}
    </section>
  )
}

function Week() {
  const most = Math.max(...WEEK_DAYS.map((day) => day.planned))
  return (
    <div className={s.week}>
      <section aria-labelledby="week-title">
        <header className={s.head}>
          <h2 id="week-title">Last week</h2>
          <span>{LAST_WEEK_LABEL}</span>
        </header>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col" className={s.barHead}>
                Focused of planned
              </th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK_DAYS.map((day, index) => (
              <tr key={day.day}>
                <th scope="row">
                  <span className={s.long}>{day.weekday}</span>
                  <span className={s.short}>{day.short}</span> {day.day}
                </th>
                <td>{length(day.focused)}</td>
                <td>{length(day.planned)}</td>
                <td className={s.barCell} aria-label={`${Math.round(day.share * 100)} percent`}>
                  <div
                    aria-hidden="true"
                    style={vars({
                      "--planned": day.planned / most,
                      "--focused": day.focused / most,
                      "--row": index,
                    })}
                  >
                    <i />
                    <i />
                  </div>
                </td>
                <td>
                  {day.done} of {day.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{length(WEEK_TOTAL.focused)}</td>
              <td>{length(WEEK_TOTAL.planned)}</td>
              <td className={s.barCell}>{Math.round(WEEK_TOTAL.share * 100)}% of the plan</td>
              <td>
                {WEEK_TOTAL.done} of {WEEK_TOTAL.count}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <header className={s.head}>
          <h2 id="where-title">Where the focus went</h2>
        </header>
        <ul className={s.where}>
          {WEEK_CATEGORIES.map((entry) => (
            <li key={entry.category}>
              <Square category={entry.category} />
              <span>{entry.label}</span>
              <b>{length(entry.focused)}</b>
            </li>
          ))}
        </ul>
        <p className={s.hint}>
          {BEST_DAY.weekday} held the most: {length(BEST_DAY.focused)} across {BEST_DAY.done} tasks.
        </p>
      </section>
    </div>
  )
}
