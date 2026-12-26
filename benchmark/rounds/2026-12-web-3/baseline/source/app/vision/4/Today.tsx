"use client"

import { IconCheck, IconChevronUp, IconGripVertical, IconPlus } from "@tabler/icons-react"
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useId, useRef, useState } from "react"

import {
  DAY_END,
  DAY_START,
  MINUTES_IN_DAY,
  TAG_LABEL,
  type Task,
  type TideActions,
  type TideState,
  findTask,
  focusedMs,
  formatClock,
  formatDuration,
  formatDurationShort,
  formatTimer,
  layoutLanes,
  minuteOfDay,
  nextFreeSlot,
  nowMinute,
  remainingMs,
  scheduledTasks,
  todaySummary,
  unscheduledTasks,
  useNow,
  usePlacement,
  visuallyHidden,
} from "../../../lib/tide"
import { FocusCard, type TimerControls } from "./FocusView"
import { HOUR_PX, PX_PER_MIN, describeBlock, kindName } from "./shared"
import { TaskMenu, type TaskMenuHandlers } from "./TaskMenu"
import { Wave } from "./Wave"
import styles from "./today.module.css"

interface TodayProps {
  readonly state: TideState
  readonly actions: TideActions
  readonly handlers: TaskMenuHandlers
  readonly announce: (message: string) => void
  readonly wide: boolean
  readonly reduced: boolean
  readonly onAdd: () => void
  readonly controls: TimerControls
}

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

const dateFormat = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" })

export function Today({ state, actions, handlers, announce, wide, reduced, onAdd, controls }: TodayProps) {
  const now = useNow("minute")
  const instructionsId = useId()
  const sheetId = useId()
  const scrollRef = useRef<HTMLDivElement>(null)
  const columnRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<string | null>(null)
  const pendingSettle = useRef<string | null>(null)
  const swipe = useRef<{ y: number; moved: boolean } | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [menuFor, setMenuFor] = useState<string | null>(null)

  const scheduled = scheduledTasks(state)
  const unscheduled = unscheduledTasks(state)
  const lanes = layoutLanes(scheduled.map((task) => ({ id: task.id, start: task.start ?? 0, duration: task.duration })))
  const summary = todaySummary(state, now)
  const nowMin = now === null ? null : minuteOfDay(now)

  const placementApi = usePlacement({
    tasks: state.tasks,
    scrollContainer: scrollRef,
    announce,
    pointToMinute: (x, y) => {
      const scroller = scrollRef.current
      const column = columnRef.current
      if (!scroller || !column) return null
      const view = scroller.getBoundingClientRect()
      const area = column.getBoundingClientRect()
      if (x < area.left || x > area.right || y < view.top || y > view.bottom) return null
      return (y - area.top) / PX_PER_MIN
    },
    suggestStart: (task) => nextFreeSlot(state.tasks, task.duration, nowMinute()),
    onPlace: (taskId, minute) => {
      const active = document.activeElement
      if (active instanceof HTMLElement && active.closest("[data-unscheduled]")) pendingFocus.current = taskId
      pendingSettle.current = taskId
      actions.schedule(taskId, minute)
      setSheetOpen(false)
    },
  })
  const { placement, pointer } = placementApi
  const placingTask = placement ? findTask(state, placement.taskId) : undefined

  // Bring the current time into view once, when the timeline first appears.
  useEffect(() => {
    const scroller = scrollRef.current
    if (!scroller) return
    scroller.scrollTop = Math.max(0, (nowMinute() - 90) * PX_PER_MIN)
  }, [])

  // Keep a keyboard placement in view while it moves.
  const keyboardMinute = placement?.mode === "keyboard" ? placement.minute : null
  useEffect(() => {
    if (keyboardMinute === null) return
    previewRef.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" })
  }, [keyboardMinute, reduced])

  // After a drop: move focus to the block when it came from the list, and let it settle with a spring.
  useEffect(() => {
    const column = columnRef.current
    if (!column) return
    if (pendingFocus.current) {
      column.querySelector<HTMLElement>(`[data-handle="${pendingFocus.current}"]`)?.focus()
      pendingFocus.current = null
    }
    if (pendingSettle.current) {
      const block = column.querySelector<HTMLElement>(`[data-block="${pendingSettle.current}"]`)
      pendingSettle.current = null
      if (block && !reduced) {
        block.animate(
          [
            { transform: "scale(1.04) translateY(-6px)", boxShadow: "0 16px 30px rgb(13 52 73 / 22%)" },
            { transform: "scale(0.985) translateY(1px)", offset: 0.55 },
            { transform: "none", boxShadow: "0 0 0 rgb(13 52 73 / 0%)" },
          ],
          { duration: 520, easing: "cubic-bezier(0.34, 1.3, 0.64, 1)" },
        )
      }
    }
  })

  const onHandlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    swipe.current = { y: event.clientY, moved: false }
  }
  const onHandlePointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const start = swipe.current
    if (!start) return
    const dy = event.clientY - start.y
    if (Math.abs(dy) > 24) {
      start.moved = true
      setSheetOpen(dy < 0)
    }
  }
  const onHandleClick = () => {
    if (swipe.current?.moved) {
      swipe.current = null
      return
    }
    swipe.current = null
    setSheetOpen((open) => !open)
  }

  const timedTask = findTask(state, state.timer.taskId)
  const liveSession =
    state.timer.status !== "idle" && state.timer.sessionStartMin !== null && nowMin !== null
      ? { start: state.timer.sessionStartMin, end: Math.max(nowMin, state.timer.sessionStartMin) }
      : null

  const countLabel = `${unscheduled.length} unscheduled`
  const doneCount = scheduled.filter((task) => task.done).length

  return (
    <div className={styles.today} data-placing={placement ? "" : undefined}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h1 className={styles.h1}>Today</h1>
          <p className={styles.date}>{now === null ? " " : dateFormat.format(now)}</p>
        </div>
        <p className={styles.summary}>
          <span className={styles.long}>
            {formatDuration(summary.plannedMin)} planned. {formatDuration(summary.focusedMin)} focused so far.{" "}
            {doneCount} of {summary.tasksPlanned} done.
          </span>
          <span className={styles.short}>
            {formatDurationShort(summary.plannedMin)} planned, {formatDurationShort(summary.focusedMin)} focused,{" "}
            {doneCount} of {summary.tasksPlanned} done.
          </span>
        </p>
      </header>

      <div className={styles.body}>
        <section className={styles.timelineCard} aria-labelledby={`${sheetId}-timeline`}>
          <h2 id={`${sheetId}-timeline`} style={visuallyHidden}>
            Timeline
          </h2>
          <div ref={scrollRef} className={styles.scroller}>
            <div className={styles.column} style={{ height: MINUTES_IN_DAY * PX_PER_MIN }}>
              <div className={styles.night} style={{ height: DAY_START * PX_PER_MIN }} aria-hidden />
              <div
                className={styles.night}
                style={{ top: DAY_END * PX_PER_MIN, height: (MINUTES_IN_DAY - DAY_END) * PX_PER_MIN }}
                aria-hidden
              />
              <ol className={styles.hours} aria-hidden>
                {HOURS.map((hour) => (
                  <li
                    key={hour}
                    className={styles.hour}
                    data-near={nowMin !== null && Math.abs(hour * 60 - nowMin) < 14 ? "" : undefined}
                    style={{ top: hour * HOUR_PX }}
                  >
                    <span className={styles.hourLabel}>{formatClock(hour * 60)}</span>
                  </li>
                ))}
              </ol>

              <div ref={columnRef} className={styles.lane}>
                {nowMin !== null ? (
                  <div className={styles.waterClip} aria-hidden>
                    <div className={styles.water} style={{ transform: `translateY(${nowMin * PX_PER_MIN}px)` }}>
                      <Wave className={styles.surface} amplitude={3} depth={2} />
                    </div>
                  </div>
                ) : null}
                <ul className={styles.sessions} aria-label="Finished focus sessions">
                  {state.sessions.map((session) => {
                    const task = findTask(state, session.taskId)
                    const minutes = session.seconds / 60
                    return (
                      <li
                        key={session.id}
                        className={styles.session}
                        style={{
                          transform: `translateY(${session.startMin * PX_PER_MIN}px)`,
                          height: Math.max(minutes * PX_PER_MIN, 4),
                        }}
                      >
                        <span style={visuallyHidden}>
                          {formatClock(session.startMin)} to {formatClock(session.startMin + minutes)},{" "}
                          {task?.title ?? "a removed task"}, {formatDuration(minutes)} of focus
                        </span>
                      </li>
                    )
                  })}
                  {liveSession ? (
                    <li
                      className={`${styles.session} ${styles.liveSession}`}
                      style={{
                        transform: `translateY(${liveSession.start * PX_PER_MIN}px)`,
                        height: Math.max((liveSession.end - liveSession.start) * PX_PER_MIN, 4),
                      }}
                    >
                      <span style={visuallyHidden}>
                        Focus session in progress since {formatClock(liveSession.start)}
                      </span>
                    </li>
                  ) : null}
                </ul>

                <ol className={styles.blocks} aria-label="Scheduled tasks">
                  {scheduled.map((task) => {
                    const lane = lanes.get(task.id) ?? { lane: 0, lanes: 1 }
                    return (
                      <WaterBlock
                        key={task.id}
                        task={task}
                        state={state}
                        now={now}
                        lane={lane.lane}
                        lanes={lane.lanes}
                        instructionsId={instructionsId}
                        handle={placementApi.handleProps(task.id)}
                        held={placement?.taskId === task.id}
                        menuOpen={menuFor === task.id}
                        onMenuOpenChange={(open) => setMenuFor(open ? task.id : null)}
                        handlers={handlers}
                      />
                    )
                  })}
                </ol>

                {placement && placingTask && placement.overTimeline ? (
                  <div
                    ref={previewRef}
                    className={styles.preview}
                    data-mode={placement.mode}
                    data-compact={placement.duration * PX_PER_MIN < 48 ? "" : undefined}
                    style={{
                      transform: `translateY(${placement.minute * PX_PER_MIN}px)`,
                      height: Math.max(placement.duration * PX_PER_MIN, 22),
                    }}
                    aria-hidden
                  >
                    <span className={styles.previewTime}>
                      {formatClock(placement.minute)} to {formatClock(placement.minute + placement.duration)}
                    </span>
                    <span className={styles.previewTitle}>{placingTask.title}</span>
                  </div>
                ) : null}

                {nowMin !== null ? (
                  <div className={styles.now} style={{ transform: `translateY(${nowMin * PX_PER_MIN}px)` }}>
                    <span className={styles.nowLine} aria-hidden />
                    <span className={styles.nowFloat} aria-hidden />
                    <span className={styles.nowLabel}>
                      <span style={visuallyHidden}>Now, </span>
                      <time dateTime={formatClock(nowMin)}>{formatClock(nowMin)}</time>
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        <div className={styles.side}>
          <section
            className={styles.sheet}
            data-open={sheetOpen ? "" : undefined}
            data-lowered={placement ? "" : undefined}
            aria-labelledby={`${sheetId}-heading`}
            data-unscheduled=""
          >
            <h2 className={styles.sheetHeading} id={`${sheetId}-heading`}>
              <button
                type="button"
                className={styles.sheetHandle}
                aria-expanded={sheetOpen}
                aria-controls={`${sheetId}-list`}
                onPointerDown={onHandlePointerDown}
                onPointerUp={onHandlePointerUp}
                onClick={onHandleClick}
              >
                <span className={styles.grabber} aria-hidden />
                <span className={styles.sheetCount}>{countLabel}</span>
                <IconChevronUp className={styles.chevron} size={20} aria-hidden />
              </button>
              <span className={styles.sideTitle}>{countLabel}</span>
            </h2>
            <div id={`${sheetId}-list`} className={styles.sheetBody} inert={!sheetOpen && !wide}>
              <p className={styles.sheetHint}>
                Drag a task onto the timeline. With a keyboard, press Enter on it and use the arrow keys.
              </p>
              {unscheduled.length === 0 ? (
                <p className={styles.empty}>
                  Everything has a place on the timeline. Add a task when something new comes up.
                </p>
              ) : (
                <ul className={styles.list}>
                  {unscheduled.map((task) => (
                    <UnscheduledRow
                      key={task.id}
                      task={task}
                      state={state}
                      instructionsId={instructionsId}
                      handle={placementApi.handleProps(task.id)}
                      held={placement?.taskId === task.id}
                      menuOpen={menuFor === task.id}
                      onMenuOpenChange={(open) => setMenuFor(open ? task.id : null)}
                      handlers={handlers}
                    />
                  ))}
                </ul>
              )}
            </div>
          </section>

          <FocusCard
            state={state}
            controls={controls}
            onOpen={handlers.onFocus}
            timedTask={timedTask}
          />
        </div>
      </div>

      <button
        type="button"
        className={styles.fab}
        data-hidden={sheetOpen || placement ? "" : undefined}
        onClick={onAdd}
      >
        <IconPlus size={22} stroke={2.25} aria-hidden />
        Add task
      </button>

      <p id={instructionsId} style={visuallyHidden}>
        {placementApi.instructions}
      </p>

      {pointer && placement?.mode === "pointer" && placingTask ? (
        <div
          className={styles.ghost}
          data-over={placement.overTimeline ? "" : undefined}
          style={{ "--x": `${pointer.x}px`, "--y": `${pointer.y}px` } as CSSProperties}
          aria-hidden
        >
          <span className={styles.ghostDot} data-kind={placingTask.tag} />
          <span className={styles.ghostTitle}>{placingTask.title}</span>
          <span className={styles.ghostMeta}>
            {placement.overTimeline ? formatClock(placement.minute) : formatDurationShort(placingTask.duration)}
          </span>
        </div>
      ) : null}
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------
 * A block on the timeline, with its water level
 * ---------------------------------------------------------------------------------------------- */

type HandleProps = ReturnType<ReturnType<typeof usePlacement>["handleProps"]>

interface BlockProps {
  readonly task: Task
  readonly state: TideState
  readonly now: number | null
  readonly lane: number
  readonly lanes: number
  readonly instructionsId: string
  readonly handle: HandleProps
  readonly held: boolean
  readonly menuOpen: boolean
  readonly onMenuOpenChange: (open: boolean) => void
  readonly handlers: TaskMenuHandlers
}

function WaterBlock(props: BlockProps) {
  const { task, state, now, handlers } = props
  const timer = state.timer
  const timed = timer.taskId === task.id
  const start = task.start ?? 0
  const height = task.duration * PX_PER_MIN
  const size = height < 30 ? "xs" : height < 50 ? "s" : height < 100 ? "m" : "l"
  const level = Math.min(1, focusedMs(task, timer, now) / (task.duration * 60_000))
  const articleRef = useRef<HTMLElement>(null)

  return (
    <li
      className={styles.slot}
      style={
        {
          transform: `translateY(${start * PX_PER_MIN}px)`,
          height: Math.max(height, 18),
          left: `${(props.lane / props.lanes) * 100}%`,
          width: `calc(${100 / props.lanes}% - 4px)`,
        } as CSSProperties
      }
    >
      <article
        ref={articleRef}
        className={styles.block}
        data-block={task.id}
        data-water-origin={task.id}
        data-kind={task.tag}
        data-size={size}
        data-done={task.done ? "" : undefined}
        data-timed={timed ? timer.status : undefined}
        data-held={props.held ? "" : undefined}
      >
        {timed ? (
          <TimedFill task={task} state={state} />
        ) : level > 0 ? (
          <div className={styles.fill} style={{ "--level": level } as CSSProperties} aria-hidden />
        ) : null}
        <button
          type="button"
          className={styles.handle}
          data-handle={task.id}
          aria-label={describeBlock(task, timer, now)}
          aria-describedby={props.instructionsId}
          {...props.handle}
          onClick={() => props.onMenuOpenChange(true)}
        >
          <span className={styles.blockTitle}>{task.title}</span>
          <span className={styles.blockMeta}>
            <time>{formatClock(start)}</time>
            <span className={styles.metaTo}> to </span>
            <time>{formatClock(start + task.duration)}</time>
            <span className={styles.kind}>
              <span className={styles.kindDot} aria-hidden />
              {TAG_LABEL[task.tag]}
            </span>
          </span>
        </button>
        <div className={styles.blockActions}>
          {size !== "xs" ? (
            <button
              type="button"
              className={styles.doneToggle}
              aria-pressed={task.done}
              aria-label={`Done: ${task.title}`}
              onClick={() => handlers.onToggleDone(task.id)}
            >
              <IconCheck size={16} stroke={2.5} aria-hidden />
            </button>
          ) : null}
          <TaskMenu
            task={task}
            timed={timed}
            open={props.menuOpen}
            onOpenChange={props.onMenuOpenChange}
            origin={() => articleRef.current}
            triggerClassName={styles.menuButton}
            {...handlers}
          />
        </div>
      </article>
    </li>
  )
}

/** The timed block's water: rises with focused time, drifts while the timer runs, shows the time left. */
function TimedFill({ task, state }: { readonly task: Task; readonly state: TideState }) {
  const now = useNow("second")
  const left = remainingMs(task, state.timer, now)
  const level = Math.min(1, Math.max(0, focusedMs(task, state.timer, now) / (task.duration * 60_000)))
  const over = left < 0
  return (
    <>
      <div
        className={`${styles.fill} ${styles.timedFill}`}
        data-over={over ? "" : undefined}
        style={{ "--level": level } as CSSProperties}
        aria-hidden
      >
        <Wave className={styles.blockWave} paused={state.timer.status !== "running"} />
      </div>
      <span className={styles.left} aria-hidden>
        <span className={styles.leftTime}>{formatTimer(Math.abs(left))}</span>
        <span className={styles.leftLabel}>{over ? "over plan" : state.timer.status === "paused" ? "left, paused" : "left"}</span>
      </span>
    </>
  )
}

/* ------------------------------------------------------------------------------------------------
 * A row in the unscheduled list
 * ---------------------------------------------------------------------------------------------- */

interface RowProps {
  readonly task: Task
  readonly state: TideState
  readonly instructionsId: string
  readonly handle: HandleProps
  readonly held: boolean
  readonly menuOpen: boolean
  readonly onMenuOpenChange: (open: boolean) => void
  readonly handlers: TaskMenuHandlers
}

function UnscheduledRow({ task, state, instructionsId, handle, held, menuOpen, onMenuOpenChange, handlers }: RowProps) {
  const rowRef = useRef<HTMLLIElement>(null)
  return (
    <li
      ref={rowRef}
      className={styles.row}
      data-kind={task.tag}
      data-held={held ? "" : undefined}
      data-done={task.done ? "" : undefined}
    >
      <button
        type="button"
        className={styles.rowHandle}
        aria-label={`${task.title}, ${kindName(task.tag)}, ${formatDuration(task.duration)}${task.done ? ", done" : ""}`}
        aria-describedby={instructionsId}
        {...handle}
      >
        <IconGripVertical className={styles.grip} size={18} aria-hidden />
        <span className={styles.rowText}>
          <span className={styles.rowTitle}>{task.title}</span>
          <span className={styles.rowMeta}>
            <span className={styles.kindDot} aria-hidden />
            {TAG_LABEL[task.tag]}
            <span className={styles.rowDuration}>{formatDuration(task.duration)}</span>
          </span>
        </span>
      </button>
      <TaskMenu
        task={task}
        timed={state.timer.taskId === task.id}
        open={menuOpen}
        onOpenChange={onMenuOpenChange}
        origin={() => rowRef.current}
        triggerClassName={styles.rowMenu}
        {...handlers}
      />
    </li>
  )
}
