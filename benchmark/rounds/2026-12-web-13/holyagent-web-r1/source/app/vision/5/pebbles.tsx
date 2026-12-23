"use client"

import { Popover } from "@base-ui/react/popover"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowBackUp,
  IconArrowDown,
  IconArrowsMove,
  IconArrowUp,
  IconBottle,
  IconCalendarWeek,
  IconCheck,
  IconGrain,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconTrash,
} from "@tabler/icons-react"
import { type ReactElement, type RefObject, useLayoutEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import {
  type Category,
  CATEGORY_NAME,
  focusByCategory,
  pastWeek,
  type Task,
  weekTotals,
} from "../../tide/data"
import {
  focusAfterActions,
  focusTask,
  type PlacingApi,
  prefersReducedMotion,
  usePlacing,
} from "../../tide/placing"
import { PlacingBar, Sr, useRoot } from "../../tide/stage"
import { dayTotals, progress, remaining, type Tide, useTide } from "../../tide/store"
import {
  type Editor,
  type LengthInput,
  LengthStepper,
  TaskDialog,
  useEditor,
} from "../../tide/task-dialog"
import {
  clock,
  countdown,
  DAY_END,
  dayAndMonth,
  hoursFrom,
  length,
  span,
  weekday,
  weekdayShort,
} from "../../tide/time"
import { useMedia } from "../../tide/use-media"
import { Jar } from "./jar"
import { Pebble, sizeOf } from "./pebble"

/** The height of an hour along the stream, in pixels. */
const HOUR = 98
/** How far the stream runs before it has wound to both sides once. */
const BEND = HOUR * 4.6
/** An arrival with a small overshoot. */
const SPRING = "linear(0, 0.32 9%, 0.8 20%, 1.06 31%, 1.1 38%, 1.04 52%, 0.985 66%, 0.995 80%, 1)"

interface Course {
  /** The middle of the stream's bed, its bends and the width of its water, in pixels. */
  readonly middle: number
  readonly sway: number
  readonly water: number
}

const WIDE: Course = { middle: 134, sway: 30, water: 124 }
const NARROW: Course = { middle: 116, sway: 20, water: 116 }

const streamAt = (course: Course, y: number) =>
  course.middle + Math.sin((y / BEND) * Math.PI * 2) * course.sway

interface Parts {
  readonly tide: Tide
  readonly api: PlacingApi
  readonly editor: Editor
}

/** A pebble that opens a small card with what can be done to it. */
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
        <Popover.Positioner className="layer" sideOffset={8} collisionPadding={12}>
          <Popover.Popup className="bubble" finalFocus={() => focusAfterActions(root.current)}>
            <Popover.Title className="bubble-title">{task.title}</Popover.Title>
            <p className="bubble-note">
              {CATEGORY_NAME[task.category]}, {length(task.minutes)}
            </p>
            <div className="bubble-actions">
              {running ? (
                <button type="button" className="button primary" onClick={act(tide.pause)}>
                  <IconPlayerPauseFilled size={18} aria-hidden="true" /> Pause
                </button>
              ) : (
                <button
                  type="button"
                  className="button primary"
                  onClick={act(() => tide.start(task.id))}
                >
                  <IconPlayerPlayFilled size={18} aria-hidden="true" /> Focus
                </button>
              )}
              <button
                type="button"
                className="button"
                onClick={act(() => tide.toggleDone(task.id))}
              >
                <IconCheck size={18} aria-hidden="true" /> {task.done ? "Not done" : "Done"}
              </button>
              <button type="button" className="button" onClick={act(() => api.begin(task))}>
                {task.start === null ? (
                  <IconRipple size={18} aria-hidden="true" />
                ) : (
                  <IconArrowsMove size={18} aria-hidden="true" />
                )}
                {task.start === null ? "Schedule" : "Move"}
              </button>
              <button type="button" className="button" onClick={act(() => editor.edit(task))}>
                <IconPencil size={18} aria-hidden="true" /> Edit
              </button>
              {task.start !== null && (
                <button
                  type="button"
                  className="button"
                  onClick={act(() => {
                    tide.unschedule(task.id)
                    focusTask(root.current, task.id)
                  })}
                >
                  <IconArrowBackUp size={18} aria-hidden="true" /> To the pile
                </button>
              )}
              <button
                type="button"
                className="button"
                onClick={act(() => {
                  tide.remove(task.id)
                  focusTask(root.current, task.id)
                })}
              >
                <IconTrash size={18} aria-hidden="true" /> Remove
              </button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Lets the pebbles of a list roll to their new places when one joins or leaves it. */
const useRolling = (list: RefObject<HTMLUListElement | null>, order: string) => {
  const places = useRef(new Map<string, { x: number; y: number }>())
  useLayoutEffect(() => {
    const before = places.current
    const after = new Map<string, { x: number; y: number }>()
    for (const item of list.current?.querySelectorAll<HTMLElement>("li") ?? []) {
      const id = item.dataset["id"] ?? ""
      const place = { x: item.offsetLeft, y: item.offsetTop }
      after.set(id, place)
      const from = before.get(id)
      if (!from || prefersReducedMotion()) continue
      const [dx, dy] = [from.x - place.x, from.y - place.y]
      if (dx !== 0 || dy !== 0)
        item.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
          duration: 620,
          easing: SPRING,
        })
    }
    places.current = after
  }, [list, order])
}

function Tray({
  tide,
  api,
  editor,
  listRef,
}: Parts & { readonly listRef: RefObject<HTMLElement | null> }) {
  const { placing } = api
  const pile = useRef<HTMLUListElement>(null)
  useRolling(pile, tide.waiting.map((task) => `${task.id}${task.minutes}`).join())
  return (
    <section
      className="panel tray"
      ref={listRef}
      aria-labelledby="tray-title"
      data-over={placing?.overList ? "" : undefined}
    >
      <header>
        <h2 id="tray-title">The pile</h2>
        <span className="count">{tide.waiting.length}</span>
      </header>
      {tide.waiting.length === 0 ? (
        <p className="empty">The tray is empty. Add a task and its pebble drops in here.</p>
      ) : (
        <ul ref={pile} className="pile">
          {tide.waiting.map((task) => (
            <li key={task.id} data-id={task.id}>
              <WithActions task={task} tide={tide} api={api} editor={editor}>
                <button
                  type="button"
                  className="stone"
                  data-task={task.id}
                  data-block={task.id}
                  data-done={task.done ? "" : undefined}
                  data-lifted={placing?.task.id === task.id ? "" : undefined}
                  {...api.dragProps(task, () => task.minutes / 2)}
                >
                  <Pebble
                    name={task.title}
                    category={task.category}
                    size={sizeOf(task.minutes)}
                    wet={progress(task)}
                  />
                  <span className="tag">
                    <span className="tag-title">{task.title}</span>
                    <span className="tag-note">
                      <Sr>, {CATEGORY_NAME[task.category]}, </Sr>
                      {length(task.minutes)}
                      {task.done && ", done"}
                    </span>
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

function Stream({
  tide,
  api,
  editor,
  course,
  scroller,
  bed,
}: Parts & {
  readonly course: Course
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly bed: RefObject<HTMLDivElement | null>
}) {
  const y = (minute: number) => ((minute - tide.dayStart) / 60) * HOUR
  const { placing } = api
  const totals = dayTotals(tide.scheduled)
  const end = y(DAY_END)
  const steps = Math.ceil((end + 80) / 28)
  const line = Array.from({ length: steps + 1 }, (_, index) => {
    const at = index * 28 - 40
    return `${index === 0 ? "M" : "L"}${streamAt(course, at).toFixed(1)} ${at}`
  }).join("")

  const toNow = (behavior: ScrollBehavior) => {
    const element = scroller.current
    element?.scrollTo({ top: y(tide.minute) + 24 - element.clientHeight * 0.4, behavior })
  }
  // The stream opens at the present moment.
  const opening = useRef(toNow)
  useLayoutEffect(() => {
    opening.current("auto")
  }, [])

  /** Where the pebble of a stretch of time lies: in the water, around the middle of its time. */
  const rest = (start: number, minutes: number) => {
    const size = sizeOf(minutes)
    const middle = y(start + minutes / 2)
    return {
      top: middle - size / 2,
      left: streamAt(course, middle) - size / 2,
      height: size,
    }
  }

  return (
    <section className="panel stream" aria-labelledby="stream-title">
      <header>
        <div>
          <h2 id="stream-title">Today’s stream</h2>
          <p className="count">
            {length(totals.focused)} of {length(totals.planned)} focused, {totals.done} of{" "}
            {totals.tasks} done
          </p>
        </div>
        <button
          type="button"
          className="button"
          onClick={() => toNow(prefersReducedMotion() ? "auto" : "smooth")}
        >
          Now
        </button>
      </header>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a region that scrolls takes the keyboard */}
      <section className="scroller" ref={scroller} tabIndex={0} aria-label="Hours of the day">
        <div
          className="bed"
          ref={bed}
          style={{ height: end }}
          onPointerDown={(event) => {
            if (placing?.by !== "keys") return
            const box = event.currentTarget.getBoundingClientRect()
            api.steer(
              ((event.clientY - box.top) / HOUR) * 60 + tide.dayStart - placing.task.minutes / 2,
            )
          }}
        >
          <svg className="water" width={course.middle * 2} height={end} aria-hidden="true">
            <path className="bank" d={line} strokeWidth={course.water + 6} />
            <path className="flow" d={line} strokeWidth={course.water} />
            <path
              className="ripple"
              d={line}
              style={{ transform: `translateX(${-course.water * 0.3}px)` }}
            />
            <path
              className="ripple late"
              d={line}
              style={{ transform: `translateX(${course.water * 0.32}px)` }}
            />
          </svg>
          <ol className="hours" aria-hidden="true">
            {hoursFrom(tide.dayStart).map((hour) => {
              const at = y(hour * 60)
              if (Math.abs(at - y(tide.minute)) < 24) return null
              return (
                <li
                  key={hour}
                  style={{ top: at, left: streamAt(course, at) - course.water / 2 - 32 }}
                >
                  {hour}
                </li>
              )
            })}
          </ol>
          <span
            className="now"
            aria-hidden="true"
            style={{
              top: y(tide.minute),
              width: streamAt(course, y(tide.minute)) + course.water / 2 + 3,
            }}
          >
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
                      className="stone resting"
                      data-task={task.id}
                      data-block={task.id}
                      data-short={task.minutes <= 15 ? "" : undefined}
                      data-done={task.done ? "" : undefined}
                      data-running={running ? "" : undefined}
                      data-lifted={placing?.task.id === task.id ? "" : undefined}
                      style={rest(start, task.minutes)}
                      {...api.dragProps(task, (event) => {
                        const box = event.currentTarget.getBoundingClientRect()
                        const off = event.clientY - box.top - box.height / 2
                        return task.minutes / 2 + (off / HOUR) * 60
                      })}
                    >
                      <Pebble
                        name={task.title}
                        category={task.category}
                        size={sizeOf(task.minutes)}
                        wet={progress(task)}
                      />
                      <span className="tag">
                        <span className="tag-title">{task.title}</span>
                        <span className="tag-note">
                          <Sr>, </Sr>
                          {task.done && <IconCheck size={14} stroke={3} aria-hidden="true" />}
                          {clock(start)}–{clock(start + task.minutes)}
                          <Sr>
                            , {CATEGORY_NAME[task.category]}
                            {task.done && ", done"}
                            {running && ", in the jar"}
                          </Sr>
                        </span>
                      </span>
                    </button>
                  </WithActions>
                </li>
              )
            })}
          </ol>
          {placing && placing.start !== null && (
            <div
              className="stone resting landing"
              data-clash={placing.clash ? "" : undefined}
              style={rest(placing.start, placing.task.minutes)}
              {...api.previewProps(true)}
            >
              <Pebble
                name={placing.task.title}
                category={placing.task.category}
                size={sizeOf(placing.task.minutes)}
                planned
              />
              <span className="tag">
                <span className="tag-title">
                  {placing.clash ? `${placing.clash.title} is here` : clock(placing.start)}
                </span>
              </span>
            </div>
          )}
        </div>
      </section>
    </section>
  )
}

function Focus({ tide, editor }: Pick<Parts, "tide" | "editor">) {
  const { focus: task, active, phase } = tide
  const live = task !== null && active?.id === task.id
  const state = live ? phase : "idle"
  return (
    <section className="panel focus" aria-labelledby="focus-title" data-state={state}>
      <header>
        <h2 id="focus-title">The jar</h2>
        <output className="count">
          {{ idle: "Ready", running: "Filling", paused: "Paused", finished: "Full" }[state]}
        </output>
      </header>
      <Jar task={task} live={live} running={state === "running"} />
      {task ? (
        <div className="focus-card">
          <p className="readout" role="timer" aria-label="Time left">
            {countdown(remaining(task))}
          </p>
          <p className="focus-name">{task.title}</p>
          <p className="count">
            {task.start === null ? "Still in the pile" : span(task.start, task.minutes)}
          </p>
          <div className="controls">
            {state === "running" ? (
              <button type="button" className="button primary" data-home="" onClick={tide.pause}>
                <IconPlayerPauseFilled size={18} aria-hidden="true" /> Pause
              </button>
            ) : state === "finished" ? (
              <button
                type="button"
                className="button primary"
                onClick={() => tide.toggleDone(task.id)}
              >
                <IconCheck size={18} aria-hidden="true" /> Done
              </button>
            ) : (
              <button
                type="button"
                className="button primary"
                data-home=""
                onClick={() => tide.start(task.id)}
              >
                <IconPlayerPlayFilled size={18} aria-hidden="true" />
                {state === "paused" ? "Resume" : "Start focus"}
              </button>
            )}
            {state === "finished" ? (
              <button type="button" className="button" onClick={() => tide.extend(task.id)}>
                <IconPlus size={18} aria-hidden="true" /> 15 min
              </button>
            ) : (
              <button type="button" className="button" disabled={!live} onClick={tide.stop}>
                <IconPlayerStopFilled size={18} aria-hidden="true" /> Stop
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="focus-card">
          <p className="empty">No pebble to put in the jar yet.</p>
          <div className="controls">
            <button type="button" className="button primary" data-home="" onClick={editor.add}>
              <IconPlus size={18} aria-hidden="true" /> Add task
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function Week({ tide }: Pick<Parts, "tide">) {
  const days = pastWeek(tide.date)
  const totals = weekTotals(days)
  const [chosen, choose] = useState(days.length - 1)
  const day = days[chosen]
  return (
    <section className="panel week" aria-labelledby="week-title">
      <header>
        <div>
          <h2 id="week-title">Last week</h2>
          <p className="count">
            {totals.done} of {totals.tasks} done, {length(totals.focused)} of{" "}
            {length(totals.planned)} focused
          </p>
        </div>
      </header>
      <Tabs.Root value={chosen} onValueChange={(value) => choose(Number(value))}>
        <Tabs.List className="stacks" aria-label="Days of last week">
          {days.map((entry, index) => (
            <Tabs.Tab key={entry.date.getTime()} value={index} className="stack">
              <span className="stack-pile">
                {entry.tasks
                  .toSorted((a, b) => Number(a.done) - Number(b.done) || a.minutes - b.minutes)
                  .map((task) => (
                    <Pebble
                      key={task.title}
                      name={task.title}
                      category={task.category}
                      size={Math.round(Math.max(16, 2.8 * Math.sqrt(task.minutes)))}
                      planned={!task.done}
                      icon={false}
                    />
                  ))}
              </span>
              <span className="stack-day">{weekdayShort(entry.date)}</span>
              <Sr>
                , {entry.done} of {entry.tasks.length} done
              </Sr>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {day && (
          <Tabs.Panel value={chosen} className="week-day" tabIndex={-1}>
            <h3>{weekday(day.date)}</h3>
            <p className="count">
              {length(day.focused)} of {length(day.planned)} focused
            </p>
            <ul>
              {day.tasks.map((task) => (
                <li key={task.title} data-kind={task.category}>
                  <span className="chip">
                    <CategoryIcon category={task.category} size={16} stroke={2} />
                    <Sr>{CATEGORY_NAME[task.category]}: </Sr>
                  </span>
                  <span className="week-task">{task.title}</span>
                  <span className="count">
                    {task.done ? length(task.focused) : <span>not done</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Tabs.Panel>
        )}
      </Tabs.Root>
      <div className="went">
        <h3>Where the focus went</h3>
        <ul>
          {focusByCategory(days).map(({ category, focused }) => (
            <li key={category}>
              <Pebble
                name={category}
                category={category}
                size={Math.round(Math.max(18, 1.7 * Math.sqrt(focused)))}
                icon={false}
              />
              <span className="went-name">{CATEGORY_NAME[category]}</span>
              <span>{Math.round(focused / 6) / 10} h</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** The length of a task, with its pebble growing beside the number. */
const LengthPebble: LengthInput = (props) => (
  <div className="length">
    <LengthStepper {...props} />
    <span className="length-pebble">
      <Pebble name="length" category={props.category} size={sizeOf(props.minutes) * 0.72} />
    </span>
  </div>
)

const Mark = ({ category }: { readonly category: Category }) => (
  <span className="chip" data-kind={category}>
    <CategoryIcon category={category} size={18} stroke={2} />
  </span>
)

type Pane = "pile" | "stream" | "jar" | "week"

/** The tray, the stream, the jar and last week, side by side or one at a time. */
export function Pebbles() {
  const tide = useTide()
  const editor = useEditor()
  const root = useRoot()
  const scroller = useRef<HTMLDivElement>(null)
  const bed = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const narrow = useMedia("(max-width: 699px)")
  const [pane, setPane] = useState<Pane>("stream")
  const course = useMedia("(min-width: 1240px)") ? WIDE : NARROW

  const api = usePlacing(tide, {
    root,
    list,
    scroller: { ref: scroller, axis: "y" },
    landing: { duration: 700, easing: SPRING },
    onBegin: () => setPane("stream"),
    timeAt: (x, y, grab) => {
      const box = scroller.current?.getBoundingClientRect()
      const page = bed.current?.getBoundingClientRect()
      if (!box || !page || box.width === 0) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return ((y - page.top) / HOUR) * 60 - grab + tide.dayStart
    },
  })
  const parts = { tide, api, editor }
  const tray = <Tray {...parts} listRef={list} />
  const stream = <Stream {...parts} course={course} scroller={scroller} bed={bed} />
  const focus = <Focus tide={tide} editor={editor} />
  const week = <Week tide={tide} />
  const ticking = tide.active && tide.phase !== "idle" ? tide.active : null

  return (
    <main className="page">
      <header className="top">
        <h1>
          <span>{weekday(tide.date)}</span> <span className="date">{dayAndMonth(tide.date)}</span>
        </h1>
        <button type="button" className="button primary add" onClick={editor.add}>
          <IconPlus size={20} stroke={2.5} aria-hidden="true" /> Add task
        </button>
      </header>
      {narrow ? (
        <Tabs.Root className="panes" value={pane} onValueChange={(value) => setPane(value as Pane)}>
          <Tabs.Panel value="pile" className="pane" keepMounted>
            {tray}
          </Tabs.Panel>
          <Tabs.Panel value="stream" className="pane" keepMounted>
            {stream}
          </Tabs.Panel>
          <Tabs.Panel value="jar" className="pane">
            {focus}
          </Tabs.Panel>
          <Tabs.Panel value="week" className="pane">
            {week}
          </Tabs.Panel>
          <Tabs.List className="choices" aria-label="Views">
            <Tabs.Tab value="pile" className="choice">
              <IconGrain size={22} aria-hidden="true" /> Pile
            </Tabs.Tab>
            <Tabs.Tab value="stream" className="choice">
              <IconRipple size={22} aria-hidden="true" /> Stream
            </Tabs.Tab>
            <Tabs.Tab value="jar" className="choice">
              <IconBottle size={22} aria-hidden="true" />
              {ticking ? (
                <>
                  <Sr>Jar </Sr>
                  {countdown(remaining(ticking))}
                </>
              ) : (
                "Jar"
              )}
            </Tabs.Tab>
            <Tabs.Tab value="week" className="choice">
              <IconCalendarWeek size={22} aria-hidden="true" /> Week
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ) : (
        <div className="spread">
          {tray}
          {stream}
          <div className="shore">
            {focus}
            {week}
          </div>
        </div>
      )}
      <PlacingBar
        api={api}
        verb="Set it down"
        earlier={<IconArrowUp size={18} aria-hidden="true" />}
        later={<IconArrowDown size={18} aria-hidden="true" />}
      />
      {api.placing?.by === "pointer" && (
        <div className="ghost" ref={api.ghost} data-dragging="" aria-hidden="true">
          <div className="held" style={{ margin: `${-sizeOf(api.placing.task.minutes) / 2}px` }}>
            <Pebble
              name={api.placing.task.title}
              category={api.placing.task.category}
              size={sizeOf(api.placing.task.minutes)}
            />
          </div>
        </div>
      )}
      <TaskDialog
        editor={editor}
        tide={tide}
        mark={(category) => <Mark category={category} />}
        Length={LengthPebble}
      />
    </main>
  )
}
