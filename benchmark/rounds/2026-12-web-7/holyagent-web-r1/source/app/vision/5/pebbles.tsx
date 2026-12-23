"use client"

import {
  IconArrowBackUp,
  IconArrowsMoveVertical,
  IconBottle,
  IconCalendarWeek,
  IconCheck,
  IconFocus2,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlayerTrackNext,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type RefObject, useLayoutEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { CATEGORY_NAMES, DAY_END, DAY_START, type Task, TODAY } from "../../tide/data"
import { Notices } from "../../tide/notices"
import { PaceSwitch } from "../../tide/pace-switch"
import { PlacementBar } from "../../tide/placement-bar"
import { remainingSec, type ScheduledTask, shareOf } from "../../tide/plan"
import { TaskEditor } from "../../tide/task-editor"
import { clock, countdown, duration, span, spokenSpan } from "../../tide/time"
import { useOpenAtNow } from "../../tide/use-open-at-now"
import { type PlacementControls, usePlacement } from "../../tide/use-placement"
import { type Planner, usePlanner } from "../../tide/use-planner"
import { Jar } from "./jar"
import { across, course, DAY, pebbleSize, shapeOf, widthOf } from "./stream"
import { WeekStacks } from "./week-stacks"

import css from "./pebbles.module.css"

const SETTLE = { duration: 560, easing: "cubic-bezier(0.34, 1.45, 0.5, 1)" }
const HOURS = Array.from({ length: DAY / 60 }, (_, index) => DAY_START + index * 60)

const VIEWS = [
  { id: "pile", label: "Pile", Icon: IconStack2 },
  { id: "stream", label: "Stream", Icon: IconRipple },
  { id: "jar", label: "Jar", Icon: IconBottle },
  { id: "week", label: "Week", Icon: IconCalendarWeek },
] as const

const part = (minutes: number) => `${(minutes / DAY) * 100}%`
const offset = (minute: number) => part(minute - DAY_START)
/** The bank with more room, where a pebble's card lies. */
const roomySide = (minute: number) => (across(minute) > 50 ? "left" : "right")

export function Pebbles() {
  return (
    <Notices className={`${css.theme} ${css.notices}`}>
      <Page />
    </Notices>
  )
}

function Page() {
  const planner = usePlanner()
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("stream")
  const tray = useRef<HTMLElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLElement>(null)

  const controls = usePlacement({
    planner,
    settle: SETTLE,
    hold: "middle",
    scroller: () => scroller.current,
    locate: (x, y) => {
      const pile = tray.current?.getBoundingClientRect()
      if (pile && x >= pile.left && x <= pile.right && y >= pile.top && y <= pile.bottom)
        return { over: "tray" }
      const panel = scroller.current?.getBoundingClientRect()
      const day = water.current?.getBoundingClientRect()
      if (!panel || !day || x < panel.left - 16 || x > panel.right + 16) return null
      return { over: "timeline", minute: DAY_START + ((y - day.top) / day.height) * DAY }
    },
    onPickUp: () => setView("stream"),
  })
  const { placement } = controls
  const { running, focusTask, openEditor } = planner

  return (
    <main className={`${css.theme} ${css.page}`} style={{ "--tick": `${planner.tickMs}ms` }}>
      <header className={css.header}>
        <h1>
          {TODAY.weekday} {TODAY.date} {TODAY.month}
        </h1>
        <Link href="/" className={css.home}>
          Tide
        </Link>
        <button type="button" className={css.button} onClick={() => openEditor(null)}>
          <IconPlus aria-hidden="true" size={18} stroke={2.5} /> Add a task
        </button>
      </header>

      <div
        className={css.panels}
        data-view={view}
        style={{ "--view": VIEWS.findIndex(({ id }) => id === view) }}
      >
        <Tray planner={planner} controls={controls} ref={tray} />
        <Stream planner={planner} controls={controls} scrollerRef={scroller} waterRef={water} />
        <JarPanel planner={planner} controls={controls} />
        <WeekStacks week={planner.week} />
      </div>

      <nav aria-label="Views" className={css.views}>
        {VIEWS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "true" : undefined}
            onClick={() => setView(id)}
          >
            <Icon aria-hidden="true" size={22} />
            {id === "jar" && running && focusTask ? (
              <span>
                Jar <span className={css.live}>{countdown(remainingSec(focusTask))}</span>
              </span>
            ) : (
              label
            )}
          </button>
        ))}
      </nav>

      {placement?.source === "pointer" && (
        <div
          ref={controls.ghostRef}
          className={css.ghost}
          data-category={placement.task.category}
          style={{ ...pebbleSize(placement.task), borderRadius: shapeOf(placement.task.id) }}
          aria-hidden="true"
        >
          <CategoryIcon category={placement.task.category} size={22} />
        </div>
      )}
      <PlacementBar controls={controls} className={css.bar} />
      <TaskEditor
        planner={planner}
        length="presets"
        mark={(category) => (
          <span className={css.dot} data-category={category}>
            <CategoryIcon category={category} size={14} stroke={2} />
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

/** When the pile changes, the pebbles that stay roll to their new places. */
const useShift = (pile: RefObject<HTMLElement | null>, names: string) => {
  const places = useRef(new Map<string, readonly [number, number]>())
  useLayoutEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    const next = new Map<string, readonly [number, number]>()
    for (const pebble of pile.current?.querySelectorAll<HTMLElement>("[data-pebble]") ?? []) {
      const id = pebble.dataset["pebble"] ?? ""
      const before = places.current.get(id)
      const { offsetLeft: left, offsetTop: top } = pebble
      next.set(id, [left, top])
      if (!before || still || (before[0] === left && before[1] === top)) continue
      pebble.animate(
        [{ translate: `${before[0] - left}px ${before[1] - top}px` }, { translate: "0px 0px" }],
        SETTLE,
      )
    }
    places.current = next
  }, [pile, names])
}

function Tray({
  planner,
  controls,
  ref,
}: PartProps & { readonly ref: RefObject<HTMLElement | null> }) {
  const { waiting, focusTask, select } = planner
  const { placement } = controls
  useShift(ref, waiting.map((task) => task.id).join())
  return (
    <section
      aria-labelledby="pile"
      className={css.tray}
      data-panel="pile"
      data-over={(placement?.over === "tray" && placement.task.start !== null) || undefined}
      ref={ref}
    >
      <h2 id="pile">
        The pile <span>{waiting.length} waiting</span>
      </h2>
      <ul>
        {waiting.map((task) => (
          <li
            key={task.id}
            data-pebble={task.id}
            data-moving={placement?.task.id === task.id || undefined}
          >
            <button
              type="button"
              className={css.waiting}
              data-focus={task.id}
              data-category={task.category}
              aria-pressed={focusTask?.id === task.id}
              onPointerDown={(event) => controls.pick(event, task)}
              onClick={() => select(task.id)}
            >
              <span
                className={css.pebble}
                style={{ ...pebbleSize(task), borderRadius: shapeOf(task.id) }}
              >
                <CategoryIcon category={task.category} size={22} />
              </span>
              <span className={css.card}>
                {task.title}
                <span>
                  {duration(task.minutes)}
                  <span className="sr-only">, {CATEGORY_NAMES[task.category]}</span>
                </span>
              </span>
            </button>
            <button type="button" className={css.setDown} onClick={() => controls.pickUp(task)}>
              Set down<span className="sr-only"> {task.title}</span>
            </button>
          </li>
        ))}
      </ul>
      {waiting.length === 0 && (
        <p>The pile is empty. Add a task, or carry a pebble back from the stream.</p>
      )}
    </section>
  )
}

function Stream({
  planner,
  controls,
  scrollerRef,
  waterRef,
}: PartProps & {
  readonly scrollerRef: RefObject<HTMLElement | null>
  readonly waterRef: RefObject<HTMLDivElement | null>
}) {
  const { scheduled, sessions, nowMin, today } = planner
  const { placement } = controls
  const now = useRef<HTMLDivElement>(null)
  const showNow = useOpenAtNow(scrollerRef, now)
  const landing =
    placement?.over === "timeline" && placement.start !== null
      ? { task: placement.task, start: placement.start, problem: placement.problem }
      : null
  return (
    <section aria-labelledby="stream" className={css.stream} data-panel="stream">
      <div className={css.streamHead}>
        <h2 id="stream">
          Today{" "}
          <span>
            {today.done} of {today.count} done
          </span>
        </h2>
        <button type="button" className={css.quiet} onClick={showNow}>
          <IconFocus2 aria-hidden="true" size={18} /> Now
        </button>
      </div>
      <section aria-label="Hours of the day" className={css.scroller} ref={scrollerRef}>
        <div className={css.water} ref={waterRef}>
          <svg
            viewBox={`0 0 100 ${DAY}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            className={css.course}
          >
            <path className={css.bankLine} d={course(DAY_START, DAY_END)} />
            <path className={css.flow} d={course(DAY_START, DAY_END)} />
            {sessions.map((session) => (
              <path
                key={session.from}
                className={css.deep}
                d={course(session.from / 60, session.to / 60)}
              />
            ))}
            <path className={css.ripple} d={course(DAY_START, DAY_END)} />
          </svg>
          {HOURS.map((minute) => (
            <span
              key={minute}
              className={css.hour}
              data-side={roomySide(minute) === "left" ? "right" : "left"}
              data-covered={Math.abs(nowMin - minute) < 14 || undefined}
              style={{ top: offset(minute), "--x": `${across(minute)}%` }}
            >
              {clock(minute)}
            </span>
          ))}
          <div
            ref={now}
            className={css.now}
            data-side={roomySide(nowMin) === "left" ? "right" : "left"}
            style={{ top: offset(nowMin), "--x": `${across(nowMin)}%` }}
          >
            <span>{clock(nowMin)}</span>
          </div>
          <ol className={css.resting}>
            {scheduled.map((task) => (
              <Resting
                key={task.id}
                task={task}
                moving={placement?.task.id === task.id}
                planner={planner}
                controls={controls}
              />
            ))}
          </ol>
          {landing && (
            <div
              data-preview=""
              className={css.landing}
              data-problem={landing.problem !== null || undefined}
              data-side={roomySide(landing.start + landing.task.minutes / 2)}
              style={{
                top: offset(landing.start),
                height: part(landing.task.minutes),
                "--x": `${across(landing.start + landing.task.minutes / 2)}%`,
                "--w": `${widthOf(landing.task.minutes)}px`,
              }}
            >
              <span style={{ borderRadius: shapeOf(landing.task.id) }} />
              <span className={css.card}>
                {landing.problem ?? span(landing.start, landing.task.minutes)}
              </span>
            </div>
          )}
        </div>
      </section>
    </section>
  )
}

function Resting({
  task,
  moving,
  planner,
  controls,
}: PartProps & { readonly task: ScheduledTask; readonly moving: boolean }) {
  const middle = task.start + task.minutes / 2
  return (
    <li
      data-moving={moving || undefined}
      data-done={task.done || undefined}
      data-small={task.minutes <= 30 || undefined}
      data-side={roomySide(middle)}
      style={{
        top: offset(task.start),
        height: part(task.minutes),
        "--x": `${across(middle)}%`,
        "--w": `${widthOf(task.minutes)}px`,
      }}
    >
      <button
        type="button"
        data-focus={task.id}
        data-category={task.category}
        aria-pressed={planner.focusTask?.id === task.id}
        onPointerDown={(event) => controls.pick(event, task)}
        onClick={() => planner.select(task.id)}
      >
        <span
          className={css.pebble}
          data-block={task.id}
          style={{ borderRadius: shapeOf(task.id) }}
        >
          <span className={css.done} style={{ transform: `scaleY(${shareOf(task)})` }} />
          {task.done ? (
            <IconCheck aria-hidden="true" size={20} stroke={2.5} />
          ) : (
            <CategoryIcon category={task.category} size={20} />
          )}
        </span>
        <span className={css.card}>
          <span className={css.cardTitle}>{task.title}</span>
          <span aria-hidden="true">{span(task.start, task.minutes)}</span>
          <span className="sr-only">
            , {CATEGORY_NAMES[task.category]}, {spokenSpan(task.start, task.minutes)}
            {task.done ? ", done" : ""}
          </span>
        </span>
      </button>
    </li>
  )
}

function JarPanel({ planner, controls }: PartProps) {
  const { focusTask: task, active, running } = planner
  if (task === null)
    return (
      <section aria-labelledby="jar" className={css.jarPanel} data-panel="jar">
        <h2 id="jar">The jar is empty</h2>
        <p>Pick a pebble to focus on.</p>
      </section>
    )
  const seconds = remainingSec(task)
  return (
    <section aria-labelledby="jar" className={css.jarPanel} data-panel="jar">
      <h2 id="jar">{task.title}</h2>
      <p>
        {task.start === null ? "On the pile" : span(task.start, task.minutes)},{" "}
        {CATEGORY_NAMES[task.category].toLowerCase()}
      </p>
      <Jar key={task.id} task={task} live={running} />
      <div className={css.reading}>
        <div role="timer">{countdown(seconds)}</div>
        <p>
          {duration(task.focusedSec / 60)} in, {duration(Math.ceil(seconds / 60))} left
        </p>
      </div>
      <div className={css.jarButtons}>
        {running ? (
          <button type="button" className={css.primary} onClick={planner.pause}>
            <IconPlayerPause aria-hidden="true" size={20} /> Pause
          </button>
        ) : (
          <button type="button" className={css.primary} onClick={() => planner.start(task)}>
            <IconPlayerPlay aria-hidden="true" size={20} /> {active ? "Resume" : "Start focus"}
          </button>
        )}
        <button type="button" className={css.button} disabled={!active} onClick={planner.stop}>
          <IconPlayerStop aria-hidden="true" size={20} /> Stop
        </button>
      </div>
      <PebbleActions task={task} planner={planner} controls={controls} />
      <PaceSwitch planner={planner} className={css.pace} />
    </section>
  )
}

function PebbleActions({ task, planner, controls }: PartProps & { readonly task: Task }) {
  return (
    <div className={css.actions}>
      <button
        type="button"
        className={css.quiet}
        onClick={() => planner.complete(task, !task.done)}
      >
        <IconCheck aria-hidden="true" size={18} /> {task.done ? "Reopen" : "Done"}
      </button>
      <button type="button" className={css.quiet} onClick={() => controls.pickUp(task)}>
        <IconArrowsMoveVertical aria-hidden="true" size={18} />{" "}
        {task.start === null ? "Set down" : "Move"}
      </button>
      <button type="button" className={css.quiet} onClick={() => planner.openEditor(task)}>
        <IconPencil aria-hidden="true" size={18} /> Edit
      </button>
      {task.start === null ? (
        <button type="button" className={css.quiet} onClick={() => planner.scheduleNext(task)}>
          <IconPlayerTrackNext aria-hidden="true" size={18} /> Next gap
        </button>
      ) : (
        <button type="button" className={css.quiet} onClick={() => planner.unschedule(task)}>
          <IconArrowBackUp aria-hidden="true" size={18} /> To pile
        </button>
      )}
      <button type="button" className={css.quiet} onClick={() => planner.remove(task)}>
        <IconTrash aria-hidden="true" size={18} /> Remove
      </button>
    </div>
  )
}
