"use client"

import { Button } from "@base-ui/react/button"
import { IconChevronLeft, IconChevronRight, IconPlus } from "@tabler/icons-react"
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
} from "react"

import { announce } from "../../../lib/tide/announce"
import { DAY_MINUTES, QUARTER, type Task } from "../../../lib/tide/data"
import { usePointerDrag, type DragState } from "../../../lib/tide/drag"
import { clock24 } from "../../../lib/tide/format"
import {
  focusedMs,
  focusedShare,
  minuteOfDay,
  nearestFreeStart,
  overlaps,
  remainingMs,
  scheduledTasks,
  snapDuration,
  tide,
  unscheduledTasks,
  type TideState,
} from "../../../lib/tide/store"
import { Pebble, Stone } from "./Stone"
import { StonePanel } from "./StonePanel"
import { TaskDialog, type TaskValues } from "./TaskDialog"
import { TidePanel } from "./TidePanel"
import { cx, remainingWords, span, taskLabel } from "./util"

import s from "./shoreline.module.css"

/** Space at each end of the shore, in pixels (matches `--pad` in the CSS). */
const PAD = 40
/** Where the present sits across the visible shore. */
const NOW_AT = 0.38
/** Stones narrower than this carry their name on the sand beneath them. */
const INSIDE_MIN = 96

const SCALES = {
  wide: { hour: 170, stone: 68 },
  mid: { hour: 136, stone: 62 },
  narrow: { hour: 92, stone: 54 },
} as const
type ScaleKey = keyof typeof SCALES

const WIDE = "(min-width: 1024px)"
const MID = "(min-width: 640px)"

function subscribeScale(listener: () => void) {
  const queries = [window.matchMedia(WIDE), window.matchMedia(MID)]
  for (const query of queries) query.addEventListener("change", listener)
  return () => {
    for (const query of queries) query.removeEventListener("change", listener)
  }
}

function readScale(): ScaleKey {
  if (window.matchMedia(WIDE).matches) return "wide"
  if (window.matchMedia(MID).matches) return "mid"
  return "narrow"
}

/** The shore's scale, matching the `--hour` breakpoints in the CSS. */
function useScale() {
  return SCALES[useSyncExternalStore(subscribeScale, readScale, () => "wide" as const)]
}

const HOURS = Array.from({ length: 25 }, (_, hour) => hour)

interface Moving {
  readonly id: string
  readonly start: number
  /** Where it was before the move, or null if it came from above the waterline. */
  readonly from: number | null
}

interface Preview {
  readonly id: string
  readonly start: number | null
  readonly zone: "shore" | "lift" | null
}

interface TodayProps {
  readonly state: TideState | null
  readonly now: number | null
  readonly reduced: boolean
}

/** Today: the waiting stones above the waterline, the shore of the day, and the tide. */
export function Today({ state, now, reduced }: TodayProps) {
  const { hour, stone } = useScale()
  const ppm = hour / 60
  const tasks = state?.tasks ?? []
  const timer = state?.timer ?? null
  const scheduled = scheduledTasks(tasks)
  const waiting = unscheduledTasks(tasks)
  const nowMinute = state && now !== null ? minuteOfDay(now, state.dayStart) : null
  const time = now ?? 0

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [moving, setMoving] = useState<Moving | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [dialog, setDialog] = useState<{ open: boolean; id: string | null; session: number }>({
    open: false,
    id: null,
    session: 0,
  })
  const [settled, setSettled] = useState(false)

  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const waterline = useRef<HTMLDivElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const elements = useRef(new Map<string, HTMLButtonElement>())
  const movingRef = useRef<Moving | null>(null)
  const pointer = useRef<DragState<string> | null>(null)
  const centred = useRef<number | null>(null)

  const ready = state !== null
  const x = (minute: number) => PAD + minute * ppm

  // ------------------------------------------------------------------------------------------
  // The shore's scroll position

  function scrollShore(left: number, smooth = !reduced) {
    scroller.current?.scrollTo({ left: Math.max(0, left), behavior: smooth ? "smooth" : "auto" })
  }

  function centreOnNow(smooth = !reduced) {
    const element = scroller.current
    if (!element || !state) return
    const minute = minuteOfDay(Date.now(), state.dayStart)
    scrollShore(x(minute) - element.clientWidth * NOW_AT, smooth)
  }

  function ensureVisible(start: number, duration: number) {
    const element = scroller.current
    if (!element) return
    const left = x(start)
    const right = x(start + duration)
    const margin = Math.min(72, element.clientWidth * 0.12)
    if (left < element.scrollLeft + margin) scrollShore(left - margin)
    else if (right > element.scrollLeft + element.clientWidth - margin) {
      scrollShore(right - element.clientWidth + margin)
    }
  }

  const centreOnce = useEffectEvent(() => {
    if (centred.current === hour) return
    centred.current = hour
    centreOnNow(false)
  })

  useEffect(() => {
    if (ready) centreOnce()
  }, [ready, hour])

  // Let the first settling of the day play with a stagger, then settle instantly afterwards.
  useEffect(() => {
    if (!ready) return
    const timeout = setTimeout(() => setSettled(true), 1400)
    return () => clearTimeout(timeout)
  }, [ready])

  // When the tide covers a stone completely, the timer stops by itself: say so.
  const timerTaskId = timer?.taskId ?? null
  const lastTimerTask = useRef<string | null>(null)
  const onTimerChange = useEffectEvent((id: string | null) => {
    const previous = lastTimerTask.current
    lastTimerTask.current = id
    if (previous === null || id !== null) return
    const task = tasks.find((candidate) => candidate.id === previous)
    if (task && !task.done && task.focusedMs >= task.duration * 60_000) {
      announce(`${task.title} is fully under water. The tide has stopped.`)
    }
  })
  useEffect(() => onTimerChange(timerTaskId), [timerTaskId])

  // ------------------------------------------------------------------------------------------
  // Helpers

  const find = (id: string) => tasks.find((task) => task.id === id) ?? null

  function focusTask(id: string) {
    requestAnimationFrame(() => elements.current.get(id)?.focus())
  }

  function register(id: string, element: HTMLButtonElement | null) {
    if (element) elements.current.set(id, element)
    else elements.current.delete(id)
  }

  function select(id: string) {
    setSelectedId((current) => (current === id ? null : id))
  }

  function setOnShore(task: Task, start: number) {
    const wasWaiting = task.start === null
    tide.schedule(task.id, start)
    announce(`${task.title} set on the shore, ${span(start, task.duration)}.`)
    if (wasWaiting) focusTask(task.id)
  }

  // ------------------------------------------------------------------------------------------
  // Pointer dragging

  function previewFor(current: DragState<string>): Preview | null {
    const task = find(current.payload)
    const shore = scroller.current?.getBoundingClientRect()
    const trackBox = track.current?.getBoundingClientRect()
    const lift = waterline.current?.getBoundingClientRect()
    if (!task || !shore || !trackBox) return null
    if (current.y >= shore.top - 36 && current.y <= shore.bottom + 24) {
      const minuteAt = (clientX: number) => (clientX - trackBox.left - PAD) / ppm
      const desired =
        task.start === null
          ? minuteAt(current.x) - task.duration / 2
          : minuteAt(current.x - current.offsetX)
      return {
        id: task.id,
        start: nearestFreeStart(tasks, task.duration, desired, task.id),
        zone: "shore",
      }
    }
    if (task.start !== null && lift && current.y <= lift.bottom + 24) {
      return { id: task.id, start: null, zone: "lift" }
    }
    return { id: task.id, start: null, zone: null }
  }

  const { drag, bind } = usePointerDrag<string>({
    onMove(current) {
      pointer.current = current
      setPreview(previewFor(current))
    },
    onDrop(current) {
      pointer.current = null
      setPreview(null)
      const task = find(current.payload)
      const result = previewFor(current)
      if (!task || !result) return
      if (result.zone === "shore") {
        if (result.start === null) {
          announce(`There is no room left on the shore for ${task.title}.`)
          return
        }
        if (result.start === task.start) {
          announce(`${task.title} stays at ${span(task.start, task.duration)}.`)
          return
        }
        setSelectedId(task.id)
        setOnShore(task, result.start)
      } else if (result.zone === "lift") {
        tide.unschedule(task.id)
        announce(`${task.title} lifted above the waterline.`)
      }
    },
    onCancel() {
      pointer.current = null
      setPreview(null)
      announce("Move cancelled.")
    },
  })
  const dragging = drag !== null

  // Drift the shore when a dragged stone is held near either end of it.
  const edgeStep = useEffectEvent(() => {
    const current = pointer.current
    const element = scroller.current
    if (!current || !element) return
    const box = element.getBoundingClientRect()
    if (current.y < box.top - 60 || current.y > box.bottom + 40) return
    const edge = Math.min(80, box.width * 0.14)
    let speed = 0
    if (current.x < box.left + edge) speed = -((box.left + edge - current.x) / edge) * 12
    else if (current.x > box.right - edge) speed = ((current.x - (box.right - edge)) / edge) * 12
    if (speed === 0) return
    element.scrollLeft += speed
    setPreview(previewFor(current))
  })

  useEffect(() => {
    if (!dragging) return
    let frame = 0
    const loop = () => {
      edgeStep()
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [dragging])

  // ------------------------------------------------------------------------------------------
  // Keyboard moving

  function freeFrom(start: number, direction: 1 | -1, task: Task): number | null {
    let candidate = start
    while (candidate >= 0 && candidate + task.duration <= DAY_MINUTES) {
      if (!overlaps(tasks, candidate, task.duration, task.id)) return candidate
      candidate += direction * QUARTER
    }
    return null
  }

  function startMove(task: Task) {
    const origin =
      task.start ??
      nearestFreeStart(
        tasks,
        task.duration,
        nowMinute === null ? 9 * 60 : Math.ceil(nowMinute / QUARTER) * QUARTER,
        task.id,
      )
    if (origin === null) {
      announce(`There is no room left on the shore for ${task.title}.`)
      return
    }
    const next = { id: task.id, start: origin, from: task.start }
    movingRef.current = next
    setMoving(next)
    setSelectedId(task.id)
    ensureVisible(origin, task.duration)
    announce(
      `Moving ${task.title}, ${span(origin, task.duration)}. Left and right arrows move it by a quarter hour, with Shift by an hour. Enter sets it down, Escape cancels.`,
    )
    focusTask(task.id)
  }

  function endMove(commit: boolean) {
    const current = movingRef.current
    movingRef.current = null
    setMoving(null)
    if (!current) return
    const task = find(current.id)
    if (!task) return
    if (!commit) {
      announce(
        current.from === null
          ? `Move cancelled. ${task.title} stays above the waterline.`
          : `Move cancelled. ${task.title} stays at ${span(current.from, task.duration)}.`,
      )
      return
    }
    if (current.start === current.from) {
      announce(`${task.title} stays at ${span(current.start, task.duration)}.`)
      return
    }
    setOnShore(task, current.start)
  }

  function onTaskKeyDown(event: KeyboardEvent<HTMLButtonElement>, task: Task) {
    const current = movingRef.current
    if (current && current.id === task.id) {
      let next: number | null = current.start
      const step = event.shiftKey ? 60 : QUARTER
      switch (event.key) {
        case "ArrowLeft":
          next = freeFrom(Math.max(0, current.start - step), -1, task)
          break
        case "ArrowRight":
          next = freeFrom(Math.min(DAY_MINUTES - task.duration, current.start + step), 1, task)
          break
        case "Home":
          next = freeFrom(0, 1, task)
          break
        case "End":
          next = freeFrom(DAY_MINUTES - task.duration, -1, task)
          break
        case "Enter":
        case " ":
          event.preventDefault()
          endMove(true)
          return
        case "Escape":
          event.preventDefault()
          endMove(false)
          return
        case "Tab":
          endMove(false)
          return
        default:
          return
      }
      event.preventDefault()
      if (next === null || next === current.start) {
        announce(`${task.title} can go no further, ${span(current.start, task.duration)}.`)
        return
      }
      const moved = { ...current, start: next }
      movingRef.current = moved
      setMoving(moved)
      ensureVisible(next, task.duration)
      announce(`${task.title}, ${span(next, task.duration)}`)
      return
    }
    if (event.key === "m" || event.key === "M") {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      event.preventDefault()
      startMove(task)
    }
  }

  function onTaskBlur(_event: FocusEvent<HTMLButtonElement>, task: Task) {
    if (movingRef.current?.id === task.id) endMove(false)
  }

  // ------------------------------------------------------------------------------------------
  // Actions

  function start(task: Task) {
    const wasWaiting = task.start === null
    tide.startFocus(task.id)
    const at =
      task.start ??
      (state ? Math.floor(minuteOfDay(Date.now(), state.dayStart) / QUARTER) * QUARTER : null)
    if (at !== null) ensureVisible(at, task.duration)
    const left = remainingMs(
      { ...task, focusedMs: task.focusedMs >= task.duration * 60_000 ? 0 : task.focusedMs },
      null,
      Date.now(),
    )
    announce(
      `The tide is rising on ${task.title}${wasWaiting ? ", set on the shore now" : ""}. ${remainingWords(left)} left.`,
    )
  }

  function pause() {
    tide.pauseFocus()
    announce("The tide is paused.")
  }

  function resume() {
    tide.resumeFocus()
    announce("The tide is rising again.")
  }

  function stop() {
    const task = timer ? find(timer.taskId) : null
    tide.stopFocus()
    announce(task ? `The tide has stopped on ${task.title}.` : "The tide has stopped.")
  }

  function setDone(task: Task, done: boolean) {
    tide.setDone(task.id, done)
    announce(done ? `${task.title} is done.` : `${task.title} is no longer done.`)
  }

  function lift(task: Task) {
    tide.unschedule(task.id)
    announce(`${task.title} lifted above the waterline.`)
    focusTask(task.id)
  }

  function remove(task: Task) {
    tide.removeTask(task.id)
    setSelectedId(null)
    announce(`${task.title} removed.`)
    requestAnimationFrame(() => addButton.current?.focus())
  }

  function openDialog(id: string | null) {
    setDialog((current) => ({ open: true, id, session: current.session + 1 }))
  }

  function save(values: TaskValues) {
    const duration = snapDuration(values.duration)
    const editing = dialog.id ? find(dialog.id) : null
    if (!editing) {
      const at =
        values.start === null ? null : nearestFreeStart(tasks, duration, values.start, undefined)
      const id = tide.addTask({ title: values.title, duration, start: at })
      setSelectedId(id)
      announce(
        at === null
          ? `${values.title} added above the waterline.`
          : `${values.title} added to the shore, ${span(at, duration)}.`,
      )
      return
    }
    let at: number | null = null
    if (values.start !== null) {
      at = overlaps(tasks, values.start, duration, editing.id)
        ? nearestFreeStart(tasks, duration, values.start, editing.id)
        : values.start
    }
    tide.editTask(editing.id, { title: values.title, duration, start: at ?? editing.start })
    if (at === null && editing.start !== null) tide.unschedule(editing.id)
    announce(
      at === null
        ? `${values.title} saved, waiting above the waterline.`
        : `${values.title} saved, ${span(at, duration)}.`,
    )
  }

  // ------------------------------------------------------------------------------------------
  // Layout of the shore

  // Names of narrow stones lie on the sand beneath them, in two loose lanes that never collide.
  const labels = new Map<string, { lane: number; maxWidth: number; left: number }>()
  {
    const last: ({ lane: number; maxWidth: number; left: number } | undefined)[] = [
      undefined,
      undefined,
    ]
    const end = (lane: number) => {
      const entry = last[lane]
      return entry ? entry.left + entry.maxWidth + 12 : -Infinity
    }
    const ordered = scheduled
      .map((task) => ({ task, start: moving?.id === task.id ? moving.start : task.start }))
      .toSorted((a, b) => a.start - b.start)
    for (const { task, start } of ordered) {
      if (task.duration * ppm >= INSIDE_MIN) continue
      const left = x(start)
      const lane = end(0) <= left ? 0 : end(1) <= left ? 1 : end(0) <= end(1) ? 0 : 1
      const previous = last[lane]
      if (previous)
        previous.maxWidth = Math.max(32, Math.min(previous.maxWidth, left - previous.left - 12))
      const entry = { lane, left, maxWidth: Math.min(200, task.title.length * 7.6 + 6) }
      last[lane] = entry
      labels.set(task.id, entry)
    }
  }

  const keysId = "shore-keys"
  const selected = selectedId ? find(selectedId) : null
  const focusTaskNow = timer ? find(timer.taskId) : null
  const suggestion =
    nowMinute === null
      ? null
      : (scheduled.find(
          (task) => !task.done && task.start + task.duration > nowMinute && task.start <= nowMinute,
        ) ??
        scheduled.find((task) => !task.done && task.start > nowMinute) ??
        null)

  const footprint =
    preview && preview.zone === "shore" && preview.start !== null
      ? { task: find(preview.id), start: preview.start }
      : moving && moving.from === null
        ? { task: find(moving.id), start: moving.start }
        : null
  const ghostTask = drag ? find(drag.payload) : null
  const liftHover = preview?.zone === "lift"

  function common(task: Task) {
    return {
      task,
      label: taskLabel(task, focusedMs(task, timer, time) / 60_000),
      describedBy: keysId,
      selected: selectedId === task.id,
      moving: moving?.id === task.id,
      dragging: drag?.payload === task.id,
      reduced,
      drag: bind(task.id),
      register,
      onSelect: select,
      onKeyDown: onTaskKeyDown,
      onBlur: onTaskBlur,
    }
  }

  return (
    <div className={s.today}>
      <p id={keysId} className="sr-only">
        Enter chooses the task. M picks it up to move: left and right arrows move it by a quarter
        hour, Shift with an arrow by an hour, Home and End go to the start or end of the day, Enter
        sets it down and Escape cancels. A pointer can also drag it.
      </p>

      <div ref={waterline} className={cx(s.waterline, liftHover && s.waterlineHover)}>
        <h2 className={s.caption}>Above the waterline</h2>
        <ul className={s.pebbles} aria-label="Tasks waiting to be scheduled">
          {waiting.map((task, index) => (
            <Pebble key={task.id} {...common(task)} enterDelay={settled ? 0 : 120 + index * 60} />
          ))}
          <li className={s.pebbleItem}>
            <Button
              ref={addButton}
              className={s.addPebble}
              disabled={!ready}
              focusableWhenDisabled
              onClick={() => openDialog(null)}
            >
              <IconPlus aria-hidden size={18} stroke={1.6} />
              Add a task
            </Button>
          </li>
        </ul>
        {liftHover ? <p className={s.liftHint}>Let go to lift it above the waterline</p> : null}
      </div>

      <section className={s.shore} aria-labelledby="shore-heading">
        <div className={s.shoreHead}>
          <h2 id="shore-heading" className="sr-only">
            Today’s shore
          </h2>
          <div className={s.shoreNav}>
            <Button
              className={s.iconButton}
              aria-label="Earlier in the day"
              onClick={() => {
                const element = scroller.current
                if (element) scrollShore(element.scrollLeft - element.clientWidth * 0.6)
              }}
            >
              <IconChevronLeft aria-hidden size={20} stroke={1.6} />
            </Button>
            <Button className={s.nowButton} onClick={() => centreOnNow()} disabled={!ready}>
              Now
            </Button>
            <Button
              className={s.iconButton}
              aria-label="Later in the day"
              onClick={() => {
                const element = scroller.current
                if (element) scrollShore(element.scrollLeft + element.clientWidth * 0.6)
              }}
            >
              <IconChevronRight aria-hidden size={20} stroke={1.6} />
            </Button>
          </div>
        </div>

        <div ref={scroller} className={s.scroller}>
          <div ref={track} className={s.track}>
            <div className={s.hours} aria-hidden>
              {HOURS.map((h) => (
                <span
                  key={h}
                  className={cx(s.hourMark, h % 2 === 1 && s.hourOdd)}
                  style={{ "--h": h } as never}
                >
                  {h === 0 || h === 24 ? "midnight" : h}
                </span>
              ))}
            </div>
            <div className={s.strip}>
              {nowMinute !== null ? (
                <div className={s.past} style={{ width: x(nowMinute) }} aria-hidden />
              ) : null}
              {footprint && footprint.task ? (
                <div
                  className={s.footprint}
                  style={{
                    left: x(footprint.start),
                    width: footprint.task.duration * ppm,
                  }}
                  aria-hidden
                >
                  <span className={s.footprintTime}>{clock24(footprint.start)}</span>
                </div>
              ) : null}
              <ol className={s.stones} aria-label="Today’s tasks, in time order">
                {scheduled.map((task, index) => {
                  const start = moving?.id === task.id ? moving.start : task.start
                  const rising = timer?.taskId === task.id && timer.startedAt !== null
                  return (
                    <Stone
                      key={task.id}
                      {...common(task)}
                      enterDelay={settled ? 0 : 200 + index * 90}
                      left={x(start)}
                      width={task.duration * ppm}
                      height={stone}
                      share={focusedShare(task, timer, time)}
                      rising={rising}
                      outside={labels.get(task.id) ?? null}
                      time={moving?.id === task.id ? clock24(start) : null}
                    />
                  )
                })}
              </ol>
            </div>
            <div className={s.sea} aria-hidden />
            {nowMinute !== null ? (
              <div
                className={s.now}
                style={{ transform: `translateX(${x(nowMinute)}px)` }}
                aria-hidden
              >
                <span className={s.nowTime}>{clock24(Math.floor(nowMinute))}</span>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <div className={s.below}>
        <TidePanel
          ready={ready}
          task={focusTaskNow}
          timer={timer}
          now={time}
          nowMinute={nowMinute}
          suggestion={suggestion}
          onStart={start}
          onPause={pause}
          onResume={resume}
          onStop={stop}
        />
        <StonePanel
          task={selected}
          timer={timer}
          focusedMinutes={selected ? focusedMs(selected, timer, time) / 60_000 : 0}
          movingStart={selected && moving?.id === selected.id ? moving.start : null}
          onStart={start}
          onPause={pause}
          onResume={resume}
          onDone={setDone}
          onMove={startMove}
          onEdit={(task) => openDialog(task.id)}
          onLift={lift}
          onRemove={remove}
        />
      </div>

      <TaskDialog
        open={dialog.open}
        task={dialog.id ? find(dialog.id) : null}
        session={dialog.session}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        onSave={save}
      />

      {drag && ghostTask ? (
        <div
          className={cx(s.ghost, ghostTask.start === null ? s.ghostPebble : s.ghostStone)}
          style={{
            width: drag.width,
            height: drag.height,
            transform: `translate3d(${drag.x - drag.offsetX}px, ${drag.y - drag.offsetY}px, 0)`,
          }}
          aria-hidden
        >
          <span className={s.ghostTitle}>{ghostTask.title}</span>
        </div>
      ) : null}
    </div>
  )
}
