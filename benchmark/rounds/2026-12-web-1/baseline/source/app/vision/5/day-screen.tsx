"use client"

import { useEffect, useRef, type CSSProperties } from "react"

import {
  DragInstructions,
  LiveRegion,
  allRuns,
  categoryLabel,
  formatClockPadded,
  formatDuration,
  formatDurationLong,
  formatSpan,
  layoutLanes,
  minuteOfDay,
  scheduledTasks,
  taskProgress,
  taskRemainingMs,
  timelineWindow,
  todayTotals,
  unscheduledTasks,
  useNow,
  usePrefersReducedMotion,
  useScheduleDrag,
  useTide,
  windowHours,
  type LanePlacement,
  type ScheduleDrag,
  type Task,
  type TimelineWindow,
} from "../../../lib/tide"
import d from "./day.module.css"
import { Panel, StatusBar } from "./panel"
import { PixelIcon } from "./pixel-icon"
import { CATEGORY_CODE, isoClock, isoMinutes, usePocket } from "./pocket-context"
import s from "./pocket.module.css"
import { TaskMenu } from "./task-menu"

/** Height of one 15-minute cell of the strip, in px. */
const CELL = 16
const GUTTER = 38
const RAIL = 12

const px = (minutes: number) => (minutes / 15) * CELL

/** The day's window, widened by whole hours so that every scheduled task fits on the strip. */
function widen(base: TimelineWindow, tasks: readonly (Task & { readonly start: number })[]): TimelineWindow {
  let start = base.start
  let end = base.end
  for (const task of tasks) {
    start = Math.min(start, Math.floor(task.start / 60) * 60)
    end = Math.max(end, Math.ceil((task.start + task.duration) / 60) * 60)
  }
  return { start: Math.max(0, start), end: Math.min(24 * 60, end) }
}

export function DayScreen({ active }: { readonly active: boolean }) {
  const { state } = useTide()
  const ui = usePocket()
  const now = useNow()
  const reduced = usePrefersReducedMotion()
  const nowMinute = now === null ? null : minuteOfDay(now)
  const scheduled = scheduledTasks(state.tasks)
  const unscheduled = unscheduledTasks(state.tasks)
  const win = widen(timelineWindow(nowMinute), scheduled)
  const lanes = layoutLanes(state.tasks)
  const runs = allRuns(state, now)
  const totals = todayTotals(state, now)
  const trackRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const scrolledToNow = useRef(false)

  const drag = useScheduleDrag({
    window: win,
    scrollContainer: () => scrollRef.current,
    pointToMinute(x, y) {
      const track = trackRef.current
      const scroller = scrollRef.current
      if (track === null || scroller === null) return null
      const view = scroller.getBoundingClientRect()
      if (x < view.left || x > view.right || y < view.top || y > view.bottom) return null
      const rect = track.getBoundingClientRect()
      return win.start + ((y - rect.top) / CELL) * 15
    },
  })
  const preview = drag.preview
  const previewStart = preview?.start ?? null
  const previewMode = preview?.mode ?? null

  // Bring the morning-to-now part of the strip into view once the clock is known.
  useEffect(() => {
    if (scrolledToNow.current || nowMinute === null) return
    const scroller = scrollRef.current
    if (scroller === null) return
    scrolledToNow.current = true
    scroller.scrollTop = Math.max(0, px(nowMinute - win.start) - Math.max(CELL * 4, scroller.clientHeight / 3))
  }, [nowMinute, win.start])

  // Keep the keyboard's drop slot visible as it moves along the strip.
  useEffect(() => {
    if (previewMode !== "keyboard" || previewStart === null) return
    previewRef.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" })
  }, [previewMode, previewStart, reduced])

  const jumpToNow = () => {
    const scroller = scrollRef.current
    if (scroller === null || nowMinute === null) return
    scroller.scrollTo({
      top: Math.max(0, px(nowMinute - win.start) - scroller.clientHeight / 3),
      behavior: reduced ? "auto" : "smooth",
    })
  }

  const trackHeight = px(win.end - win.start)
  const hours = windowHours(win)
  const nowVisible = nowMinute !== null && nowMinute >= win.start && nowMinute <= win.end
  const nowTop = nowMinute === null ? 0 : px(Math.min(Math.max(nowMinute, win.start), win.end) - win.start)
  const draggingBlock = preview?.mode === "pointer" && preview.task.start !== null
  const done = state.tasks.filter((task) => task.done).length

  return (
    <Panel
      id="day"
      active={active}
      label="Day · 15 min cells"
      deck={
        <>
          <button type="button" className={s.deckButton} onClick={ui.openNew}>
            <span className={s.deckCap}>
              <PixelIcon name="plus" />
            </span>
            <span className={s.deckLabel}>New task</span>
          </button>
          <button type="button" className={s.deckButton} onClick={jumpToNow} disabled={nowMinute === null}>
            <span className={s.deckCap}>
              <PixelIcon name="now" />
            </span>
            <span className={s.deckLabel}>Now</span>
          </button>
          <span className={s.deckGrille} aria-hidden="true" />
        </>
      }
    >
      <StatusBar id="day" title="Day">
        <span>
          <span className={s.metaValue}>{formatDuration(totals.plannedMinutes)}</span> planned
        </span>
        <span>
          <span className={s.metaValue}>
            {done}/{state.tasks.length}
          </span>{" "}
          done
        </span>
      </StatusBar>

      <div className={d.timelineScroll} ref={scrollRef}>
        <div
          className={d.track}
          ref={trackRef}
          style={{ height: trackHeight, "--cell": `${CELL}px`, "--gutter": `${GUTTER}px`, "--rail": `${RAIL}px` } as CSSProperties}
        >
          <div className={d.gutter} aria-hidden="true">
            {hours.map((hour) => (
              <span key={hour} className={d.hour} style={{ transform: `translateY(${px(hour * 60 - win.start)}px)` }}>
                {String(hour).padStart(2, "0")}
              </span>
            ))}
          </div>

          <div className={d.strip} aria-hidden="true">
            {nowMinute !== null && (
              <span className={d.past} style={{ transform: `scaleY(${trackHeight > 0 ? nowTop / trackHeight : 0})` }} />
            )}
          </div>

          <div className={d.rail} aria-hidden="true">
            {runs.map((run) => {
              const from = Math.max(run.from, win.start)
              const to = Math.min(run.to, win.end)
              if (to <= from) return null
              const live = state.focus?.runStartedAt != null && run === runs.at(-1) && run.taskId === state.focus.taskId
              return (
                <span
                  key={`${run.taskId}-${run.from}`}
                  className={d.run}
                  data-live={live || undefined}
                  style={{ transform: `translateY(${px(from - win.start)}px)`, height: Math.max(2, px(to - from)) }}
                />
              )
            })}
          </div>

          <ol className={d.blocks} aria-label="Today's timeline">
            {scheduled.map((task) => (
              <TimelineBlock
                key={task.id}
                task={task}
                win={win}
                placement={lanes.get(task.id) ?? { lane: 0, lanes: 1 }}
                drag={drag}
                now={now}
              />
            ))}
          </ol>

          {scheduled.length === 0 && (
            <p className={d.stripEmpty}>
              Strip is clear. Drag something up from the inventory, or press Enter on an item and use the arrow
              keys.
            </p>
          )}

          {preview !== null && previewStart !== null && (
            <div
              ref={previewRef}
              className={d.preview}
              data-mode={preview.mode}
              aria-hidden="true"
              style={{ transform: `translateY(${px(previewStart - win.start)}px)`, height: Math.max(CELL, px(preview.task.duration)) }}
            >
              <span className={d.previewLabel}>
                {formatClockPadded(previewStart)}–{formatClockPadded(previewStart + preview.task.duration)}
              </span>
            </div>
          )}

          {nowVisible && (
            <div className={d.now} style={{ transform: `translateY(${nowTop}px)` }} aria-hidden="true">
              <PixelIcon name="arrow" className={d.nowArrow} />
              <span className={d.nowLine} />
              <span className={d.nowLabel}>{isoClock(nowMinute)}</span>
            </div>
          )}
        </div>
      </div>

      <section
        className={d.inventory}
        data-tide-dropzone="unscheduled"
        data-armed={draggingBlock || undefined}
        data-over={(preview?.overUnscheduled && draggingBlock) || undefined}
        aria-labelledby="pocket-inventory-heading"
      >
        <div className={d.inventoryHead}>
          <h3 id="pocket-inventory-heading" className={d.inventoryTitle}>
            Inventory
          </h3>
          <span className={d.inventoryCount}>
            {draggingBlock ? "Drop here to unschedule" : `${String(unscheduled.length).padStart(2, "0")} items`}
          </span>
        </div>
        {unscheduled.length === 0 ? (
          <p className={d.inventoryEmpty}>
            <PixelIcon name="star" scale={3} />
            <span>Pocket empty. Everything has a time. Drop a block here to take it off the strip.</span>
          </p>
        ) : (
          <ul className={d.inventoryList}>
            {unscheduled.map((task) => (
              <InventoryItem key={task.id} task={task} drag={drag} />
            ))}
          </ul>
        )}
      </section>

      {preview?.mode === "pointer" && (
        <div ref={drag.ghostRef} className={d.ghost} data-cat={preview.task.category} aria-hidden="true">
          <span className={d.spine} data-cat={preview.task.category} />
          <span className={d.ghostTitle}>{preview.task.title}</span>
          <span className={d.ghostTime}>
            {preview.overUnscheduled
              ? "Unschedule"
              : previewStart !== null
                ? formatClockPadded(previewStart)
                : formatDuration(preview.task.duration)}
          </span>
        </div>
      )}

      <DragInstructions id={drag.instructionsId} />
      <LiveRegion message={drag.announcement} />
    </Panel>
  )
}

function TimelineBlock({
  task,
  win,
  placement,
  drag,
  now,
}: {
  readonly task: Task & { readonly start: number }
  readonly win: TimelineWindow
  readonly placement: LanePlacement
  readonly drag: ScheduleDrag
  readonly now: number | null
}) {
  const { state } = useTide()
  const ui = usePocket()
  const focus = state.focus
  const isFocus = focus?.taskId === task.id
  const running = isFocus && focus.status === "running"
  const height = Math.max(CELL - 2, px(task.duration) - 2)
  const progress = taskProgress(task, focus, now)
  const remaining = taskRemainingMs(task, focus, now)
  const segments = Math.max(1, Math.round(task.duration / 5))
  const lit = Math.min(segments, Math.floor(progress * segments + 1e-6))
  const showMeter = isFocus || task.focusedMs > 0
  const handle = drag.handleProps(task)
  const dragging = drag.preview?.taskId === task.id
  const size = height < 28 ? "s" : height < 44 ? "m" : "l"
  const label =
    `${task.title}, ${formatSpan(task.start, task.duration)}, ${categoryLabel(task.category)}` +
    (task.done ? ", done" : "") +
    (isFocus ? (running ? ", focusing now" : ", focus paused") : "")

  return (
    <li
      className={d.block}
      data-cat={task.category}
      data-done={task.done || undefined}
      data-focus={isFocus ? focus.status : undefined}
      data-dragging={dragging || undefined}
      data-size={size}
      style={{
        transform: `translateY(${px(task.start - win.start)}px)`,
        height,
        left: `${(placement.lane / placement.lanes) * 100}%`,
        width: `calc(${100 / placement.lanes}% - 3px)`,
      }}
    >
      <button
        type="button"
        className={d.blockHandle}
        {...handle}
        onClick={(event) => {
          handle.onClick(event)
          if (!event.defaultPrevented) ui.openEdit(task.id)
        }}
        aria-label={label}
      >
        <span className={d.spine} data-cat={task.category} aria-hidden="true">
          <PixelIcon name="grip" scale={1} className={d.grip} />
        </span>
        <span className={d.blockBody}>
          <span className={d.blockLine}>
            {isFocus && <PixelIcon name={running ? "play" : "pause"} scale={1} className={d.blockFocusIcon} />}
            {task.done && <PixelIcon name="check" scale={1} className={d.blockCheck} />}
            <time className={d.blockTime} dateTime={isoClock(task.start)}>
              {formatClockPadded(task.start)}
            </time>
            <span className={d.blockTitle}>{task.title}</span>
          </span>
          <span className={d.blockMeta}>
            {CATEGORY_CODE[task.category]} · <time dateTime={isoMinutes(task.duration)}>{formatDuration(task.duration)}</time>
            {isFocus && remaining < 0 && <span className={d.over}> · +{formatDuration(-remaining / 60_000)} over</span>}
          </span>
        </span>
        {showMeter && (
          <span
            className={d.meter}
            aria-hidden="true"
            style={{ "--seg": `${(height - 4) / segments}px` } as CSSProperties}
          >
            <span className={d.meterFill} style={{ height: `${(lit / segments) * 100}%` }} />
          </span>
        )}
      </button>
      <TaskMenu task={task} className={d.blockMenu} />
    </li>
  )
}

function InventoryItem({ task, drag }: { readonly task: Task; readonly drag: ScheduleDrag }) {
  const ui = usePocket()
  const handle = drag.handleProps(task)
  const dragging = drag.preview?.taskId === task.id
  const cells = Math.min(12, Math.max(1, Math.round(task.duration / 15)))
  return (
    <li className={d.item} data-dragging={dragging || undefined} data-picked={(dragging && drag.preview?.mode === "keyboard") || undefined}>
      <button
        type="button"
        className={d.itemHandle}
        {...handle}
        onClick={(event) => {
          handle.onClick(event)
          if (!event.defaultPrevented) ui.openEdit(task.id)
        }}
        aria-label={`${task.title}, ${formatDurationLong(task.duration)}, ${categoryLabel(task.category)}, not scheduled`}
      >
        <span className={d.itemGrip} aria-hidden="true">
          <PixelIcon name="grip" />
        </span>
        <span className={d.spine} data-cat={task.category} aria-hidden="true" />
        <span className={d.itemBody}>
          <span className={d.itemTitle}>{task.title}</span>
          <span className={d.itemMeta}>
            <span className={d.itemCells} aria-hidden="true">
              {Array.from({ length: cells }, (_, index) => (
                <span key={index} className={d.itemCell} />
              ))}
            </span>
            {formatDuration(task.duration)} · {CATEGORY_CODE[task.category]}
          </span>
        </span>
      </button>
      <TaskMenu task={task} className={d.itemMenu} />
    </li>
  )
}
