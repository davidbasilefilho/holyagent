"use client"

import {
  IconAlertTriangle,
  IconCurrentLocation,
  IconPlayerPause,
  IconPlayerPlay,
} from "@tabler/icons-react"
import { useId, type RefObject } from "react"

import {
  DAY_END,
  DAY_START,
  categoryLabel,
  formatClock,
  formatDuration,
  scheduledTasks,
  type Task,
} from "../../tide/data"
import { useFocusProgress, usePrefersReducedMotion, type TimerState } from "../../tide/use-tide"
import { CategoryTag, DoneCheck, IconButton, Mark, TaskMenu } from "./controls"
import {
  HOURS,
  clockRange,
  conflictSentence,
  hourLabel,
  layoutLanes,
  spokenRange,
  vars,
  type DaySummary,
  type Preview,
  type TaskActions,
} from "./model"

import shared from "./shared.module.css"
import styles from "./timeline.module.css"

interface TimelineProps {
  readonly tasks: readonly Task[]
  readonly timer: TimerState
  readonly now: number | null
  readonly preview: Preview | null
  readonly dragId: string | null
  readonly recentId: string | null
  readonly summary: DaySummary
  readonly actions: TaskActions
  readonly hintId: string
  readonly columnRef: RefObject<HTMLElement | null>
  readonly planeRef: RefObject<HTMLDivElement | null>
  readonly previewRef: RefObject<HTMLDivElement | null>
}

/** Today's timeline: a tall vertical ruler from 6 AM to 11 PM with a block for each scheduled task. */
export function Timeline({
  tasks,
  timer,
  now,
  preview,
  dragId,
  recentId,
  summary,
  actions,
  hintId,
  columnRef,
  planeRef,
  previewRef,
}: TimelineProps) {
  const headingId = useId()
  const reduceMotion = usePrefersReducedMotion()
  const scheduled = scheduledTasks(tasks)
  const lanes = layoutLanes(scheduled)
  const nowInDay = now !== null && now >= DAY_START && now <= DAY_END ? now : null

  const jumpToNow = () => {
    const plane = planeRef.current
    if (plane === null || nowInDay === null) return
    const ppm = plane.getBoundingClientRect().height / (DAY_END - DAY_START)
    const top = window.scrollY + plane.getBoundingClientRect().top + (nowInDay - DAY_START) * ppm
    window.scrollTo({
      top: Math.max(0, top - window.innerHeight / 3),
      behavior: reduceMotion ? "auto" : "smooth",
    })
  }

  return (
    <section ref={columnRef} className={styles.column} aria-labelledby={headingId}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.heading}>
          Timeline
        </h2>
        {nowInDay !== null ? (
          <button type="button" className={`${shared.btn} ${shared.btnSmall}`} onClick={jumpToNow}>
            <IconCurrentLocation size={16} stroke={1.75} aria-hidden="true" />
            Jump to now
          </button>
        ) : null}
      </div>
      <dl className={styles.summary}>
        <div>
          <dt>Planned</dt>
          <dd>{formatDuration(summary.plannedMinutes)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{formatDuration(summary.focusedMinutes)}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {summary.tasksDone} of {summary.tasksTotal}
          </dd>
        </div>
      </dl>

      <div className={styles.track}>
        <div ref={planeRef} className={styles.plane}>
          <div className={styles.rules} aria-hidden="true" />
          {HOURS.map((hour) => (
            <span
              key={hour}
              className={styles.hour}
              style={vars({ "--i": hour - DAY_START / 60 })}
              data-covered={
                nowInDay !== null && Math.abs(nowInDay - hour * 60) < 12 ? "" : undefined
              }
              aria-hidden="true"
            >
              {hourLabel(hour)}
            </span>
          ))}
          <div className={styles.lanes}>
            <ol className={styles.blocks} aria-label="Scheduled tasks, earliest first">
              {scheduled.map((task) => (
                <Block
                  key={task.id}
                  task={task}
                  timer={timer}
                  lane={lanes.get(task.id)?.lane ?? 0}
                  lanes={lanes.get(task.id)?.lanes ?? 1}
                  dragging={dragId === task.id}
                  entering={recentId === task.id}
                  actions={actions}
                  hintId={hintId}
                />
              ))}
            </ol>
            {scheduled.length === 0 && preview === null ? (
              <p className={styles.empty}>
                Nothing planned yet. Drag a task here from the inbox, or pick one up with the
                keyboard.
              </p>
            ) : null}
            {preview !== null ? (
              <div
                ref={previewRef}
                className={styles.preview}
                data-conflict={preview.conflicts.length > 0 ? "" : undefined}
                data-size={preview.minutes >= 45 ? "tall" : "short"}
                style={vars({
                  "--start": preview.start - DAY_START,
                  "--minutes": preview.minutes,
                })}
                aria-hidden="true"
              >
                <span className={styles.previewTime}>
                  {clockRange(preview.start, preview.minutes)}
                </span>
                <span className={styles.previewNote}>
                  {preview.conflicts.length > 0 ? (
                    <>
                      <IconAlertTriangle size={14} stroke={2} aria-hidden="true" />
                      <span className={styles.previewText}>
                        {conflictSentence(preview.conflicts)}
                      </span>
                    </>
                  ) : (
                    "Free"
                  )}
                </span>
                {preview.keyboard ? (
                  <span className={styles.previewKeys}>Arrows move, Enter places, Esc cancels</span>
                ) : null}
              </div>
            ) : null}
          </div>
          {nowInDay !== null ? (
            <div className={styles.now} style={vars({ "--now": nowInDay - DAY_START })}>
              <span className={styles.nowChip}>{formatClock(nowInDay)}</span>
              <span className={shared.srOnly}>Now</span>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}

interface BlockProps {
  readonly task: Task
  readonly timer: TimerState
  readonly lane: number
  readonly lanes: number
  readonly dragging: boolean
  readonly entering: boolean
  readonly actions: TaskActions
  readonly hintId: string
}

function Block({ task, timer, lane, lanes, dragging, entering, actions, hintId }: BlockProps) {
  const start = task.start ?? DAY_START
  const active = timer.taskId === task.id && timer.status !== "idle"
  const running = active && timer.status === "running"
  const focusLabel = running
    ? `Pause focus on ${task.title}`
    : active
      ? `Resume focus on ${task.title}`
      : `Start focus on ${task.title}`
  return (
    <li
      className={styles.block}
      style={vars({
        "--start": start - DAY_START,
        "--minutes": task.minutes,
        "--lane": lane,
        "--lanes": lanes,
      })}
      data-done={task.done ? "" : undefined}
      data-active={active ? "" : undefined}
      data-dragging={dragging ? "" : undefined}
      data-enter={entering ? "" : undefined}
      onPointerDown={(event) => actions.pointerDown(event, task, "timeline")}
    >
      {active ? <ActiveFill task={task} timer={timer} /> : null}
      <DoneCheck task={task} actions={actions} />
      <button
        type="button"
        className={`${styles.handle} ${shared.grip}`}
        data-grip=""
        data-block-handle={task.id}
        aria-label={`Move ${task.title}, ${spokenRange(start, task.minutes)}, ${categoryLabel(task.category)}`}
        aria-describedby={hintId}
        onKeyDown={(event) => actions.gripKeyDown(event, task, "timeline")}
        onBlur={() => actions.gripBlur(task)}
      >
        <span className={styles.title}>
          <Mark category={task.category} />
          <span className={styles.titleText}>{task.title}</span>
        </span>
        <span className={styles.time}>{clockRange(start, task.minutes)}</span>
        <CategoryTag category={task.category} className={styles.category} />
      </button>
      <span className={styles.actions}>
        {task.done ? null : (
          <IconButton
            small
            label={focusLabel}
            className={styles.play}
            onClick={() => actions.toggleFocus(task)}
          >
            {running ? (
              <IconPlayerPause size={16} stroke={1.75} aria-hidden="true" />
            ) : (
              <IconPlayerPlay size={16} stroke={1.75} aria-hidden="true" />
            )}
          </IconButton>
        )}
        <TaskMenu task={task} actions={actions} small />
      </span>
    </li>
  )
}

/** The cobalt fill that moves down the block the timer runs on, and the thin edge that leads it. */
function ActiveFill({ task, timer }: { readonly task: Task; readonly timer: TimerState }) {
  const progress = useFocusProgress(task, timer)
  const style = vars({ "--f": progress.fraction })
  const over = progress.overMs > 0 ? "" : undefined
  return (
    <>
      <span className={styles.fill} style={style} aria-hidden="true" />
      <span className={styles.edge} style={style} data-over={over} aria-hidden="true" />
    </>
  )
}
