"use client"

import {
  IconArrowBackUp,
  IconArrowsMoveHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlayerTrackNext,
  IconPlus,
  IconRipple,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type RefObject, useRef, useState } from "react"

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
import { WeekSheet } from "./week-sheet"

import css from "./river.module.css"

const DAY = DAY_END - DAY_START
const HOURS = Array.from({ length: DAY / 60 }, (_, index) => DAY_START + index * 60)
const SETTLE = { duration: 640, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
/** Up to this length a block has no room for its name, so the name floats under it. */
const SMALL = 30

const part = (minutes: number) => `${(minutes / DAY) * 100}%`
const offset = (minute: number) => part(minute - DAY_START)

export function River() {
  return (
    <Notices className={`${css.theme} ${css.notices}`}>
      <Page />
    </Notices>
  )
}

function Page() {
  const planner = usePlanner()
  const [weekOpen, setWeekOpen] = useState(false)
  const water = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLElement>(null)
  const shelf = useRef<HTMLElement>(null)

  const controls = usePlacement({
    planner,
    settle: SETTLE,
    scroller: () => scroller.current,
    locate: (x, y) => {
      const band = scroller.current?.getBoundingClientRect()
      const day = water.current?.getBoundingClientRect()
      const bank = shelf.current?.getBoundingClientRect()
      if (bank && x >= bank.left && x <= bank.right && y >= bank.top && y <= bank.bottom)
        return { over: "tray" }
      if (!band || !day || y < band.top - 24 || y > band.bottom + 24) return null
      return { over: "timeline", minute: DAY_START + ((x - day.left) / day.width) * DAY }
    },
  })
  const { placement } = controls
  const { today, openEditor } = planner

  return (
    <main className={`${css.theme} ${css.page}`} style={{ "--tick": `${planner.tickMs}ms` }}>
      <header className={css.header}>
        <div className={css.title}>
          <h1>
            {TODAY.weekday}, {TODAY.date} {TODAY.month}
          </h1>
          <nav aria-label="Tide" className={css.headerActions}>
            <Link href="/" className={css.home}>
              <IconRipple aria-hidden="true" size={20} stroke={1.75} /> Tide
            </Link>
            <button type="button" className={css.quiet} onClick={() => setWeekOpen(true)}>
              Weekly review
            </button>
            <button type="button" className={css.quiet} onClick={() => openEditor(null)}>
              <IconPlus aria-hidden="true" size={18} /> Add a task
            </button>
          </nav>
        </div>
        <div className={css.dayLine}>
          <span style={{ transform: `scaleX(${today.share})` }} />
        </div>
        <p>
          {duration(today.focused)} of {duration(today.planned)} focused
          <span>
            {today.done} of {today.count} done
          </span>
        </p>
      </header>

      <Band planner={planner} controls={controls} waterRef={water} scrollerRef={scroller} />
      <div className={css.bank}>
        <Shelf planner={planner} controls={controls} ref={shelf} />
        <FocusCard planner={planner} />
      </div>

      {placement?.source === "pointer" && (
        <div
          ref={controls.ghostRef}
          className={css.ghost}
          data-category={placement.task.category}
          aria-hidden="true"
        >
          <CategoryIcon category={placement.task.category} />
          {placement.task.title}
        </div>
      )}
      <PlacementBar controls={controls} className={css.bar} axis="horizontal" />
      <TaskEditor
        planner={planner}
        length="slider"
        mark={(category) => <CategoryIcon category={category} size={16} />}
        theme={css.theme ?? ""}
        className={css.editor}
      />
      <WeekSheet week={planner.week} open={weekOpen} onOpenChange={setWeekOpen} />
    </main>
  )
}

interface PartProps {
  readonly planner: Planner
  readonly controls: PlacementControls
}

/** The day itself: a stretch of water along the hours, moving sideways. */
function Band({
  planner,
  controls,
  waterRef,
  scrollerRef,
}: PartProps & {
  readonly waterRef: RefObject<HTMLDivElement | null>
  readonly scrollerRef: RefObject<HTMLElement | null>
}) {
  const { scheduled, sessions, nowMin, running, active, focusTask, tasks, selectedId } = planner
  const { placement } = controls
  const now = useRef<HTMLDivElement>(null)
  const showNow = useOpenAtNow(scrollerRef, now)
  const selected = tasks.find((task) => task.id === selectedId)

  const drift = (direction: 1 | -1) => {
    const band = scrollerRef.current
    band?.scrollBy({
      left: direction * band.clientWidth * 0.6,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    })
  }

  return (
    <section aria-labelledby="river" className={css.river}>
      <div className={css.riverHead}>
        <h2 id="river">The day</h2>
        <div className={css.steer}>
          <button type="button" className={css.quiet} onClick={() => drift(-1)}>
            <IconChevronLeft aria-hidden="true" size={18} /> Earlier
          </button>
          <button type="button" className={css.quiet} onClick={showNow}>
            Now
          </button>
          <button type="button" className={css.quiet} onClick={() => drift(1)}>
            Later <IconChevronRight aria-hidden="true" size={18} />
          </button>
        </div>
      </div>
      <section aria-label="Hours of the day" className={css.scroller} ref={scrollerRef}>
        <div className={css.water} ref={waterRef}>
          {HOURS.map((minute) => (
            <span
              key={minute}
              className={css.hour}
              data-covered={(nowMin - minute < 24 && nowMin - minute > -20) || undefined}
              style={{ left: offset(minute) }}
            >
              {clock(minute)}
            </span>
          ))}
          <div className={css.far} aria-hidden="true">
            <span />
          </div>
          <ol className={css.blocks}>
            {scheduled.map((task, index) => (
              <Block
                key={task.id}
                task={task}
                room={(scheduled[index + 1]?.start ?? DAY_END) - task.start}
                live={running && active?.taskId === task.id}
                selected={focusTask?.id === task.id}
                moving={placement?.task.id === task.id}
                planner={planner}
                controls={controls}
              />
            ))}
          </ol>
          <div className={css.near} aria-hidden="true">
            <span />
          </div>
          {sessions.map((session, index) => (
            <span
              key={session.from}
              className={css.deep}
              data-live={(running && index === sessions.length - 1) || undefined}
              style={{
                left: offset(session.from / 60),
                width: part((session.to - session.from) / 60),
              }}
            />
          ))}
          {placement?.over === "timeline" && placement.start !== null && (
            <div
              data-preview=""
              className={css.preview}
              data-problem={placement.problem !== null || undefined}
              style={{ left: offset(placement.start), width: part(placement.task.minutes) }}
            >
              <span>{placement.problem ?? span(placement.start, placement.task.minutes)}</span>
            </div>
          )}
          <div ref={now} className={css.now} style={{ left: offset(nowMin) }}>
            <span>{clock(nowMin)}</span>
          </div>
        </div>
      </section>
      <div className={css.strip}>
        {selected ? (
          <Actions key={selected.id} task={selected} planner={planner} controls={controls} />
        ) : (
          <p>Select a block to act on it, or drag a chip from the shelf onto the water.</p>
        )}
      </div>
    </section>
  )
}

function Block({
  task,
  room,
  live,
  selected,
  moving,
  planner,
  controls,
}: PartProps & {
  readonly task: ScheduledTask
  /** Minutes until the next block, which a name under a small block may take. */
  readonly room: number
  readonly live: boolean
  readonly selected: boolean
  readonly moving: boolean
}) {
  const small = task.minutes <= SMALL
  return (
    <li
      data-block={task.id}
      className={css.block}
      data-done={task.done || undefined}
      data-live={live || undefined}
      data-moving={moving || undefined}
      data-small={small || undefined}
      style={{
        left: offset(task.start),
        width: part(task.minutes),
        "--room": Math.min(150, room) / task.minutes,
      }}
    >
      <button
        type="button"
        data-focus={task.id}
        data-category={task.category}
        aria-pressed={selected}
        onPointerDown={(event) => controls.pick(event, task)}
        onClick={() => planner.select(task.id)}
      >
        {task.done ? (
          <IconCheck aria-hidden="true" size={18} stroke={2} />
        ) : (
          <CategoryIcon category={task.category} />
        )}
        <span className={css.name}>{task.title}</span>
        <span className="sr-only">
          , {CATEGORY_NAMES[task.category]}, {spokenSpan(task.start, task.minutes)}
          {task.done ? ", done" : ""}
        </span>
        <span className={css.level} aria-hidden="true">
          <span style={{ transform: `scaleX(${shareOf(task)})` }} />
        </span>
      </button>
    </li>
  )
}

function Actions({ task, planner, controls }: PartProps & { readonly task: Task }) {
  const live = planner.running && planner.active?.taskId === task.id
  return (
    <fieldset className={css.actions} aria-label={`Actions for ${task.title}`}>
      <button type="button" onClick={() => planner.complete(task, !task.done)}>
        <IconCheck aria-hidden="true" size={18} /> {task.done ? "Reopen" : "Done"}
      </button>
      {live ? (
        <button type="button" onClick={planner.pause}>
          <IconPlayerPause aria-hidden="true" size={18} /> Pause
        </button>
      ) : (
        <button type="button" onClick={() => planner.start(task)}>
          <IconPlayerPlay aria-hidden="true" size={18} /> Focus
        </button>
      )}
      <button type="button" onClick={() => controls.pickUp(task)}>
        <IconArrowsMoveHorizontal aria-hidden="true" size={18} />{" "}
        {task.start === null ? "Place" : "Move"}
      </button>
      {task.start === null ? (
        <button type="button" onClick={() => planner.scheduleNext(task)}>
          <IconPlayerTrackNext aria-hidden="true" size={18} /> Next slot
        </button>
      ) : (
        <button type="button" onClick={() => planner.unschedule(task)}>
          <IconArrowBackUp aria-hidden="true" size={18} /> To shelf
        </button>
      )}
      <button type="button" onClick={() => planner.openEditor(task)}>
        <IconPencil aria-hidden="true" size={18} /> Edit
      </button>
      <button type="button" onClick={() => planner.remove(task)}>
        <IconTrash aria-hidden="true" size={18} /> Remove
      </button>
    </fieldset>
  )
}

function Shelf({
  planner,
  controls,
  ref,
}: PartProps & { readonly ref: RefObject<HTMLElement | null> }) {
  const { waiting, focusTask, select } = planner
  const { placement } = controls
  return (
    <section
      aria-labelledby="shelf"
      className={css.shelf}
      ref={ref}
      data-over={(placement?.over === "tray" && placement.task.start !== null) || undefined}
    >
      <h2 id="shelf">
        On the shelf <span>{waiting.length} waiting</span>
      </h2>
      <ul>
        {waiting.map((task) => (
          <li key={task.id} data-moving={placement?.task.id === task.id || undefined}>
            <button
              type="button"
              className={css.chip}
              data-focus={task.id}
              data-category={task.category}
              aria-pressed={focusTask?.id === task.id}
              onPointerDown={(event) => controls.pick(event, task)}
              onClick={() => select(task.id)}
            >
              <CategoryIcon category={task.category} />
              {task.title}
              <span>{duration(task.minutes)}</span>
              <span className="sr-only">, {CATEGORY_NAMES[task.category]}</span>
            </button>
          </li>
        ))}
      </ul>
      {waiting.length === 0 && (
        <p>The shelf is empty. Add a task, or bring one back from the water.</p>
      )}
    </section>
  )
}

function FocusCard({ planner }: { readonly planner: Planner }) {
  const { focusTask: task, active, running, nowMin } = planner
  if (task === null)
    return (
      <section aria-labelledby="focus" className={css.focus}>
        <h2 id="focus">Nothing to focus on yet</h2>
        <p>Pick a block on the water or a chip from the shelf.</p>
      </section>
    )
  const current = active?.taskId === task.id
  const seconds = remainingSec(task)
  return (
    <section aria-labelledby="focus" className={css.focus} data-live={running || undefined}>
      <div className={css.focusHead}>
        <h2 id="focus">{task.title}</h2>
        <p>
          {task.start === null ? "On the shelf" : span(task.start, task.minutes)}
          {seconds > 0 && !task.done && (
            <span>
              {running ? "ends" : "would end"} at {clock(Math.min(DAY_END, nowMin + seconds / 60))}
            </span>
          )}
        </p>
      </div>
      <div className={css.basin}>
        <div
          className={css.fill}
          style={{ transform: `translateX(${(shareOf(task) - 1) * 100}%)` }}
          aria-hidden="true"
        >
          <span />
        </div>
        <div role="timer" className={css.timer}>
          {countdown(seconds)}
        </div>
        <p>
          <span>{duration(task.focusedSec / 60)} in</span>
          <span>{duration(Math.ceil(seconds / 60))} left</span>
        </p>
      </div>
      <div className={css.focusActions}>
        {running ? (
          <button type="button" className={css.primary} onClick={planner.pause}>
            <IconPlayerPause aria-hidden="true" size={18} /> Pause
          </button>
        ) : (
          <button type="button" className={css.primary} onClick={() => planner.start(task)}>
            <IconPlayerPlay aria-hidden="true" size={18} /> {current ? "Resume" : "Start focus"}
          </button>
        )}
        <button type="button" className={css.quiet} disabled={!current} onClick={planner.stop}>
          <IconPlayerStop aria-hidden="true" size={18} /> Stop
        </button>
        <PaceSwitch planner={planner} className={css.pace} />
      </div>
    </section>
  )
}
