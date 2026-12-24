"use client"

import { NumberField } from "@base-ui/react/number-field"
import {
  IconCalendarWeek,
  IconCheck,
  IconGripVertical,
  IconInbox,
  IconListDetails,
  IconMinus,
  IconPlayerPlay,
  IconPlus,
  IconStopwatch,
  IconTimelineEventPlus,
} from "@tabler/icons-react"
import Link from "next/link"
import { type RefObject, useLayoutEffect, useRef, useState } from "react"

import { taskActions, timerActions, timerStatus } from "../../tide/actions"
import { CATEGORY_NAMES, type CategoryId, type Task } from "../../tide/data"
import { type Drag, useTaskDrag } from "../../tide/drag"
import { flyFrom, prefersStill, taskElement } from "../../tide/motion"
import {
  Announcer,
  PlacingBar,
  PlacingSurface,
  TaskDialog,
  TideRoot,
  Toasts,
  useEditor,
} from "../../tide/parts"
import { usePlacing } from "../../tide/placing"
import { nearestFit, progress, remaining, type Tide, useTide } from "../../tide/store"
import {
  clock,
  countdown,
  DAY_LENGTH,
  DAY_START,
  duration,
  HOURS,
  monthAndYear,
  SLOT,
  span,
  weekday,
} from "../../tide/time"
import { isNarrower, useView } from "../../tide/view"
import { Week } from "./week"

import styles from "./vision.module.css"

/** The height of an hour on the timeline, in pixels: a quarter of one still holds a line of text. */
const HOUR = 72

const FLIGHT = { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }

const VIEWS = [
  { id: "inbox", label: "Inbox", Icon: IconInbox },
  { id: "day", label: "Day", Icon: IconListDetails },
  { id: "focus", label: "Focus", Icon: IconStopwatch },
  { id: "week", label: "Week", Icon: IconCalendarWeek },
] as const

const VIEW_IDS = VIEWS.map(({ id }) => id)

const toPixels = (minutes: number) => (minutes / 60) * HOUR

/** The small square that marks a category. */
export const Mark = ({ category }: { readonly category: CategoryId }) => (
  <span className={styles.mark} data-category={category} aria-hidden="true" />
)

/** Grid: the day as a page set in the Swiss manner. */
export const Vision = () => (
  <TideRoot className={styles.root}>
    <Grid />
  </TideRoot>
)

const Grid = () => {
  const tide = useTide()
  const [view, setView] = useView(VIEW_IDS, "day")
  const placing = usePlacing(tide)
  const editor = useEditor()
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLOListElement>(null)
  const inbox = useRef<HTMLElement>(null)
  const [ghostWidth, setGhostWidth] = useState(320)

  const minuteAt = (y: number) => {
    const top = track.current?.getBoundingClientRect().top ?? 0
    return DAY_START + ((y - top) / HOUR) * 60
  }
  const { drag, ghost, dragProps } = useTaskDrag({
    flight: FLIGHT,
    hold: { x: 24, y: 9 },
    scroller,
    shelf: inbox,
    onBegin: () => {
      placing.cancel()
      setGhostWidth(track.current?.getBoundingClientRect().width || 300)
      if (view !== "day") setView("day")
    },
    locate: (task, point, grab) => {
      const box = scroller.current?.getBoundingClientRect()
      if (box === undefined || point.x < box.left - 24 || point.x > box.right + 24) return null
      if (point.y < box.top - 24 || point.y > box.bottom + 24) return null
      return nearestFit(tide.tasks, minuteAt(point.y - grab.y), task.minutes, task.id)
    },
    onDrop: tide.schedule,
    onShelve: tide.unschedule,
  })

  const showNow = (behavior: ScrollBehavior) => {
    scroller.current?.scrollTo({
      top: toPixels(tide.minute - DAY_START) - 1.5 * HOUR,
      behavior: prefersStill() ? "instant" : behavior,
    })
  }
  const isWeek = view === "week"
  // The timeline opens on the present moment, and again when it comes back from the week.
  const isTimelineShown = view === "day" || (!isWeek && !isNarrower(900))
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (!isTimelineShown) {
      opened.current = false
      return
    }
    if (!opened.current) showNow("instant")
    opened.current = true
  })

  const open = (task: Task) => {
    tide.select(task.id)
    if (isNarrower(900)) setView("focus")
  }
  const place = (task: Task) => {
    setView("day")
    placing.begin(task)
  }

  return (
    <div className={styles.root} data-view={view}>
      <header className={styles.header}>
        <div className={styles.date}>
          <h1>
            {weekday(tide.date)} {tide.date.getDate()}
          </h1>
          <p>{monthAndYear(tide.date)}</p>
        </div>
        <nav className={styles.views} aria-label="Views">
          <Link href="/" prefetch={false} className={styles.brand}>
            Tide
          </Link>
          <button
            type="button"
            aria-current={isWeek ? undefined : "page"}
            onClick={() => setView("day")}
          >
            Day
          </button>
          <button
            type="button"
            aria-current={isWeek ? "page" : undefined}
            onClick={() => setView("week")}
          >
            Week
          </button>
        </nav>
        <button type="button" className={styles.primary} onClick={() => editor.open("new")}>
          <IconPlus aria-hidden="true" size={16} />
          Add task
        </button>
      </header>

      {isWeek ? (
        <Week tide={tide} />
      ) : (
        <main className={styles.columns}>
          <section
            ref={inbox}
            className={styles.inbox}
            data-over={drag?.overShelf === true || undefined}
            aria-labelledby="inbox-title"
          >
            <div className={styles.columnHead}>
              <h2 id="inbox-title" tabIndex={-1}>
                Inbox
              </h2>
              <p>{duration(tide.waiting.reduce((sum, task) => sum + task.minutes, 0))}</p>
            </div>
            <ul className={styles.waiting}>
              {tide.waiting.map((task) => (
                <WaitingTask
                  key={task.id}
                  tide={tide}
                  task={task}
                  isDragged={drag?.task.id === task.id}
                  dragProps={dragProps(task)}
                  open={open}
                  place={place}
                />
              ))}
            </ul>
            {tide.waiting.length === 0 ? (
              <p className={styles.empty}>
                Everything is on the timeline. Add a task to plan more.
              </p>
            ) : null}
          </section>

          <section className={styles.day} aria-labelledby="day-title">
            <div className={styles.columnHead}>
              <h2 id="day-title">Day</h2>
              <p>
                {duration(tide.today.focused)} of {duration(tide.today.planned)} focused
              </p>
              <button type="button" className={styles.now} onClick={() => showNow("smooth")}>
                Now
              </button>
            </div>
            <div ref={scroller} className={styles.scroller}>
              <Timeline
                tide={tide}
                track={track}
                drag={drag}
                placing={placing}
                dragProps={dragProps}
                open={open}
                minuteAt={minuteAt}
              />
            </div>
            <PlacingBar placing={placing} styles={styles} />
          </section>

          <FocusPanel tide={tide} edit={editor.open} place={place} />
        </main>
      )}

      <nav className={styles.tabs} aria-label="Parts">
        {VIEWS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
          >
            <Icon aria-hidden="true" size={20} stroke={1.5} />
            {label}
            {id === "focus" && tide.focus !== null && tide.timerTask !== undefined ? (
              <span className={styles.tabTimer}>{countdown(remaining(tide.timerTask))}</span>
            ) : null}
          </button>
        ))}
      </nav>

      {drag === null ? null : (
        <div
          ref={ghost}
          className={styles.ghost}
          style={{
            height: toPixels(drag.task.minutes),
            width: ghostWidth,
          }}
          aria-hidden="true"
        >
          <BlockText task={drag.task} start={drag.start} />
        </div>
      )}

      <TaskDialog
        editor={editor}
        styles={styles}
        addLabel="Add task"
        placeholder="What needs doing"
        onSave={(editing, draft) => {
          if (editing === "new") {
            tide.add(draft)
            if (view === "week") setView("day")
          } else tide.edit(editing, draft)
        }}
        renderMinutes={(minutes, setMinutes) => (
          <NumberField.Root
            id="minutes"
            className={styles.field}
            value={minutes}
            min={SLOT}
            max={240}
            step={SLOT}
            snapOnStep
            onValueChange={(next) => setMinutes(next ?? SLOT)}
            onValueCommitted={(next) =>
              setMinutes(Math.max(SLOT, Math.round((next ?? SLOT) / SLOT) * SLOT))
            }
          >
            <label className={styles.label} htmlFor="minutes">
              Length in minutes
            </label>
            <NumberField.Group className={styles.stepper}>
              <NumberField.Decrement aria-label="15 minutes less">
                <IconMinus aria-hidden="true" size={16} />
              </NumberField.Decrement>
              <NumberField.Input className={styles.stepperInput} />
              <NumberField.Increment aria-label="15 minutes more">
                <IconPlus aria-hidden="true" size={16} />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        )}
        renderCategory={(category) => (
          <>
            <Mark category={category} />
            {CATEGORY_NAMES[category]}
          </>
        )}
      />
      <Toasts styles={styles} />
      <Announcer tide={tide} />
    </div>
  )
}

type DragProps = ReturnType<typeof useTaskDrag>["dragProps"]

const WaitingTask = ({
  tide,
  task,
  isDragged,
  dragProps,
  open,
  place,
}: {
  readonly tide: Tide
  readonly task: Task
  readonly isDragged: boolean
  readonly dragProps: ReturnType<DragProps>
  readonly open: (task: Task) => void
  readonly place: (task: Task) => void
}) => (
  <li
    className={styles.row}
    data-task={task.id}
    data-dragged={isDragged || undefined}
    data-done={task.done || undefined}
    data-selected={tide.selected?.id === task.id || undefined}
    {...dragProps}
  >
    <span className={styles.grip} data-grip="" aria-hidden="true">
      <IconGripVertical size={16} />
    </span>
    <button type="button" className={styles.rowMain} onClick={() => open(task)}>
      <span className={styles.rowTitle}>{task.title}</span>
      <span className={styles.rowMeta}>
        <Mark category={task.category} />
        {CATEGORY_NAMES[task.category]}
        {task.done ? ", done" : ""}
      </span>
    </button>
    <span className={styles.rowTime}>{duration(task.minutes)}</span>
    {task.done ? null : (
      <span className={styles.rowActions} data-nodrag="">
        <button
          type="button"
          className={styles.icon}
          aria-label={`Place ${task.title} on the timeline`}
          title="Place on timeline"
          onClick={() => place(task)}
        >
          <IconTimelineEventPlus aria-hidden="true" size={18} stroke={1.5} />
        </button>
        <button
          type="button"
          className={styles.icon}
          aria-label={`Start focus on ${task.title}`}
          title="Start focus"
          onClick={() => {
            const from = taskElement(task.id)?.getBoundingClientRect()
            tide.start(task)
            flyFrom(task.id, from, FLIGHT)
          }}
        >
          <IconPlayerPlay aria-hidden="true" size={18} stroke={1.5} />
        </button>
      </span>
    )}
  </li>
)

/** The words of a block: on one line for a quarter of an hour, on two for more. */
const BlockText = ({ task, start }: { readonly task: Task; readonly start: number | null }) => (
  <span
    className={styles.blockText}
    data-short={task.minutes < 30 ? "quarter" : task.minutes === 30 ? "half" : undefined}
  >
    <span className={styles.blockTitle}>
      <Mark category={task.category} />
      <span>{task.title}</span>
      {task.done ? <IconCheck aria-label="Done" size={14} /> : null}
    </span>
    <span className={styles.blockTime}>
      {start === null ? duration(task.minutes) : span(start, task.minutes)}
    </span>
  </span>
)

const Timeline = ({
  tide,
  track,
  drag,
  placing,
  dragProps,
  open,
  minuteAt,
}: {
  readonly tide: Tide
  readonly track: RefObject<HTMLOListElement | null>
  readonly drag: Drag | null
  readonly placing: ReturnType<typeof usePlacing>
  readonly dragProps: DragProps
  readonly open: (task: Task) => void
  readonly minuteAt: (y: number) => number
}) => {
  const isInDay = tide.minute >= DAY_START
  const outline =
    drag !== null && drag.start !== null
      ? { task: drag.task, start: drag.start }
      : placing.task === undefined
        ? undefined
        : { task: placing.task, start: placing.start }
  return (
    <div className={styles.timeline} style={{ height: toPixels(DAY_LENGTH) }}>
      <ol className={styles.hours} aria-hidden="true">
        {HOURS.map((hour) => (
          <li key={hour} style={{ height: HOUR }}>
            {/* The label of the present takes the place of an hour it would run into. */}
            {isInDay && Math.abs(hour * 60 - tide.minute) < 14 ? null : clock(hour * 60)}
          </li>
        ))}
      </ol>
      <ol ref={track} className={styles.track} aria-label="Scheduled tasks">
        {tide.scheduled.map((task) => {
          const isOnTimer = tide.focus?.taskId === task.id
          return (
            <li
              key={task.id}
              className={styles.block}
              data-task={task.id}
              data-dragged={drag?.task.id === task.id || undefined}
              data-done={task.done || undefined}
              data-running={isOnTimer || undefined}
              data-selected={tide.selected?.id === task.id || undefined}
              style={{
                top: toPixels((task.start ?? 0) - DAY_START),
                height: toPixels(task.minutes),
              }}
              {...dragProps(task)}
            >
              <span
                className={styles.band}
                style={{ transform: `scaleY(${progress(task)})` }}
                aria-hidden="true"
              />
              <button type="button" className={styles.blockButton} onClick={() => open(task)}>
                <BlockText task={task} start={task.start} />
              </button>
            </li>
          )
        })}
      </ol>
      <PlacingSurface
        placing={placing}
        className={styles.surface}
        minuteAt={(event) => minuteAt(event.clientY)}
      />
      {outline === undefined ? null : (
        <div
          className={styles.outline}
          style={{
            transform: `translateY(${toPixels(outline.start - DAY_START)}px)`,
            height: toPixels(outline.task.minutes),
          }}
          {...(drag === null ? placing.sliderProps : { "aria-hidden": true })}
        >
          {drag === null ? <span>{outline.task.title}</span> : null}
          <span className={styles.outlineTime}>{span(outline.start, outline.task.minutes)}</span>
        </div>
      )}
      {isInDay ? (
        <div
          className={styles.nowLine}
          style={{ transform: `translateY(${toPixels(tide.minute - DAY_START)}px)` }}
        >
          <span>
            <span className="sr-only">Now </span>
            {clock(tide.minute)}
          </span>
        </div>
      ) : null}
    </div>
  )
}

const FocusPanel = ({
  tide,
  edit,
  place,
}: {
  readonly tide: Tide
  readonly edit: (task: Task) => void
  readonly place: (task: Task) => void
}) => {
  const { timerTask, selected } = tide
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <div className={styles.columnHead}>
        <h2 id="focus-title">Focus</h2>
        {timerTask === undefined ? null : <p>{timerStatus(tide, timerTask)}</p>}
      </div>
      {timerTask === undefined || selected === undefined ? (
        <p className={styles.empty}>Add a task, then start the timer on it.</p>
      ) : (
        <>
          <p className={styles.timer} role="timer" aria-label="Time left">
            {countdown(remaining(timerTask))}
          </p>
          <div className={styles.meter} aria-hidden="true">
            <span style={{ transform: `scaleX(${progress(timerTask)})` }} />
          </div>
          <p className={styles.timerTask}>{timerTask.title}</p>
          <div className={styles.timerButtons}>
            {timerActions(tide, timerTask).map(({ key, label, Icon, run }) => (
              <button
                key={key}
                type="button"
                data-action={key}
                className={key === "run" ? styles.primary : styles.quiet}
                onClick={run}
              >
                <Icon aria-hidden="true" size={16} />
                {label}
              </button>
            ))}
          </div>

          <div className={styles.details}>
            <h3>{selected.id === timerTask.id ? "Task" : selected.title}</h3>
            <dl>
              <div>
                <dt>Kind</dt>
                <dd>
                  <Mark category={selected.category} />
                  {CATEGORY_NAMES[selected.category]}
                </dd>
              </div>
              <div>
                <dt>Planned</dt>
                <dd>
                  {selected.start === null
                    ? "In the inbox"
                    : span(selected.start, selected.minutes)}
                </dd>
              </div>
              <div>
                <dt>Focused</dt>
                <dd>
                  {duration(selected.focused / 60)} of {duration(selected.minutes)}
                </dd>
              </div>
            </dl>
            <ul className={styles.actions}>
              {selected.id !== timerTask.id && !selected.done && remaining(selected) > 0 ? (
                <li>
                  <button type="button" onClick={() => tide.start(selected)}>
                    <IconPlayerPlay aria-hidden="true" size={18} stroke={1.5} />
                    Focus on this instead
                  </button>
                </li>
              ) : null}
              {taskActions(tide, selected, {
                edit,
                place,
                shelveLabel: "Back to inbox",
                placeLabel: "Place on timeline",
                afterRemove: "#inbox-title, #focus-title",
              }).map(({ key, label, Icon, run }) => (
                <li key={key}>
                  <button type="button" data-action={key} onClick={run}>
                    <Icon aria-hidden="true" size={18} stroke={1.5} />
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  )
}
