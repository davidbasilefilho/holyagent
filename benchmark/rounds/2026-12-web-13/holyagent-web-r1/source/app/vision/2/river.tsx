"use client"

import { Drawer } from "@base-ui/react/drawer"
import { Popover } from "@base-ui/react/popover"
import {
  IconArrowsMove,
  IconArrowUp,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClockPlus,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { type ReactElement, type RefObject, useLayoutEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { type Category, CATEGORY_NAME, pastWeek, type Task, weekTotals } from "../../tide/data"
import {
  focusAfterActions,
  focusTask,
  type PlacingApi,
  prefersReducedMotion,
  usePlacing,
} from "../../tide/placing"
import { PlacingBar, Sr, useRoot } from "../../tide/stage"
import { dayTotals, progress, remaining, type Tide, useTide } from "../../tide/store"
import { type Editor, TaskDialog, useEditor } from "../../tide/task-dialog"
import {
  clock,
  countdown,
  DAY_END,
  dayAndMonth,
  dayAndMonthShort,
  hoursFrom,
  length,
  span,
  weekday,
  weekdayShort,
} from "../../tide/time"
import { useMedia } from "../../tide/use-media"

const Mark = ({ category, size = 18 }: { readonly category: Category; readonly size?: number }) => (
  <span className="mark" data-kind={category}>
    <CategoryIcon category={category} size={size} />
  </span>
)

interface Parts {
  readonly tide: Tide
  readonly api: PlacingApi
  readonly editor: Editor
}

/** A task that opens its row of actions over whatever lies beneath it. */
function WithActions({
  task,
  tide,
  api,
  editor,
  children,
}: Parts & { readonly task: Task; readonly children: ReactElement }) {
  const root = useRoot()
  const [open, setOpen] = useState(false)
  const running = tide.active?.id === task.id && tide.phase === "running"
  const act = (action: () => void) => () => {
    setOpen(false)
    action()
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) tide.select(task.id)
      }}
    >
      <Popover.Trigger render={children} />
      <Popover.Portal container={root}>
        <Popover.Positioner className="layer" sideOffset={10} collisionPadding={16}>
          <Popover.Popup className="actions" finalFocus={() => focusAfterActions(root.current)}>
            <Popover.Title className="sr">{task.title}</Popover.Title>
            <button type="button" onClick={act(() => tide.toggleDone(task.id))}>
              <IconCheck size={20} aria-hidden="true" /> {task.done ? "Not done" : "Done"}
            </button>
            {running ? (
              <button type="button" onClick={act(tide.pause)}>
                <IconPlayerPause size={20} aria-hidden="true" /> Pause
              </button>
            ) : (
              <button type="button" onClick={act(() => tide.start(task.id))}>
                <IconPlayerPlay size={20} aria-hidden="true" /> Focus
              </button>
            )}
            <button type="button" onClick={act(() => api.begin(task))}>
              {task.start === null ? (
                <IconClockPlus size={20} aria-hidden="true" />
              ) : (
                <IconArrowsMove size={20} aria-hidden="true" />
              )}
              {task.start === null ? "Schedule" : "Move"}
            </button>
            {task.start !== null && (
              <button
                type="button"
                onClick={act(() => {
                  tide.unschedule(task.id)
                  focusTask(root.current, task.id)
                })}
              >
                <IconArrowUp size={20} className="down" aria-hidden="true" /> To shelf
              </button>
            )}
            <button type="button" onClick={act(() => editor.edit(task))}>
              <IconPencil size={20} aria-hidden="true" /> Edit
            </button>
            <button
              type="button"
              onClick={act(() => {
                tide.remove(task.id)
                focusTask(root.current, task.id)
              })}
            >
              <IconTrash size={20} aria-hidden="true" /> Remove
            </button>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** The band of the day: tasks afloat along the hours, on water that never stands still. */
function Band({
  tide,
  api,
  editor,
  hour,
  scroller,
  water,
}: Parts & {
  /** The width of an hour, in pixels. */
  readonly hour: number
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly water: RefObject<HTMLDivElement | null>
}) {
  const x = (minute: number) => ((minute - tide.dayStart) / 60) * hour
  const { placing } = api
  const totals = dayTotals(tide.scheduled)

  const toNow = (behavior: ScrollBehavior) => {
    const element = scroller.current
    element?.scrollTo({ left: x(tide.minute) - element.clientWidth * 0.36, behavior })
  }
  const drift = (way: 1 | -1) =>
    scroller.current?.scrollBy({
      left: way * scroller.current.clientWidth * 0.7,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    })

  // The band opens at the present moment.
  const opening = useRef(toNow)
  useLayoutEffect(() => {
    opening.current("auto")
  }, [])

  return (
    <section className="band" aria-labelledby="band-title">
      <div className="band-bar">
        <h2 id="band-title" className="sr">
          Today’s water
        </h2>
        <div className="plan-line">
          <span className="line" aria-hidden="true">
            <span
              style={{
                transform: `scaleX(${totals.planned ? totals.focused / totals.planned : 0})`,
              }}
            />
          </span>
          <p>
            {length(totals.focused)} focused of {length(totals.planned)} planned
          </p>
        </div>
        <div className="drift">
          <button type="button" className="button" onClick={() => drift(-1)}>
            <IconChevronLeft size={18} aria-hidden="true" /> Earlier
          </button>
          <button
            type="button"
            className="button"
            onClick={() => toNow(prefersReducedMotion() ? "auto" : "smooth")}
          >
            Now
          </button>
          <button type="button" className="button" onClick={() => drift(1)}>
            Later <IconChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="basin">
        <div className="sea" aria-hidden="true">
          <span className="wave back" />
          <span className="wave front" />
        </div>
        {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a region that scrolls takes the keyboard */}
        <section className="scroller" ref={scroller} tabIndex={0} aria-label="Hours of the day">
          <div
            className="strip"
            ref={water}
            style={{ width: x(DAY_END) }}
            onPointerDown={(event) => {
              if (placing?.by !== "keys") return
              const box = event.currentTarget.getBoundingClientRect()
              api.steer(((event.clientX - box.left) / hour) * 60 + tide.dayStart)
            }}
          >
            <ol className="hours" aria-hidden="true">
              {hoursFrom(tide.dayStart)
                .slice(0, -1)
                .map((mark) => (
                  <li key={mark} style={{ left: x(mark * 60) }}>
                    {Math.abs(mark * 60 - tide.minute) * hour > 60 * 52 && clock(mark * 60)}
                  </li>
                ))}
            </ol>
            {tide.scheduled
              .filter((task) => task.focused > 0)
              .map((task) => (
                <span
                  key={task.id}
                  className="deep"
                  aria-hidden="true"
                  style={{
                    left: x(task.start ?? 0),
                    width: (task.focused / 3600) * hour,
                  }}
                />
              ))}
            <span className="now" aria-hidden="true" style={{ left: x(tide.minute) }}>
              <span>{clock(tide.minute)}</span>
            </span>
            <ol>
              {tide.scheduled.map((task) => {
                const start = task.start ?? 0
                const running = tide.active?.id === task.id && tide.phase === "running"
                return (
                  <li key={task.id}>
                    <WithActions task={task} tide={tide} api={api} editor={editor}>
                      <button
                        type="button"
                        className="raft"
                        data-kind={task.category}
                        data-task={task.id}
                        data-block={task.id}
                        data-tiny={task.minutes <= 15 ? "" : undefined}
                        data-small={task.minutes <= 30 ? "" : undefined}
                        data-done={task.done ? "" : undefined}
                        data-running={running ? "" : undefined}
                        data-lifted={placing?.task.id === task.id ? "" : undefined}
                        style={{ left: x(start) + 2, width: (task.minutes / 60) * hour - 4 }}
                        {...api.dragProps(task, (event) => {
                          const box = event.currentTarget.getBoundingClientRect()
                          return ((event.clientX - box.left) / hour) * 60
                        })}
                      >
                        <span className="raft-fill" aria-hidden="true">
                          <span style={{ transform: `scaleX(${progress(task)})` }} />
                        </span>
                        <Mark category={task.category} />
                        <span className="raft-text">
                          <span className="raft-title">{task.title}</span>
                          <span className="raft-when">
                            <Sr>, </Sr>
                            {clock(start)}–{clock(start + task.minutes)}
                            <Sr>
                              , {CATEGORY_NAME[task.category]}
                              {task.done && ", done"}
                              {running && ", in focus"}
                            </Sr>
                          </span>
                        </span>
                        {task.done && (
                          <span className="tick">
                            <IconCheck size={14} stroke={2.5} aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    </WithActions>
                  </li>
                )
              })}
            </ol>
            {placing && placing.start !== null && (
              <div
                className="berth"
                data-clash={placing.clash ? "" : undefined}
                style={{
                  left: x(placing.start) + 2,
                  width: (placing.task.minutes / 60) * hour - 4,
                }}
                {...api.previewProps(false)}
              >
                <span>
                  {placing.clash ? `Taken by ${placing.clash.title}` : clock(placing.start)}
                </span>
              </div>
            )}
          </div>
        </section>
      </div>
    </section>
  )
}

function Shelf({
  tide,
  api,
  editor,
  listRef,
}: Parts & { readonly listRef: RefObject<HTMLElement | null> }) {
  const { placing } = api
  return (
    <section
      className="shelf"
      ref={listRef}
      aria-labelledby="shelf-title"
      data-over={placing?.overList ? "" : undefined}
    >
      <header>
        <h2 id="shelf-title">On the shelf</h2>
        <p>{tide.waiting.length === 1 ? "1 task" : `${tide.waiting.length} tasks`} waiting</p>
      </header>
      {tide.waiting.length === 0 ? (
        <p className="empty">Everything is afloat. Add a task, or bring one back from the water.</p>
      ) : (
        <ul className="chips">
          {tide.waiting.map((task) => (
            <li key={task.id}>
              <WithActions task={task} tide={tide} api={api} editor={editor}>
                <button
                  type="button"
                  className="chip"
                  data-task={task.id}
                  data-block={task.id}
                  data-done={task.done ? "" : undefined}
                  data-lifted={placing?.task.id === task.id ? "" : undefined}
                  {...api.dragProps(task)}
                >
                  <Mark category={task.category} />
                  <span className="chip-title">{task.title}</span>
                  <span className="chip-length">
                    <Sr>, {CATEGORY_NAME[task.category]}, </Sr>
                    {length(task.minutes)}
                    {task.done && <Sr>, done</Sr>}
                  </span>
                </button>
              </WithActions>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Focus({ tide, editor }: Pick<Parts, "tide" | "editor">) {
  const { focus: task, phase, active } = tide
  const live = task !== null && active?.id === task.id
  const state = live ? phase : "idle"
  if (!task)
    return (
      <section className="focus" aria-labelledby="focus-title">
        <h2 id="focus-title">Nothing to focus on yet</h2>
        <p className="empty">Add a task and give it some time.</p>
        <button type="button" className="button primary" data-home="" onClick={editor.add}>
          <IconPlus size={18} aria-hidden="true" /> Add task
        </button>
      </section>
    )
  return (
    <section className="focus" data-state={state} aria-labelledby="focus-title">
      <div className="focus-head">
        <div>
          <h2 id="focus-title">
            <Sr>Focus: </Sr>
            {task.title}
          </h2>
          <p className="span">
            <CategoryIcon category={task.category} size={16} /> {CATEGORY_NAME[task.category]},{" "}
            {task.start === null ? "still on the shelf" : span(task.start, task.minutes)}
          </p>
        </div>
        <p className="readout" role="timer" aria-label="Time left">
          {countdown(remaining(task))}
        </p>
      </div>
      <div className="tank">
        <span
          className="tank-water"
          aria-hidden="true"
          style={{ transform: `translateX(${(progress(task) - 1) * 100}%)` }}
        >
          <span className="tank-edge" />
        </span>
        <span className="tank-text">
          {length(Math.floor(task.focused / 60))} of {length(task.minutes)} focused
        </span>
        <output className="tank-state">
          {{ idle: "", running: "Coming in", paused: "Paused", finished: "Full" }[state]}
        </output>
      </div>
      <div className="controls">
        {state === "running" ? (
          <button type="button" className="button primary" data-home="" onClick={tide.pause}>
            <IconPlayerPause size={18} aria-hidden="true" /> Pause
          </button>
        ) : state === "finished" ? (
          <button type="button" className="button primary" onClick={() => tide.toggleDone(task.id)}>
            <IconCheck size={18} aria-hidden="true" /> Mark as done
          </button>
        ) : (
          <button
            type="button"
            className="button primary"
            data-home=""
            onClick={() => tide.start(task.id)}
          >
            <IconPlayerPlay size={18} aria-hidden="true" />
            {state === "paused" ? "Resume" : "Start focus"}
          </button>
        )}
        {state === "finished" ? (
          <button type="button" className="button" onClick={() => tide.extend(task.id)}>
            <IconPlus size={18} aria-hidden="true" /> 15 min more
          </button>
        ) : (
          <button type="button" className="button" disabled={!live} onClick={tide.stop}>
            <IconPlayerStop size={18} aria-hidden="true" /> Stop
          </button>
        )}
      </div>
    </section>
  )
}

const CHART = { width: 560, height: 210, side: 32, top: 34, bottom: 34 } as const

/** A smooth line through the points, level at each of them so it never overshoots a value. */
const swell = (points: ReadonlyArray<{ readonly x: number; readonly y: number }>) =>
  points
    .map((point, index) => {
      const before = points[index - 1]
      if (!before) return `M${point.x} ${point.y}`
      const middle = (before.x + point.x) / 2
      return `C${middle} ${before.y} ${middle} ${point.y} ${point.x} ${point.y}`
    })
    .join("")

function Week({ tide }: { readonly tide: Tide }) {
  const root = useRoot()
  const days = pastWeek(tide.date)
  const totals = weekTotals(days)
  const most = Math.max(...days.map((day) => Math.max(day.planned, day.focused)))
  const { width, height, side, top, bottom } = CHART
  const floor = height - bottom
  const at = (index: number, minutes: number) => ({
    x: side + (index * (width - side * 2)) / (days.length - 1),
    y: floor - (minutes / most) * (floor - top),
  })
  const focused = days.map((day, index) => at(index, day.focused))
  const planned = days.map((day, index) => at(index, day.planned))
  const first = days[0]?.date ?? tide.date
  const last = days.at(-1)?.date ?? tide.date
  const best = days.toSorted((a, b) => b.focused - a.focused)[0]
  return (
    <Drawer.Root swipeDirection="right">
      <Drawer.Trigger className="button">
        <IconRipple size={18} aria-hidden="true" /> Week in review
      </Drawer.Trigger>
      <Drawer.Portal container={root}>
        <Drawer.Backdrop className="backdrop" />
        <Drawer.Viewport className="sheet-view">
          <Drawer.Popup className="sheet">
            <Drawer.Content className="sheet-body">
              <div className="sheet-head">
                <div>
                  <Drawer.Title className="sheet-title">The week’s swell</Drawer.Title>
                  <p>
                    {dayAndMonthShort(first)} to {dayAndMonthShort(last)}
                  </p>
                </div>
                <Drawer.Close className="icon-button" aria-label="Close">
                  <IconX size={20} aria-hidden="true" />
                </Drawer.Close>
              </div>
              <p className="sum">
                {length(totals.focused)} focused of {length(totals.planned)} planned. {totals.done}{" "}
                of {totals.tasks} tasks done.
              </p>
              <figure className="chart">
                <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
                  <path className="swell" d={`${swell(focused)}V${floor}H${side}Z`} />
                  <path className="crest" d={swell(focused)} />
                  <path className="plan" d={swell(planned)} />
                  {days.map((day, index) => {
                    const point = at(index, day.focused)
                    return (
                      <g key={day.date.getTime()}>
                        <circle cx={point.x} cy={point.y} r={5} />
                        <text x={point.x} y={floor + 24}>
                          {weekdayShort(day.date)}
                        </text>
                      </g>
                    )
                  })}
                </svg>
                <figcaption>
                  <span className="key focused" /> Focused <span className="key planned" /> Planned
                </figcaption>
              </figure>
              <table>
                <caption className="sr">Each day of the past week</caption>
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    <th scope="col">Focused</th>
                    <th scope="col">Planned</th>
                    <th scope="col">Done</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((day) => (
                    <tr key={day.date.getTime()} data-best={day === best ? "" : undefined}>
                      <th scope="row">
                        {weekday(day.date)}
                        {day === best && <span className="best">High water</span>}
                      </th>
                      <td>{length(day.focused)}</td>
                      <td>{length(day.planned)}</td>
                      <td>
                        {day.done} of {day.tasks.length}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

/** The river of the day, with the shelf and the focus card on its bank. */
export function River() {
  const tide = useTide()
  const editor = useEditor()
  const root = useRoot()
  const scroller = useRef<HTMLDivElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const hour = useMedia("(min-width: 700px)") ? 200 : 184

  const api = usePlacing(tide, {
    root,
    list,
    scroller: { ref: scroller, axis: "x" },
    landing: { duration: 520, easing: "cubic-bezier(0.22, 0.7, 0.2, 1)" },
    onBegin: (by) => {
      if (by === "keys") water.current?.scrollIntoView({ block: "nearest" })
    },
    timeAt: (x, y, grab) => {
      const box = scroller.current?.getBoundingClientRect()
      const strip = water.current?.getBoundingClientRect()
      if (!box || !strip) return null
      if (x < box.left || x > box.right || y < box.top - 24 || y > box.bottom) return null
      return ((x - strip.left) / hour) * 60 - grab + tide.dayStart
    },
  })
  const parts = { tide, api, editor }

  return (
    <main className="page">
      <header className="top">
        <h1>
          <span className="weekday">{weekday(tide.date)}</span>{" "}
          <span className="date">{dayAndMonth(tide.date)}</span>
        </h1>
        <div className="top-actions">
          <Week tide={tide} />
          <button type="button" className="button primary" onClick={editor.add}>
            <IconPlus size={18} aria-hidden="true" /> Add task
          </button>
        </div>
      </header>
      <Band {...parts} hour={hour} scroller={scroller} water={water} />
      <div className="bank">
        <Shelf {...parts} listRef={list} />
        <Focus tide={tide} editor={editor} />
      </div>
      <PlacingBar
        api={api}
        verb="Set afloat"
        earlier={<IconChevronLeft size={18} aria-hidden="true" />}
        later={<IconChevronRight size={18} aria-hidden="true" />}
      />
      {api.placing?.by === "pointer" && (
        <div className="ghost" ref={api.ghost} data-dragging="" aria-hidden="true">
          <div className="chip lifted">
            <Mark category={api.placing.task.category} />
            <span className="chip-title">{api.placing.task.title}</span>
            <span className="chip-length">{length(api.placing.task.minutes)}</span>
          </div>
        </div>
      )}
      <TaskDialog editor={editor} tide={tide} mark={(category) => <Mark category={category} />} />
    </main>
  )
}
