"use client"

import { Collapsible } from "@base-ui/react/collapsible"
import {
  IconCheck,
  IconChevronDown,
  IconPencilPlus,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useId, useRef, useState } from "react"

import {
  DAY_END,
  DAY_START,
  type Task,
  type TideState,
  findTask,
  focusedMs,
  formatClock,
  formatDuration,
  formatTimer,
  layoutLanes,
  minuteOfDay,
  nextFreeSlot,
  nowMinute,
  remainingMs,
  scheduledTasks,
  sessionMs,
  unscheduledTasks,
  usePlacement,
  usePrefersReducedMotion,
  visuallyHidden,
} from "../../../lib/tide"
import type { PlannerCommands } from "./GraphPaper"
import { TaskMenu } from "./TaskMenu"
import {
  HOUR_PX,
  KIND_RULE,
  PX_PER_MIN,
  TRACK_PX,
  describeBlock,
  describeNote,
  kindLabel,
  minutesOf,
} from "./shared"
import styles from "./vision1.module.css"

type Vars = CSSProperties & Record<`--${string}`, string | number>

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

interface TodayProps {
  readonly state: TideState
  readonly now: number | null
  readonly commands: PlannerCommands
  readonly announce: (message: string) => void
  readonly written: { readonly id: string; readonly count: number } | null
  readonly onWrittenEnd: () => void
}

/** The day page: focus strip, margin notes and the timeline drawn on the grid. */
export function Today({ state, now, commands, announce, written, onWrittenEnd }: TodayProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const instructionsId = useId()
  const headingId = useId()
  const reduced = usePrefersReducedMotion()
  const [notesOpen, setNotesOpen] = useState(false)

  const local: PlannerCommands = {
    ...commands,
    unschedule: (id) => {
      setNotesOpen(true)
      commands.unschedule(id)
    },
  }

  const { placement, pointer, handleProps, instructions } = usePlacement({
    tasks: state.tasks,
    pointToMinute: (x, y) => {
      const scroller = scrollerRef.current
      const track = trackRef.current
      if (!scroller || !track) return null
      const box = scroller.getBoundingClientRect()
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return (y - track.getBoundingClientRect().top) / PX_PER_MIN
    },
    onPlace: (taskId, minute) => {
      const task = findTask(state, taskId)
      commands.place(taskId, minute, task?.start === null)
    },
    announce,
    suggestStart: (task) => nextFreeSlot(state.tasks, task.duration, Math.max(Math.ceil(nowMinute()), 8 * 60)),
    scrollContainer: scrollerRef,
  })

  // Open the page at the current time, a third of the way down.
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    scroller.scrollTop = Math.max(0, nowMinute() * PX_PER_MIN - scroller.clientHeight * 0.3)
  }, [])

  // Keep a keyboard placement in view as it moves.
  const keyboardMinute = placement?.mode === "keyboard" ? placement.minute : null
  useEffect(() => {
    if (keyboardMinute === null) return
    previewRef.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" })
  }, [keyboardMinute, reduced])

  const scheduled = scheduledTasks(state)
  const unscheduled = unscheduledTasks(state)
  const lanes = layoutLanes(
    scheduled.map((task) => ({ id: task.id, start: task.start ?? 0, duration: task.duration })),
  )
  const timedId = state.timer.status === "idle" ? null : state.timer.taskId
  const nowMin = now === null ? null : minuteOfDay(now)
  const placingTask = placement ? findTask(state, placement.taskId) : undefined

  return (
    <>
      <FocusStrip state={state} now={now} nowMin={nowMin} commands={local} />

      <div className={styles.sheet}>
        <Collapsible.Root open={notesOpen} onOpenChange={setNotesOpen} className={styles.margin}>
          <aside aria-labelledby={headingId} className={styles.marginInner}>
            <div className={styles.marginHead}>
              <h2 id={headingId} className={styles.marginHeading}>
                <span className={styles.wideOnly}>
                  Unscheduled <span className={styles.count}>{unscheduled.length}</span>
                </span>
                <Collapsible.Trigger className={styles.collapseTrigger}>
                  Unscheduled ({unscheduled.length})
                  <IconChevronDown aria-hidden="true" size={18} stroke={1.75} className={styles.chevron} />
                </Collapsible.Trigger>
              </h2>
              <button type="button" className={styles.addButton} data-focus-key="add" onClick={commands.openAdd}>
                <IconPencilPlus aria-hidden="true" size={18} stroke={1.6} />
                Add task
              </button>
            </div>
            <Collapsible.Panel keepMounted className={styles.marginPanel}>
              {unscheduled.length === 0 ? (
                <p className={styles.empty}>
                  Nothing waiting in the margin. Add a task, or send one back here from its menu on the grid.
                </p>
              ) : (
                <ul className={styles.notes}>
                  {unscheduled.map((task) => (
                    <MarginNote
                      key={task.id}
                      task={task}
                      lifted={placement?.taskId === task.id}
                      handle={handleProps(task.id)}
                      instructionsId={instructionsId}
                      commands={local}
                    />
                  ))}
                </ul>
              )}
              <p className={styles.marginHint}>
                Drag a note onto the grid, or focus it and press Enter, then the arrow keys.
              </p>
            </Collapsible.Panel>
          </aside>
        </Collapsible.Root>

        <section className={styles.timeline} aria-label="Timeline for today">
          <p id={instructionsId} hidden>
            {instructions}
          </p>
          <SessionList state={state} />
          <div
            ref={scrollerRef}
            className={styles.scroller}
            tabIndex={-1}
            data-focus-key="timeline"
          >
            <div ref={trackRef} className={styles.track} style={{ height: TRACK_PX }}>
              <div className={styles.night} style={{ top: 0, height: DAY_START * PX_PER_MIN }} aria-hidden="true" />
              <div
                className={styles.night}
                style={{ top: DAY_END * PX_PER_MIN, height: (24 * 60 - DAY_END) * PX_PER_MIN }}
                aria-hidden="true"
              />
              <ol className={styles.hours} aria-hidden="true">
                {HOURS.map((hour) => (
                  <li
                    key={hour}
                    style={{
                      top: hour * HOUR_PX,
                      // Make way for the red "now" label when it sits on this hour.
                      opacity: nowMin !== null && Math.abs(nowMin - hour * 60) < 12 ? 0 : 1,
                    }}
                  >
                    {formatClock(hour * 60)}
                  </li>
                ))}
              </ol>

              <SessionMarks state={state} now={now} nowMin={nowMin} />

              <ol className={styles.blocks} aria-label="Scheduled tasks">
                {scheduled.map((task) => {
                  const lane = lanes.get(task.id) ?? { lane: 0, lanes: 1 }
                  const timed = task.id === timedId
                  return (
                    <Block
                      key={task.id}
                      task={task}
                      lane={lane.lane}
                      laneCount={lane.lanes}
                      focused={focusedMs(task, state.timer, timed ? now : null)}
                      remaining={remainingMs(task, state.timer, timed ? now : null)}
                      timer={timed ? (state.timer.status as "running" | "paused") : null}
                      lifted={placement?.taskId === task.id}
                      writeCount={written?.id === task.id ? written.count : 0}
                      onWrittenEnd={onWrittenEnd}
                      handle={handleProps(task.id)}
                      instructionsId={instructionsId}
                      commands={local}
                    />
                  )
                })}
              </ol>

              {placement && placement.overTimeline && placingTask ? (
                <div
                  ref={previewRef}
                  className={styles.preview}
                  style={
                    {
                      "--top": `${placement.minute * PX_PER_MIN}px`,
                      "--h": `${placement.duration * PX_PER_MIN}px`,
                    } as Vars
                  }
                  aria-hidden="true"
                >
                  <span className={styles.previewTime}>
                    {formatClock(placement.minute)}–{formatClock(placement.minute + placement.duration)}
                  </span>
                  <span className={styles.previewTitle}>{placingTask.title}</span>
                </div>
              ) : null}

              {nowMin === null ? null : (
                <div
                  className={styles.nowLine}
                  style={{ transform: `translateY(${nowMin * PX_PER_MIN}px)` }}
                  aria-hidden="true"
                >
                  <span className={styles.nowLabel}>{formatClock(Math.floor(nowMin))}</span>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {pointer && placingTask ? (
        <div
          className={styles.ghost}
          style={{ transform: `translate(${pointer.x + 14}px, ${pointer.y + 10}px)` }}
          aria-hidden="true"
          data-over={placement?.overTimeline ? "" : undefined}
        >
          <span className={styles.ghostTitle}>{placingTask.title}</span>
          <span className={styles.ghostMeta}>
            {placement?.overTimeline
              ? `${formatClock(placement.minute)}–${formatClock(placement.minute + placement.duration)}`
              : formatDuration(placingTask.duration)}
          </span>
        </div>
      ) : null}
    </>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Focus strip
 * ---------------------------------------------------------------------------------------------- */

function pickCandidate(state: TideState, nowMin: number | null): Task | undefined {
  const open = scheduledTasks(state).filter((task) => !task.done)
  const current = nowMin === null ? undefined : open.find((task) => (task.start ?? 0) + task.duration > nowMin)
  return current ?? open[0] ?? unscheduledTasks(state).find((task) => !task.done)
}

function FocusStrip({
  state,
  now,
  nowMin,
  commands,
}: {
  readonly state: TideState
  readonly now: number | null
  readonly nowMin: number | null
  readonly commands: PlannerCommands
}) {
  const { timer } = state
  const status = timer.status
  const timed = findTask(state, timer.taskId)
  const task = timed ?? pickCandidate(state, nowMin)
  const remaining = task ? remainingMs(task, timer, now) : 0
  const focused = task ? focusedMs(task, timer, now) : 0
  const progress = task ? Math.min(1, focused / (task.duration * 60_000)) : 0
  const over = remaining < 0
  const statusText =
    status === "running" ? "Focusing on" : status === "paused" ? "Paused on" : task ? "Up next" : "Nothing planned"
  const spoken = over
    ? `${minutesOf(-remaining)} minutes over the plan`
    : `${Math.ceil(Math.max(0, remaining) / 60_000)} minutes left of ${task ? formatDuration(task.duration) : "0 min"}`

  const primary = () => {
    if (status === "running") commands.pause()
    else if (status === "paused") commands.resume()
    else if (task) commands.startFocus(task.id)
  }

  return (
    <section className={styles.strip} aria-label="Focus timer" data-status={status} data-over={over ? "" : undefined}>
      <div className={styles.stripTask}>
        <p className={styles.stripStatus}>
          {status === "running" ? <span className={styles.pulse} aria-hidden="true" /> : null}
          {statusText}
        </p>
        <p className={styles.stripTitle}>
          {status === "idle" ? null : (
            <>
              <span className={styles.markerTrack} aria-hidden="true" />
              <span
                className={`${styles.marker} ${over ? styles.markerOver : ""}`}
                style={{ "--p": progress } as Vars}
                aria-hidden="true"
              />
            </>
          )}
          <span className={styles.stripTitleText}>{task ? task.title : "Add a task to start a focus session"}</span>
        </p>
      </div>

      <div className={styles.stripClock}>
        <span className={styles.countdown} aria-hidden="true">
          {task ? formatTimer(remaining) : "00:00"}
        </span>
        <span className={styles.countdownNote} aria-hidden="true">
          {over ? "over the plan" : task ? `left of ${formatDuration(task.duration)}` : "nothing to time"}
        </span>
        <span style={visuallyHidden}>{task ? spoken : ""}</span>
      </div>

      <div className={styles.stripControls}>
        <button
          type="button"
          className={`${styles.button} ${styles.primary}`}
          onClick={primary}
          aria-disabled={task ? undefined : true}
        >
          {status === "running" ? (
            <IconPlayerPause aria-hidden="true" size={18} stroke={1.75} />
          ) : (
            <IconPlayerPlay aria-hidden="true" size={18} stroke={1.75} />
          )}
          <span className={styles.buttonLabel}>
            {status === "running" ? "Pause" : status === "paused" ? "Resume" : "Start focus"}
          </span>
        </button>
        <button
          type="button"
          className={styles.button}
          onClick={() => {
            if (status !== "idle") commands.stop()
          }}
          aria-disabled={status === "idle" ? true : undefined}
        >
          <IconPlayerStop aria-hidden="true" size={18} stroke={1.75} />
          <span className={styles.buttonLabel}>Stop</span>
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.stripDone}`}
          onClick={() => {
            if (task) commands.toggleDone(task.id)
          }}
          aria-disabled={task ? undefined : true}
          aria-label={task ? `Mark “${task.title}” as done` : "Mark as done"}
        >
          <IconCheck aria-hidden="true" size={18} stroke={1.75} />
          <span className={styles.buttonLabel} aria-hidden="true">
            Done
          </span>
        </button>
      </div>

      <output style={visuallyHidden}>{over && timed ? `${timed.title} is over its planned time.` : ""}</output>
    </section>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Margin notes
 * ---------------------------------------------------------------------------------------------- */

type HandleProps = ReturnType<ReturnType<typeof usePlacement>["handleProps"]>

function MarginNote({
  task,
  lifted,
  handle,
  instructionsId,
  commands,
}: {
  readonly task: Task
  readonly lifted: boolean
  readonly handle: HandleProps
  readonly instructionsId: string
  readonly commands: PlannerCommands
}) {
  return (
    <li
      className={`${styles.note} ${lifted ? styles.lifted : ""} ${task.done ? styles.done : ""}`}
      style={{ "--kind": `var(--kind-${task.tag})`, "--rule": KIND_RULE[task.tag] } as Vars}
    >
      <button
        type="button"
        className={styles.noteHandle}
        data-focus-key={`note-${task.id}`}
        aria-label={describeNote(task)}
        aria-describedby={instructionsId}
        {...handle}
      >
        <span className={styles.noteTitle}>
          <span className={styles.titleText}>{task.title}</span>
        </span>
        <span className={styles.noteMeta}>
          <span className={styles.kindTag}>
            <span className={styles.kindRule} aria-hidden="true" />
            {kindLabel(task.tag)}
          </span>
          <span className={styles.noteDuration}>{formatDuration(task.duration)}</span>
        </span>
      </button>
      <TaskMenu task={task} timed={false} commands={commands} className={styles.noteMenu} />
    </li>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Blocks on the grid
 * ---------------------------------------------------------------------------------------------- */

function Block({
  task,
  lane,
  laneCount,
  focused,
  remaining,
  timer,
  lifted,
  writeCount,
  onWrittenEnd,
  handle,
  instructionsId,
  commands,
}: {
  readonly task: Task
  readonly lane: number
  readonly laneCount: number
  readonly focused: number
  readonly remaining: number
  readonly timer: "running" | "paused" | null
  readonly lifted: boolean
  readonly writeCount: number
  readonly onWrittenEnd: () => void
  readonly handle: HandleProps
  readonly instructionsId: string
  readonly commands: PlannerCommands
}) {
  const start = task.start ?? 0
  const height = task.duration * PX_PER_MIN
  const size = height < 36 ? styles.tiny : height < 60 ? styles.short : styles.tall
  const progress = Math.min(1, focused / (task.duration * 60_000))
  const over = timer !== null && remaining < 0
  const focusedMin = minutesOf(focused)
  const write = writeCount === 0 ? "" : writeCount % 2 ? styles.writeA : styles.writeB

  let focusNote: string | null = null
  if (timer !== null) focusNote = over ? `${formatTimer(remaining)} over` : `${formatTimer(remaining)} left`
  else if (focusedMin > 0) focusNote = `${focusedMin} of ${task.duration} min focused`

  return (
    <li
      className={[
        styles.block,
        size,
        task.done ? styles.done : "",
        timer ? styles.timed : "",
        over ? styles.over : "",
        lifted ? styles.lifted : "",
        write,
      ].join(" ")}
      style={
        {
          "--top": `${start * PX_PER_MIN}px`,
          "--h": `${height}px`,
          "--lane": lane,
          "--lanes": laneCount,
          "--kind": `var(--kind-${task.tag})`,
          "--rule": KIND_RULE[task.tag],
        } as Vars
      }
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && write) onWrittenEnd()
      }}
    >
      <button
        type="button"
        className={styles.blockHandle}
        data-focus-key={`block-${task.id}`}
        aria-label={describeBlock(task, focusedMin, timer)}
        aria-describedby={instructionsId}
        {...handle}
      />
      <div className={styles.blockBody} aria-hidden="true">
        <span className={styles.blockTitle}>
          {timer ? (
            <>
              <span className={styles.markerTrack} />
              <span
                className={`${styles.marker} ${over ? styles.markerOver : ""}`}
                style={{ "--p": progress } as Vars}
              />
            </>
          ) : null}
          <span className={styles.titleText}>{task.title}</span>
        </span>
        <span className={styles.blockMeta}>
          <time dateTime={formatClock(start)} className={styles.blockTime}>
            {formatClock(start)}–{formatClock(start + task.duration)}
          </time>
          <span className={styles.kindTag}>
            <span className={styles.kindRule} />
            {kindLabel(task.tag)}
          </span>
          {focusNote ? <span className={styles.focusNote}>{focusNote}</span> : null}
        </span>
        {height >= 80 && task.notes ? <span className={styles.blockNotes}>{task.notes}</span> : null}
      </div>
      <button
        type="button"
        className={styles.check}
        aria-pressed={task.done}
        aria-label={`Done: ${task.title}`}
        onClick={() => commands.toggleDone(task.id)}
      >
        <span className={styles.checkBox} aria-hidden="true">
          {task.done ? <IconCheck size={16} stroke={2.25} /> : null}
        </span>
      </button>
      <TaskMenu task={task} timed={timer !== null} commands={commands} className={styles.blockMenu} />
    </li>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Focus sessions, drawn in the gutter where they happened
 * ---------------------------------------------------------------------------------------------- */

function SessionMarks({
  state,
  now,
  nowMin,
}: {
  readonly state: TideState
  readonly now: number | null
  readonly nowMin: number | null
}) {
  const { timer } = state
  const liveStart = timer.status === "idle" ? null : timer.sessionStartMin
  const liveMin = sessionMs(timer, now) / 60_000
  return (
    <div className={styles.sessions} aria-hidden="true">
      {state.sessions.map((session) => (
        <span
          key={session.id}
          className={styles.session}
          style={{
            top: session.startMin * PX_PER_MIN,
            height: Math.max(3, (session.seconds / 60) * PX_PER_MIN),
          }}
        />
      ))}
      {liveStart !== null && nowMin !== null ? (
        <span
          className={`${styles.session} ${styles.sessionLive}`}
          style={{ top: liveStart * PX_PER_MIN, height: Math.max(3, liveMin * PX_PER_MIN) }}
        />
      ) : null}
    </div>
  )
}

function SessionList({ state }: { readonly state: TideState }) {
  return (
    <ul style={visuallyHidden} aria-label="Focus sessions today">
      {state.sessions.map((session) => {
        const task = findTask(state, session.taskId)
        const minutes = Math.round(session.seconds / 60)
        return (
          <li key={session.id}>
            {formatClock(session.startMin)} to {formatClock(session.startMin + session.seconds / 60)},{" "}
            {task ? task.title : "a removed task"}, {minutes} min focused
          </li>
        )
      })}
    </ul>
  )
}
