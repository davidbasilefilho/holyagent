"use client"

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react"

import { announce } from "../../../lib/tide/announce"
import { DAY_MINUTES, QUARTER, type Task } from "../../../lib/tide/data"
import { usePointerDrag } from "../../../lib/tide/drag"
import { countdown } from "../../../lib/tide/format"
import {
  focusedMs,
  focusedShare,
  minuteOfDay,
  nearestFreeStart,
  overlaps,
  remainingMs,
  scheduledTasks,
  tide,
  unscheduledTasks,
  useReducedMotion,
  type TideState,
  type Timer,
} from "../../../lib/tide/store"
import styles from "./daybook.module.css"
import {
  buildPage,
  hourMarks,
  locate,
  minuteAt,
  type GapSegment,
  type Location,
  type Scheduled,
} from "./geometry"
import {
  Words,
  clock,
  dateWords,
  leftWords,
  lengthWords,
  minutesWords,
  presentWords,
  roman,
  span,
  weekdayOf,
  words,
} from "./words"

type Target = { readonly kind: "time"; readonly start: number } | { readonly kind: "foot" }

interface Moving {
  readonly id: string
  readonly start: number
}

interface Preview {
  readonly task: Task
  readonly start: number
  readonly mode: "drag" | "key"
}

function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ")
}

function sameTarget(a: Target | null, b: Target | null): boolean {
  if (a === null || b === null) return a === b
  if (a.kind === "foot" || b.kind === "foot") return a.kind === b.kind
  return a.start === b.start
}

export interface TodayProps {
  readonly state: TideState | null
  readonly now: number | null
  /** False during the opening moments, while the lines are first written in. */
  readonly entered: boolean
  readonly onAdd: () => void
  readonly onEdit: (id: string) => void
}

/** Today's page: the written lines down the page, the timer's red underline, the foot list. */
export function Today({ state, now, entered, onAdd, onEdit }: TodayProps) {
  const reduced = useReducedMotion()
  const helpId = useId()
  const storeTasks = state?.tasks
  const tasks = storeTasks ?? []
  const timer = state?.timer ?? null
  const nowMinute = state && now !== null ? minuteOfDay(now, state.dayStart) : null
  const scheduled = scheduledTasks(tasks) as Scheduled[]
  const waiting = unscheduledTasks(tasks)

  const [moving, setMoving] = useState<Moving | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const [freshId, setFreshId] = useState<string | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const footRef = useRef<HTMLElement>(null)
  const movingRef = useRef<Moving | null>(null)
  const pendingFocus = useRef<{ id: string; act: string | null } | null>(null)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const draggedId = useRef<string | null>(null)
  const previousTimer = useRef<Timer | null>(timer)

  // ---------------------------------------------------------------------------------------------
  // Placing lines

  function findTask(id: string): Task | undefined {
    return tasks.find((task) => task.id === id)
  }

  function place(task: Task, start: number) {
    if (task.start === start) {
      announce(`${task.title} stays at ${clock(start)}.`)
      return
    }
    tide.schedule(task.id, start)
    setFreshId(task.id)
    announce(
      task.start === null
        ? `${task.title} written in from ${span(start, task.duration)}.`
        : `${task.title} moved to ${span(start, task.duration)}.`,
    )
  }

  function returnToFoot(task: Task) {
    tide.unschedule(task.id)
    announce(`${task.title} returned to the foot of the page.`)
  }

  function presentQuarter(): number {
    return nowMinute === null ? 9 * 60 : Math.floor(nowMinute / QUARTER) * QUARTER
  }

  // ---------------------------------------------------------------------------------------------
  // Pointer dragging

  function computeTarget(id: string, clientY: number): Target | null {
    const task = findTask(id)
    const strip = stripRef.current
    if (!task || !strip) return null
    const foot = footRef.current
    if (foot && clientY >= foot.getBoundingClientRect().top - 12) {
      return task.start === null ? null : { kind: "foot" }
    }
    const minute = minuteAt(strip, clientY)
    if (minute === null) return null
    const start = nearestFreeStart(tasks, task.duration, minute, task.id)
    return start === null ? null : { kind: "time", start }
  }

  function refreshTarget() {
    const id = draggedId.current
    const at = pointer.current
    if (!id || !at) return
    const next = computeTarget(id, at.y)
    setTarget((previous) => (sameTarget(previous, next) ? previous : next))
  }

  const refreshRef = useRef(refreshTarget)
  useEffect(() => {
    refreshRef.current = refreshTarget
  })

  const { drag, bind } = usePointerDrag<{ id: string }>({
    onMove(current) {
      if (movingRef.current) finishMove(false, true)
      pointer.current = { x: current.x, y: current.y }
      draggedId.current = current.payload.id
      refreshTarget()
    },
    onDrop(current) {
      const next = computeTarget(current.payload.id, current.y)
      pointer.current = null
      draggedId.current = null
      setTarget(null)
      const task = findTask(current.payload.id)
      if (!task || !next) return
      if (next.kind === "foot") returnToFoot(task)
      else place(task, next.start)
    },
    onCancel() {
      pointer.current = null
      draggedId.current = null
      setTarget(null)
      announce("Move cancelled.")
    },
  })

  /** Titles drag with a mouse or pen; on touch they scroll the page, and the margin is the handle. */
  function bindTitle(id: string) {
    const handlers = bind({ id })
    return {
      ...handlers,
      onPointerDown(event: PointerEvent<HTMLElement>) {
        if (event.pointerType !== "touch") handlers.onPointerDown(event)
      },
    }
  }

  const dragging = drag !== null
  // While a line is held near the top or bottom of the window, the page scrolls under it.
  useEffect(() => {
    if (!dragging) return
    let frame = 0
    const tick = () => {
      const at = pointer.current
      if (at) {
        const edge = 80
        let delta = 0
        if (at.y < edge) delta = -Math.ceil((edge - at.y) / 5)
        else if (at.y > window.innerHeight - edge) {
          delta = Math.ceil((at.y - (window.innerHeight - edge)) / 5)
        }
        if (delta !== 0) {
          window.scrollBy(0, delta)
          refreshRef.current()
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [dragging])

  // ---------------------------------------------------------------------------------------------
  // Keyboard moving

  function startMove(task: Task) {
    const start = task.start ?? nearestFreeStart(tasks, task.duration, presentQuarter(), task.id)
    if (start === null) {
      announce("There is no free time left today for this line.")
      return
    }
    const next = { id: task.id, start }
    movingRef.current = next
    setMoving(next)
    pendingFocus.current = { id: task.id, act: null }
    announce(
      `Moving ${task.title}, ${span(start, task.duration)}. Up and down arrows move it by a quarter of an hour, Shift by an hour, Enter sets it, Escape cancels.`,
    )
  }

  function freeFrom(task: Task, from: number, direction: 1 | -1): number | null {
    const last = DAY_MINUTES - task.duration
    for (let candidate = from; candidate >= 0 && candidate <= last; candidate += direction * QUARTER) {
      if (!overlaps(tasks, candidate, task.duration, task.id)) return candidate
    }
    return null
  }

  function moveTo(task: Task, start: number | null) {
    const current = movingRef.current
    if (!current) return
    if (start === null || start === current.start) {
      announce(`No free time that way. ${task.title} stays at ${clock(current.start)}.`)
      return
    }
    const next = { id: task.id, start }
    movingRef.current = next
    setMoving(next)
    announce(`${task.title}, ${span(start, task.duration)}.`)
  }

  function step(task: Task, delta: number) {
    const current = movingRef.current
    if (!current) return
    const last = DAY_MINUTES - task.duration
    const wanted = Math.min(last, Math.max(0, current.start + delta))
    moveTo(task, freeFrom(task, wanted, delta < 0 ? -1 : 1))
  }

  function finishMove(commit: boolean, quiet = false) {
    const current = movingRef.current
    movingRef.current = null
    setMoving(null)
    if (!current) return
    const task = findTask(current.id)
    if (!task) return
    if (commit) {
      pendingFocus.current = { id: task.id, act: null }
      place(task, current.start)
    } else if (!quiet) {
      announce(
        `Move cancelled. ${task.title} stays ${task.start === null ? "at the foot of the page" : `at ${clock(task.start)}`}.`,
      )
    }
  }

  function onTitleKey(task: Task, event: KeyboardEvent<HTMLButtonElement>) {
    const current = movingRef.current
    if (current && current.id === task.id) {
      const hour = event.shiftKey ? 60 : QUARTER
      switch (event.key) {
        case "ArrowUp":
        case "ArrowLeft":
          step(task, -hour)
          break
        case "ArrowDown":
        case "ArrowRight":
          step(task, hour)
          break
        case "PageUp":
          step(task, -60)
          break
        case "PageDown":
          step(task, 60)
          break
        case "Home":
          moveTo(task, freeFrom(task, 0, 1))
          break
        case "End":
          moveTo(task, freeFrom(task, DAY_MINUTES - task.duration, -1))
          break
        case "Enter":
        case " ":
          finishMove(true)
          break
        case "Escape":
          finishMove(false)
          break
        default:
          return
      }
      event.preventDefault()
      return
    }
    if (event.key === "m" || event.key === "M") {
      event.preventDefault()
      startMove(task)
    }
  }

  function onTitleBlur(task: Task) {
    if (movingRef.current?.id === task.id) finishMove(false)
  }

  // ---------------------------------------------------------------------------------------------
  // Focus and completion

  function begin(task: Task) {
    if (task.start === null) {
      const start = nearestFreeStart(tasks, task.duration, presentQuarter(), task.id)
      if (start !== null) {
        tide.schedule(task.id, start)
        setFreshId(task.id)
      }
    }
    tide.startFocus(task.id)
    const full = task.duration * 60_000
    const left = task.done || task.focusedMs >= full ? full : full - task.focusedMs
    pendingFocus.current = { id: task.id, act: "pause" }
    announce(`Focus begun on ${task.title}, ${leftWords(left)} left.`)
  }

  function pause(task: Task) {
    tide.pauseFocus()
    pendingFocus.current = { id: task.id, act: "resume" }
    announce(`Focus paused on ${task.title}, ${leftWords(remainingMs(task, timer, Date.now()))} left.`)
  }

  function resume(task: Task) {
    tide.resumeFocus()
    pendingFocus.current = { id: task.id, act: "pause" }
    announce(`Focus resumed on ${task.title}.`)
  }

  function stop(task: Task) {
    tide.stopFocus()
    pendingFocus.current = { id: task.id, act: "begin" }
    announce(`Focus stopped on ${task.title}.`)
  }

  function setDone(task: Task, done: boolean) {
    tide.setDone(task.id, done)
    pendingFocus.current = { id: task.id, act: done ? "restore" : "done" }
    announce(done ? `${task.title} struck through, done.` : `${task.title} restored, not done.`)
  }

  // ---------------------------------------------------------------------------------------------
  // Effects: focus after a line is rewritten, keep the rule in view, speak when time is up

  useEffect(() => {
    const pending = pendingFocus.current
    const root = rootRef.current
    if (!pending || !root) return
    pendingFocus.current = null
    const action = pending.act
      ? root.querySelector<HTMLElement>(`[data-act="${pending.id}:${pending.act}"]`)
      : null
    action?.focus()
    if (!action || document.activeElement !== action) {
      root.querySelector<HTMLElement>(`[data-title="${pending.id}"]`)?.focus()
    }
  })

  const moveStart = moving?.start ?? null
  useEffect(() => {
    if (moveStart === null) return
    rootRef.current
      ?.querySelector<HTMLElement>("[data-move-rule]")
      ?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" })
  }, [moveStart, reduced])

  useEffect(() => {
    const previous = previousTimer.current
    previousTimer.current = timer
    if (!previous || timer) return
    const task = storeTasks?.find((candidate) => candidate.id === previous.taskId)
    if (task && !task.done && task.focusedMs >= task.duration * 60_000) {
      announce(`Time is up on ${task.title}.`)
    }
  }, [timer, storeTasks])

  // ---------------------------------------------------------------------------------------------
  // The page

  const movingTask = moving ? findTask(moving.id) : undefined
  const draggedTask = drag ? findTask(drag.payload.id) : undefined
  const preview: Preview | null =
    moving && movingTask
      ? { task: movingTask, start: moving.start, mode: "key" }
      : draggedTask && target?.kind === "time"
        ? { task: draggedTask, start: target.start, mode: "drag" }
        : null
  const liftedId = moving?.id ?? drag?.payload.id ?? null

  // The page grows to follow a line moved with the keys anywhere in the day. A pointer drag reads
  // its time off the page as it stands, so the page must not grow under it.
  const page = buildPage(
    scheduled,
    nowMinute,
    preview?.mode === "key" ? { start: preview.start, duration: preview.task.duration } : null,
  )
  const nowAt = nowMinute === null ? null : locate(page, nowMinute)
  const ruleAt = preview ? locate(page, preview.start) : null

  function overlays(key: string, gap?: GapSegment): ReactNode {
    return (
      <>
        {gap
          ? hourMarks(gap).map((mark) => (
              <span key={mark.hour} className={styles.hour} style={{ top: `${mark.pct}%` }}>
                {clock(mark.hour * 60)}
              </span>
            ))
          : null}
        {nowAt?.key === key ? <NowMark at={nowAt} /> : null}
        {ruleAt?.key === key && preview ? <Rule at={ruleAt} preview={preview} /> : null}
      </>
    )
  }

  const today = state ? new Date(state.dayStart) : null
  const doneCount = scheduled.filter((task) => task.done).length
  const runningTask = timer ? findTask(timer.taskId) : undefined

  return (
    <div
      ref={rootRef}
      className={cx(styles.today, dragging && styles.dragging, !entered && styles.entering)}
    >
      <header className={styles.pageHead}>
        <p className={styles.folio} aria-hidden="true">
          {today ? today.getFullYear() : "\u00a0"}
        </p>
        <div className={styles.heading}>
          <h1 className={styles.day}>
            {today ? weekdayOf(today) : "\u00a0"}
            <span className={styles.date}>{today ? dateWords(today) : "\u00a0"}</span>
          </h1>
          <p className={styles.lede}>
            {state ? (
              <>
                {ledeCounts(scheduled.length, doneCount, waiting.length)}{" "}
                {nowMinute === null ? null : `It is ${presentWords(nowMinute)}`}
                {runningTask && timer?.startedAt !== null
                  ? `, and I am at work on ‘${runningTask.title}’.`
                  : "."}
              </>
            ) : (
              "\u00a0"
            )}
          </p>
        </div>
        <div className={styles.headNote}>
          <button type="button" className={styles.write} onClick={onAdd} disabled={!state}>
            Write a new line
          </button>
        </div>
      </header>

      <p id={helpId} className="sr-only">
        Activate a line to edit it. Press M on a line to move it: up and down arrows step a quarter
        of an hour, Shift with an arrow steps an hour, Home and End go to the first and last free
        time of the day, Enter sets the time and Escape cancels. Lines can also be dragged with a
        pointer.
      </p>

      <section className={styles.text} aria-labelledby={`${helpId}-lines`}>
        <h2 id={`${helpId}-lines`} className="sr-only">
          Today’s lines, in order of time
        </h2>
        <div ref={stripRef} className={styles.strip}>
          {state ? (
            <>
              <ol className={styles.lines}>
                {page.entries.map((entry, index) => (
                  <li key={entry.line.key} className={styles.entry}>
                    <div
                      className={styles.gap}
                      style={{ height: entry.gap.px }}
                      data-from={entry.gap.from}
                      data-to={entry.gap.to}
                      aria-hidden="true"
                    >
                      {overlays(entry.gap.key, entry.gap)}
                    </div>
                    <Line
                      key={`${entry.line.task.id}:${entry.line.task.start}`}
                      task={entry.line.task}
                      timer={timer}
                      now={now}
                      index={index}
                      fresh={freshId === entry.line.task.id}
                      lifted={liftedId === entry.line.task.id}
                      helpId={helpId}
                      bind={bind}
                      bindTitle={bindTitle}
                      onWritten={() => setFreshId(null)}
                      onEdit={onEdit}
                      onKey={onTitleKey}
                      onBlur={onTitleBlur}
                      onBegin={begin}
                      onPause={pause}
                      onResume={resume}
                      onStop={stop}
                      onDone={setDone}
                      onMove={startMove}
                    >
                      {overlays(entry.line.key)}
                    </Line>
                  </li>
                ))}
              </ol>
              <div
                className={styles.gap}
                style={{ height: page.tail.px }}
                data-from={page.tail.from}
                data-to={page.tail.to}
              >
                {overlays(page.tail.key, page.tail)}
                {scheduled.length === 0 ? (
                  <p className={styles.empty}>
                    Nothing is written for today yet. Bring a line up from the foot of the page, or
                    write a new one.
                  </p>
                ) : null}
              </div>
            </>
          ) : (
            <div className={styles.placeholder} />
          )}
        </div>
      </section>

      <section
        ref={footRef}
        className={cx(styles.foot, target?.kind === "foot" && styles.footTarget)}
        aria-labelledby={`${helpId}-foot`}
      >
        <div className={styles.footHead}>
          <h2 id={`${helpId}-foot`} className={styles.footTitle}>
            Yet to find a time
          </h2>
          <p className={styles.footHint} aria-hidden="true">
            {target?.kind === "foot" ? "let go to return it here" : "drag a line up into the day"}
          </p>
        </div>
        {state && waiting.length > 0 ? (
          <ul className={styles.items}>
            {waiting.map((task, index) => (
              <li
                key={task.id}
                className={cx(styles.item, liftedId === task.id && styles.lifted)}
              >
                <span className={styles.numeral} {...bind({ id: task.id })}>
                  {roman(index + 1)}.
                </span>
                <div className={styles.text1}>
                  <button
                    type="button"
                    data-title={task.id}
                    className={styles.title}
                    aria-describedby={helpId}
                    onClick={() => onEdit(task.id)}
                    onKeyDown={(event) => onTitleKey(task, event)}
                    onBlur={() => onTitleBlur(task)}
                    {...bindTitle(task.id)}
                  >
                    <span className={styles.ink}>{task.title}</span>
                  </button>{" "}
                  <span className={styles.length}>{lengthWords(task.duration)}</span>
                </div>
                <div className={styles.note}>
                  <span className={styles.actions}>
                    <Act label={`Find a time for ${task.title}`} act={`${task.id}:place`} onClick={() => startMove(task)}>
                      place
                    </Act>
                    <Act label={`Begin focus on ${task.title} now`} act={`${task.id}:begin`} onClick={() => begin(task)}>
                      begin now
                    </Act>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.footEmpty}>
            {state ? "Every line has found its time." : "\u00a0"}
          </p>
        )}
      </section>

      {drag && draggedTask ? (
        <div
          className={styles.ghost}
          style={{
            transform: `translate3d(${drag.x - drag.offsetX}px, ${drag.y - drag.offsetY}px, 0)`,
          }}
          aria-hidden="true"
        >
          {draggedTask.title}
        </div>
      ) : null}
    </div>
  )
}

function ledeCounts(written: number, done: number, waiting: number): string {
  const lines =
    written === 0
      ? "Nothing is written down for today yet"
      : `${Words(written)} ${written === 1 ? "thing is" : "things are"} written down for today`
  const struck =
    written === 0 ? "" : done === 0 ? ", none crossed through yet" : `, ${words(done)} crossed through`
  const foot =
    waiting === 0
      ? "."
      : `; ${words(waiting)} more ${waiting === 1 ? "waits" : "wait"} at the foot of the page.`
  return `${lines}${struck}${foot}`
}

// -----------------------------------------------------------------------------------------------

function NowMark({ at }: { readonly at: Location }) {
  return <span className={styles.now} style={{ top: `${at.pct}%` }} aria-hidden="true" />
}

function Rule({ at, preview }: { readonly at: Location; readonly preview: Preview }) {
  return (
    <div
      className={cx(styles.rule, preview.mode === "key" && styles.ruleKey)}
      style={{ top: `${at.pct}%` }}
      data-move-rule=""
      aria-hidden="true"
    >
      <span className={styles.ruleTime}>{clock(preview.start)}</span>
      <span className={styles.ruleLine}>
        {preview.mode === "key" ? <span className={styles.ruleTitle}>{preview.task.title}</span> : null}
      </span>
      <span className={styles.ruleHint}>
        {preview.mode === "key" ? "Enter sets it, Escape leaves it" : "let go to write it here"}
      </span>
    </div>
  )
}

function Act({
  label,
  act,
  onClick,
  children,
  red = false,
}: {
  readonly label: string
  readonly act: string
  readonly onClick: () => void
  readonly children: ReactNode
  readonly red?: boolean
}) {
  return (
    <button type="button" className={cx(styles.act, red && styles.actRed)} aria-label={label} data-act={act} onClick={onClick}>
      {children}
    </button>
  )
}

type Bind = ReturnType<typeof usePointerDrag<{ id: string }>>["bind"]

interface LineProps {
  readonly task: Scheduled
  readonly timer: Timer | null
  readonly now: number | null
  readonly index: number
  readonly fresh: boolean
  readonly lifted: boolean
  readonly helpId: string
  readonly bind: Bind
  readonly bindTitle: (id: string) => ReturnType<Bind>
  readonly children: ReactNode
  readonly onWritten: () => void
  readonly onEdit: (id: string) => void
  readonly onKey: (task: Task, event: KeyboardEvent<HTMLButtonElement>) => void
  readonly onBlur: (task: Task) => void
  readonly onBegin: (task: Task) => void
  readonly onPause: (task: Task) => void
  readonly onResume: (task: Task) => void
  readonly onStop: (task: Task) => void
  readonly onDone: (task: Task, done: boolean) => void
  readonly onMove: (task: Task) => void
}

/** One written line: its time in the left margin, its words, its notes in the right margin. */
function Line(props: LineProps) {
  const { task, timer, now, index, fresh, lifted, helpId, bind, children } = props
  const inFocus = timer?.taskId === task.id
  const running = inFocus && timer.startedAt !== null
  const time = now ?? 0
  const share = focusedShare(task, timer, time)
  const focused = focusedMs(task, timer, time)
  const left = remainingMs(task, timer, time)
  const timeUp = !task.done && !inFocus && task.focusedMs >= task.duration * 60_000

  let note: ReactNode = null
  if (inFocus) {
    note = (
      <span className={styles.noteRed}>
        {running ? `${leftWords(left)} left` : `paused, ${leftWords(left)} left`}
      </span>
    )
  } else if (task.done) {
    note = (
      <span className={styles.noteSoft}>
        {focused > 0 ? `done, ${minutesWords(Math.round(focused / 60_000))} given` : "done"}
      </span>
    )
  } else if (timeUp) {
    note = <span className={styles.noteSoft}>the time is up</span>
  } else if (focused >= 60_000) {
    note = (
      <span className={styles.noteSoft}>{minutesWords(Math.round(focused / 60_000))} given</span>
    )
  }

  const style = { "--u": `${(task.done ? 0 : share) * 100}%`, "--i": index } as CSSProperties

  return (
    <div
      className={cx(
        styles.row,
        task.done && styles.done,
        inFocus && styles.inFocus,
        running && styles.running,
        lifted && styles.lifted,
        fresh && styles.fresh,
      )}
      style={style}
      data-from={task.start}
      data-to={task.start + task.duration}
      onAnimationEnd={(event) => {
        if (fresh && event.target === event.currentTarget) props.onWritten()
      }}
    >
      <span className={styles.time} {...bind({ id: task.id })}>
        {clock(task.start)}
      </span>
      <div className={styles.text1}>
        <button
          type="button"
          data-title={task.id}
          className={styles.title}
          aria-describedby={helpId}
          onClick={() => props.onEdit(task.id)}
          onKeyDown={(event) => props.onKey(task, event)}
          onBlur={() => props.onBlur(task)}
          {...props.bindTitle(task.id)}
        >
          <span className={styles.ink}>{task.title}</span>
          {task.done ? <span className="sr-only"> (done)</span> : null}
          {inFocus ? <span className="sr-only"> (in focus)</span> : null}
        </button>{" "}
        <span className={styles.length}>{lengthWords(task.duration)}</span>
      </div>
      <div className={styles.note}>
        {note ? <span className={styles.noteText}>{note}</span> : null}
        {inFocus ? (
          <span className={cx(styles.actions, styles.actionsShown)}>
            <span className={styles.count} aria-hidden="true">
              {countdown(left)}
            </span>
            {running ? (
              <Act label={`Pause focus on ${task.title}`} act={`${task.id}:pause`} onClick={() => props.onPause(task)}>
                pause
              </Act>
            ) : (
              <Act label={`Resume focus on ${task.title}`} act={`${task.id}:resume`} onClick={() => props.onResume(task)}>
                resume
              </Act>
            )}
            <Act label={`Stop focus on ${task.title}`} act={`${task.id}:stop`} onClick={() => props.onStop(task)}>
              stop
            </Act>
            <Act label={`Cross through ${task.title}, done`} act={`${task.id}:done`} onClick={() => props.onDone(task, true)}>
              done
            </Act>
          </span>
        ) : task.done ? (
          <span className={styles.actions}>
            <Act label={`Restore ${task.title}, not done`} act={`${task.id}:restore`} onClick={() => props.onDone(task, false)}>
              restore
            </Act>
          </span>
        ) : (
          <span className={styles.actions}>
            <Act label={`Begin focus on ${task.title}`} act={`${task.id}:begin`} onClick={() => props.onBegin(task)}>
              {timeUp ? "begin again" : "begin"}
            </Act>
            <Act label={`Cross through ${task.title}, done`} act={`${task.id}:done`} onClick={() => props.onDone(task, true)}>
              done
            </Act>
            <Act label={`Move ${task.title} to another time`} act={`${task.id}:move`} onClick={() => props.onMove(task)}>
              move
            </Act>
          </span>
        )}
      </div>
      {children}
    </div>
  )
}
