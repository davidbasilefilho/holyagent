"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Drawer } from "@base-ui/react/drawer"
import {
  IconArrowUpRight,
  IconCheck,
  IconGripVertical,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconFish,
} from "@tabler/icons-react"
import { type CSSProperties, useRef, useState } from "react"

import {
  DAY_END,
  DAY_START,
  type DragSession,
  type DropTarget,
  type FocusSegment,
  type ScheduleDrag,
  TAG_LABEL,
  type Task,
  clamp,
  formatClock,
  formatDuration,
  formatDurationShort,
  formatSpan,
  formatTimer,
  minuteOfDay,
  taskFocusedMs,
  taskProgress,
  taskRemainingMs,
  useNow,
  useScheduleDrag,
  useTide,
} from "../../../lib/tide"
import { useShore } from "./actions"
import { TaskMenu } from "./task-menu"
import { useFocusActions } from "./use-focus"

import s from "./shoreline.module.css"

type Slot =
  | { readonly kind: "gap"; readonly key: string; readonly start: number; readonly end: number }
  | {
      readonly kind: "task"
      readonly key: string
      readonly task: Task
      readonly start: number
      readonly end: number
    }

/** Cards in time order, with the open water between them. */
function buildSlots(scheduled: readonly Task[]): Slot[] {
  const slots: Slot[] = []
  let cursor = DAY_START
  let previous = "dawn"
  for (const task of scheduled) {
    const start = task.startMin ?? DAY_START
    const end = start + task.durationMin
    if (start > cursor)
      slots.push({ kind: "gap", key: `gap-${previous}`, start: cursor, end: start })
    slots.push({ kind: "task", key: task.id, task, start, end })
    cursor = Math.max(cursor, end)
    previous = task.id
  }
  if (cursor < DAY_END)
    slots.push({ kind: "gap", key: `gap-${previous}`, start: cursor, end: DAY_END })
  return slots
}

function slotAt(slots: readonly Slot[], minute: number): Slot | undefined {
  return (
    slots.find((slot) => slot.kind === "gap" && minute >= slot.start && minute < slot.end) ??
    slots.find((slot) => slot.kind === "task" && minute >= slot.start && minute < slot.end)
  )
}

function gapHeight(minutes: number): number {
  return Math.round(clamp(44 + minutes * 0.45, 64, 230))
}

/** Maps a pointer to a time: a spot in open water, or just after a card. */
function resolveTarget(x: number, y: number, task: Task, agenda: HTMLElement | null): DropTarget {
  for (const zone of document.querySelectorAll<HTMLElement>("[data-pool-zone]")) {
    const r = zone.getBoundingClientRect()
    if (r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
      return { kind: "tray" }
    }
  }
  if (!agenda) return null
  const area = agenda.getBoundingClientRect()
  if (x < area.left - 48 || x > area.right + 48 || y < area.top - 48 || y > area.bottom + 48) {
    return null
  }
  let best: { el: HTMLElement; rect: DOMRect; distance: number } | null = null
  for (const el of agenda.querySelectorAll<HTMLElement>("[data-slot-start]")) {
    const rect = el.getBoundingClientRect()
    const distance = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0
    if (!best || distance < best.distance) best = { el, rect, distance }
    if (distance === 0) break
  }
  if (!best) return null
  const { el, rect } = best
  const start = Number(el.dataset.slotStart)
  const end = Number(el.dataset.slotEnd)
  if (el.dataset.slotKind === "gap") {
    const fraction = clamp((y - rect.top) / Math.max(1, rect.height), 0, 1)
    return { kind: "timeline", minute: start + fraction * (end - start) }
  }
  return { kind: "timeline", minute: el.dataset.taskId === task.id ? start : end }
}

function greeting(now: number | null): string {
  if (now === null) return "Hello"
  const hour = new Date(now).getHours()
  if (hour < 5) return "Still up?"
  if (hour < 12) return "Good morning"
  if (hour < 18) return "Good afternoon"
  return "Good evening"
}

/** The Today tab: the agenda of open water and cards, the tide pool and the focus capsule. */
export function TodayView() {
  const tide = useTide()
  const shore = useShore()
  const running = tide.focus?.status === "running"
  const now = useNow(running ? 1000 : 15_000)
  const scrollRef = useRef<HTMLDivElement>(null)
  const agendaRef = useRef<HTMLOListElement>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [landed, setLanded] = useState<{ readonly id: string; readonly n: number } | null>(null)
  const [previous, setPrevious] = useState<DragSession | null>(null)

  const dnd = useScheduleDrag({
    resolveTarget: (x, y, task) => resolveTarget(x, y, task, agendaRef.current),
    getScrollContainer: () => scrollRef.current,
  })
  const { drag } = dnd

  // React to drags starting and ending (state derived from the previous render).
  if (previous !== drag) {
    setPrevious(drag)
    if (previous && !drag) {
      const task = tide.getTask(previous.taskId)
      if (previous.target?.kind === "timeline" && task?.startMin === previous.target.minute) {
        setLanded({ id: task.id, n: (landed?.n ?? 0) + 1 })
        if (sheetOpen) setSheetOpen(false)
      }
    }
    if (drag?.mode === "pointer" && sheetOpen) setSheetOpen(false)
  }

  const slots = buildSlots(tide.scheduled)
  const nowMin = now === null ? null : minuteOfDay(now)
  const dragTask = drag ? tide.getTask(drag.taskId) : undefined
  const target = drag?.target?.kind === "timeline" ? drag.target.minute : null
  const previewSlot = target === null ? undefined : slotAt(slots, target)
  const nowSlot = nowMin === null ? undefined : slotAt(slots, nowMin)
  const peek = sheetOpen && drag?.mode === "keyboard"
  const plannedMin = tide.scheduled.reduce((sum, t) => sum + t.durationMin, 0)
  const focusedMin = Math.round(
    tide.tasks.reduce((sum, t) => sum + taskFocusedMs(t, tide.focus, now), 0) / 60_000,
  )
  const dateLabel =
    now === null
      ? " "
      : new Date(now).toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
        })

  return (
    <div className={s.scroller} ref={scrollRef}>
      <div className={s.todayGrid}>
        <section className={s.agendaColumn} aria-labelledby="shore-today-title">
          <header className={s.todayHead}>
            <p className={s.eyebrow}>{dateLabel}</p>
            <h1 className={s.greeting} id="shore-today-title">
              {greeting(now)}
            </h1>
            <p className={s.summary}>
              <span>{tide.scheduled.length} on the shore</span>
              <span aria-hidden="true">·</span>
              <span>{formatDuration(plannedMin)} planned</span>
              <span aria-hidden="true">·</span>
              <span>{formatDuration(focusedMin)} focused</span>
            </p>
            <button
              type="button"
              className={s.addButton}
              onClick={() => shore.openEditor(null)}
              aria-label="New task"
            >
              <IconPlus size={20} aria-hidden="true" />
              <span className={s.addLabel}>New task</span>
            </button>
          </header>

          <ol
            className={s.agenda}
            ref={agendaRef}
            aria-label="Today, from 6 AM to midnight"
            data-dragging={drag ? "" : undefined}
          >
            {slots.map((slot) =>
              slot.kind === "gap" ? (
                <Gap
                  key={slot.key}
                  slot={slot}
                  nowMin={nowSlot === slot ? nowMin : null}
                  preview={
                    previewSlot === slot && dragTask && target !== null
                      ? { task: dragTask, minute: target }
                      : null
                  }
                />
              ) : (
                <TaskCard
                  key={slot.key}
                  task={slot.task}
                  dnd={dnd}
                  now={now}
                  nowMin={nowSlot === slot ? nowMin : null}
                  previewMinute={
                    previewSlot === slot && dragTask && dragTask.id !== slot.task.id ? target : null
                  }
                  landedKey={landed?.id === slot.task.id ? landed.n : null}
                />
              ),
            )}
          </ol>

          <div className={s.dock}>
            <FocusCapsule now={now} />
            <Drawer.Root open={sheetOpen} onOpenChange={setSheetOpen}>
              <Drawer.Trigger
                className={s.fab}
                data-pool-zone=""
                data-over={drag?.target?.kind === "tray" ? "" : undefined}
                aria-label={`Tide pool, ${tide.unscheduled.length} unscheduled`}
              >
                <IconFish size={22} aria-hidden="true" />
                <span className={s.fabLabel}>Tide pool</span>
                <span className={s.fabCount} aria-hidden="true">
                  {tide.unscheduled.length}
                </span>
              </Drawer.Trigger>
              <Drawer.Portal>
                <Drawer.Backdrop className={s.sheetBackdrop} data-peek={peek ? "" : undefined} />
                <Drawer.Viewport className={s.sheetViewport}>
                  <Drawer.Popup
                    className={s.sheet}
                    data-peek={peek ? "" : undefined}
                    finalFocus={() => {
                      if (landed) {
                        const handle = document.querySelector<HTMLElement>(
                          `[data-drag-handle="${CSS.escape(landed.id)}"]`,
                        )
                        if (handle) return handle
                      }
                      return true
                    }}
                  >
                    <div className={s.sheetGrabber} aria-hidden="true" />
                    <Drawer.Content className={s.sheetContent}>
                      <Pool dnd={dnd} variant="sheet" />
                    </Drawer.Content>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.Root>
          </div>
        </section>

        <aside className={s.poolAside} aria-label="Tide pool">
          <Pool dnd={dnd} variant="aside" />
        </aside>
      </div>

      {drag?.mode === "pointer" && dragTask && (
        <div className={s.ghost} ref={dnd.ghostRef} aria-hidden="true">
          <div className={s.ghostInner} data-tag={dragTask.tag}>
            <span className={s.ghostTitle}>{dragTask.title}</span>
            <span className={s.ghostTime}>
              {target === null
                ? drag.target?.kind === "tray"
                  ? "Back to the tide pool"
                  : formatDurationShort(dragTask.durationMin)
                : formatSpan(target, target + dragTask.durationMin)}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

function Gap({
  slot,
  nowMin,
  preview,
}: {
  readonly slot: Extract<Slot, { kind: "gap" }>
  readonly nowMin: number | null
  readonly preview: { readonly task: Task; readonly minute: number } | null
}) {
  const shore = useShore()
  const length = slot.end - slot.start
  const height = gapHeight(length)
  const fraction = (minute: number) => clamp((minute - slot.start) / length, 0, 1)
  return (
    <li
      className={s.gap}
      data-slot-kind="gap"
      data-slot-start={slot.start}
      data-slot-end={slot.end}
      data-over={preview ? "" : undefined}
      style={{ "--h": `${height}px` } as CSSProperties}
    >
      <span className={s.railTime} aria-hidden="true">
        {formatClock(slot.start)}
      </span>
      <div className={s.water}>
        <p className={s.gapLabel}>
          <span className={s.gapTitle}>Open water · {formatDuration(length)}</span>
          <span className={s.gapSpan}>{formatSpan(slot.start, slot.end)}</span>
        </p>
        <button
          type="button"
          className={s.gapAdd}
          onClick={() => shore.openEditor(null, slot.start)}
          aria-label={`Add a task at ${formatClock(slot.start)}`}
        >
          <IconPlus size={18} aria-hidden="true" />
        </button>
        {preview && (
          <div
            className={s.preview}
            data-drag-preview=""
            data-tag={preview.task.tag}
            style={
              {
                "--top": fraction(preview.minute),
                "--size": Math.min(preview.task.durationMin / length, 1 - fraction(preview.minute)),
              } as CSSProperties
            }
          >
            <span className={s.previewTitle}>{preview.task.title}</span>
            <span className={s.previewTime}>
              {formatSpan(preview.minute, preview.minute + preview.task.durationMin)}
            </span>
          </div>
        )}
        {nowMin !== null && <NowLine at={fraction(nowMin)} minute={nowMin} />}
      </div>
    </li>
  )
}

function NowLine({
  at,
  minute,
  inCard = false,
}: {
  readonly at: number
  readonly minute: number
  readonly inCard?: boolean
}) {
  return (
    <div
      className={s.nowLine}
      data-in-card={inCard ? "" : undefined}
      style={{ "--at": at } as CSSProperties}
    >
      <span className={s.nowLabel}>
        {inCard ? <span className={s.srOnly}>Now </span> : "Now "}
        {formatClock(minute)}
      </span>
    </div>
  )
}

function TaskCard({
  task,
  dnd,
  now,
  nowMin,
  previewMinute,
  landedKey,
}: {
  readonly task: Task
  readonly dnd: ScheduleDrag
  readonly now: number | null
  readonly nowMin: number | null
  readonly previewMinute: number | null
  readonly landedKey: number | null
}) {
  const tide = useTide()
  const focusActions = useFocusActions()
  const start = task.startMin ?? DAY_START
  const end = start + task.durationMin
  const inFocus = tide.focus?.taskId === task.id
  const isRunning = inFocus && tide.focus?.status === "running"
  const progress = taskProgress(task, tide.focus, now)
  const focusedMin = Math.round(taskFocusedMs(task, tide.focus, now) / 60_000)
  const segments = tide.segments.filter((segment) => segment.taskId === task.id)
  const dragging = dnd.drag?.taskId === task.id
  const minHeight = Math.round(clamp(84 + task.durationMin * 0.35, 84, 150))

  return (
    <li
      className={s.slotTask}
      data-slot-kind="task"
      data-slot-start={start}
      data-slot-end={end}
      data-task-id={task.id}
    >
      <span className={s.railDot} data-tag={task.tag} aria-hidden="true" />
      <div className={s.cardWrap}>
        <article
          className={s.card}
          data-tag={task.tag}
          data-done={task.done ? "" : undefined}
          data-focus={inFocus ? "" : undefined}
          data-running={isRunning ? "" : undefined}
          data-dragging={dragging ? "" : undefined}
          data-drag-preview={previewMinute !== null ? "" : undefined}
          aria-labelledby={`card-${task.id}`}
          style={{ "--fill": progress, minHeight } as CSSProperties}
          {...dnd.getCardPointerProps(task)}
        >
          <div className={s.fill} aria-hidden="true" />
          {landedKey !== null && <span key={landedKey} className={s.ripple} aria-hidden="true" />}
          <button
            type="button"
            className={s.grip}
            aria-label={`Move ${task.title}`}
            {...dnd.getHandleProps(task)}
          >
            <IconGripVertical size={18} aria-hidden="true" />
          </button>
          <Checkbox.Root
            className={s.check}
            checked={task.done}
            onCheckedChange={() => {
              tide.toggleDone(task.id)
              tide.announce(task.done ? `${task.title} reopened.` : `${task.title} done.`)
            }}
            aria-label={`Done: ${task.title}`}
          >
            <Checkbox.Indicator className={s.checkMark}>
              <IconCheck size={16} stroke={3} aria-hidden="true" />
            </Checkbox.Indicator>
          </Checkbox.Root>
          <div className={s.cardBody}>
            <p className={s.cardTime}>
              <time>{formatSpan(start, end)}</time>
              <span aria-hidden="true"> · </span>
              <span>{formatDuration(task.durationMin)}</span>
            </p>
            <h3 className={s.cardTitle} id={`card-${task.id}`}>
              {task.title}
            </h3>
            {task.notes && <p className={s.cardNotes}>{task.notes}</p>}
            <p className={s.cardMeta}>
              <span className={s.tagChip} data-tag={task.tag}>
                {TAG_LABEL[task.tag]}
              </span>
              {focusedMin > 0 && (
                <span className={s.focusedNote}>
                  {formatDuration(focusedMin)} of {formatDuration(task.durationMin)} focused
                </span>
              )}
            </p>
          </div>
          <div className={s.cardActions}>
            <button
              type="button"
              className={s.playButton}
              data-active={isRunning ? "" : undefined}
              onClick={() => {
                if (isRunning) focusActions.pause()
                else if (inFocus) focusActions.resume()
                else focusActions.start(task)
              }}
              aria-label={
                isRunning
                  ? `Pause focus on ${task.title}`
                  : inFocus
                    ? `Resume focus on ${task.title}`
                    : `Start focus on ${task.title}`
              }
            >
              {isRunning ? (
                <IconPlayerPauseFilled size={18} aria-hidden="true" />
              ) : (
                <IconPlayerPlayFilled size={18} aria-hidden="true" />
              )}
            </button>
            <TaskMenu task={task} />
          </div>
          {previewMinute !== null && (
            <span className={s.overlapBadge}>Drop at {formatClock(previewMinute)} · overlaps</span>
          )}
        </article>
        {nowMin !== null && (
          <NowLine at={clamp((nowMin - start) / task.durationMin, 0, 1)} minute={nowMin} inCard />
        )}
      </div>
      {(segments.length > 0 || inFocus) && (
        <ul className={s.pills} aria-label={`Focus sessions for ${task.title}`}>
          {segments.map((segment: FocusSegment) => (
            <li key={`${segment.startMin}`} className={s.pill2}>
              Focused {formatSpan(segment.startMin, segment.endMin)}
            </li>
          ))}
          {inFocus && tide.focus?.status === "running" && tide.focus.segmentStartMin !== null && (
            <li className={s.pill2} data-live="">
              <span className={s.liveDot} aria-hidden="true" />
              Focusing since {formatClock(tide.focus.segmentStartMin)}
            </li>
          )}
          {inFocus && tide.focus?.status === "paused" && (
            <li className={s.pill2} data-paused="">
              Paused · {formatTimer(taskRemainingMs(task, tide.focus, now))} left
            </li>
          )}
        </ul>
      )}
    </li>
  )
}

/** The unscheduled tasks, as pebbles to drag onto the day. */
function Pool({
  dnd,
  variant,
}: {
  readonly dnd: ScheduleDrag
  readonly variant: "sheet" | "aside"
}) {
  const tide = useTide()
  const shore = useShore()
  const focusActions = useFocusActions()
  const over = dnd.drag?.target?.kind === "tray"
  const Title = variant === "sheet" ? Drawer.Title : "h2"
  const moving = dnd.drag?.mode === "keyboard" ? tide.getTask(dnd.drag.taskId) : undefined

  return (
    <div
      className={s.pool}
      data-variant={variant}
      data-pool-zone={variant === "aside" ? "" : undefined}
      data-over={over ? "" : undefined}
    >
      <div className={s.poolHead}>
        <div>
          <Title className={s.poolTitle}>Tide pool</Title>
          <p className={s.poolLead}>
            {variant === "sheet" && moving
              ? `Moving “${moving.title}”: arrows choose a time, Enter drops.`
              : tide.unscheduled.length === 0
                ? "Empty. Every task has found its place."
                : `${tide.unscheduled.length} waiting. Drag one into open water.`}
          </p>
        </div>
        <button
          type="button"
          className={s.iconButtonSoft}
          onClick={() => shore.openEditor(null)}
          aria-label="Add a task to the tide pool"
        >
          <IconPlus size={20} aria-hidden="true" />
        </button>
      </div>
      <ul className={s.pebbles} data-base-ui-swipe-ignore="">
        {tide.unscheduled.map((task, index) => (
          <li key={task.id} style={{ "--i": index } as CSSProperties}>
            <div
              className={s.pebble}
              data-tag={task.tag}
              data-dragging={dnd.drag?.taskId === task.id ? "" : undefined}
              {...dnd.getCardPointerProps(task)}
            >
              <button
                type="button"
                className={s.grip}
                aria-label={`Move ${task.title} onto the day`}
                {...dnd.getHandleProps(task)}
              >
                <IconGripVertical size={18} aria-hidden="true" />
              </button>
              <div className={s.pebbleBody}>
                <h3 className={s.pebbleTitle}>{task.title}</h3>
                <p className={s.pebbleMeta}>
                  <span className={s.chipDotInline} data-tag={task.tag} aria-hidden="true" />
                  {TAG_LABEL[task.tag]} · {formatDuration(task.durationMin)}
                </p>
              </div>
              <button
                type="button"
                className={s.iconButton}
                onClick={() => focusActions.start(task)}
                aria-label={`Start focus on ${task.title} now`}
              >
                <IconPlayerPlayFilled size={18} aria-hidden="true" />
              </button>
              <TaskMenu task={task} />
            </div>
          </li>
        ))}
      </ul>
      {over && <p className={s.poolDrop}>Release to return it to the pool</p>}
    </div>
  )
}

/** A compact player for the running focus session, docked under the agenda. */
function FocusCapsule({ now }: { readonly now: number | null }) {
  const tide = useTide()
  const shore = useShore()
  const focusActions = useFocusActions()
  const focus = tide.focus
  const task = focus ? tide.getTask(focus.taskId) : undefined
  if (!focus || !task) return <div className={s.capsuleSpacer} />
  const remaining = taskRemainingMs(task, focus, now)
  const running = focus.status === "running"
  return (
    <section
      className={s.capsule}
      aria-label="Focus session"
      data-running={running ? "" : undefined}
    >
      <span
        className={s.capsuleWave}
        aria-hidden="true"
        style={{ "--fill": taskProgress(task, focus, now) } as CSSProperties}
      />
      <div className={s.capsuleText}>
        <span className={s.capsuleTitle}>{task.title}</span>
        <span className={s.capsuleTime}>
          {now === null
            ? "--:--"
            : remaining >= 0
              ? `${formatTimer(remaining)} left`
              : `${formatTimer(-remaining)} over`}
          {running ? "" : " · paused"}
        </span>
      </div>
      <button
        type="button"
        className={s.capsuleButton}
        onClick={running ? focusActions.pause : focusActions.resume}
        aria-label={running ? "Pause focus" : "Resume focus"}
      >
        {running ? (
          <IconPlayerPauseFilled size={18} aria-hidden="true" />
        ) : (
          <IconPlayerPlayFilled size={18} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        className={s.capsuleButton}
        onClick={focusActions.stop}
        aria-label="Stop focus"
      >
        <IconPlayerStopFilled size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={s.capsuleButton}
        onClick={() => shore.goTo("focus")}
        aria-label="Open the focus view"
      >
        <IconArrowUpRight size={18} aria-hidden="true" />
      </button>
    </section>
  )
}
