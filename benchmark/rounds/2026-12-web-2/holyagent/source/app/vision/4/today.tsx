"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import {
  IconArrowBackUp,
  IconCalendarPlus,
  IconCheck,
  IconFocus2,
  IconGripVertical,
  IconPencil,
  IconPlayerPlayFilled,
  IconSparkles,
  IconTrash,
  IconArrowsMove,
} from "@tabler/icons-react"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"

import { DAY_END_MIN, DAY_START_MIN, SNAP_MIN, TAG_LABELS, type Task } from "../../_tide/data"
import { useKeyboardPlacement, usePointerDrag } from "../../_tide/drag"
import { useNow } from "../../_tide/hooks"
import { layoutLanes, taskProgress, type LaidOutTask, type Tide } from "../../_tide/store"
import {
  formatClock,
  formatDuration,
  hoursBetween,
  minuteOfDay,
  placeStart,
  speakDuration,
} from "../../_tide/time"
import { ActionMenu, IconButton, TagIcon, formatRange, type MenuAction } from "./parts"

import s from "./today.module.css"
import ui from "./ui.module.css"

/** Pixels a minute takes on the rail: a task is as tall as it is long. */
const PPM = 2.5
/** Room above the first hour and below the last one, so their dots are not clipped. */
const PAD = 28
const DAY_MIN = DAY_END_MIN - DAY_START_MIN
const RAIL_HEIGHT = DAY_MIN * PPM + PAD * 2

const railY = (minute: number) => PAD + (minute - DAY_START_MIN) * PPM

/** A steady tilt per sticker, so stickers look hand-placed without moving between renders. */
function tiltOf(id: string): number {
  let sum = 0
  for (const char of id) sum += char.charCodeAt(0)
  return ((sum % 5) - 2) * 1.1
}

function speakRange(start: number, durationMin: number): string {
  return `${formatClock(start)} to ${formatClock(start + durationMin)}`
}

interface TodayScreenProps {
  readonly tide: Tide
  readonly announce: (message: string) => void
  readonly popId: string | null
  readonly onPop: (id: string) => void
  readonly onPopDone: () => void
  readonly onEdit: (id: string) => void
  readonly onRemove: (id: string) => void
  readonly onFocus: (id: string) => void
  readonly onOpenFocus: () => void
}

interface PointerSpot {
  readonly x: number
  readonly y: number
  readonly grabY: number
  readonly taskId: string
}

function TodayDate() {
  const now = useNow()
  const text =
    now === null
      ? " "
      : new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long" }).format(
          now,
        )
  return <p className={s.date}>{text}</p>
}

/** The elapsed part of the rail, the hour dots and the now marker: everything that follows the clock. */
function RailClock() {
  const now = useNow()
  const nowMin = now === null ? null : minuteOfDay(now)
  const inDay = nowMin !== null && nowMin >= DAY_START_MIN && nowMin <= DAY_END_MIN
  const elapsed = nowMin === null ? 0 : Math.min(1, Math.max(0, (nowMin - DAY_START_MIN) / DAY_MIN))
  const hours = hoursBetween()
  return (
    <>
      <div className={s.track} aria-hidden="true">
        <div className={s.trackFill} style={{ transform: `scaleY(${elapsed})` }} />
      </div>
      <div className={s.hours} aria-hidden="true">
        {hours.map((hour) => {
          const near = inDay && Math.abs(hour - (nowMin ?? 0)) * PPM < 22
          return (
            <div key={hour} className={s.hour} style={{ top: railY(hour) }}>
              <span className={s.hourLabel} data-hidden={near ? "" : undefined}>
                {formatClock(hour)}
              </span>
              <span
                className={s.hourDot}
                data-past={nowMin !== null && hour <= nowMin ? "" : undefined}
              />
            </div>
          )
        })}
        {hours.slice(0, -1).map((hour) => (
          <span key={hour} className={s.halfDot} style={{ top: railY(hour + 30) }} />
        ))}
      </div>
      {inDay ? (
        <div
          className={s.now}
          style={{ transform: `translateY(${railY(nowMin)}px)` }}
          aria-hidden="true"
        >
          <span className={s.nowLabel}>{formatClock(nowMin)}</span>
          <span className={s.nowDot} />
          <span className={s.nowLine} />
        </div>
      ) : null}
    </>
  )
}

/** The part of a pebble already focused on, which grows live while its timer runs. */
function PebbleFill({ task, timer }: { readonly task: Task; readonly timer: Tide["timer"] }) {
  const now = useNow()
  const progress = taskProgress(task, timer, now)
  if (progress <= 0) return null
  return (
    <span
      className={s.fill}
      aria-hidden="true"
      style={{ "--progress": progress } as CSSProperties}
    />
  )
}

interface PebbleCardProps {
  readonly laid: LaidOutTask
  readonly tide: Tide
  readonly active: boolean
  readonly dragging: boolean
  readonly popping: boolean
  readonly onPopDone: () => void
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>, taskId: string) => void
  readonly onEdit: (id: string) => void
  readonly onFocus: (id: string) => void
  readonly onOpenFocus: () => void
  readonly onToggle: (task: Task) => void
  readonly actions: readonly MenuAction[]
}

/** A task on the rail: sized by its length, with a check, its name, a focus button and a menu. */
function PebbleCard({
  laid,
  tide,
  active,
  dragging,
  popping,
  onPopDone,
  onPointerDown,
  onEdit,
  onFocus,
  onOpenFocus,
  onToggle,
  actions,
}: PebbleCardProps) {
  const { task, start, lane, lanes } = laid
  const progress = taskProgress(task, tide.timer, null)
  const height = task.durationMin * PPM
  const size = height < 54 ? "compact" : height < 130 ? "regular" : "tall"
  const style = {
    "--start": start,
    "--dur": task.durationMin,
    "--lane": lane,
    "--lanes": lanes,
  } as CSSProperties
  return (
    <li className={s.slot} style={style}>
      <div
        className={s.pebble}
        data-tag={task.tag}
        data-size={size}
        data-done={task.done ? "" : undefined}
        data-active={active ? "" : undefined}
        data-dragging={dragging ? "" : undefined}
        data-pop={popping ? "" : undefined}
        onAnimationEnd={onPopDone}
        onPointerDown={(event) => onPointerDown(event, task.id)}
      >
        <PebbleFill task={task} timer={tide.timer} />
        <span className={s.grip} data-grip="" aria-hidden="true">
          <IconGripVertical size={18} stroke={2.5} />
        </span>
        <Checkbox.Root
          className={s.check}
          data-nodrag=""
          checked={task.done}
          onCheckedChange={() => onToggle(task)}
          aria-label={`Mark ${task.title} done`}
        >
          <Checkbox.Indicator className={s.checkMark}>
            <IconCheck size={18} stroke={3.5} aria-hidden="true" />
          </Checkbox.Indicator>
        </Checkbox.Root>
        <button
          type="button"
          className={s.main}
          data-task-main={task.id}
          onClick={() => onEdit(task.id)}
        >
          <span className={s.title}>{task.title}</span>
          <span className={s.meta} aria-hidden="true">
            <span className={`${ui.pixel} ${s.time}`}>
              {size === "compact" ? formatClock(start) : formatRange(start, task.durationMin)}
            </span>
            <span className={s.tagMark}>
              <TagIcon tag={task.tag} size={14} />
            </span>
            <span className={`${ui.pixel} ${s.length}`}>{formatDuration(task.durationMin)}</span>
          </span>
          {size === "tall" && task.notes !== "" ? (
            <span className={s.notes} aria-hidden="true">
              {task.notes}
            </span>
          ) : null}
          <span className={ui.srOnly}>
            , {speakRange(start, task.durationMin)}, {speakDuration(task.durationMin)},{" "}
            {TAG_LABELS[task.tag]}
            {progress > 0 ? `, ${Math.round(progress * 100)} percent focused` : ""}
            {active ? ", focus in progress" : ""}, edit details
          </span>
        </button>
        <span className={s.actions} data-nodrag="">
          <IconButton
            label={
              active ? `Open the focus timer for ${task.title}` : `Start focus on ${task.title}`
            }
            className={`${ui.round} ${ui.tiny} ${ui.onTag} ${s.actionButton}`}
            onClick={() => (active ? onOpenFocus() : onFocus(task.id))}
          >
            {active ? (
              <IconFocus2 size={18} stroke={2.5} aria-hidden="true" />
            ) : (
              <IconPlayerPlayFilled size={16} aria-hidden="true" />
            )}
          </IconButton>
          <ActionMenu
            label={`More actions for ${task.title}`}
            actions={actions}
            className={`${ui.round} ${ui.tiny} ${ui.onTag} ${s.actionButton}`}
          />
        </span>
      </div>
    </li>
  )
}

interface StickerProps {
  readonly task: Task
  readonly dragging: boolean
  readonly popping: boolean
  readonly onPopDone: () => void
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>, taskId: string) => void
  readonly onEdit: (id: string) => void
  readonly onPlace: (task: Task) => void
  readonly actions: readonly MenuAction[]
}

/** An unscheduled task: a die-cut sticker in the tray, to drag onto the rail. */
function Sticker({
  task,
  dragging,
  popping,
  onPopDone,
  onPointerDown,
  onEdit,
  onPlace,
  actions,
}: StickerProps) {
  return (
    <li className={s.stickerSlot}>
      <div
        className={s.sticker}
        data-tag={task.tag}
        data-done={task.done ? "" : undefined}
        data-dragging={dragging ? "" : undefined}
        data-pop={popping ? "" : undefined}
        style={{ "--tilt": `${tiltOf(task.id)}deg` } as CSSProperties}
        onAnimationEnd={onPopDone}
        onPointerDown={(event) => onPointerDown(event, task.id)}
      >
        <button
          type="button"
          className={s.stickerMain}
          data-task-main={task.id}
          onClick={() => onEdit(task.id)}
        >
          <span className={s.stickerTitle}>
            <span className={s.stickerTag}>
              <TagIcon tag={task.tag} size={14} />
            </span>
            {task.title}
          </span>
          <span className={`${ui.pixel} ${s.stickerLength}`} aria-hidden="true">
            {formatDuration(task.durationMin)}
          </span>
          <span className={ui.srOnly}>
            , {speakDuration(task.durationMin)}, {TAG_LABELS[task.tag]}
            {task.done ? ", done" : ""}, edit details
          </span>
        </button>
        <span className={s.stickerActions} data-nodrag="">
          <IconButton
            label={`Place ${task.title} on the rail`}
            className={`${ui.round} ${ui.tiny} ${ui.onTag}`}
            onClick={() => onPlace(task)}
          >
            <IconCalendarPlus size={18} stroke={2.5} aria-hidden="true" />
          </IconButton>
          <ActionMenu
            label={`More actions for ${task.title}`}
            actions={actions}
            className={`${ui.round} ${ui.tiny} ${ui.onTag}`}
          />
        </span>
      </div>
    </li>
  )
}

export function TodayScreen({
  tide,
  announce,
  popId,
  onPop,
  onPopDone,
  onEdit,
  onRemove,
  onFocus,
  onOpenFocus,
}: TodayScreenProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const trayRef = useRef<HTMLElement>(null)
  const ghostRef = useRef<HTMLInputElement>(null)
  const pointerRef = useRef<PointerSpot | null>(null)
  const [dropMinute, setDropMinute] = useState<number | null>(null)
  const [focusRequest, setFocusRequest] = useState<{
    readonly id: string
    readonly n: number
  } | null>(null)

  const taskById = (id: string) => tide.tasks.find((task) => task.id === id)

  /** The start minute a task would get if released at a point, or null off the rail. */
  const minuteAt = (x: number, y: number, taskId: string, grabY: number): number | null => {
    const rail = railRef.current
    const task = taskById(taskId)
    if (rail === null || task === undefined) return null
    const box = rail.getBoundingClientRect()
    if (box.width === 0) return null
    const tray = trayRef.current?.getBoundingClientRect()
    if (
      tray !== undefined &&
      x >= tray.left &&
      x <= tray.right &&
      y >= tray.top &&
      y <= tray.bottom
    ) {
      return null
    }
    if (x < box.left - 24 || x > box.right + 24 || y < box.top || y > box.bottom) return null
    // A pebble keeps the spot it was grabbed at; a sticker lands by its top edge, near the finger.
    const offset = task.start === null ? Math.min(grabY, 18) : grabY
    return placeStart(DAY_START_MIN + (y - offset - box.top - PAD) / PPM, task.durationMin)
  }

  const overTray = (x: number, y: number): boolean => {
    const tray = trayRef.current?.getBoundingClientRect()
    return (
      tray !== undefined && x >= tray.left && x <= tray.right && y >= tray.top && y <= tray.bottom
    )
  }

  const finishDrop = (taskId: string) => {
    const spot = pointerRef.current
    pointerRef.current = null
    const task = taskById(taskId)
    if (spot === null || task === undefined) return
    const minute = minuteAt(spot.x, spot.y, taskId, spot.grabY)
    if (minute !== null) {
      tide.schedule(taskId, minute)
      onPop(taskId)
      announce(`Placed ${task.title}, ${speakRange(minute, task.durationMin)}.`)
    } else if (task.start !== null && overTray(spot.x, spot.y)) {
      tide.unschedule(taskId)
      onPop(taskId)
      announce(`${task.title} is back in the sticker tray.`)
    }
  }

  const { drag, dragHandleProps } = usePointerDrag({
    resolve: (point) => {
      pointerRef.current = { x: point.x, y: point.y, grabY: point.grabY, taskId: point.taskId }
      return minuteAt(point.x, point.y, point.taskId, point.grabY)
    },
    onDrop: (taskId) => finishDrop(taskId),
  })

  // While a drag runs: follow the rail under the finger, and scroll the page near its edges.
  const latest = useRef({ minuteAt, autoScroll: () => {} })
  useEffect(() => {
    latest.current = {
      minuteAt,
      autoScroll: () => {
        const spot = pointerRef.current
        if (spot === null) return
        const phone = window.innerWidth < 900
        const trayBottom = trayRef.current?.getBoundingClientRect().bottom ?? 0
        const top = phone ? Math.max(0, trayBottom) : 0
        const bottom = window.innerHeight - (phone ? 96 : 0)
        const zone = 72
        let dy = 0
        if (spot.y < top + zone) dy = -Math.min(1, (top + zone - spot.y) / zone) * 16
        else if (spot.y > bottom - zone) dy = Math.min(1, (spot.y - (bottom - zone)) / zone) * 16
        if (dy !== 0) window.scrollBy({ top: dy, behavior: "instant" })
      },
    }
  })
  const isDragging = drag !== null
  useEffect(() => {
    if (!isDragging) return
    let frame = 0
    const step = () => {
      latest.current.autoScroll()
      const spot = pointerRef.current
      setDropMinute(
        spot === null ? null : latest.current.minuteAt(spot.x, spot.y, spot.taskId, spot.grabY),
      )
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [isDragging])

  const onCardPointerDown = (event: ReactPointerEvent<HTMLElement>, taskId: string) => {
    const target = event.target as HTMLElement
    if (target.closest("[data-nodrag]") !== null) return
    // On touch only the grip drags, so a finger on the rest of a pebble still scrolls the page.
    if (
      event.pointerType === "touch" &&
      target.closest("[data-grip]") === null &&
      taskById(taskId)?.start !== null
    ) {
      return
    }
    dragHandleProps(taskId).onPointerDown(event)
  }

  // Keyboard alternative to dragging: a slider on the rail that arrow keys move.
  const placing = useKeyboardPlacement({
    durationOf: (id) => taskById(id)?.durationMin ?? 30,
    onCommit: (id, minute) => {
      tide.schedule(id, minute)
      onPop(id)
      setFocusRequest((previous) => ({ id, n: (previous?.n ?? 0) + 1 }))
    },
    announce,
    describe: (id, minute) => {
      const task = taskById(id)
      return task === undefined ? "task" : `${task.title}, ${speakRange(minute, task.durationMin)}`
    },
  })
  const placingId = placing.placement?.taskId ?? null
  const placingMinute = placing.placement?.minute ?? null

  useEffect(() => {
    if (placingId !== null) ghostRef.current?.focus({ preventScroll: true })
  }, [placingId])
  useEffect(() => {
    if (placingMinute !== null)
      ghostRef.current?.scrollIntoView({ block: "nearest", behavior: "instant" })
  }, [placingMinute])
  useEffect(() => {
    if (focusRequest === null) return
    rootRef.current
      ?.querySelector<HTMLElement>(`[data-task-main="${CSS.escape(focusRequest.id)}"]`)
      ?.focus()
  }, [focusRequest])

  // A press outside the placement slider drops the placement, like clicking away from a menu.
  const cancelRef = useRef(placing.cancel)
  useEffect(() => {
    cancelRef.current = placing.cancel
  })
  useEffect(() => {
    if (placingId === null) return
    const away = (event: PointerEvent) => {
      if (!ghostRef.current?.contains(event.target as Node)) cancelRef.current()
    }
    window.addEventListener("pointerdown", away, true)
    return () => window.removeEventListener("pointerdown", away, true)
  }, [placingId])

  const beginPlacement = (task: Task) => {
    const nowMin = minuteOfDay(Date.now())
    const fits = nowMin >= DAY_START_MIN && nowMin < DAY_END_MIN - task.durationMin
    placing.begin(task.id, task.start ?? (fits ? Math.ceil(nowMin / SNAP_MIN) * SNAP_MIN : 9 * 60))
  }

  const onGhostKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const current = placing.placement
    if (current === null) return
    if (event.key === "Tab") {
      // Leave the slider where the task is, so Tab carries on from there.
      rootRef.current
        ?.querySelector<HTMLElement>(`[data-task-main="${CSS.escape(current.taskId)}"]`)
        ?.focus()
    }
    const handled = placing.onKeyDown(event)
    if (handled && event.key === "Escape") {
      setFocusRequest((previous) => ({ id: current.taskId, n: (previous?.n ?? 0) + 1 }))
    }
  }

  const toggle = (task: Task) => {
    tide.toggleDone(task.id)
    announce(task.done ? `${task.title} marked not done.` : `${task.title} marked done.`)
  }

  const pebbleActions = (task: Task): MenuAction[] => [
    { id: "edit", label: "Edit details", icon: IconPencil, onSelect: () => onEdit(task.id) },
    {
      id: "move",
      label: "Move to another time",
      icon: IconArrowsMove,
      onSelect: () => beginPlacement(task),
    },
    {
      id: "tray",
      label: "Back to the tray",
      icon: IconArrowBackUp,
      onSelect: () => {
        tide.unschedule(task.id)
        onPop(task.id)
        announce(`${task.title} is back in the sticker tray.`)
      },
    },
    {
      id: "remove",
      label: "Remove",
      icon: IconTrash,
      danger: true,
      onSelect: () => onRemove(task.id),
    },
  ]

  const stickerActions = (task: Task): MenuAction[] => [
    { id: "edit", label: "Edit details", icon: IconPencil, onSelect: () => onEdit(task.id) },
    {
      id: "done",
      label: task.done ? "Mark not done" : "Mark done",
      icon: IconCheck,
      onSelect: () => toggle(task),
    },
    {
      id: "focus",
      label: "Start focus now",
      icon: IconPlayerPlayFilled,
      onSelect: () => onFocus(task.id),
    },
    {
      id: "remove",
      label: "Remove",
      icon: IconTrash,
      danger: true,
      onSelect: () => onRemove(task.id),
    },
  ]

  const laid = layoutLanes(tide.scheduled)
  const doneCount = tide.tasks.filter((task) => task.done).length
  const plannedMin = tide.tasks.reduce((sum, task) => sum + task.durationMin, 0)
  const dragTask = drag === null ? undefined : taskById(drag.taskId)
  const placingTask = placingId === null ? undefined : taskById(placingId)
  const previewTask = dragTask !== undefined && dropMinute !== null ? dragTask : undefined

  // Open the day near the current time, once, before the first paint.
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current) return
    opened.current = true
    const rail = railRef.current
    if (rail === null) return
    const nowMin = minuteOfDay(Date.now())
    if (nowMin < DAY_START_MIN || nowMin > DAY_END_MIN) return
    const target = Math.max(
      0,
      rail.getBoundingClientRect().top + window.scrollY + railY(nowMin) - window.innerHeight * 0.4,
    )
    window.scrollTo({ top: target, behavior: "instant" })
    // Arriving by a link, the router scrolls to the top once more after this; scroll again then.
    requestAnimationFrame(() => {
      if (window.scrollY < 8 && target > 8) window.scrollTo({ top: target, behavior: "instant" })
    })
  }, [])

  return (
    <div className={s.today} ref={rootRef}>
      <header className={s.head}>
        <div>
          <TodayDate />
          <h1 className={s.heading}>Today</h1>
        </div>
        <p className={s.tally}>
          <span className={`${ui.pixel} ${s.tallyNumber}`}>
            {doneCount}/{tide.tasks.length}
          </span>
          <span className={s.tallyLabel}>done, {formatDuration(plannedMin)} planned</span>
        </p>
      </header>

      <div className={s.board}>
        <section
          className={s.tray}
          ref={trayRef}
          aria-labelledby="tray-heading"
          data-drop={dragTask !== undefined && dragTask.start !== null ? "" : undefined}
        >
          <div className={s.trayHead}>
            <h2 className={s.trayTitle} id="tray-heading">
              Sticker tray
            </h2>
            <span className={`${ui.pixel} ${s.trayCount}`}>{tide.unscheduled.length}</span>
          </div>
          {tide.unscheduled.length === 0 ? (
            <p className={s.trayEmpty}>
              <IconSparkles size={20} stroke={2.5} aria-hidden="true" />
              Every sticker is on the rail. Add a task to fill the tray.
            </p>
          ) : (
            <ul className={s.stickers}>
              {tide.unscheduled.map((task) => (
                <Sticker
                  key={task.id}
                  task={task}
                  dragging={drag?.taskId === task.id}
                  popping={popId === task.id}
                  onPopDone={onPopDone}
                  onPointerDown={onCardPointerDown}
                  onEdit={onEdit}
                  onPlace={beginPlacement}
                  actions={stickerActions(task)}
                />
              ))}
            </ul>
          )}
          <p className={s.trayHint}>Drag a sticker onto the rail, or press its calendar button.</p>
        </section>

        <section className={s.railSection} aria-label="Timeline">
          <div
            className={s.rail}
            ref={railRef}
            style={
              {
                height: RAIL_HEIGHT,
                "--ppm": `${PPM}px`,
                "--pad": `${PAD}px`,
                "--day-start": DAY_START_MIN,
              } as CSSProperties
            }
          >
            <RailClock />
            <ul className={s.pebbles}>
              {laid.map((item) => (
                <PebbleCard
                  key={item.task.id}
                  laid={item}
                  tide={tide}
                  active={tide.activeTask?.id === item.task.id}
                  dragging={drag?.taskId === item.task.id}
                  popping={popId === item.task.id}
                  onPopDone={onPopDone}
                  onPointerDown={onCardPointerDown}
                  onEdit={onEdit}
                  onFocus={onFocus}
                  onOpenFocus={onOpenFocus}
                  onToggle={toggle}
                  actions={pebbleActions(item.task)}
                />
              ))}
            </ul>

            {previewTask !== undefined && dropMinute !== null ? (
              <div
                className={s.preview}
                data-tag={previewTask.tag}
                aria-hidden="true"
                style={{
                  height: previewTask.durationMin * PPM,
                  transform: `translateY(${railY(dropMinute)}px)`,
                }}
              >
                <span className={`${ui.pixel} ${s.previewTime}`}>
                  {formatRange(dropMinute, previewTask.durationMin)}
                </span>
              </div>
            ) : null}

            {placing.placement !== null && placingTask !== undefined ? (
              <div
                className={s.placement}
                data-tag={placingTask.tag}
                style={{
                  height: placingTask.durationMin * PPM,
                  transform: `translateY(${railY(placing.placement.minute)}px)`,
                }}
              >
                <input
                  ref={ghostRef}
                  className={s.sliderInput}
                  type="range"
                  min={DAY_START_MIN}
                  max={DAY_END_MIN - placingTask.durationMin}
                  step={SNAP_MIN}
                  value={placing.placement.minute}
                  aria-orientation="vertical"
                  aria-label={`Start time for ${placingTask.title}`}
                  aria-valuetext={speakRange(placing.placement.minute, placingTask.durationMin)}
                  onChange={() => {}}
                  onKeyDown={onGhostKeyDown}
                />
                <div className={s.slider} aria-hidden="true">
                  <span className={`${ui.pixel} ${s.previewTime}`}>
                    {formatRange(placing.placement.minute, placingTask.durationMin)}
                  </span>
                </div>
                <p className={s.hint} aria-hidden="true">
                  Arrow keys move, Enter places, Esc cancels
                </p>
              </div>
            ) : null}
          </div>
        </section>
      </div>

      {drag !== null && dragTask !== undefined ? (
        <div
          className={s.ghost}
          data-tag={dragTask.tag}
          aria-hidden="true"
          style={{
            width: drag.width,
            height: drag.height,
            transform: `translate(${drag.x - drag.grabX}px, ${drag.y - drag.grabY}px)`,
          }}
        >
          <span className={s.ghostCard} data-over={dropMinute !== null ? "" : undefined}>
            <span className={s.ghostTitle}>
              <TagIcon tag={dragTask.tag} size={14} />
              {dragTask.title}
            </span>
            <span className={`${ui.pixel} ${s.ghostLength}`}>
              {formatDuration(dragTask.durationMin)}
            </span>
          </span>
        </div>
      ) : null}
    </div>
  )
}
