"use client"

import { IconBrain, IconCheck, IconClipboardList, IconHeart, IconUsers } from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useEffect, useState } from "react"

import {
  DAY_END,
  DAY_START,
  type FocusSession,
  focusedMs,
  formatClock,
  formatTimer,
  layoutLanes,
  minuteOfDay,
  type Placement,
  type PlacementApi,
  remainingMs,
  type TagId,
  type Task,
  type TideState,
  type TimerState,
} from "../../../lib/tide"
import styles from "./signal.module.css"
import { TaskMenu, type TaskMenuHandlers } from "./task-menu"
import { TRACKS, trainName } from "./tracks"

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

export const TRACK_ICON: Readonly<Record<TagId, typeof IconBrain>> = {
  deep: IconBrain,
  meet: IconUsers,
  admin: IconClipboardList,
  life: IconHeart,
}

export interface DiagramRefs {
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly bed: RefObject<HTMLDivElement | null>
  readonly label: RefObject<HTMLDivElement | null>
  readonly tracks: RefObject<HTMLDivElement | null>
}

interface DiagramProps {
  readonly state: TideState
  readonly now: number | null
  readonly placement: Placement | null
  readonly handleProps: PlacementApi["handleProps"]
  readonly instructionsId: string
  readonly refs: DiagramRefs
  readonly menu: TaskMenuHandlers
  readonly reduced: boolean
}

const vars = (values: Record<string, number | string>) => values as CSSProperties

/** Scrolls the diagram so `minute` sits a third of the way into the visible tracks. */
export function scrollDiagramTo(refs: DiagramRefs, minute: number, smooth: boolean) {
  const scroller = refs.scroller.current
  const bed = refs.bed.current
  const label = refs.label.current
  if (!scroller || !bed || !label) return
  const perMinute = bed.offsetWidth / 1440
  const visible = scroller.clientWidth - label.offsetWidth
  scroller.scrollTo({ left: Math.max(0, minute * perMinute - visible / 3), behavior: smooth ? "smooth" : "instant" })
}

/**
 * The track occupation diagram: four tracks across 24 hours, trains on them, a red signal line at
 * the current time and the travelled line of every finished focus session beneath its track.
 */
export function Diagram({ state, now, placement, handleProps, instructionsId, refs, menu, reduced }: DiagramProps) {
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const { timer } = state

  // Bring the current time (or 08:00 before there is one) into view once, on mount.
  useEffect(() => {
    scrollDiagramTo(refs, minuteOfDay(Date.now()) || 8 * 60, false)
  }, [refs])

  // Keep a keyboard placement's preview train in view as it moves along its track.
  useEffect(() => {
    if (!placement || placement.mode !== "keyboard") return
    const scroller = refs.scroller.current
    const bed = refs.bed.current
    const label = refs.label.current
    if (!scroller || !bed || !label) return
    const perMinute = bed.offsetWidth / 1440
    const labelWidth = label.offsetWidth
    const pad = Math.min(120, (scroller.clientWidth - labelWidth) / 4)
    const left = placement.minute * perMinute
    const right = (placement.minute + placement.duration) * perMinute
    let target: number | null = null
    if (left < scroller.scrollLeft + pad) target = left - pad
    else if (labelWidth + right > scroller.scrollLeft + scroller.clientWidth - pad) {
      target = labelWidth + right - scroller.clientWidth + pad
    }
    if (target !== null) scroller.scrollTo({ left: Math.max(0, target), behavior: reduced ? "instant" : "smooth" })
  }, [placement, refs, reduced])

  // When a keyboard pick-up starts (from the board, say), bring the whole diagram into view.
  const keyboardTask = placement?.mode === "keyboard" ? placement.taskId : null
  useEffect(() => {
    if (keyboardTask === null) return
    refs.scroller.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "instant" : "smooth" })
  }, [keyboardTask, refs, reduced])

  const nowMin = now === null ? null : minuteOfDay(now)
  const placedTask = placement ? state.tasks.find((task) => task.id === placement.taskId) : undefined

  return (
    <div className={styles.diagram}>
      <div ref={refs.scroller} className={styles.diagramScroller}>
        <div className={styles.sheet}>
          <div className={styles.ruler} aria-hidden="true">
            <div className={styles.rulerCorner}>Track</div>
            <div className={styles.rulerHours}>
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className={styles.rulerHour}
                  data-off={hour * 60 < DAY_START || hour * 60 >= DAY_END ? "" : undefined}
                  style={vars({ "--h": hour })}
                >
                  {formatClock(hour * 60)}
                </span>
              ))}
            </div>
          </div>

          <div ref={refs.tracks} className={styles.tracks}>
            {TRACKS.map((track, index) => {
              const trains = state.tasks.filter(
                (task): task is Task & { start: number } => task.start !== null && task.tag === track.id,
              )
              const lanes = layoutLanes(trains.map((task) => ({ id: task.id, start: task.start, duration: task.duration })))
              const sessions = state.sessions.filter(
                (session) => state.tasks.find((task) => task.id === session.taskId)?.tag === track.id,
              )
              const live =
                timer.taskId !== null &&
                timer.sessionStartMin !== null &&
                nowMin !== null &&
                state.tasks.find((task) => task.id === timer.taskId)?.tag === track.id
                  ? { start: timer.sessionStartMin, end: Math.max(timer.sessionStartMin, nowMin) }
                  : null
              const preview =
                placement && placedTask?.tag === track.id && (placement.mode === "keyboard" || placement.overTimeline)
                  ? placement
                  : null
              const Icon = TRACK_ICON[track.id]
              const labelId = `v5-track-${track.id}`
              return (
                <div key={track.id} className={styles.trackRow} data-kind={track.id}>
                  <div ref={index === 0 ? refs.label : undefined} className={styles.trackLabel} id={labelId}>
                    <span className={styles.trackNumber} aria-hidden="true">
                      {track.number}
                    </span>
                    <span className={styles.trackName}>
                      <span className={styles.visuallyHiddenNarrow}>
                        Track {track.number}, {track.name}
                      </span>
                      <span className={styles.trackNameWide} aria-hidden="true">
                        {track.name}
                      </span>
                    </span>
                    <Icon aria-hidden="true" className={styles.trackIcon} size={18} stroke={2.25} />
                  </div>
                  <div ref={index === 0 ? refs.bed : undefined} className={styles.bed}>
                    <ol className={styles.trainList} aria-labelledby={labelId}>
                      {trains.map((task) => (
                        <Train
                          key={task.id}
                          task={task}
                          start={task.start}
                          lane={lanes.get(task.id)?.lane ?? 0}
                          laneCount={lanes.get(task.id)?.lanes ?? 1}
                          timer={timer}
                          now={now}
                          moving={placement?.taskId === task.id}
                          handleProps={handleProps}
                          instructionsId={instructionsId}
                          menuOpen={menuFor === task.id}
                          onMenuOpenChange={(open) => setMenuFor(open ? task.id : null)}
                          menu={menu}
                        />
                      ))}
                    </ol>
                    <Travelled sessions={sessions} live={live} />
                    {preview ? <PreviewTrain placement={preview} task={placedTask} /> : null}
                  </div>
                </div>
              )
            })}
          </div>

          <div
            className={styles.nowLine}
            data-ready={nowMin === null ? undefined : ""}
            style={vars({ "--now": nowMin ?? 0 })}
            aria-hidden="true"
          >
            <span className={styles.nowFlag}>{nowMin === null ? "--:--" : formatClock(Math.floor(nowMin))}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

interface TrainProps {
  readonly task: Task
  readonly start: number
  readonly lane: number
  readonly laneCount: number
  readonly timer: TimerState
  readonly now: number | null
  readonly moving: boolean
  readonly handleProps: PlacementApi["handleProps"]
  readonly instructionsId: string
  readonly menuOpen: boolean
  readonly onMenuOpenChange: (open: boolean) => void
  readonly menu: TaskMenuHandlers
}

function Train(props: TrainProps) {
  const { task, start, timer, now } = props
  const timed = timer.taskId === task.id
  const planMs = task.duration * 60_000
  const focused = focusedMs(task, timer, now)
  const remaining = remainingMs(task, timer, now)
  const progress = Math.min(1, Math.max(0, focused / planMs))
  const narrow = task.duration < 45
  const handle = props.handleProps(task.id)

  let detail = narrow ? formatClock(start) : `${formatClock(start)}–${formatClock(start + task.duration)}`
  if (timed) detail = remaining >= 0 ? `${formatTimer(remaining)} left` : `${formatTimer(remaining)} over`
  else if (task.done) detail = "Arrived"

  return (
    <li
      className={styles.train}
      data-kind={task.tag}
      data-done={task.done ? "" : undefined}
      data-timed={timed ? timer.status : undefined}
      data-moving={props.moving ? "" : undefined}
      data-narrow={narrow ? "" : undefined}
      data-compact={task.duration < 60 ? "" : undefined}
      data-split={props.laneCount > 1 ? "" : undefined}
      style={vars({ "--start": start, "--dur": task.duration, "--lane": props.lane, "--lanes": props.laneCount })}
    >
      <div className={styles.trainBody} aria-hidden="true">
        <div className={styles.trainFill}>
          {timed || (task.focusedSec > 0 && !task.done) ? (
            <span className={styles.trainProgress} style={vars({ "--p": progress })} />
          ) : null}
          <span className={styles.trainText}>
            <span className={styles.trainTitle}>
              {task.done ? <IconCheck className={styles.trainCheck} size={14} stroke={3} /> : null}
              {task.title}
            </span>
            <span className={styles.trainTime} data-over={timed && remaining < 0 ? "" : undefined}>
              {detail}
            </span>
          </span>
        </div>
      </div>
      <button
        type="button"
        className={styles.trainHandle}
        aria-label={trainName(task, timer, now)}
        aria-describedby={props.instructionsId}
        data-focus-key={`train-${task.id}`}
        onClick={(event) => {
          // A pointer click (not a drag, not a key press) opens the train's actions.
          if (event.detail > 0) props.onMenuOpenChange(true)
        }}
        {...handle}
      />
      <TaskMenu
        task={task}
        timed={timed}
        triggerClassName={styles.trainMenu}
        open={props.menuOpen}
        onOpenChange={props.onMenuOpenChange}
        {...props.menu}
      />
    </li>
  )
}

function Travelled({
  sessions,
  live,
}: {
  readonly sessions: readonly FocusSession[]
  readonly live: { readonly start: number; readonly end: number } | null
}) {
  return (
    <div className={styles.travelled} aria-hidden="true">
      {sessions.map((session) => (
        <span
          key={session.id}
          className={styles.travelledRun}
          style={vars({ "--start": session.startMin, "--dur": Math.max(1, session.seconds / 60) })}
        />
      ))}
      {live ? (
        <span
          className={styles.travelledRun}
          data-live=""
          style={vars({ "--start": live.start, "--dur": Math.max(0.5, live.end - live.start) })}
        />
      ) : null}
    </div>
  )
}

function PreviewTrain({ placement, task }: { readonly placement: Placement; readonly task: Task | undefined }) {
  return (
    <div
      className={styles.previewTrain}
      data-kind={task?.tag}
      style={vars({ "--start": placement.minute, "--dur": placement.duration })}
      aria-hidden="true"
    >
      <span className={styles.previewFlag}>
        {formatClock(placement.minute)}–{formatClock(placement.minute + placement.duration)}
      </span>
    </div>
  )
}
