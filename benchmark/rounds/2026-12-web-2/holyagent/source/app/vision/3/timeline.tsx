"use client"

import { IconCrosshair } from "@tabler/icons-react"
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from "react"

import {
  DAY_END_MIN,
  DAY_START_MIN,
  TAG_LABELS,
  TAGS,
  type FocusSession,
  type Task,
} from "../../_tide/data"
import type { PointerDrag } from "../../_tide/drag"
import { useNow } from "../../_tide/hooks"
import { liveStretch, taskProgress, type Timer } from "../../_tide/store"
import {
  formatClock,
  formatDuration,
  hoursBetween,
  minuteOfDay,
  speakDuration,
} from "../../_tide/time"
import {
  BLOCK_PX,
  GHOST_GRAB_X,
  GHOST_GRAB_Y,
  HOUR_PX,
  PX_PER_MIN,
  TAG_CODES,
  TRACK_PX,
  minuteToPx,
  type CssVars,
} from "./lib"
import { TagLabel, cx, tagClass } from "./ui"

import styles from "./timeline.module.css"
import ui from "./ui.module.css"

/** Where a task would land if it were dropped or placed now. */
export interface Preview {
  readonly task: Task
  readonly minute: number
}

/** The task that was just placed; `n` changes with each placement so the flash replays. */
export interface Stamp {
  readonly id: string
  readonly n: number
}

/** How far from the end of the track a label flips to the left of its block. */
const LABEL_ROOM_PX = 300

interface TimelineProps {
  /** Scheduled tasks, earliest first. */
  readonly tasks: readonly Task[]
  readonly sessions: readonly FocusSession[]
  readonly timer: Timer
  readonly selectedId: string | null
  readonly draggingId: string | null
  readonly preview: Preview | null
  readonly stamp: Stamp | null
  readonly scrollerRef: RefObject<HTMLDivElement | null>
  readonly planeRef: RefObject<HTMLDivElement | null>
  readonly dragHandleProps: (taskId: string) => {
    readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  }
  readonly onSelect: (id: string) => void
  readonly onEdit: (id: string) => void
  readonly onItemKeyDown: (event: KeyboardEvent<HTMLElement>, task: Task, list: "track") => void
  readonly onJump: () => void
}

function blockName(task: Task, timer: Timer, progress: number): string {
  const end = (task.start ?? 0) + task.durationMin
  const running = timer.status === "running" && timer.taskId === task.id
  const paused = timer.status === "paused" && timer.taskId === task.id
  const state = task.done
    ? "done"
    : running
      ? `focus running, ${Math.round(progress * 100)} percent of the planned time used`
      : paused
        ? `focus paused, ${Math.round(progress * 100)} percent of the planned time used`
        : progress > 0
          ? `${Math.round(progress * 100)} percent of the planned time used`
          : "not started"
  return `${task.title}, ${TAG_LABELS[task.tag]}, ${formatClock(task.start ?? 0)} to ${formatClock(end)}, ${speakDuration(task.durationMin)}, ${state}`
}

/** The track: time runs left to right, each task is a block as wide as its duration. */
export function Timeline({
  tasks,
  sessions,
  timer,
  selectedId,
  draggingId,
  preview,
  stamp,
  scrollerRef,
  planeRef,
  dragHandleProps,
  onSelect,
  onEdit,
  onItemKeyDown,
  onJump,
}: TimelineProps) {
  const now = useNow()
  const nowMin = now === null ? null : minuteOfDay(now)
  const nowOnTrack = nowMin !== null && nowMin >= DAY_START_MIN && nowMin <= DAY_END_MIN
  const live = liveStretch(timer, now)
  const sessionsByTask = new Map<string, FocusSession[]>()
  for (const session of sessions) {
    const list = sessionsByTask.get(session.taskId) ?? []
    list.push(session)
    sessionsByTask.set(session.taskId, list)
  }
  const sideOf = (startMin: number, durationMin: number) =>
    minuteToPx(startMin + durationMin) > TRACK_PX - LABEL_ROOM_PX ? "left" : "right"
  // A preview for a task that is not on the track yet is drawn in the drop lane.
  const lanePreview = preview !== null && preview.task.start === null ? preview : null
  const trackStyle: CssVars = { "--hour": `${HOUR_PX}px`, "--track": `${TRACK_PX}px` }

  return (
    <section className={styles.panel} aria-labelledby="timeline-heading">
      <header className={styles.head}>
        <span className={ui.num} aria-hidden="true">
          01
        </span>
        <h2 className={ui.panelTitle} id="timeline-heading">
          Timeline
        </h2>
        <span className={ui.panelMeta}>
          {formatClock(DAY_START_MIN)} to {formatClock(DAY_END_MIN)}
        </span>
        <button type="button" className={styles.jump} aria-keyshortcuts="J" onClick={onJump}>
          <IconCrosshair size={16} aria-hidden="true" />
          Jump to now
          <span className={ui.key} aria-hidden="true">
            [J]
          </span>
        </button>
      </header>

      <div ref={scrollerRef} className={styles.scroller} style={trackStyle}>
        <div className={styles.inner}>
          <div ref={planeRef} className={styles.plane}>
            <div className={styles.hours} aria-hidden="true">
              {hoursBetween()
                .slice(0, -1)
                .map((minute) => (
                  <span
                    key={minute}
                    className={styles.hourLabel}
                    style={{ left: minuteToPx(minute) }}
                  >
                    {formatClock(minute)}
                  </span>
                ))}
            </div>

            {nowOnTrack ? (
              <div
                className={styles.now}
                style={{ transform: `translateX(${minuteToPx(nowMin)}px)` }}
              >
                <span className={styles.nowFlag}>NOW {formatClock(nowMin)}</span>
              </div>
            ) : null}

            <ol className={styles.rows} aria-label="Scheduled tasks, earliest first">
              {tasks.map((task) => {
                const start = task.start ?? DAY_START_MIN
                const left = minuteToPx(start)
                const width = task.durationMin * PX_PER_MIN
                const progress = taskProgress(task, timer, now)
                const running = timer.status === "running" && timer.taskId === task.id
                const selected = selectedId === task.id
                const side = sideOf(start, task.durationMin)
                const taskSessions = sessionsByTask.get(task.id) ?? []
                const rowPreview = preview !== null && preview.task.id === task.id ? preview : null
                return (
                  <li key={task.id} className={styles.row}>
                    <div className={styles.item} style={{ left, width, height: BLOCK_PX }}>
                      <button
                        type="button"
                        className={styles.block}
                        aria-label={blockName(task, timer, progress)}
                        aria-current={selected ? "true" : undefined}
                        aria-keyshortcuts="E D M U Delete"
                        data-task-item=""
                        data-task-id={task.id}
                        data-list="track"
                        data-done={task.done ? "" : undefined}
                        data-running={running ? "" : undefined}
                        data-dragging={draggingId === task.id ? "" : undefined}
                        onClick={() => onSelect(task.id)}
                        onFocus={() => onSelect(task.id)}
                        onDoubleClick={() => onEdit(task.id)}
                        onKeyDown={(event) => onItemKeyDown(event, task, "track")}
                        {...dragHandleProps(task.id)}
                      >
                        <span className={cx(styles.spine, tagClass(task.tag))} aria-hidden="true" />
                        <span className={styles.fillClip} aria-hidden="true">
                          <span
                            className={styles.fill}
                            style={{ transform: `scaleX(${progress})` }}
                          />
                        </span>
                        {stamp !== null && stamp.id === task.id ? (
                          <span key={stamp.n} className={styles.stamp} aria-hidden="true" />
                        ) : null}
                      </button>
                      <span
                        className={styles.label}
                        data-side={side}
                        data-selected={selected ? "" : undefined}
                        aria-hidden="true"
                      >
                        <span className={styles.labelTitle} data-done={task.done ? "" : undefined}>
                          {task.done ? "[x] " : running ? "[>] " : ""}
                          {task.title}
                        </span>
                        <span className={styles.labelMeta}>
                          {formatClock(start)}-{formatClock(start + task.durationMin)}
                          {"  "}
                          {formatDuration(task.durationMin)}
                          {"  "}
                          {TAG_CODES[task.tag]}
                        </span>
                      </span>
                    </div>
                    {taskSessions.map((session) => (
                      <span
                        key={session.id}
                        className={styles.strip}
                        style={{
                          left: minuteToPx(session.startMin),
                          width: (session.durationSec / 60) * PX_PER_MIN,
                        }}
                        aria-hidden="true"
                      />
                    ))}
                    {live !== null && live.taskId === task.id ? (
                      <span
                        className={styles.strip}
                        data-live=""
                        style={{
                          left: minuteToPx(live.startMin),
                          width: Math.max(0, (live.endMin - live.startMin) * PX_PER_MIN),
                        }}
                        aria-hidden="true"
                      />
                    ) : null}
                    {rowPreview !== null ? (
                      <PreviewBlock
                        task={rowPreview.task}
                        minute={rowPreview.minute}
                        side={sideOf(rowPreview.minute, rowPreview.task.durationMin)}
                      />
                    ) : null}
                  </li>
                )
              })}
              <li className={styles.lane} data-previewing={lanePreview === null ? undefined : ""}>
                <span className={styles.laneHint}>
                  {tasks.length === 0
                    ? "Nothing scheduled. Drag a queued task here, or select it and press M."
                    : "Drop lane. Drag a queued task here, or select it and press M."}
                </span>
                {lanePreview === null ? null : (
                  <PreviewBlock
                    task={lanePreview.task}
                    minute={lanePreview.minute}
                    side={sideOf(lanePreview.minute, lanePreview.task.durationMin)}
                    lane
                  />
                )}
              </li>
            </ol>
          </div>
        </div>
      </div>

      <ul className={styles.legend} aria-label="Tags">
        <li className={styles.legendTitle} aria-hidden="true">
          TAGS
        </li>
        {TAGS.map((tag) => (
          <li key={tag}>
            <TagLabel tag={tag} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function PreviewBlock({
  task,
  minute,
  side,
  lane = false,
}: {
  readonly task: Task
  readonly minute: number
  readonly side: "left" | "right"
  readonly lane?: boolean
}) {
  return (
    <span
      className={styles.preview}
      style={{
        left: minuteToPx(minute),
        width: task.durationMin * PX_PER_MIN,
        top: lane ? 12 : undefined,
      }}
      aria-hidden="true"
    >
      <span className={styles.previewTime} data-side={side}>
        {formatClock(minute)}-{formatClock(minute + task.durationMin)}
      </span>
    </span>
  )
}

/** The floating copy of a block under the pointer while a task is dragged. */
export function DragGhost({ drag, task }: { readonly drag: PointerDrag; readonly task: Task }) {
  const fromTrack = task.start !== null
  const left = fromTrack ? drag.x - drag.grabX : drag.x - GHOST_GRAB_X
  const top = fromTrack ? drag.y - drag.grabY : drag.y - GHOST_GRAB_Y
  return (
    <span
      className={styles.ghost}
      style={{
        width: Math.max(task.durationMin * PX_PER_MIN, 96),
        transform: `translate3d(${left}px, ${top}px, 0)`,
      }}
      aria-hidden="true"
    >
      <span className={cx(styles.ghostSpine, tagClass(task.tag))} />
      <span className={styles.ghostTitle}>{task.title}</span>
      {drag.minute === null ? <span className={styles.ghostTime}>Off the timeline</span> : null}
    </span>
  )
}
