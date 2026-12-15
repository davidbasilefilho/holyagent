"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { IconCheck, IconGripVertical, IconPlayerPlayFilled } from "@tabler/icons-react"
import type { CSSProperties, Ref } from "react"

import {
  type DragSession,
  type ScheduleDrag,
  TAG_LABEL,
  type Task,
  formatDuration,
  formatSpan,
  formatTimer,
  layoutLanes,
  minuteOfDay,
  taskProgress,
  taskRemainingMs,
  useTide,
} from "../../../lib/tide"
import s from "./poster.module.css"
import { TAG_CLASS, TAG_CODE, cx, pad2 } from "./shared"

interface Span {
  readonly start: number
  readonly end: number
}

/** The part of `[start, end)` inside hour `h`, as fractions of the row. */
function clip(span: Span, hour: number): { left: number; width: number; first: boolean } | null {
  const rowStart = hour * 60
  const a = Math.max(span.start, rowStart)
  const b = Math.min(span.end, rowStart + 60)
  if (b <= a) return null
  return { left: (a - rowStart) / 60, width: (b - a) / 60, first: span.start >= rowStart }
}

const pct = (fraction: number) => `${(fraction * 100).toFixed(3)}%`

export interface HourRowsProps {
  readonly hours: readonly number[]
  readonly now: number | null
  /** The drag controller; without it the rows are read-only. */
  readonly scheduler?: ScheduleDrag
  readonly onEdit?: (id: string) => void
  readonly rowsRef?: Ref<HTMLOListElement>
  readonly compact?: boolean
  readonly label: string
}

/**
 * The day as lines of a poster: one full-width row per hour, minutes running
 * left to right. A task that crosses the hour wraps onto the next row.
 */
export function HourRows({ hours, now, scheduler, onEdit, rowsRef, compact, label }: HourRowsProps) {
  const tide = useTide()
  const lanes = layoutLanes(tide.tasks)
  const drag: DragSession | null = scheduler?.drag ?? null
  const nowMin = now === null ? null : minuteOfDay(now)
  const focus = tide.focus

  const focusSpans: Span[] = tide.segments.map((seg) => ({ start: seg.startMin, end: seg.endMin }))
  const running =
    focus?.status === "running" && focus.segmentStartMin !== null && nowMin !== null
      ? { start: focus.segmentStartMin, end: Math.max(nowMin, focus.segmentStartMin + 0.2) }
      : null

  const dragged = drag ? tide.getTask(drag.taskId) : undefined
  const preview: Span | null =
    dragged && drag?.target?.kind === "timeline"
      ? { start: drag.target.minute, end: drag.target.minute + dragged.durationMin }
      : null

  return (
    <ol className={cx(s.rows, compact && s.rowsCompact)} aria-label={label} ref={rowsRef}>
      {hours.map((hour) => {
        const isNow = nowMin !== null && nowMin >= hour * 60 && nowMin < hour * 60 + 60
        return (
          <li key={hour} className={cx(s.row, isNow && s.rowNow)} data-hour={hour}>
            <span className={s.hourNum} aria-hidden="true">
              {pad2(hour)}
            </span>
            <span className={s.srOnly}>{`${hour % 12 === 0 ? 12 : hour % 12} ${hour < 12 ? "AM" : "PM"}`}</span>
            <div className={s.track} data-track="">
              {lanes.map(({ task, lane, lanes: count }) => {
                if (task.startMin === null) return null
                const part = clip({ start: task.startMin, end: task.startMin + task.durationMin }, hour)
                if (!part) return null
                return (
                  <TaskBar
                    key={`${task.id}-${task.startMin}`}
                    task={task}
                    hour={hour}
                    part={part}
                    lane={lane}
                    lanes={count}
                    now={now}
                    scheduler={scheduler}
                    onEdit={onEdit}
                    lifted={drag?.taskId === task.id}
                  />
                )
              })}
              {focusSpans.map((span, i) => {
                const part = clip(span, hour)
                return part ? (
                  <span
                    key={`seg-${i}`}
                    className={s.focusLine}
                    style={{ left: pct(part.left), width: pct(part.width) }}
                    aria-hidden="true"
                  />
                ) : null
              })}
              {running
                ? (() => {
                    const part = clip(running, hour)
                    return part ? (
                      <span
                        className={cx(s.focusLine, s.focusLineLive)}
                        style={{ left: pct(part.left), width: pct(part.width) }}
                        aria-hidden="true"
                      />
                    ) : null
                  })()
                : null}
              {preview && dragged
                ? (() => {
                    const part = clip(preview, hour)
                    if (!part) return null
                    return (
                      <div
                        className={s.preview}
                        style={{ left: pct(part.left), width: pct(part.width) }}
                        {...(part.first ? { "data-drag-preview": "" } : {})}
                        aria-hidden="true"
                      >
                        {part.first ? (
                          <span className={s.previewLabel}>{formatSpan(preview.start, preview.end)}</span>
                        ) : null}
                      </div>
                    )
                  })()
                : null}
              {isNow && nowMin !== null ? (
                <span className={s.nowCursor} style={{ left: pct((nowMin - hour * 60) / 60) }} aria-hidden="true">
                  <span className={s.nowTag}>{`${pad2(Math.floor(nowMin / 60))}:${pad2(Math.floor(nowMin % 60))}`}</span>
                </span>
              ) : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

interface TaskBarProps {
  readonly task: Task
  readonly hour: number
  readonly part: { left: number; width: number; first: boolean }
  readonly lane: number
  readonly lanes: number
  readonly now: number | null
  readonly scheduler: ScheduleDrag | undefined
  readonly onEdit: ((id: string) => void) | undefined
  readonly lifted: boolean
}

/** One row segment of a task. The first segment carries the controls. */
function TaskBar({ task, hour, part, lane, lanes, now, scheduler, onEdit, lifted }: TaskBarProps) {
  const tide = useTide()
  const focus = tide.focus
  const isFocus = focus?.taskId === task.id
  const start = task.startMin ?? 0
  const end = start + task.durationMin
  const progress = taskProgress(task, focus, now)
  const progressMin = start + progress * task.durationMin
  const segA = hour * 60 + part.left * 60
  const segB = segA + part.width * 60
  const fill = progressMin <= segA ? 0 : Math.min(1, (progressMin - segA) / (segB - segA))

  const style = {
    left: pct(part.left),
    width: pct(part.width),
    "--lane": lane,
    "--lanes": lanes,
  } as CSSProperties

  const className = cx(
    s.bar,
    TAG_CLASS[task.tag],
    task.done && s.barDone,
    isFocus && s.barFocus,
    lifted && s.barLifted,
    !part.first && s.barCont,
  )

  if (!part.first) {
    // The rest of a task that started in an earlier row: drawn, not focusable.
    return (
      <div className={className} style={style} aria-hidden="true">
        <span className={s.contMark}>{task.title}</span>
        <Fill value={fill} />
      </div>
    )
  }

  const remaining = isFocus ? taskRemainingMs(task, focus, now) : null
  const spoken = `${task.title}, ${formatSpan(start, end)}, ${TAG_LABEL[task.tag]}${task.done ? ", done" : ""}${isFocus ? ", in focus" : ""}`
  const meta =
    remaining !== null
      ? `${formatTimer(remaining)} LEFT`
      : `${formatSpan(start, end)} · ${TAG_CODE[task.tag]}`

  if (!scheduler || !onEdit) {
    return (
      <div className={className} style={style}>
        <span className={s.barTitle}>
          <span className={s.barName}>{task.title}</span>
          <span className={s.barTime}>{remaining !== null ? meta : formatDuration(task.durationMin)}</span>
        </span>
        <Fill value={fill} />
      </div>
    )
  }

  return (
    <div className={className} style={style}>
      <button type="button" className={s.grip} aria-label={`Move ${task.title}`} {...scheduler.getHandleProps(task)}>
        <IconGripVertical size={16} stroke={2.5} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={s.barTitle}
        onClick={() => onEdit(task.id)}
        aria-label={`Edit ${spoken}`}
        {...scheduler.getCardPointerProps(task)}
      >
        <span className={s.barName}>{task.title}</span>
        <span className={s.barTime} aria-hidden="true">
          {meta}
        </span>
      </button>
      <span className={s.barTools}>
        {!task.done && !isFocus ? (
          <button
            type="button"
            className={s.barTool}
            aria-label={`Start focus on ${task.title}`}
            onClick={() => {
              tide.startFocus(task.id)
              tide.announce(`Focus started on ${task.title}.`)
            }}
          >
            <IconPlayerPlayFilled size={14} aria-hidden="true" />
          </button>
        ) : null}
        <Checkbox.Root
          className={s.check}
          checked={task.done}
          onCheckedChange={() => {
            tide.toggleDone(task.id)
            tide.announce(`${task.title} marked ${task.done ? "not done" : "done"}.`)
          }}
          aria-label={`Done: ${task.title}`}
        >
          <Checkbox.Indicator className={s.checkMark}>
            <IconCheck size={14} stroke={3.5} aria-hidden="true" />
          </Checkbox.Indicator>
        </Checkbox.Root>
      </span>
      <Fill value={fill} />
    </div>
  )
}

function Fill({ value }: { readonly value: number }) {
  if (value <= 0) return null
  return <span className={s.barFill} style={{ width: pct(value) }} aria-hidden="true" />
}

