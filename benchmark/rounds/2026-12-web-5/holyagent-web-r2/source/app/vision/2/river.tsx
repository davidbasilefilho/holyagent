"use client"

import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { useReview, useToday } from "../../lib/calendar"
import { CATEGORY_NAMES, DAY_END, DAY_START, SLOT, type Task } from "../../lib/data"
import { clock, clockOfSeconds, countdown, length, percent, span } from "../../lib/format"
import { prefersReducedMotion } from "../../lib/motion"
import { type Point, usePlacement } from "../../lib/placement"
import { progressOf, remainingOf, tickMs, usePlanner } from "../../lib/planner"
import { CATEGORY_ICONS } from "../../ui/categories"
import { Digits } from "../../ui/digits"
import { NoticeBar } from "../../ui/notice"
import { PaceSwitch } from "../../ui/pace-switch"
import { PlacingBar } from "../../ui/placing-bar"
import { CLOSED, type Editor, TaskDialog } from "../../ui/task-dialog"
import { WeekSheet } from "./week-sheet"

import styles from "./river.module.css"

const HOURS = (DAY_END - DAY_START) / 60
const LABELS = Array.from({ length: HOURS + 1 }, (_, index) => DAY_START + index * 60)

/** A place along the river, in hours of `--hour` px each. */
const along = (minutes: number) => `calc(var(--hour) * ${(minutes - DAY_START) / 60})`
const reach = (minutes: number) => `calc(var(--hour) * ${minutes / 60})`

const within = (element: Element | null, { x, y }: Point) => {
  const rect = element?.getBoundingClientRect()
  return (
    rect !== undefined && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  )
}

/** Vision 2: the day as a band of water, tasks afloat on it and a timer that fills like a tide. */
export function River({ fonts }: { readonly fonts: string }) {
  const planner = usePlanner()
  const review = useReview(planner.tasks)
  const today = useToday()
  const [selected, setSelected] = useState<string | null>("grant")
  const [editor, setEditor] = useState<Editor>(CLOSED)
  const [weekOpen, setWeekOpen] = useState(false)
  const scroller = useRef<HTMLElement>(null)
  const river = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const theme = `${fonts} ${styles["theme"]}`

  const placement = usePlacement({
    planner,
    fit: "nearest",
    settle: { duration: 720, easing: "cubic-bezier(0.4, 0.05, 0.2, 1)" },
    locate: (point) => {
      if (within(shelf.current, point)) return "tray"
      const rect = river.current?.getBoundingClientRect()
      return rect !== undefined && within(scroller.current, point)
        ? DAY_START + ((point.x - rect.left) / rect.width) * (DAY_END - DAY_START)
        : null
    },
    scroller: () => (scroller.current === null ? null : { element: scroller.current, axis: "x" }),
  })
  const { target, lift } = placement

  /** Brings a minute of the day to a third of the way along the band. */
  const flowTo = (minutes: number, smooth = true) => {
    const band = scroller.current
    if (band === null || river.current === null) return
    const x = ((minutes - DAY_START) / (DAY_END - DAY_START)) * river.current.offsetWidth
    band.scrollTo({
      left: x - band.clientWidth * 0.3,
      behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto",
    })
  }
  const drift = (direction: -1 | 1) =>
    scroller.current?.scrollBy({
      left: direction * scroller.current.clientWidth * 0.6,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    })
  const opening = useRef(planner.now / 60)
  useEffect(() => {
    const band = scroller.current
    if (band === null || river.current === null) return
    const share = (opening.current - DAY_START) / (DAY_END - DAY_START)
    band.scrollLeft = share * river.current.offsetWidth - band.clientWidth * 0.3
  }, [])

  const { focus, totals } = planner
  const chosen = planner.find(selected)
  const held = planner.find(target?.id ?? null)
  const card =
    focus?.task ??
    (chosen?.done === false ? chosen : undefined) ??
    planner.scheduled.find((task) => !task.done && task.start + task.duration > planner.now / 60)
  const running = focus?.running === true
  const timeUp = card !== undefined && focus !== null && remainingOf(card) === 0
  const share = percent(totals.focused, totals.planned)

  const remove = (id: string) => {
    planner.remove(id)
    setSelected(null)
  }

  return (
    <main
      className={`${theme} ${styles["page"]}`}
      style={{ "--tick": `${tickMs(planner.fast)}ms` } as CSSProperties}
    >
      <header className={styles["header"]}>
        <h1>
          {today.weekday}, {today.day} {today.month}
        </h1>
        <div className={styles["headActions"]}>
          <button type="button" className={styles["pill"]} onClick={() => setWeekOpen(true)}>
            <IconRipple size={20} aria-hidden="true" /> Your week
          </button>
          <button
            type="button"
            className={styles["pill"]}
            onClick={() => setEditor({ open: true, id: null })}
          >
            <IconPlus size={20} aria-hidden="true" /> Add a task
          </button>
        </div>
        <div className={styles["plan"]}>
          <div className={styles["planLine"]} aria-hidden="true">
            <i style={{ transform: `scaleX(${share / 100})` }} />
          </div>
          <p>
            {length(totals.focused)} of the {length(totals.planned)} planned is focused,{" "}
            {totals.done} of {totals.count} tasks done
          </p>
        </div>
      </header>

      <section className={styles["band"]} aria-labelledby="river-title">
        <h2 id="river-title" className={styles["hidden"]}>
          The day
        </h2>
        <section
          className={styles["scroller"]}
          ref={scroller}
          // The band scrolls sideways, so the keyboard needs a stop on it.
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          aria-label="River of the day, 06:00 to 23:00"
        >
          <div className={styles["river"]} ref={river}>
            {LABELS.map((minutes) => (
              <span
                key={minutes}
                className={styles["hour"]}
                style={{ left: along(minutes) }}
                aria-hidden="true"
              >
                {clock(minutes)}
              </span>
            ))}
            <div className={styles["water"]} aria-hidden="true">
              <div className={styles["waveBack"]} />
              <div className={styles["waveFront"]} />
              <div className={styles["depth"]}>
                {planner.sessions.map((session) => (
                  <i
                    key={`${session.taskId}-${session.from}`}
                    style={{
                      left: along(session.from / 60),
                      width: reach((session.to - session.from) / 60),
                    }}
                  />
                ))}
              </div>
            </div>
            <div className={styles["now"]} style={{ left: along(planner.now / 60) }}>
              <span>
                <span className={styles["hidden"]}>Now </span>
                {clockOfSeconds(planner.now)}
              </span>
            </div>
            <ol>
              {planner.scheduled.map((task) => {
                const Icon = CATEGORY_ICONS[task.category]
                return (
                  <li
                    key={task.id}
                    className={styles["block"]}
                    style={{ left: along(task.start), width: reach(task.duration) }}
                    data-task={task.id}
                    data-category={task.category}
                    data-size={
                      task.duration === SLOT ? "tiny" : task.duration <= 30 ? "small" : undefined
                    }
                    data-done={task.done || undefined}
                    data-lifted={target?.id === task.id || undefined}
                    onPointerDown={(event) => placement.grab(event, task)}
                  >
                    <button
                      type="button"
                      data-main=""
                      aria-pressed={selected === task.id}
                      onClick={() => setSelected(selected === task.id ? null : task.id)}
                    >
                      {task.done ? (
                        <IconCheck size={18} stroke={2.4} aria-hidden="true" />
                      ) : (
                        <Icon size={18} aria-hidden="true" />
                      )}
                      <span className={styles["blockTitle"]}>{task.title}</span>
                      <span className={styles["blockTime"]}>{span(task.start, task.duration)}</span>
                      <span className={styles["hidden"]}>
                        {CATEGORY_NAMES[task.category]}
                        {task.done ? ", done" : ""}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
            <div className={styles["foam"]} aria-hidden="true" />
            {held !== undefined && target !== null && target.start !== null && (
              <div
                className={styles["landing"]}
                data-preview=""
                data-blocked={target.blocked === undefined ? undefined : ""}
                style={{ left: along(target.start), width: reach(held.duration) }}
              >
                <span>
                  {target.blocked === undefined
                    ? clock(target.start)
                    : `Taken by ${target.blocked.title}`}
                </span>
              </div>
            )}
          </div>
        </section>
        <div className={styles["foot"]}>
          <div className={styles["flow"]}>
            <button type="button" className={styles["soft"]} onClick={() => drift(-1)}>
              <IconChevronLeft size={18} aria-hidden="true" /> Earlier
            </button>
            <button
              type="button"
              className={styles["soft"]}
              onClick={() => flowTo(planner.now / 60)}
            >
              Now
            </button>
            <button type="button" className={styles["soft"]} onClick={() => drift(1)}>
              Later <IconChevronRight size={18} aria-hidden="true" />
            </button>
            {focus !== null && (
              <a className={styles["glance"]} href="#focus-title">
                <span className={styles["hidden"]}>Go to the timer, </span>
                {countdown(remainingOf(focus.task))}
              </a>
            )}
          </div>
          {chosen === undefined ? (
            <p className={styles["hint"]}>Choose a task to start, move or change it.</p>
          ) : (
            <Actions
              key={chosen.id}
              task={chosen}
              running={running && focus.task.id === chosen.id}
              onDone={() => planner.toggleDone(chosen.id)}
              onStart={() => planner.start(chosen.id)}
              onPause={planner.pause}
              onMove={() => placement.pickUp(chosen)}
              onShelve={() => placement.shelve(chosen.id)}
              onEdit={() => setEditor({ open: true, id: chosen.id })}
              onRemove={() => remove(chosen.id)}
            />
          )}
        </div>
      </section>

      <section
        className={styles["shelf"]}
        ref={shelf}
        aria-labelledby="shelf-title"
        data-over={(target?.tray === true && held?.start !== null) || undefined}
      >
        <h2 id="shelf-title">On the bank</h2>
        <p className={styles["shelfNote"]}>
          {planner.waiting.length === 0
            ? "Everything is afloat. Add a task, or bring one back from the river."
            : `${planner.waiting.length} waiting. Drag one onto the water.`}
        </p>
        <ul>
          {planner.waiting.map((task) => {
            const Icon = CATEGORY_ICONS[task.category]
            return (
              <li
                key={task.id}
                className={styles["chip"]}
                data-task={task.id}
                data-category={task.category}
                data-done={task.done || undefined}
                data-lifted={target?.id === task.id || undefined}
                onPointerDown={(event) => placement.grab(event, task)}
              >
                <button
                  type="button"
                  data-main=""
                  aria-pressed={selected === task.id}
                  onClick={() => setSelected(selected === task.id ? null : task.id)}
                >
                  <i>
                    {task.done ? (
                      <IconCheck size={18} stroke={2.4} aria-hidden="true" />
                    ) : (
                      <Icon size={18} aria-hidden="true" />
                    )}
                  </i>
                  {task.title}
                  <small>{length(task.duration)}</small>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className={styles["focus"]} aria-labelledby="focus-title">
        {card === undefined ? (
          <>
            <h2 id="focus-title">Slack water</h2>
            <p>Nothing is left on the river. Choose a chip from the bank to focus on it.</p>
          </>
        ) : (
          <>
            <div className={styles["focusHead"]}>
              <h2 id="focus-title">{card.title}</h2>
              <p>
                {card.start === null
                  ? `${length(card.duration)}, still on the bank`
                  : span(card.start, card.duration)}
              </p>
            </div>
            <div className={styles["basin"]} data-running={running || undefined}>
              <div
                className={styles["tide"]}
                style={{ transform: `translateX(${(progressOf(card) - 1) * 100}%)` }}
                aria-hidden="true"
              />
              <div className={styles["timer"]} role="timer">
                <span className={styles["hidden"]}>Time left </span>
                <Digits value={countdown(remainingOf(card))} />
              </div>
            </div>
            <div className={styles["focusActions"]}>
              {timeUp ? (
                <button
                  type="button"
                  className={styles["primary"]}
                  onClick={() => planner.toggleDone(card.id)}
                >
                  <IconCheck size={20} aria-hidden="true" /> Mark done
                </button>
              ) : running ? (
                <button type="button" className={styles["primary"]} onClick={planner.pause}>
                  <IconPlayerPauseFilled size={20} aria-hidden="true" /> Pause
                </button>
              ) : (
                <button
                  type="button"
                  className={styles["primary"]}
                  onClick={() => planner.start(card.id)}
                >
                  <IconPlayerPlayFilled size={20} aria-hidden="true" />
                  {focus === null ? "Start focus" : "Carry on"}
                </button>
              )}
              {timeUp && (
                <button type="button" className={styles["pill"]} onClick={planner.extend}>
                  15 more minutes
                </button>
              )}
              {focus !== null && (
                <button type="button" className={styles["pill"]} onClick={planner.stop}>
                  <IconPlayerStopFilled size={18} aria-hidden="true" /> Stop
                </button>
              )}
              <PaceSwitch planner={planner} className={styles["pace"]} />
            </div>
          </>
        )}
      </section>

      {lift !== null && held !== undefined && target?.via === "pointer" && (
        <div
          ref={placement.ghost}
          className={styles["ghost"]}
          style={{
            transform: `translate(${lift.x}px, ${lift.y}px)`,
            width: lift.width,
            height: lift.height,
          }}
          data-category={held.category}
          aria-hidden="true"
        >
          {held.title}
        </div>
      )}
      <WeekSheet review={review} theme={theme} open={weekOpen} onOpenChange={setWeekOpen} />
      <PlacingBar planner={planner} placement={placement} theme={theme} />
      <NoticeBar planner={planner} theme={theme} />
      <TaskDialog planner={planner} editor={editor} setEditor={setEditor} theme={theme} />
    </main>
  )
}

interface ActionsProps {
  readonly task: Task
  readonly running: boolean
  readonly onDone: () => void
  readonly onStart: () => void
  readonly onPause: () => void
  readonly onMove: () => void
  readonly onShelve: () => void
  readonly onEdit: () => void
  readonly onRemove: () => void
}

/** What the chosen task can do, in a row that keeps its place whether a task is chosen or not. */
function Actions({ task, running, ...on }: ActionsProps) {
  return (
    <div className={styles["actions"]} role="toolbar" aria-label={`Actions for ${task.title}`}>
      <button type="button" className={styles["soft"]} onClick={on.onDone}>
        <IconCheck size={18} aria-hidden="true" /> <span>{task.done ? "Not done" : "Done"}</span>
      </button>
      {!task.done && remainingOf(task) > 0 && (
        <button
          type="button"
          className={styles["soft"]}
          onClick={running ? on.onPause : on.onStart}
        >
          {running ? (
            <IconPlayerPauseFilled size={18} aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled size={18} aria-hidden="true" />
          )}{" "}
          <span>{running ? "Pause" : "Start focus"}</span>
        </button>
      )}
      <button type="button" className={styles["soft"]} onClick={on.onMove}>
        <IconArrowsHorizontal size={18} aria-hidden="true" />{" "}
        <span>{task.start === null ? "Set afloat" : "Move"}</span>
      </button>
      {task.start !== null && (
        <button type="button" className={styles["soft"]} onClick={on.onShelve}>
          <IconArrowBackUp size={18} aria-hidden="true" /> <span>Back to the bank</span>
        </button>
      )}
      <button type="button" className={styles["soft"]} onClick={on.onEdit}>
        <IconPencil size={18} aria-hidden="true" /> <span>Edit</span>
      </button>
      <button type="button" className={styles["soft"]} onClick={on.onRemove}>
        <IconTrash size={18} aria-hidden="true" /> <span>Remove</span>
      </button>
    </div>
  )
}
