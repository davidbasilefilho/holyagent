"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowBackUp,
  IconCheck,
  IconMoon,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlayerTrackNext,
  IconPlus,
  IconRotateClockwise,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type RefObject, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { CATEGORY_NAMES, DAY_END, DAY_START, type Task, TODAY } from "../../tide/data"
import { Notices } from "../../tide/notices"
import { PaceSwitch } from "../../tide/pace-switch"
import { PlacementBar } from "../../tide/placement-bar"
import { remainingSec, shareOf } from "../../tide/plan"
import { TaskEditor } from "../../tide/task-editor"
import { clock, countdown, duration, span, spokenSpan } from "../../tide/time"
import { useInView } from "../../tide/use-in-view"
import { type PlacementControls, usePlacement } from "../../tide/use-placement"
import { type Planner, usePlanner } from "../../tide/use-planner"
import { angleOf, arc, BAND, CENTER, minuteOf, RADIUS, SIZE, turnTo } from "./ring"
import { WeekRings } from "./week-rings"

import css from "./nocturne.module.css"

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 + 1 },
  (_, index) => DAY_START / 60 + index,
)
const SETTLE = { duration: 520, easing: "cubic-bezier(0.45, 0, 0.2, 1)" }
const INNER = RADIUS - BAND / 2 - 10

export function Nocturne() {
  return (
    <Notices className={`${css.theme} ${css.notices}`}>
      <Page />
    </Notices>
  )
}

function Page() {
  const planner = usePlanner()
  const [view, setView] = useState("day")
  const [turn, setTurn] = useState(0)
  const [facing, setFacing] = useState<number | null>(null)
  const dial = useRef<HTMLDivElement>(null)
  const waiting = useRef<HTMLElement>(null)
  const dialInView = useInView(dial, view)

  const controls = usePlacement({
    planner,
    settle: SETTLE,
    strict: true,
    hold: "beside",
    locate: (x, y) => {
      const list = waiting.current?.getBoundingClientRect()
      if (list && x >= list.left && x <= list.right && y >= list.top && y <= list.bottom)
        return { over: "tray" }
      const rect = dial.current?.getBoundingClientRect()
      if (!rect) return null
      const across = x - rect.left - rect.width / 2
      const down = y - rect.top - rect.height / 2
      const reach = Math.hypot(across, down) / (rect.width / 2)
      if (reach < 0.3 || reach > 1.2) return null
      const angle = (Math.atan2(across, -down) * 180) / Math.PI
      return { over: "timeline", minute: minuteOf(angle - turn) }
    },
  })
  const { placement } = controls
  const { running, focusTask, tasks, selectedId } = planner

  // The ring turns to the slot being chosen from the keyboard, or else to the selected task.
  const selected = tasks.find((task) => task.id === selectedId) ?? null
  const shown =
    placement?.source === "keyboard" && placement.start !== null
      ? placement.start + placement.task.minutes / 2
      : selected !== null && selected.start !== null
        ? selected.start + selected.minutes / 2
        : null
  if (shown !== facing) {
    setFacing(shown)
    if (shown !== null) setTurn(turnTo(turn, shown))
  }

  return (
    <main className={`${css.theme} ${css.page}`} style={{ "--tick": `${planner.tickMs}ms` }}>
      <header className={css.header}>
        <h1>
          {TODAY.weekday}{" "}
          <span>
            {TODAY.date} {TODAY.month}
          </span>
        </h1>
        <ToggleGroup
          aria-label="View"
          className={css.views}
          value={[view]}
          onValueChange={([next]) => {
            if (next !== undefined) setView(next)
          }}
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
        <button type="button" className={css.soft} onClick={() => planner.openEditor(null)}>
          <IconPlus aria-hidden="true" size={18} /> New task
        </button>
        <Link href="/" className={css.home}>
          Tide
        </Link>
      </header>

      {view === "week" ? (
        <WeekRings week={planner.week} />
      ) : (
        <div className={css.day}>
          <Waiting planner={planner} controls={controls} ref={waiting} />
          <Dial planner={planner} controls={controls} turn={turn} selected={selected} ref={dial} />
          <div className={css.side}>
            <Details task={focusTask} planner={planner} controls={controls} />
            <Agenda planner={planner} />
          </div>
        </div>
      )}

      {running && focusTask && (!dialInView || view === "week") && (
        <div className={css.mini}>
          <span>{countdown(remainingSec(focusTask))}</span>
          <span>{focusTask.title}</span>
          <button type="button" className={css.primary} onClick={planner.pause}>
            <IconPlayerPause aria-hidden="true" size={18} /> Pause
          </button>
        </div>
      )}
      {placement?.source === "pointer" && (
        <div
          ref={controls.ghostRef}
          className={css.ghost}
          data-category={placement.task.category}
          aria-hidden="true"
        >
          <span className={css.disc}>
            <CategoryIcon category={placement.task.category} />
          </span>
          {placement.task.title}
        </div>
      )}
      <PlacementBar controls={controls} className={css.bar} axis="horizontal" />
      <TaskEditor
        planner={planner}
        length="slider"
        mark={(category) => (
          <span className={css.disc} data-category={category}>
            <CategoryIcon category={category} size={14} />
          </span>
        )}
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

function Dial({
  planner,
  controls,
  turn,
  selected,
  ref,
}: PartProps & {
  readonly turn: number
  readonly selected: Task | null
  readonly ref: RefObject<HTMLDivElement | null>
}) {
  const { scheduled, sessions, nowMin, running, active, select } = planner
  const { placement } = controls
  const preview =
    placement?.over === "timeline" && placement.start !== null
      ? { ...placement, start: placement.start }
      : null
  return (
    <section aria-label="The day as a ring" className={css.dialArea}>
      <div className={css.dial} ref={ref} style={{ "--turn": `${turn}deg` }}>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <g className={css.turning}>
            <path className={css.track} d={arc(DAY_START, DAY_END)} strokeWidth={BAND} />
            {HOURS.map((hour) => (
              <line
                key={hour}
                className={css.hourTick}
                x1={CENTER}
                x2={CENTER}
                y1={CENTER - RADIUS - BAND / 2 - 5}
                y2={CENTER - RADIUS - BAND / 2 - (hour % 3 === 0 ? 14 : 9)}
                transform={`rotate(${angleOf(hour * 60)} ${CENTER} ${CENTER})`}
              />
            ))}
            {sessions.map((session) => (
              <path
                key={session.from}
                className={css.session}
                d={arc(session.from / 60, session.to / 60, INNER)}
              />
            ))}
            {scheduled.map((task, index) => (
              <g
                key={task.id}
                className={css.arc}
                data-category={task.category}
                data-selected={selected?.id === task.id || undefined}
                data-live={(running && active?.taskId === task.id) || undefined}
                data-moving={placement?.task.id === task.id || undefined}
                style={{ "--order": index }}
              >
                <path
                  className={css.planned}
                  pathLength={1}
                  d={arc(task.start, task.start + task.minutes, RADIUS, 0.5)}
                  strokeWidth={BAND - 8}
                  onPointerDown={(event) => controls.pick(event, task)}
                  onClick={() => select(task.id)}
                />
                <path
                  className={css.focused}
                  pathLength={1}
                  d={arc(task.start, task.start + task.minutes, RADIUS, 0.5)}
                  strokeWidth={BAND - 8}
                  strokeDasharray={`${shareOf(task)} 2`}
                />
              </g>
            ))}
            {preview && (
              <path
                className={css.landing}
                data-problem={preview.problem !== null || undefined}
                d={outline(preview.start, preview.start + preview.task.minutes)}
              />
            )}
          </g>
        </svg>

        {HOURS.map((hour) => (
          <span
            key={hour}
            className={css.hour}
            data-major={hour % 3 === 0 || undefined}
            style={{ "--angle": `${angleOf(hour * 60)}deg` }}
          >
            {String(hour).padStart(2, "0")}
          </span>
        ))}
        <span className={css.night} aria-hidden="true">
          <IconMoon size={18} stroke={1.5} />
        </span>

        <ol className={css.marks}>
          {scheduled.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                className={css.discMark}
                data-block={task.id}
                data-focus={task.id}
                data-category={task.category}
                data-done={task.done || undefined}
                data-moving={placement?.task.id === task.id || undefined}
                aria-pressed={selected?.id === task.id}
                style={{ "--angle": `${angleOf(task.start + task.minutes / 2)}deg` }}
                onPointerDown={(event) => controls.pick(event, task)}
                onClick={() => select(task.id)}
              >
                {task.done ? (
                  <IconCheck aria-hidden="true" size={16} stroke={2.5} />
                ) : (
                  <CategoryIcon category={task.category} size={16} />
                )}
                <span className="sr-only">
                  {task.title}, {CATEGORY_NAMES[task.category]},{" "}
                  {spokenSpan(task.start, task.minutes)}
                  {task.done ? ", done" : ""}
                </span>
              </button>
            </li>
          ))}
        </ol>

        <div
          className={css.now}
          data-live={running || undefined}
          style={{ "--now": `${angleOf(nowMin)}deg` }}
        />

        <Readout planner={planner} controls={controls} selected={selected} />
      </div>
    </section>
  )
}

/** The dashed outline of a slot: out along one side of the band and back along the other. */
const outline = (start: number, end: number) => {
  const half = (BAND - 6) / 2
  const outer = arc(start, end, RADIUS + half, 0.4)
  const inner = arc(start, end, RADIUS - half, 0.4)
  const [move = "", sweep = ""] = inner.split("A")
  const [, corner = ""] = move.split("M")
  const target = sweep.split(" ").slice(-2).join(" ")
  const [radius = "", , rotation = "", large = ""] = sweep.split(" ")
  return `${outer}L${target}A${radius} ${radius} ${rotation} ${large} 0 ${corner}Z`
}

/** What the middle of the ring says: where a task would land, what is left, or the time. */
const readingOf = (planner: Planner, controls: PlacementControls, selected: Task | null) => {
  const { placement } = controls
  const { active, running, focusTask, nowMin } = planner
  if (placement?.over === "timeline" && placement.start !== null)
    return placement.problem === null
      ? {
          number: clock(placement.start),
          text: `${placement.task.title} would run until ${clock(placement.start + placement.task.minutes)}`,
        }
      : { number: clock(placement.start), text: placement.problem, problem: true }
  if (placement?.over === "tray" && placement.task.start !== null)
    return { number: "––:––", text: `${placement.task.title} would leave the ring` }
  if (focusTask && (active || selected)) {
    const left = countdown(remainingSec(focusTask))
    if (running) return { number: left, text: `left on ${focusTask.title}` }
    if (active) return { number: left, text: `left, paused on ${focusTask.title}` }
    return { number: left, text: `to focus on ${focusTask.title}` }
  }
  return {
    number: clock(nowMin),
    text:
      focusTask?.start === null || focusTask === null
        ? "The ring is free"
        : focusTask.start > nowMin
          ? `${focusTask.title} starts at ${clock(focusTask.start)}`
          : `${focusTask.title} is on until ${clock(focusTask.start + focusTask.minutes)}`,
  }
}

function Readout({ planner, controls, selected }: PartProps & { readonly selected: Task | null }) {
  const { active, running, focusTask } = planner
  const { number, text, problem = false } = readingOf(planner, controls, selected)
  return (
    <div className={css.readout} data-problem={problem || undefined}>
      <div role="timer" className={css.number} style={{ "--digits": number.length }}>
        {number}
      </div>
      <p>{text}</p>
      <div className={css.readoutActions}>
        {running ? (
          <button type="button" className={css.primary} onClick={planner.pause}>
            <IconPlayerPause aria-hidden="true" size={18} /> Pause
          </button>
        ) : (
          <button
            type="button"
            className={css.primary}
            disabled={focusTask === null}
            onClick={() => focusTask && planner.start(focusTask)}
          >
            <IconPlayerPlay aria-hidden="true" size={18} /> {active ? "Resume" : "Start focus"}
          </button>
        )}
        <button type="button" className={css.soft} disabled={!active} onClick={planner.stop}>
          <IconPlayerStop aria-hidden="true" size={18} /> Stop
        </button>
      </div>
    </div>
  )
}

function Waiting({
  planner,
  controls,
  ref,
}: PartProps & { readonly ref: RefObject<HTMLElement | null> }) {
  const { waiting, focusTask, select, scheduleNext } = planner
  const { placement } = controls
  return (
    <section
      aria-labelledby="waiting"
      className={css.waiting}
      ref={ref}
      data-over={(placement?.over === "tray" && placement.task.start !== null) || undefined}
    >
      <h2 id="waiting">
        Unscheduled <span>{waiting.length}</span>
      </h2>
      <ul>
        {waiting.map((task) => (
          <li key={task.id} data-moving={placement?.task.id === task.id || undefined}>
            <button
              type="button"
              className={css.item}
              data-focus={task.id}
              aria-pressed={focusTask?.id === task.id}
              onPointerDown={(event) => controls.pick(event, task)}
              onClick={() => select(task.id)}
            >
              <span className={css.disc} data-category={task.category}>
                <CategoryIcon category={task.category} />
              </span>
              <span className={css.itemText}>
                {task.title}
                <span>
                  {CATEGORY_NAMES[task.category]}, {duration(task.minutes)}
                </span>
              </span>
            </button>
            <span className={css.itemActions}>
              <button type="button" onClick={() => scheduleNext(task)}>
                Next free slot<span className="sr-only"> for {task.title}</span>
              </button>
              <button type="button" onClick={() => controls.pickUp(task)}>
                Place<span className="sr-only"> {task.title}</span>
              </button>
            </span>
          </li>
        ))}
      </ul>
      {waiting.length === 0 && <p>Every task has its place on the ring.</p>}
      <PaceSwitch planner={planner} className={css.pace} />
    </section>
  )
}

function Details({ task, planner, controls }: PartProps & { readonly task: Task | null }) {
  if (task === null)
    return (
      <section aria-labelledby="details" className={css.details}>
        <h2 id="details">No task selected</h2>
        <p>Choose one on the ring or in a list.</p>
      </section>
    )
  return (
    <section aria-labelledby="details" className={css.details} data-category={task.category}>
      <div className={css.detailsHead}>
        <span className={css.disc} data-category={task.category}>
          <CategoryIcon category={task.category} size={20} />
        </span>
        <h2 id="details">{task.title}</h2>
      </div>
      <p>
        {task.start === null ? "Unscheduled" : span(task.start, task.minutes)},{" "}
        {duration(task.focusedSec / 60)} of {duration(task.minutes)} focused
      </p>
      <div className={css.detailsActions}>
        <button type="button" onClick={() => planner.complete(task, !task.done)}>
          <IconCheck aria-hidden="true" size={18} /> {task.done ? "Reopen" : "Mark done"}
        </button>
        <button type="button" onClick={() => controls.pickUp(task)}>
          <IconRotateClockwise aria-hidden="true" size={18} />{" "}
          {task.start === null ? "Place" : "Move"}
        </button>
        <button type="button" onClick={() => planner.openEditor(task)}>
          <IconPencil aria-hidden="true" size={18} /> Edit
        </button>
        {task.start === null ? (
          <button type="button" onClick={() => planner.scheduleNext(task)}>
            <IconPlayerTrackNext aria-hidden="true" size={18} /> Next slot
          </button>
        ) : (
          <button type="button" onClick={() => planner.unschedule(task)}>
            <IconArrowBackUp aria-hidden="true" size={18} /> Unschedule
          </button>
        )}
        <button type="button" onClick={() => planner.remove(task)}>
          <IconTrash aria-hidden="true" size={18} /> Remove
        </button>
      </div>
    </section>
  )
}

function Agenda({ planner }: { readonly planner: Planner }) {
  const { scheduled, selectedId, select, today } = planner
  return (
    <section aria-labelledby="agenda" className={css.agenda}>
      <h2 id="agenda">
        Agenda{" "}
        <span>
          {today.done} of {today.count} done
        </span>
      </h2>
      <ol>
        {scheduled.map((task) => (
          <li key={task.id} data-done={task.done || undefined}>
            <button
              type="button"
              data-category={task.category}
              aria-pressed={selectedId === task.id}
              onClick={() => select(task.id)}
            >
              <span>{clock(task.start)}</span>
              <span>{task.title}</span>
              {task.done ? (
                <IconCheck aria-hidden="true" size={16} />
              ) : (
                <span>{duration(task.minutes)}</span>
              )}
              {task.done && <span className="sr-only">, done</span>}
            </button>
          </li>
        ))}
      </ol>
      <p>
        {duration(today.focused)} focused of {duration(today.planned)} planned
      </p>
    </section>
  )
}
