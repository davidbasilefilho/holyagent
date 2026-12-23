"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import {
  IconArrowBarToLeft,
  IconArrowRight,
  IconArrowsVertical,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlayerPlay,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { CATEGORY_NAMES, TODAY, WEEK_RANGE } from "@/lib/tide/example"
import {
  cx,
  Digits,
  FastSwitch,
  IconButton,
  NoticeBar,
  PlaceBar,
  TipProvider,
} from "@/lib/tide/parts"
import {
  type CategoryId,
  clock,
  countdown,
  DAY_END,
  DAY_START,
  dayTotals,
  isScheduled,
  length,
  progress,
  remaining,
  scheduled,
  type ScheduledTask,
  span,
  type Task,
  waiting,
} from "@/lib/tide/plan"
import { focusSubject } from "@/lib/tide/planner"
import { TaskDialog, useEditor } from "@/lib/tide/task-dialog"
import {
  focusSoon,
  type Placement,
  placeSliderProps,
  type Placing,
  type Planner,
  removeTask,
  unscheduleTask,
  usePlacement,
  usePlanner,
} from "@/lib/tide/use-planner"
import { type DragPoint, useTaskDrag } from "@/lib/tide/use-task-drag"

import { WeekTable } from "./week"

import styles from "./grid.module.css"

/** Pixels of an hour: a quarter is 24 px, three steps of the baseline grid. */
const HOUR = 96
const offset = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START + i * 60)

const VIEWS = [
  { id: "inbox", label: "Inbox" },
  { id: "day", label: "Day" },
  { id: "focus", label: "Focus" },
  { id: "week", label: "Week" },
] as const
type View = (typeof VIEWS)[number]["id"]

const isNarrow = () => window.matchMedia("(max-width: 719px)").matches

const within = (element: HTMLElement | null, { x, y }: DragPoint) => {
  const box = element?.getBoundingClientRect()
  return (
    box !== undefined &&
    box.width > 0 &&
    x >= box.left &&
    x <= box.right &&
    y >= box.top &&
    y <= box.bottom
  )
}

export function Mark({ category }: { readonly category: CategoryId }) {
  return <span aria-hidden="true" className={styles.mark} data-category={category} />
}

/** Vision 1. The day as a page in the Swiss manner: three open columns, rules and one blue. */
export function Grid() {
  const planner = usePlanner()
  const { state, dispatch } = planner
  const placing = usePlacement(planner)
  const editor = useEditor()
  const [view, setView] = useState<View>("day")
  const [returning, setReturning] = useState(false)
  const inbox = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)

  // The day opens an hour before now.
  const opening = useRef(state.now / 60)
  useLayoutEffect(() => {
    const element = scroller.current
    if (view === "day" && element?.scrollTop === 0) scrollToTime(element, opening.current)
  }, [view])

  const minutesAt = (point: DragPoint) => {
    const box = track.current?.getBoundingClientRect()
    if (box === undefined || !within(scroller.current, point)) return null
    return DAY_START + ((point.top - box.top) / HOUR) * 60
  }
  const returns = (id: string, point: DragPoint) =>
    within(inbox.current, point) && state.tasks.some((task) => task.id === id && isScheduled(task))

  const { drag, ghostRef, grab } = useTaskDrag({
    onStart: () => {
      if (isNarrow()) setView("day")
    },
    onOver: (id, point) => {
      placing.point(id, minutesAt(point))
      setReturning(returns(id, point))
    },
    onDrop: (id, point) => {
      setReturning(false)
      if (returns(id, point)) {
        placing.cancel()
        dispatch({ type: "unschedule", id })
        return true
      }
      return placing.drop(id, minutesAt(point))
    },
    onCancel: () => {
      setReturning(false)
      placing.cancel()
    },
    scroller,
    settle: { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" },
  })
  const dragged = state.tasks.find(({ id }) => id === drag?.id)

  const place = (id: string) => {
    setView("day")
    placing.begin(id)
  }

  const show = (next: View) => {
    placing.cancel()
    setView(next)
  }

  const week = view === "week"
  const active = state.timer !== null
  const subject = focusSubject(state)

  return (
    <TipProvider>
      <div
        className={cx(styles.theme, styles.root)}
        data-view={view}
        data-dragging={drag === null ? undefined : ""}
      >
        <header className={styles.header}>
          <h1 className={styles.date}>
            {week ? (
              `${WEEK_RANGE.first}–${WEEK_RANGE.last}`
            ) : (
              <time dateTime={TODAY.iso}>
                {TODAY.weekday} {TODAY.day}
              </time>
            )}
            <span className={styles.month}>
              {week ? `${WEEK_RANGE.month}, last week` : TODAY.month}
            </span>
          </h1>
          <nav aria-label="Period" className={styles.period}>
            <button
              type="button"
              aria-current={week ? undefined : "page"}
              onClick={() => show("day")}
            >
              Day
            </button>
            <button
              type="button"
              aria-current={week ? "page" : undefined}
              onClick={() => show("week")}
            >
              Week
            </button>
          </nav>
        </header>

        <main className={styles.main} key={week ? "week" : "day"}>
          {week ? (
            <WeekTable />
          ) : (
            <>
              <section
                ref={inbox}
                className={styles.inbox}
                aria-labelledby="inbox-title"
                data-returning={returning ? "" : undefined}
              >
                <div className={styles.head}>
                  <h2 id="inbox-title">Inbox</h2>
                  <span className={styles.count}>{waiting(state.tasks).length} waiting</span>
                  <button type="button" className={styles.quiet} onClick={() => editor.add()}>
                    <IconPlus aria-hidden="true" size={16} />
                    Add task
                  </button>
                </div>
                <Inbox
                  planner={planner}
                  grab={grab}
                  place={place}
                  edit={editor.edit}
                  held={drag?.id}
                />
              </section>

              <section className={styles.day} aria-labelledby="day-title">
                <DayHead planner={planner} scroller={scroller} />
                <div ref={scroller} className={styles.scroller}>
                  <Timeline
                    planner={planner}
                    placing={placing}
                    trackRef={track}
                    scroller={scroller}
                    grab={grab}
                    place={place}
                    edit={editor.edit}
                    held={drag?.id}
                  />
                </div>
                <PlaceBar planner={planner} placing={placing} className={styles.placebar ?? ""} />
              </section>

              <FocusPanel planner={planner} place={place} />
            </>
          )}
        </main>

        <nav aria-label="Views" className={styles.tabs}>
          {VIEWS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-current={view === id ? "page" : undefined}
              onClick={() => show(id)}
            >
              {label}
              {id === "focus" && active && subject !== undefined ? (
                <span className={styles.tabtime}>{countdown(remaining(subject))}</span>
              ) : undefined}
            </button>
          ))}
        </nav>

        {dragged === undefined || drag === null ? undefined : (
          <div ref={ghostRef} className={styles.ghost} style={{ width: drag.width }}>
            <span className={styles.name}>{dragged.title}</span>
            <span className={styles.meta}>
              <Mark category={dragged.category} />
              <span className={styles.mono}>
                {placing.placement === null
                  ? length(dragged.duration)
                  : span(placing.placement.start, dragged.duration)}
              </span>
            </span>
          </div>
        )}
        <NoticeBar planner={planner} className={styles.notice ?? ""} />
        <TaskDialog
          planner={planner}
          editor={editor}
          mark={Mark}
          styles={{
            backdrop: cx(styles.theme, styles.backdrop),
            popup: cx(styles.theme, styles.dialog),
            menu: cx(styles.theme, styles.menu),
          }}
        />
      </div>
    </TipProvider>
  )
}

interface RowProps {
  readonly planner: Planner
  readonly grab: (event: React.PointerEvent<HTMLElement>, id: string) => void
  readonly place: (id: string) => void
  readonly edit: (task: Task) => void
  /** The task that is being dragged. */
  readonly held: string | undefined
}

function DoneBox({ planner, task }: { readonly planner: Planner; readonly task: Task }) {
  return (
    <Checkbox.Root
      className={styles.box}
      data-no-drag=""
      aria-label={`Done: ${task.title}`}
      checked={task.done}
      onCheckedChange={(done) => planner.dispatch({ type: "complete", id: task.id, done })}
    >
      <span className={styles.boxface}>
        <Checkbox.Indicator className={styles.tick}>
          <IconCheck aria-hidden="true" size={14} stroke={3} />
        </Checkbox.Indicator>
      </span>
    </Checkbox.Root>
  )
}

function Actions({
  planner,
  task,
  place,
  edit,
}: Omit<RowProps, "grab" | "held"> & { readonly task: Task }) {
  const tip = cx(styles.theme, styles.tip)
  return (
    <span className={styles.actions}>
      {task.done || planner.state.timer?.id === task.id ? undefined : (
        <IconButton
          label="Start focus"
          subject={task.title}
          tip={tip}
          icon={<IconPlayerPlay aria-hidden="true" size={16} />}
          onClick={() => planner.dispatch({ type: "start", id: task.id })}
        />
      )}
      {isScheduled(task) ? (
        <>
          <IconButton
            label="Move"
            subject={task.title}
            tip={tip}
            icon={<IconArrowsVertical aria-hidden="true" size={16} />}
            onClick={() => place(task.id)}
          />
          <IconButton
            label="Back to inbox"
            subject={task.title}
            tip={tip}
            icon={<IconArrowBarToLeft aria-hidden="true" size={16} />}
            onClick={() => unscheduleTask(planner, task.id)}
          />
        </>
      ) : (
        <IconButton
          label="Schedule"
          subject={task.title}
          tip={tip}
          icon={<IconArrowRight aria-hidden="true" size={16} />}
          onClick={() => place(task.id)}
        />
      )}
      <IconButton
        label="Edit"
        subject={task.title}
        tip={tip}
        icon={<IconPencil aria-hidden="true" size={16} />}
        onClick={() => edit(task)}
      />
      <IconButton
        label="Remove"
        subject={task.title}
        tip={tip}
        icon={<IconTrash aria-hidden="true" size={16} />}
        onClick={() => removeTask(planner, task.id)}
      />
    </span>
  )
}

function Inbox({ planner, grab, place, edit, held }: RowProps) {
  const { state, dispatch } = planner
  const tasks = waiting(state.tasks)
  if (tasks.length === 0)
    return (
      <p className={styles.empty}>
        Nothing waits. Add a task, or drag one here to take it off the day.
      </p>
    )
  return (
    <ul className={styles.rows}>
      {tasks.map((task) => (
        <li
          key={task.id}
          className={styles.row}
          data-rest={task.id}
          data-done={task.done ? "" : undefined}
          data-held={held === task.id ? "" : undefined}
          data-selected={state.selected === task.id ? "" : undefined}
          onPointerDown={(event) => grab(event, task.id)}
        >
          <DoneBox planner={planner} task={task} />
          <button
            type="button"
            className={styles.name}
            data-focus-task={task.id}
            aria-pressed={state.selected === task.id}
            onClick={() => dispatch({ type: "select", id: task.id })}
          >
            {task.title}
          </button>
          <IconGripVertical data-grip="" className={styles.grip} aria-hidden="true" size={18} />
          <span className={styles.meta}>
            <Mark category={task.category} />
            {CATEGORY_NAMES[task.category]}
            <span className={styles.mono}>{length(task.duration)}</span>
          </span>
          <Actions planner={planner} task={task} place={place} edit={edit} />
        </li>
      ))}
    </ul>
  )
}

const scrollToTime = (
  scroller: HTMLElement | null,
  minutes: number,
  behavior: ScrollBehavior = "auto",
) => scroller?.scrollTo({ top: offset(minutes) - HOUR, behavior })

function DayHead({
  planner,
  scroller,
}: {
  readonly planner: Planner
  readonly scroller: React.RefObject<HTMLDivElement | null>
}) {
  const sum = dayTotals(planner.state.tasks)
  const minutes = Math.floor(planner.state.now / 60)
  return (
    <div className={styles.head}>
      <h2 id="day-title">Day</h2>
      <span className={styles.count}>
        {length(sum.planned)} planned, {sum.done} of {sum.count} done
      </span>
      <button
        type="button"
        className={styles.quiet}
        onClick={() =>
          scrollToTime(
            scroller.current,
            minutes,
            window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          )
        }
      >
        Now
        <span className={styles.mono}>{clock(minutes)}</span>
      </button>
    </div>
  )
}

interface TimelineProps extends RowProps {
  readonly placing: Placing
  readonly trackRef: React.RefObject<HTMLDivElement | null>
  readonly scroller: React.RefObject<HTMLDivElement | null>
}

function Timeline(props: TimelineProps) {
  const { planner, placing, trackRef, scroller } = props
  const { state } = planner
  const { placement } = placing
  const minutes = state.now / 60

  const kept = placement?.mode === "keys" ? placement.start : undefined
  useEffect(() => {
    const element = scroller.current
    if (kept === undefined || element === null) return
    const top = offset(kept)
    if (top < element.scrollTop + 24 || top > element.scrollTop + element.clientHeight - 2 * HOUR)
      element.scrollTo({ top: top - HOUR })
  }, [kept, scroller])

  const target = state.tasks.find(({ id }) => id === placement?.id)
  return (
    <div ref={trackRef} className={styles.track} style={{ height: offset(DAY_END) }}>
      {HOURS.map((hour) => (
        <div key={hour} aria-hidden="true" className={styles.hour} style={{ top: offset(hour) }}>
          <span>{clock(hour)}</span>
        </div>
      ))}
      <ol className={styles.blocks} aria-label="Scheduled tasks">
        {scheduled(state.tasks).map((task) => (
          <Block key={task.id} {...props} task={task} />
        ))}
      </ol>
      <div
        className={styles.now}
        data-running={state.timer?.running === true ? "" : undefined}
        style={{ transform: `translateY(${offset(minutes)}px)` }}
        aria-hidden="true"
      >
        <span>{clock(Math.floor(minutes))}</span>
      </div>
      {placement === null || target === undefined ? undefined : (
        <Preview placing={placing} placement={placement} task={target} />
      )}
    </div>
  )
}

function Preview({
  placing,
  placement,
  task,
}: {
  readonly placing: Placing
  readonly placement: Placement
  readonly task: Task
}) {
  const slider =
    placement.mode === "keys" ? placeSliderProps(placing, task.title, task.duration) : {}
  return (
    <div
      {...slider}
      className={styles.preview}
      data-blocked={placement.blocker === null ? undefined : ""}
      style={{
        height: (task.duration / 60) * HOUR,
        transform: `translateY(${offset(placement.start)}px)`,
      }}
    >
      <span className={styles.mono}>{span(placement.start, task.duration)}</span>
      <span>{placement.blocker ?? task.title}</span>
    </div>
  )
}

function Block({
  planner,
  task,
  grab,
  place,
  edit,
  held,
}: RowProps & { readonly task: ScheduledTask }) {
  const { state, dispatch } = planner
  const selected = state.selected === task.id
  return (
    <li
      className={styles.block}
      data-rest={task.id}
      data-size={task.duration < 30 ? "slim" : task.duration < 45 ? "short" : undefined}
      data-done={task.done ? "" : undefined}
      data-held={held === task.id ? "" : undefined}
      data-selected={selected ? "" : undefined}
      data-timed={state.timer?.id === task.id ? "" : undefined}
      style={{ top: offset(task.start), height: (task.duration / 60) * HOUR }}
      onPointerDown={(event) => grab(event, task.id)}
    >
      <span aria-hidden="true" className={styles.bar}>
        <span style={{ transform: `scaleY(${progress(task)})` }} />
      </span>
      <DoneBox planner={planner} task={task} />
      <button
        type="button"
        className={styles.name}
        data-focus-task={task.id}
        aria-pressed={selected}
        aria-label={`${task.title}, ${span(task.start, task.duration)}`}
        onClick={() => dispatch({ type: "select", id: task.id })}
      >
        {task.title}
      </button>
      <span className={styles.meta}>
        <Mark category={task.category} />
        {CATEGORY_NAMES[task.category]}
        <span className={styles.mono}>{span(task.start, task.duration)}</span>
      </span>
      <Actions planner={planner} task={task} place={place} edit={edit} />
    </li>
  )
}

function FocusPanel({
  planner,
  place,
}: {
  readonly planner: Planner
  readonly place: (id: string) => void
}) {
  const { state, dispatch } = planner
  const task = focusSubject(state)
  const timer = state.timer
  const status = timer === null ? "Ready" : timer.running ? "In progress" : "Paused"
  const next = scheduled(state.tasks).find(
    (candidate) => !candidate.done && candidate.id !== task?.id && candidate.start * 60 > state.now,
  )
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <div className={styles.head}>
        <h2 id="focus-title">Focus</h2>
        <span className={styles.count}>{status}</span>
      </div>
      {task === undefined ? (
        <p className={styles.empty}>Nothing is left to focus on. Select a task to time it.</p>
      ) : (
        <>
          <p className={styles.timer} role="timer" aria-label="Time left">
            <Digits value={countdown(remaining(task))} />
          </p>
          <div className={styles.meter} aria-hidden="true">
            <span
              data-running={timer?.running === true ? "" : undefined}
              style={{ transform: `scaleX(${progress(task)})` }}
            />
          </div>
          <h3 className={styles.subject}>{task.title}</h3>
          <div className={styles.controls}>
            <FocusControls planner={planner} task={task} />
          </div>
          <dl className={styles.facts}>
            <div>
              <dt>Category</dt>
              <dd>
                <Mark category={task.category} /> {CATEGORY_NAMES[task.category]}
              </dd>
            </div>
            <div>
              <dt>Slot</dt>
              <dd className={styles.mono}>
                {isScheduled(task) ? (
                  span(task.start, task.duration)
                ) : (
                  <button type="button" className={styles.link} onClick={() => place(task.id)}>
                    Schedule
                  </button>
                )}
              </dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd className={styles.mono}>
                {Math.floor(task.focused / 60)} of {task.duration} min
              </dd>
            </div>
            {next === undefined ? undefined : (
              <div>
                <dt>Next, {clock(next.start)}</dt>
                <dd>
                  <button
                    type="button"
                    className={styles.link}
                    onClick={() => {
                      dispatch({ type: "select", id: next.id })
                      focusSoon("[data-start-focus]")
                    }}
                  >
                    {next.title}
                  </button>
                </dd>
              </div>
            )}
          </dl>
        </>
      )}
      <FastSwitch planner={planner} className={styles.fast ?? ""} />
    </section>
  )
}

function FocusControls({ planner, task }: { readonly planner: Planner; readonly task: Task }) {
  const { state, dispatch } = planner
  const complete = (done: boolean) => dispatch({ type: "complete", id: task.id, done })
  if (task.done)
    return (
      <button type="button" className={styles.secondary} onClick={() => complete(false)}>
        Reopen task
      </button>
    )
  const spent = remaining(task) === 0
  return (
    <>
      {state.timer === null ? (
        <button
          type="button"
          data-start-focus=""
          className={styles.primary}
          onClick={() => dispatch({ type: spent ? "extend" : "start", id: task.id })}
        >
          {spent ? "Add 15 min" : "Start"}
        </button>
      ) : (
        <>
          <button
            type="button"
            className={styles.primary}
            onClick={() => dispatch({ type: state.timer?.running ? "pause" : "resume" })}
          >
            {state.timer.running ? "Pause" : "Resume"}
          </button>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              dispatch({ type: "stop" })
              focusSoon("[data-start-focus]")
            }}
          >
            Stop
          </button>
        </>
      )}
      <button type="button" className={styles.secondary} onClick={() => complete(true)}>
        Done
      </button>
    </>
  )
}
