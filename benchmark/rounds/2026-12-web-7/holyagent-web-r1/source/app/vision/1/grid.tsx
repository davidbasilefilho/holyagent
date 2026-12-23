"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import {
  IconArrowBarToDown,
  IconCalendarWeek,
  IconCheck,
  IconClock,
  IconInbox,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconTimeline,
  IconTrash,
  IconArrowsMoveVertical,
} from "@tabler/icons-react"
import Link from "next/link"
import { useRef, useState } from "react"

import {
  CATEGORY_NAMES,
  type Category,
  DAY_END,
  DAY_START,
  type Session,
  STEP,
  type Task,
  TODAY,
} from "../../tide/data"
import { Notices } from "../../tide/notices"
import { PaceSwitch } from "../../tide/pace-switch"
import { PlacementBar } from "../../tide/placement-bar"
import { remainingSec, type ScheduledTask, shareOf } from "../../tide/plan"
import { TaskEditor } from "../../tide/task-editor"
import { clock, countdown, duration, span, spokenSpan } from "../../tide/time"
import { useOpenAtNow } from "../../tide/use-open-at-now"
import { type PlacementControls, usePlacement } from "../../tide/use-placement"
import { type Planner, usePlanner } from "../../tide/use-planner"
import { WeekTable } from "./week-table"

import css from "./grid.module.css"

const DAY = DAY_END - DAY_START
const HOURS = Array.from({ length: DAY / 60 + 1 }, (_, index) => DAY_START + index * 60)
const SETTLE = { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" }

const VIEWS = [
  { id: "inbox", label: "Inbox", Icon: IconInbox },
  { id: "day", label: "Day", Icon: IconTimeline },
  { id: "focus", label: "Focus", Icon: IconClock },
  { id: "week", label: "Week", Icon: IconCalendarWeek },
] as const

type View = (typeof VIEWS)[number]["id"]

/** A length of the day as a share of the timeline's height. */
const part = (minutes: number) => `${(minutes / DAY) * 100}%`
const offset = (minute: number) => part(minute - DAY_START)

const Mark = ({ category }: { readonly category: Category }) => (
  <span className={css.mark} data-category={category} aria-hidden="true" />
)

export function Grid() {
  return (
    <Notices className={`${css.theme} ${css.notices}`}>
      <Page />
    </Notices>
  )
}

function Page() {
  const planner = usePlanner()
  const [view, setView] = useState<View>("day")
  const day = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLElement>(null)
  const inbox = useRef<HTMLElement>(null)

  const controls = usePlacement({
    planner,
    settle: SETTLE,
    scroller: () => scroller.current,
    locate: (x, y) => {
      const waiting = inbox.current?.getBoundingClientRect()
      if (waiting && x >= waiting.left && x <= waiting.right && y >= waiting.top)
        return { over: "tray" }
      const rect = day.current?.getBoundingClientRect()
      if (!rect || x < rect.left - 24 || x > rect.right + 24) return null
      return { over: "timeline", minute: DAY_START + ((y - rect.top) / rect.height) * DAY }
    },
    onPickUp: () => setView("day"),
  })
  const { placement } = controls
  const { running, focusTask } = planner

  return (
    <main className={`${css.theme} ${css.page}`} data-view={view}>
      <header className={css.header}>
        <h1>
          {TODAY.weekday} {TODAY.date}{" "}
          <span>
            {TODAY.month} {TODAY.year}
          </span>
        </h1>
        <div className={css.headerSide}>
          <Link href="/" className={css.home}>
            Tide
          </Link>
          <nav aria-label="Period" className={css.period}>
            {(["day", "week"] as const).map((period) => (
              <button
                key={period}
                type="button"
                aria-pressed={(view === "week") === (period === "week")}
                onClick={() => setView(period)}
              >
                {period === "day" ? "Day" : "Week"}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <div className={css.columns}>
        <Inbox planner={planner} controls={controls} ref={inbox} />
        <Day planner={planner} controls={controls} scrollerRef={scroller} dayRef={day} />
        <Focus planner={planner} controls={controls} />
      </div>
      <WeekTable week={planner.week} running={running} />

      <nav aria-label="Views" className={css.tabs}>
        {VIEWS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "true" : undefined}
            onClick={() => setView(id)}
          >
            <Icon aria-hidden="true" size={20} stroke={1.5} />
            {label}
            {id === "focus" && running && focusTask && (
              <span className={css.live}>{countdown(remainingSec(focusTask))}</span>
            )}
          </button>
        ))}
      </nav>

      {placement?.source === "pointer" && (
        <div ref={controls.ghostRef} className={css.ghost} aria-hidden="true">
          <Mark category={placement.task.category} />
          {placement.task.title}
        </div>
      )}
      <PlacementBar controls={controls} className={css.bar} />
      <TaskEditor
        planner={planner}
        length="presets"
        mark={(category) => <Mark category={category} />}
        theme={css.theme ?? ""}
        className={css.editor}
      />
    </main>
  )
}

interface PartProps {
  readonly planner: Planner
  readonly controls: PlacementControls
}

function Inbox({
  planner,
  controls,
  ref,
}: PartProps & { readonly ref: React.RefObject<HTMLElement | null> }) {
  const { waiting, focusTask, select, scheduleNext, openEditor } = planner
  const over = controls.placement?.over === "tray" && controls.placement.task.start !== null
  return (
    <section aria-labelledby="inbox" className={css.inbox} ref={ref} data-over={over || undefined}>
      <div className={css.head}>
        <h2 id="inbox">
          Inbox <span>{waiting.length}</span>
        </h2>
        <button type="button" className={css.text} onClick={() => openEditor(null)}>
          <IconPlus aria-hidden="true" size={16} /> Add task
        </button>
      </div>
      <ul className={css.list}>
        {waiting.map((task) => (
          <li
            key={task.id}
            data-moving={controls.placement?.task.id === task.id || undefined}
            data-selected={focusTask?.id === task.id || undefined}
          >
            <button
              type="button"
              className={css.waiting}
              data-focus={task.id}
              aria-pressed={focusTask?.id === task.id}
              onPointerDown={(event) => controls.pick(event, task)}
              onClick={() => select(task.id)}
            >
              <Mark category={task.category} />
              <span className={css.name}>{task.title}</span>
              <span className={css.detail}>
                {CATEGORY_NAMES[task.category]}, {duration(task.minutes)}
              </span>
            </button>
            <span className={css.rowActions}>
              <button type="button" className={css.text} onClick={() => scheduleNext(task)}>
                Next free slot
                <span className="sr-only"> for {task.title}</span>
              </button>
              <button type="button" className={css.text} onClick={() => controls.pickUp(task)}>
                Choose slot
                <span className="sr-only"> for {task.title}</span>
              </button>
            </span>
          </li>
        ))}
      </ul>
      {waiting.length === 0 && (
        <p className={css.empty}>Nothing is waiting. Add a task, or drag one back from the day.</p>
      )}
    </section>
  )
}

function Day({
  planner,
  controls,
  scrollerRef,
  dayRef,
}: PartProps & {
  readonly scrollerRef: React.RefObject<HTMLElement | null>
  readonly dayRef: React.RefObject<HTMLDivElement | null>
}) {
  const { scheduled, sessions, nowMin, running, active, focusTask, today } = planner
  const { placement } = controls
  const nowRef = useRef<HTMLDivElement>(null)

  const showNow = useOpenAtNow(scrollerRef, nowRef)

  return (
    <section aria-labelledby="day" className={css.day}>
      <div className={css.head}>
        <h2 id="day">
          Timeline <span>{duration(today.planned)} planned</span>
        </h2>
        <button type="button" className={css.text} onClick={showNow}>
          <IconArrowBarToDown aria-hidden="true" size={16} /> Jump to now
        </button>
      </div>
      <section aria-label="Hours of the day" className={css.scroller} ref={scrollerRef}>
        <div className={css.hours} ref={dayRef}>
          {HOURS.map((minute) => (
            <div
              key={minute}
              className={css.hour}
              data-covered={Math.abs(minute - nowMin) < 16 || undefined}
              style={{ top: offset(minute) }}
            >
              <span>{clock(minute)}</span>
            </div>
          ))}
          {sessions.map((session, index) => (
            <Lane
              key={session.from}
              session={session}
              live={running && index === sessions.length - 1}
            />
          ))}
          <ol className={css.tasks}>
            {scheduled.map((task) => (
              <Block
                key={task.id}
                task={task}
                live={running && active?.taskId === task.id}
                selected={focusTask?.id === task.id}
                moving={placement?.task.id === task.id}
                planner={planner}
                controls={controls}
              />
            ))}
          </ol>
          {placement?.over === "timeline" && placement.start !== null && (
            <div
              data-preview=""
              className={css.preview}
              data-problem={placement.problem !== null || undefined}
              style={{ top: offset(placement.start), height: part(placement.task.minutes) }}
            >
              <span>{placement.problem ?? span(placement.start, placement.task.minutes)}</span>
            </div>
          )}
          <div
            ref={nowRef}
            className={css.now}
            data-live={running || undefined}
            style={{ top: offset(nowMin) }}
          >
            <span>{clock(nowMin)}</span>
          </div>
        </div>
      </section>
    </section>
  )
}

/** The narrow lane beside the hours: when focus really happened. */
const Lane = ({ session, live }: { readonly session: Session; readonly live: boolean }) => (
  <div
    className={css.lane}
    data-live={live || undefined}
    style={{
      top: offset(session.from / 60),
      height: part((session.to - session.from) / 60),
    }}
  />
)

function Block({
  task,
  live,
  selected,
  moving,
  planner,
  controls,
}: PartProps & {
  readonly task: ScheduledTask
  readonly live: boolean
  readonly selected: boolean
  readonly moving: boolean
}) {
  return (
    <li
      data-block={task.id}
      className={css.block}
      data-done={task.done || undefined}
      data-live={live || undefined}
      data-selected={selected || undefined}
      data-moving={moving || undefined}
      data-short={task.minutes === STEP || undefined}
      style={{ top: offset(task.start), height: part(task.minutes) }}
    >
      <span className={css.progress} style={{ transform: `scaleY(${shareOf(task)})` }} />
      <button
        type="button"
        data-focus={task.id}
        className={css.blockMain}
        aria-pressed={selected}
        onPointerDown={(event) => controls.pick(event, task)}
        onClick={() => planner.select(task.id)}
      >
        <Mark category={task.category} />
        <span className={css.name}>{task.title}</span>
        <span className={css.blockCategory}>{CATEGORY_NAMES[task.category]}</span>
        <span className={css.time}>
          <span className="sr-only">{spokenSpan(task.start, task.minutes)}</span>
          <span aria-hidden="true">{span(task.start, task.minutes)}</span>
        </span>
      </button>
      <Checkbox.Root
        checked={task.done}
        onCheckedChange={(done) => planner.complete(task, done)}
        aria-label={`Done: ${task.title}`}
        className={css.check}
      >
        <span>
          <Checkbox.Indicator>
            <IconCheck aria-hidden="true" size={12} stroke={3} />
          </Checkbox.Indicator>
        </span>
      </Checkbox.Root>
    </li>
  )
}

function Focus({ planner, controls }: PartProps) {
  const { focusTask: task, active, running, nowMin, today } = planner
  const current = task !== null && active?.taskId === task.id
  const over = task !== null && task.focusedSec > task.minutes * 60
  const seconds = task === null ? 0 : remainingSec(task)
  const reading = countdown(seconds)
  return (
    <section aria-labelledby="focus" className={css.focus}>
      <div className={css.head}>
        <h2 id="focus">
          Focus <span>{running ? "Running" : current ? "Paused" : "Ready"}</span>
        </h2>
      </div>
      {task ? (
        <>
          <p className={css.focusName}>
            <Mark category={task.category} />
            {task.title}
          </p>
          <div
            role="timer"
            className={css.timer}
            data-live={running || undefined}
            style={{ "--digits": reading.length }}
          >
            {reading}
          </div>
          <div className={css.band}>
            <span
              style={{ transform: `scaleX(${shareOf(task)})` }}
              data-live={running || undefined}
            />
          </div>
          <div className={css.timerActions}>
            {running ? (
              <button type="button" className={css.primary} onClick={planner.pause}>
                <IconPlayerPause aria-hidden="true" size={18} /> Pause
              </button>
            ) : (
              <button type="button" className={css.primary} onClick={() => planner.start(task)}>
                <IconPlayerPlay aria-hidden="true" size={18} /> {current ? "Resume" : "Start focus"}
              </button>
            )}
            <button
              type="button"
              className={css.outline}
              disabled={!current}
              onClick={planner.stop}
            >
              <IconPlayerStop aria-hidden="true" size={18} /> Stop
            </button>
          </div>
          <dl className={css.facts}>
            <Fact
              name="Planned"
              value={task.start === null ? "Not yet" : span(task.start, task.minutes)}
            />
            <Fact name="Focused" value={duration(task.focusedSec / 60)} />
            <Fact
              name={over ? "Over by" : running ? "Ends at" : "Would end at"}
              value={
                over
                  ? duration(task.focusedSec / 60 - task.minutes)
                  : clock(Math.min(DAY_END, nowMin + seconds / 60))
              }
            />
          </dl>
          <TaskActions task={task} planner={planner} controls={controls} />
        </>
      ) : (
        <p className={css.empty}>Select a task in the day or the inbox to focus on it.</p>
      )}
      <div className={css.summary}>
        <h3>Today so far</h3>
        <dl className={css.facts}>
          <Fact name="Planned" value={duration(today.planned)} />
          <Fact name="Focused" value={duration(today.focused)} />
          <Fact name="Done" value={`${today.done} of ${today.count}`} />
        </dl>
        <PaceSwitch planner={planner} className={css.pace} />
      </div>
    </section>
  )
}

const Fact = ({ name, value }: { readonly name: string; readonly value: string }) => (
  <div>
    <dt>{name}</dt>
    <dd>{value}</dd>
  </div>
)

function TaskActions({ task, planner, controls }: PartProps & { readonly task: Task }) {
  return (
    <div className={css.actions}>
      <button type="button" className={css.text} onClick={() => planner.complete(task, !task.done)}>
        <IconCheck aria-hidden="true" size={16} /> {task.done ? "Reopen" : "Mark done"}
      </button>
      <button type="button" className={css.text} onClick={() => controls.pickUp(task)}>
        <IconArrowsMoveVertical aria-hidden="true" size={16} />{" "}
        {task.start === null ? "Choose slot" : "Move"}
      </button>
      <button type="button" className={css.text} onClick={() => planner.openEditor(task)}>
        <IconPencil aria-hidden="true" size={16} /> Edit
      </button>
      {task.start !== null && (
        <button type="button" className={css.text} onClick={() => planner.unschedule(task)}>
          <IconInbox aria-hidden="true" size={16} /> To inbox
        </button>
      )}
      <button type="button" className={css.text} onClick={() => planner.remove(task)}>
        <IconTrash aria-hidden="true" size={16} /> Remove
      </button>
    </div>
  )
}
