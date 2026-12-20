"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBarToDown,
  IconArrowBarToUp,
  IconArrowsMoveVertical,
  IconCheck,
  IconDots,
  IconGripVertical,
  IconPencil,
  IconPlayerPlay,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { useEffect, useId, useRef, type CSSProperties, type ReactNode, type RefObject } from "react"

import { minutesOfDay, useNow } from "../../tide/clock"
import { DAY_END, DAY_START, type Task } from "../../tide/data"
import type { Focus, Tide } from "../../tide/store"
import { formatClock } from "../../tide/time"
import { useMover, type Lift } from "./drag"
import { Ink, MarginTime, SessionButtons } from "./focus"
import { TipButton } from "./tip-button"
import { capitalize, durationPhrase, kindPhrase, LONGEST_DATE, longDate } from "./words"

import s from "./daybook.module.css"
import o from "./overlay.module.css"

/** What the page can do, with each change announced to screen readers. */
export interface Actions {
  readonly announce: (text: string) => void
  /** The task just written in or moved, whose line draws itself in once. */
  readonly placed: string | null
  readonly clearPlaced: () => void
  readonly markPlaced: (id: string) => void
  readonly add: (from: HTMLElement | null) => void
  readonly edit: (task: Task, from: HTMLElement | null) => void
  readonly askRemove: (task: Task, from: HTMLElement | null) => void
  readonly toggleDone: (task: Task) => void
  readonly start: (task: Task) => void
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
  readonly scheduleNext: (task: Task) => void
  readonly unschedule: (task: Task) => void
  readonly schedule: (task: Task, start: number) => void
}

/** A line of the page and the free time written above it as white space. */
interface Entry {
  readonly task: Task
  readonly gapFrom: number
  readonly gapTo: number
}

function entriesOf(scheduled: readonly Task[]): { entries: Entry[]; lastEnd: number } {
  let lastEnd = DAY_START
  const entries = scheduled.map((task) => {
    const start = task.start ?? DAY_START
    const entry = { task, gapFrom: Math.min(lastEnd, start), gapTo: start }
    lastEnd = Math.max(lastEnd, start + task.minutes)
    return entry
  })
  return { entries, lastEnd }
}

/** Where the present moment falls: in which gap or line, and how far down it. */
function nowPlace(entries: readonly Entry[], lastEnd: number, now: number | null) {
  if (now === null) return null
  if (now < DAY_START) return { key: entries.length > 0 ? "gap:0" : "tail", share: 0 }
  for (const [index, entry] of entries.entries()) {
    const { task, gapFrom, gapTo } = entry
    if (gapTo > gapFrom && now >= gapFrom && now < gapTo) {
      return { key: `gap:${index}`, share: (now - gapFrom) / (gapTo - gapFrom) }
    }
    const start = task.start ?? 0
    if (now >= start && now < start + task.minutes) {
      return { key: `line:${task.id}`, share: (now - start) / task.minutes }
    }
  }
  if (now >= DAY_END || DAY_END <= lastEnd) return { key: "tail", share: 1 }
  return { key: "tail", share: Math.max(0, (now - lastEnd) / (DAY_END - lastEnd)) }
}

/** Keeps keyboard focus with a task whose line has just moved to another place on the page. */
function focusHandleSoon(id: string) {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`[data-handle="${id}"]`)?.focus()
  })
}

function NowMark({ share, now }: { readonly share: number; readonly now: number }) {
  return (
    <span className={s.now} style={{ top: `${(share * 100).toFixed(2)}%` }} data-now="">
      <span className={s.visuallyHidden}>Now, {formatClock(Math.floor(now))}</span>
    </span>
  )
}

function Gap({
  from,
  to,
  children,
}: {
  readonly from: number
  readonly to: number
  readonly children?: ReactNode
}) {
  const free = Math.max(0, to - from)
  return (
    <div
      className={s.gap}
      data-from={from}
      data-to={to}
      style={{ "--free": free } as CSSProperties}
    >
      {free >= 60 ? <span className={s.gapNote}>{durationPhrase(free)} free</span> : null}
      {children}
    </div>
  )
}

interface LineProps {
  readonly task: Task
  readonly focus: Focus | null
  readonly actions: Actions
  readonly lift: Lift | null
  readonly handle: ReturnType<ReturnType<typeof useMover>["handleProps"]>
  readonly pickUp: (task: Task) => void
  readonly now?: ReactNode
}

/** One task, written as a line: its time in the left margin, its words, its notes on the right. */
function Line({ task, focus, actions, lift, handle, pickUp, now }: LineProps) {
  const menuTrigger = useRef<HTMLButtonElement | null>(null)
  const handleRef = useRef<HTMLButtonElement | null>(null)
  const after = useRef<"handle" | "none" | null>(null)
  const inFocus = focus !== null && focus.taskId === task.id ? focus : null
  const scheduled = task.start !== null
  const end = (task.start ?? 0) + task.minutes

  return (
    <div
      className={s.line}
      data-line=""
      data-from={scheduled ? task.start : undefined}
      data-to={scheduled ? end : undefined}
      data-done={task.done ? "" : undefined}
      data-lifted={lift?.id === task.id ? "" : undefined}
      data-placed={actions.placed === task.id ? "" : undefined}
    >
      {now}
      <div className={s.margin}>
        <button
          type="button"
          ref={handleRef}
          className={s.handle}
          aria-label={
            scheduled
              ? `${formatClock(task.start ?? 0)}, move “${task.title}”`
              : `Move “${task.title}”`
          }
          {...handle}
        >
          <IconGripVertical aria-hidden="true" stroke={1.5} className={s.grip} />
          {scheduled ? <span className={s.clock}>{formatClock(task.start ?? 0)}</span> : null}
        </button>
      </div>
      <div
        className={s.text}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) actions.clearPlaced()
        }}
      >
        <Checkbox.Root
          className={s.check}
          checked={task.done}
          onCheckedChange={() => actions.toggleDone(task)}
          aria-label={`Done: ${task.title}`}
        >
          <Checkbox.Indicator className={s.tick}>
            <IconCheck aria-hidden="true" stroke={2} />
          </Checkbox.Indicator>
        </Checkbox.Root>
        <button
          type="button"
          className={s.words}
          aria-label={`${task.title}, edit`}
          onClick={(event) => actions.edit(task, event.currentTarget)}
        >
          <Ink task={task} focus={focus} />
        </button>
      </div>
      <div className={s.actions}>
        {inFocus === null ? (
          <TipButton
            label={`Start focus on “${task.title}”`}
            tip="Start focus"
            onClick={() => actions.start(task)}
          >
            <IconPlayerPlay aria-hidden="true" stroke={1.5} />
          </TipButton>
        ) : (
          <SessionButtons focus={inFocus} task={task} actions={actions} />
        )}
        <Menu.Root>
          <TipButton
            label={`More for “${task.title}”`}
            tip="More"
            render={<Menu.Trigger ref={menuTrigger} className={s.iconButton} />}
          >
            <IconDots aria-hidden="true" stroke={1.5} />
          </TipButton>
          <Menu.Portal>
            <Menu.Positioner className={o.positioner} sideOffset={4} align="end">
              <Menu.Popup
                className={`${s.theme} ${o.menu}`}
                finalFocus={() => {
                  const next = after.current
                  after.current = null
                  if (next === "handle") return handleRef.current
                  return next !== "none"
                }}
              >
                <Menu.Item
                  className={o.item}
                  onClick={() => {
                    after.current = "none"
                    actions.edit(task, menuTrigger.current)
                  }}
                >
                  <IconPencil aria-hidden="true" stroke={1.5} />
                  Edit…
                </Menu.Item>
                <Menu.Item
                  className={o.item}
                  onClick={() => {
                    after.current = "handle"
                    pickUp(task)
                  }}
                >
                  <IconArrowsMoveVertical aria-hidden="true" stroke={1.5} />
                  Move with the arrow keys
                </Menu.Item>
                {scheduled ? (
                  <Menu.Item
                    className={o.item}
                    onClick={() => {
                      after.current = "none"
                      actions.unschedule(task)
                      focusHandleSoon(task.id)
                    }}
                  >
                    <IconArrowBarToDown aria-hidden="true" stroke={1.5} />
                    Unschedule
                  </Menu.Item>
                ) : (
                  <Menu.Item
                    className={o.item}
                    onClick={() => {
                      after.current = "none"
                      actions.scheduleNext(task)
                      focusHandleSoon(task.id)
                    }}
                  >
                    <IconArrowBarToUp aria-hidden="true" stroke={1.5} />
                    Schedule in the next free slot
                  </Menu.Item>
                )}
                <Menu.Separator className={o.separator} />
                <Menu.Item
                  className={o.item}
                  onClick={() => {
                    after.current = "none"
                    actions.askRemove(task, menuTrigger.current)
                  }}
                >
                  <IconTrash aria-hidden="true" stroke={1.5} />
                  Remove…
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
      <p className={s.notes}>
        {inFocus === null ? (
          <>
            <span className={s.length}>{kindPhrase(task.minutes, task.kind)}</span>
            {task.focusedMs >= 60_000 ? (
              <span className={s.length}>
                {durationPhrase(Math.floor(task.focusedMs / 60_000))} focused
              </span>
            ) : null}
          </>
        ) : (
          <MarginTime task={task} focus={inFocus} />
        )}
        {task.note === "" ? null : <span className={s.note}>{task.note}</span>}
      </p>
    </div>
  )
}

/** The insertion mark a proofreader draws where the lifted task will go. */
function Caret({
  lift,
  caretRef,
}: {
  readonly lift: Lift
  readonly caretRef: RefObject<HTMLDivElement | null>
}) {
  const { target, clash } = lift
  return (
    <div
      ref={caretRef}
      className={s.caret}
      style={{ "--y": `${lift.caretTop}px` } as CSSProperties}
      aria-hidden="true"
    >
      <span className={s.caretTime}>
        {target.kind === "time" ? formatClock(target.start) : "later"}
      </span>
      <span className={s.caretRule} />
      <span className={s.caretNote}>
        {target.kind === "foot"
          ? "back to the unscheduled list"
          : clash.length > 0
            ? `overlaps ${clash.join(" and ")}`
            : lift.mode === "key"
              ? "arrow keys move it; Enter or a click places it; Escape cancels"
              : ""}
      </span>
    </div>
  )
}

interface TodayProps {
  readonly tide: Tide
  readonly actions: Actions
  readonly addButton: RefObject<HTMLButtonElement | null>
}

/** Today's page: the day written down the page, and the unscheduled tasks at its foot. */
export function TodayPage({ tide, actions, addButton }: TodayProps) {
  const now = useNow(15_000)
  const nowMinutes = now === null ? null : minutesOfDay(now)
  const hintId = useId()
  const caretRef = useRef<HTMLDivElement | null>(null)
  const mover = useMover({
    tasks: tide.tasks,
    nowMinutes,
    announce: actions.announce,
    place: (task, start) =>
      start === null ? actions.unschedule(task) : actions.schedule(task, start),
  })
  const { lift } = mover
  const { entries, lastEnd } = entriesOf(tide.scheduled)
  const here = nowPlace(entries, lastEnd, nowMinutes)
  const lifted = lift === null ? null : (tide.tasks.find((task) => task.id === lift.id) ?? null)

  useEffect(() => {
    if (lift?.mode === "key") caretRef.current?.scrollIntoView({ block: "nearest" })
  }, [lift])

  // The page opens at the present moment: once the clock is known, bring the mark into view
  // when it lies below the fold (an evening visit), without moving the page otherwise.
  const timeline = mover.timelineRef
  const clockKnown = now !== null
  const openedAtNow = useRef(false)
  useEffect(() => {
    if (!clockKnown || openedAtNow.current) return
    openedAtNow.current = true
    const mark = timeline.current?.querySelector<HTMLElement>("[data-now]")
    if (
      mark !== undefined &&
      mark !== null &&
      mark.getBoundingClientRect().top > window.innerHeight - 96
    ) {
      mark.scrollIntoView({ block: "center" })
    }
  }, [clockKnown, timeline])

  const mark = (key: string) =>
    here !== null && here.key === key && nowMinutes !== null ? (
      <NowMark share={here.share} now={nowMinutes} />
    ) : null

  const lineFor = (task: Task, now?: ReactNode) => (
    <Line
      task={task}
      focus={tide.focus}
      actions={actions}
      lift={lift}
      handle={mover.handleProps(task)}
      pickUp={mover.pickUp}
      now={now}
    />
  )

  return (
    <section aria-labelledby={`${hintId}-today`}>
      <div className={s.pageHead}>
        <div className={s.headText}>
          <h2 id={`${hintId}-today`} className={s.heading}>
            Today
          </h2>
          <p className={s.date}>
            <span>{now === null ? "" : longDate(now)}</span>
            <span className={s.dateReserve} aria-hidden="true">
              {LONGEST_DATE}
            </span>
          </p>
        </div>
        <button
          type="button"
          ref={addButton}
          className={s.primary}
          onClick={(event) => actions.add(event.currentTarget)}
        >
          <IconPlus aria-hidden="true" stroke={1.5} />
          Add a task
        </button>
      </div>

      <div className={s.timeline} ref={mover.timelineRef}>
        <p className={s.bound}>
          <span className={s.visuallyHidden}>The day opens at </span>
          {formatClock(DAY_START)}
        </p>
        {entries.length === 0 ? null : (
          <ol className={s.lines} aria-label="Today’s tasks, by time" aria-describedby={hintId}>
            {entries.map((entry, index) => (
              <li key={entry.task.id}>
                <Gap from={entry.gapFrom} to={entry.gapTo}>
                  {mark(`gap:${index}`)}
                </Gap>
                {lineFor(entry.task, mark(`line:${entry.task.id}`))}
              </li>
            ))}
          </ol>
        )}
        <Gap from={lastEnd} to={Math.max(lastEnd, DAY_END)}>
          {mark("tail")}
        </Gap>
        <p className={s.bound}>
          <span className={s.visuallyHidden}>The day closes at </span>
          {formatClock(DAY_END)}
        </p>
        {lift === null ? null : <Caret lift={lift} caretRef={caretRef} />}
      </div>

      <section className={s.foot} aria-labelledby={`${hintId}-foot`}>
        <div className={s.footHead}>
          <h3 id={`${hintId}-foot`} className={s.heading}>
            Unscheduled
          </h3>
          <p id={hintId} className={s.hint}>
            Drag a task by its grip into the day, or by its time to move it. On a keyboard, press
            Enter on the grip or time, then the arrow keys. A click lifts it the same way.
          </p>
        </div>
        {tide.unscheduled.length === 0 ? (
          <p className={s.empty}>
            Nothing waits here. A task added without a time gathers at the foot of the page.
          </p>
        ) : (
          <ul className={s.footList} aria-describedby={hintId}>
            {tide.unscheduled.map((task) => (
              <li key={task.id}>{lineFor(task)}</li>
            ))}
          </ul>
        )}
      </section>

      {lift !== null && lift.mode === "pointer" && lift.origin !== null && lifted !== null ? (
        <div
          ref={mover.attachGhost}
          className={s.ghost}
          style={{ left: lift.origin.left, top: lift.origin.top, width: lift.origin.width }}
          aria-hidden="true"
        >
          <span className={s.ghostTime}>
            {lift.target.kind === "time" ? formatClock(lift.target.start) : ""}
          </span>
          <span className={s.ghostWords}>{capitalize(lifted.title)}</span>
        </div>
      ) : null}
    </section>
  )
}
