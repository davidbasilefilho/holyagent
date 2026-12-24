"use client"

import { Slider } from "@base-ui/react/slider"
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconGripVertical,
  IconPlus,
  IconRipple,
} from "@tabler/icons-react"
import Link from "next/link"
import { useLayoutEffect, useRef, useState } from "react"

import { timerActions, timerStatus } from "../../tide/actions"
import { CATEGORY_NAMES, type CategoryId, type Task } from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { CATEGORY_ICONS } from "../../tide/icons"
import { flyFrom, prefersStill, taskElement } from "../../tide/motion"
import {
  Announcer,
  PlacingBar,
  PlacingSurface,
  TaskDialog,
  TideRoot,
  Toasts,
  useEditor,
} from "../../tide/parts"
import { usePlacing } from "../../tide/placing"
import { nearestFit, progress, remaining, type Tide, useTide } from "../../tide/store"
import { TaskPopover } from "../../tide/task-popover"
import {
  clamp,
  clock,
  countdown,
  DAY_LENGTH,
  DAY_START,
  dayAndMonth,
  duration,
  HOURS,
  SLOT,
  span,
  weekday,
} from "../../tide/time"
import { useView } from "../../tide/view"
import { fonts } from "./fonts"
import { WeekSheet } from "./week-sheet"

import styles from "./vision.module.css"

/** The width of an hour on the river, in pixels. */
const HOUR = 200

const FLIGHT = { duration: 520, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" }

const toPixels = (minutes: number) => (minutes / 60) * HOUR

/** The tinted round icon that marks a category. */
export const Badge = ({ category }: { readonly category: CategoryId }) => {
  const Icon = CATEGORY_ICONS[category]
  return (
    <span className={styles.badge} data-category={category} aria-hidden="true">
      <Icon size={16} stroke={1.75} />
    </span>
  )
}

/** Tide coming in: the day as a river. */
export const Vision = () => (
  <TideRoot className={`${styles.root} ${fonts}`}>
    <River />
  </TideRoot>
)

const River = () => {
  const tide = useTide()
  const [view, setView] = useView(["day", "week"], "day")
  const placing = usePlacing(tide, { orientation: "horizontal" })
  const editor = useEditor()
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLOListElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const [edge, setEdge] = useState<"start" | "end" | null>(null)

  const minuteAt = (x: number) => {
    const left = track.current?.getBoundingClientRect().left ?? 0
    return DAY_START + ((x - left) / HOUR) * 60
  }
  const { drag, ghost, dragProps } = useTaskDrag({
    flight: FLIGHT,
    hold: { x: 24, y: 40 },
    scroller,
    shelf,
    onBegin: placing.cancel,
    locate: (task, point, grab) => {
      const box = scroller.current?.getBoundingClientRect()
      if (box === undefined || point.y < box.top - 40 || point.y > box.bottom + 16) return null
      return nearestFit(tide.tasks, minuteAt(point.x - grab.x), task.minutes, task.id)
    },
    onDrop: tide.schedule,
    onShelve: tide.unschedule,
  })

  const showNow = (behavior: ScrollBehavior) => {
    const width = scroller.current?.clientWidth ?? 0
    const here = toPixels(tide.minute - DAY_START) - Math.min(width * 0.3, 1.5 * HOUR)
    // A block the day is in the middle of shows whole, when there is room for it.
    const current = tide.scheduled.find(
      ({ start, minutes }) =>
        start !== null && start <= tide.minute && tide.minute < start + minutes,
    )
    const isWhole = current !== undefined && toPixels(current.minutes) < width * 0.9
    scroller.current?.scrollTo({
      left: isWhole ? Math.min(here, toPixels((current.start ?? 0) - DAY_START)) : here,
      behavior: prefersStill() ? "instant" : behavior,
    })
  }
  const flow = (direction: 1 | -1) => {
    const width = scroller.current?.clientWidth ?? 0
    scroller.current?.scrollBy({
      left: direction * Math.max(HOUR, Math.floor((width * 0.7) / HOUR) * HOUR),
      behavior: prefersStill() ? "instant" : "smooth",
    })
  }
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current) return
    opened.current = true
    showNow("instant")
  })

  const options = {
    edit: editor.open,
    place: placing.begin,
    shelveLabel: "Back to shelf",
    placeLabel: "Set afloat",
    afterRemove: "#shelf-title",
  }
  const floatFromShelf = (task: Task) => {
    if (task.start === null) flyFrom(task.id, taskElement(task.id)?.getBoundingClientRect(), FLIGHT)
  }
  const outline =
    drag !== null && drag.start !== null
      ? { task: drag.task, start: drag.start }
      : placing.task === undefined
        ? undefined
        : { task: placing.task, start: placing.start }
  const focusShare = clamp(tide.today.focused / Math.max(1, tide.today.planned), 0, 1)

  return (
    <div className={`${styles.root} ${fonts}`} data-timing={tide.focus !== null || undefined}>
      <header className={styles.header}>
        <div>
          <Link href="/" prefetch={false} className={styles.brand}>
            <IconRipple aria-hidden="true" size={20} stroke={1.75} />
            Tide
          </Link>
          <h1>
            {weekday(tide.date)} <span>{dayAndMonth(tide.date)}</span>
          </h1>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.quiet} onClick={() => setView("week")}>
            Weekly review
          </button>
          <button type="button" className={styles.primary} onClick={() => editor.open("new")}>
            <IconPlus aria-hidden="true" size={18} />
            Add task
          </button>
        </div>
        <div className={styles.dayLine} aria-hidden="true">
          <span style={{ transform: `scaleX(${focusShare})` }} />
        </div>
      </header>

      <main>
        <section className={styles.bandSection} aria-labelledby="river-title">
          <div className={styles.bandHead}>
            <h2 id="river-title" className="sr-only">
              The day
            </h2>
            <p>
              {duration(tide.today.focused)} focused of {duration(tide.today.planned)} planned
            </p>
            <div className={styles.flow}>
              <button type="button" disabled={edge === "start"} onClick={() => flow(-1)}>
                <IconChevronLeft aria-hidden="true" size={18} />
                Earlier
              </button>
              <button type="button" onClick={() => showNow("smooth")}>
                Now
              </button>
              <button type="button" disabled={edge === "end"} onClick={() => flow(1)}>
                Later
                <IconChevronRight aria-hidden="true" size={18} />
              </button>
            </div>
          </div>
          <div
            ref={scroller}
            className={styles.scroller}
            data-hscroll=""
            onScroll={(event) => {
              const { scrollLeft, scrollWidth, clientWidth } = event.currentTarget
              setEdge(
                scrollLeft <= 1
                  ? "start"
                  : scrollLeft >= scrollWidth - clientWidth - 1
                    ? "end"
                    : null,
              )
            }}
          >
            <div className={styles.river} style={{ width: toPixels(DAY_LENGTH) }}>
              <div className={styles.waterBack} aria-hidden="true">
                <span />
              </div>
              <ol className={styles.hours} aria-hidden="true">
                {HOURS.map((hour) => (
                  <li
                    key={hour}
                    data-near={Math.abs(hour * 60 - tide.minute) < 20 || undefined}
                    style={{ left: toPixels(hour * 60 - DAY_START) }}
                  >
                    {clock(hour * 60)}
                  </li>
                ))}
              </ol>
              <ol ref={track} className={styles.blocks} aria-label="Tasks on the river">
                {tide.scheduled.map((task) => (
                  <li
                    key={task.id}
                    className={styles.block}
                    data-task={task.id}
                    data-short={task.minutes < 30 || undefined}
                    data-done={task.done || undefined}
                    data-running={tide.focus?.taskId === task.id || undefined}
                    data-dragged={drag?.task.id === task.id || undefined}
                    style={{
                      left: toPixels((task.start ?? 0) - DAY_START),
                      width: toPixels(task.minutes),
                    }}
                    {...dragProps(task)}
                  >
                    <TaskPopover
                      tide={tide}
                      task={task}
                      options={options}
                      className={styles.blockButton}
                      onStart={floatFromShelf}
                      styles={{ ...styles, fonts }}
                    >
                      <BlockText task={task} start={task.start} />
                    </TaskPopover>
                    <span className={styles.deep} aria-hidden="true">
                      <span style={{ transform: `scaleX(${progress(task)})` }} />
                    </span>
                  </li>
                ))}
              </ol>
              <div className={styles.waterFront} aria-hidden="true">
                <span />
              </div>
              {tide.minute >= DAY_START ? (
                <div
                  className={styles.nowLine}
                  style={{ transform: `translateX(${toPixels(tide.minute - DAY_START)}px)` }}
                >
                  <span>
                    <span className="sr-only">Now </span>
                    {clock(tide.minute)}
                  </span>
                </div>
              ) : null}
              <PlacingSurface
                placing={placing}
                className={styles.surface}
                minuteAt={(event) => minuteAt(event.clientX) - (placing.task?.minutes ?? 0) / 2}
              />
              {outline === undefined ? null : (
                <div
                  className={styles.outline}
                  style={{
                    transform: `translateX(${toPixels(outline.start - DAY_START)}px)`,
                    width: toPixels(outline.task.minutes),
                  }}
                  {...(drag === null ? placing.sliderProps : { "aria-hidden": true })}
                >
                  <span>{clock(outline.start)}</span>
                </div>
              )}
            </div>
          </div>
          <PlacingBar placing={placing} styles={styles} />
        </section>

        <div className={styles.bank}>
          <section
            ref={shelf}
            className={styles.shelf}
            data-over={drag?.overShelf === true || undefined}
            aria-labelledby="shelf-title"
          >
            <h2 id="shelf-title" tabIndex={-1}>
              On the bank
            </h2>
            {tide.waiting.length === 0 ? (
              <p className={styles.empty}>
                Every task is on the water. Add one, or drag one back here to let it wait.
              </p>
            ) : (
              <ul className={styles.chips}>
                {tide.waiting.map((task) => (
                  <li
                    key={task.id}
                    data-task={task.id}
                    data-done={task.done || undefined}
                    data-dragged={drag?.task.id === task.id || undefined}
                    className={styles.chip}
                    {...dragProps(task)}
                  >
                    <TaskPopover
                      tide={tide}
                      task={task}
                      options={options}
                      className={styles.chipButton}
                      onStart={floatFromShelf}
                      styles={{ ...styles, fonts }}
                    >
                      <Badge category={task.category} />
                      <span className={styles.chipTitle}>{task.title}</span>
                      <span className={styles.chipTime}>
                        {duration(task.minutes)}
                        <span className="sr-only">, {CATEGORY_NAMES[task.category]}</span>
                      </span>
                    </TaskPopover>
                    <span className={styles.grip} data-grip="" aria-hidden="true">
                      <IconGripVertical size={18} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <FocusCard tide={tide} />
        </div>
      </main>

      {tide.focus !== null && tide.timerTask !== undefined ? (
        <MiniTimer tide={tide} task={tide.timerTask} />
      ) : null}

      {drag === null ? null : (
        <div
          ref={ghost}
          className={styles.ghost}
          data-short={drag.task.minutes < 30 || undefined}
          style={{ width: toPixels(drag.task.minutes) }}
          aria-hidden="true"
        >
          <BlockText task={drag.task} start={drag.start} />
        </div>
      )}

      <WeekSheet
        tide={tide}
        isOpen={view === "week"}
        setIsOpen={(isOpen) => setView(isOpen ? "week" : "day")}
      />
      <TaskDialog
        editor={editor}
        styles={{ ...styles, dialog: `${styles.dialog} ${fonts}` }}
        addLabel="Add task"
        placeholder="Something to set afloat"
        onSave={(editing, draft) => {
          if (editing === "new") tide.add(draft)
          else tide.edit(editing, draft)
        }}
        renderMinutes={(minutes, setMinutes) => (
          <Slider.Root
            className={styles.field}
            value={minutes}
            min={SLOT}
            max={180}
            step={SLOT}
            thumbAlignment="edge"
            onValueChange={(next) => setMinutes(next)}
          >
            <div className={styles.sliderHead}>
              <Slider.Label className={styles.label}>How long</Slider.Label>
              <Slider.Value className={styles.sliderValue}>{() => duration(minutes)}</Slider.Value>
            </div>
            <Slider.Control className={styles.sliderControl}>
              <Slider.Track className={styles.sliderTrack}>
                <Slider.Indicator className={styles.sliderFill} />
                <Slider.Thumb
                  className={styles.sliderThumb}
                  getAriaValueText={() => duration(minutes)}
                />
              </Slider.Track>
            </Slider.Control>
          </Slider.Root>
        )}
        renderCategory={(category) => (
          <>
            <Badge category={category} />
            {CATEGORY_NAMES[category]}
          </>
        )}
      />
      <Toasts styles={{ ...styles, toasts: `${styles.toasts} ${fonts}` }} />
      <Announcer tide={tide} />
    </div>
  )
}

const BlockText = ({ task, start }: { readonly task: Task; readonly start: number | null }) => (
  <span className={styles.blockText}>
    <span className={styles.blockTop}>
      <Badge category={task.category} />
      <span className={styles.blockTime}>
        {start === null ? duration(task.minutes) : clock(start)}
      </span>
      {task.done ? <IconCheck aria-label="Done" size={16} stroke={2} /> : null}
    </span>
    <span className={styles.blockTitle}>{task.title}</span>
    <span className="sr-only">
      {" "}
      {CATEGORY_NAMES[task.category]}, {duration(task.minutes)}
    </span>
  </span>
)

const FocusCard = ({ tide }: { readonly tide: Tide }) => {
  const task = tide.timerTask
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      {task === undefined ? (
        <>
          <h2 id="focus-title">Nothing to focus on</h2>
          <p className={styles.empty}>Add a task, then let the tide come in on it.</p>
        </>
      ) : (
        <>
          <div className={styles.focusHead}>
            <div>
              <h2 id="focus-title">{task.title}</h2>
              <p>
                {task.start === null
                  ? `${duration(task.minutes)}, on the bank`
                  : span(task.start, task.minutes)}
              </p>
              <p className={styles.status}>{timerStatus(tide, task)}</p>
            </div>
            <p className={styles.timer} role="timer" aria-label="Time left">
              {countdown(remaining(task))}
            </p>
          </div>
          <div
            className={styles.basin}
            data-running={
              (tide.focus?.running === true && tide.focus.taskId === task.id) || undefined
            }
            aria-hidden="true"
          >
            <span
              className={styles.basinWater}
              style={{ transform: `translateX(${(progress(task) - 1) * 100}%)` }}
            >
              <span className={styles.basinEdge} />
            </span>
          </div>
          <div className={styles.focusActions}>
            {timerActions(tide, task).map(({ key, label, Icon, run }) => (
              <button
                key={key}
                type="button"
                data-action={key}
                className={key === "run" ? styles.primary : styles.quiet}
                onClick={run}
              >
                <Icon aria-hidden="true" size={18} stroke={1.75} />
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

/** The timer in short at the foot of a narrow screen, where the focus card may be out of view. */
const MiniTimer = ({ tide, task }: { readonly tide: Tide; readonly task: Task }) => {
  const [action] = timerActions(tide, task)
  return (
    <aside className={styles.mini} aria-label="Timer">
      <span className={styles.miniWater} aria-hidden="true">
        <span style={{ transform: `scaleX(${progress(task)})` }} />
      </span>
      <span className={styles.miniTime}>{countdown(remaining(task))}</span>
      <span className={styles.miniTitle}>{task.title}</span>
      {action === undefined ? null : (
        <button type="button" className={styles.primary} onClick={action.run}>
          <action.Icon aria-hidden="true" size={18} />
          {action.label}
        </button>
      )}
    </aside>
  )
}
