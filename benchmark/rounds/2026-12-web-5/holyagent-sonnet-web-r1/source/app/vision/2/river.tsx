"use client"

import { Button } from "@base-ui/react/button"
import {
  IconArrowsHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconStack2,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { FastClock } from "../../tide/fast-clock"
import {
  categoryName,
  clockText,
  DAY_LENGTH,
  DAY_START,
  dayTotals,
  HOURS,
  isScheduled,
  lengthText,
  progressOf,
  remainingSeconds,
  scheduledTasks,
  spanText,
  type Task,
  timerText,
  waitingTasks,
} from "../../tide/model"
import { Notices } from "../../tide/notices"
import { Placement } from "../../tide/placement"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { prefersReducedMotion, useTaskDrag } from "../../tide/use-task-drag"
import { type Tide, useTide } from "../../tide/use-tide"
import { useToday } from "../../tide/use-today"
import { CategoryIcon } from "./category-icon"
import { WeekSheet } from "./week-sheet"

import styles from "./river.module.css"

const share = (minutes: number) => `${(minutes / DAY_LENGTH) * 100}%`
const along = (minutes: number) => share(minutes - DAY_START)

const FocusCard = ({ tide }: { readonly tide: Tide }) => {
  const { focusTask: task, timer } = tide
  if (task === undefined)
    return (
      <section className={styles.focus} aria-label="Focus">
        <h2 className={styles.focusTitle}>Still water</h2>
        <p>Nothing is waiting for focus. Add a task to begin.</p>
      </section>
    )
  const status = timer?.taskId === task.id ? timer.status : null
  const progress = progressOf(task)
  return (
    <section
      className={styles.focus}
      aria-labelledby="river-focus"
      data-running={status === "running" || undefined}
    >
      <div className={styles.focusText}>
        <h2 className={styles.focusTitle} id="river-focus">
          {task.title}
        </h2>
        <p>
          {task.start === null ? "Not on the river yet" : spanText(task.start, task.minutes)},{" "}
          {Math.floor(task.focused / 60)} of {task.minutes} min focused
        </p>
        <div className={styles.focusControls}>
          {status === "running" ? (
            <Button className={styles.primary} onClick={tide.pause}>
              <IconPlayerPauseFilled size={18} aria-hidden="true" />
              Pause
            </Button>
          ) : status === "finished" ? (
            <Button className={styles.primary} onClick={tide.extend}>
              <IconPlus size={18} aria-hidden="true" />
              Add 15 min
            </Button>
          ) : (
            <Button
              className={styles.primary}
              onClick={() => tide.start(task.id)}
              disabled={task.done}
              focusableWhenDisabled
            >
              <IconPlayerPlayFilled size={18} aria-hidden="true" />
              {status === "paused" ? "Resume" : task.done ? "Done" : "Start focus"}
            </Button>
          )}
          {status === "finished" ? (
            <Button className={styles.quietButton} onClick={() => tide.toggleDone(task.id)}>
              <IconCheck size={18} aria-hidden="true" />
              Done
            </Button>
          ) : (
            <Button className={styles.quietButton} onClick={tide.stop} disabled={status === null}>
              <IconPlayerStopFilled size={18} aria-hidden="true" />
              Stop
            </Button>
          )}
        </div>
      </div>
      <p className={styles.numerals} role="timer" aria-label={`Time left for ${task.title}`}>
        {timerText(remainingSeconds(task))}
      </p>
      <div className={styles.basin} aria-hidden="true">
        <div
          className={styles.basinWater}
          key={task.id}
          style={{ transform: `translateX(${(progress - 1) * 100}%)` }}
        >
          {progress > 0 && progress < 1 ? <span className={styles.basinEdge} /> : null}
        </div>
      </div>
    </section>
  )
}

/** Vision 2: the day as a river, with the tide coming in. */
export const River = ({ builtOn }: { readonly builtOn: string }) => {
  const tide = useTide()
  const { today, lastWeekSpan } = useToday(builtOn)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [week, setWeek] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)

  const { drag, previewRef, begin } = useTaskDrag({
    tide,
    scrollers: [scroller],
    settle: { duration: 700, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" },
    locate: ({ x, y, grabX, source, task }) => {
      const bank = shelf.current?.getBoundingClientRect()
      if (bank && y > bank.top - 12 && y < bank.bottom + 12 && x > bank.left && x < bank.right)
        return "waiting"
      const river = track.current?.getBoundingClientRect()
      const frame = scroller.current?.getBoundingClientRect()
      if (!river || !frame || y < frame.top - 24 || y > frame.bottom + 24) return null
      const hour = river.width / (DAY_LENGTH / 60)
      const hold = source === "timeline" ? grabX : Math.min(grabX, (task.minutes / 60) * hour * 0.5)
      return DAY_START + ((x - hold - river.left) / hour) * 60
    },
  })

  const glide = (left: number, behavior: ScrollBehavior) =>
    scroller.current?.scrollTo({ left, behavior: prefersReducedMotion() ? "instant" : behavior })
  const drift = (direction: number) => {
    const element = scroller.current
    if (element !== null)
      glide(element.scrollLeft + direction * element.clientWidth * 0.6, "smooth")
  }
  const toNow = (behavior: ScrollBehavior) => {
    const element = scroller.current
    if (element === null) return
    const river = element.scrollWidth
    glide(((tide.now - DAY_START) / DAY_LENGTH) * river - element.clientWidth * 0.32, behavior)
  }
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow("instant")
  })

  const totals = dayTotals(tide.tasks)
  const waiting = waitingTasks(tide.tasks)
  const { selected, placing, placingTask, timed } = tide
  const target = drag?.target?.kind === "slot" ? drag.target : null
  const ghost =
    target !== null && drag !== null
      ? { start: target.start, task: drag.task, blocked: target.blocker !== undefined }
      : placing !== null && placingTask !== undefined
        ? { start: placing.start, task: placingTask, blocked: false }
        : null
  const pick = (task: Task) => tide.select(tide.selectedId === task.id ? null : task.id)

  return (
    <div
      className={`${styles.theme} ${styles.page}`}
      style={{ "--tick": tide.fast ? "250ms" : "1s" } as CSSProperties}
    >
      <header className={styles.header}>
        <div className={styles.heading}>
          <h1 className={styles.date}>
            {today.weekday}, {today.day} {today.month}
          </h1>
          <div className={styles.plan} aria-hidden="true">
            <span style={{ transform: `scaleX(${totals.share})` }} />
          </div>
          <p className={styles.planText}>
            {lengthText(Math.floor(totals.focused))} focused of {lengthText(totals.planned)}{" "}
            planned, {totals.done} of {totals.count} tasks done
          </p>
        </div>
        <div className={styles.controls}>
          <Link href="/" prefetch={false} className={styles.home}>
            Tide
          </Link>
          <FastClock tide={tide} styles={styles} />
          <Button className={styles.quietButton} onClick={() => setWeek(true)}>
            Last week
          </Button>
          <Button className={styles.quietButton} onClick={() => setEditing({ mode: "add" })}>
            <IconPlus size={18} aria-hidden="true" />
            Add task
          </Button>
        </div>
        <fieldset className={styles.drift} aria-label="Move along the day">
          <Button className={styles.driftButton} onClick={() => drift(-1)}>
            <IconChevronLeft size={18} aria-hidden="true" />
            Earlier
          </Button>
          <Button className={styles.driftButton} onClick={() => toNow("smooth")}>
            Now
          </Button>
          <Button className={styles.driftButton} onClick={() => drift(1)}>
            Later
            <IconChevronRight size={18} aria-hidden="true" />
          </Button>
        </fieldset>
      </header>

      <main className={styles.main}>
        <div className={styles.river}>
          <div className={styles.water} aria-hidden="true">
            <span className={styles.waveBack} />
          </div>
          <section
            ref={scroller}
            className={styles.scroller}
            aria-label="The day along its hours"
            // It scrolls, so the keyboard has to reach it.
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
          >
            <div ref={track} className={styles.track}>
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className={styles.hour}
                  style={{ left: along(hour * 60) }}
                  aria-hidden="true"
                >
                  {clockText(hour * 60)}
                </span>
              ))}
              {tide.sessions.map((session) => (
                <span
                  key={`${session.taskId}-${session.start}`}
                  className={styles.deep}
                  style={{
                    left: along(session.start / 60),
                    width: share((session.end - session.start) / 60),
                  }}
                  aria-hidden="true"
                />
              ))}
              <div className={styles.now} style={{ left: along(tide.now) }} aria-hidden="true">
                <span>{clockText(tide.now)}</span>
              </div>
              <ol className={styles.blocks}>
                {scheduledTasks(tide.tasks).map((task) => (
                  <li
                    key={task.id}
                    style={{ left: along(task.start), width: share(task.minutes) }}
                    data-lifted={
                      drag?.task.id === task.id || placing?.taskId === task.id || undefined
                    }
                  >
                    <button
                      type="button"
                      className={styles.block}
                      data-task-block={task.id}
                      data-category={task.category}
                      data-size={task.minutes < 30 ? "tiny" : task.minutes < 45 ? "small" : "wide"}
                      data-done={task.done || undefined}
                      data-running={(tide.running && timed?.id === task.id) || undefined}
                      aria-pressed={tide.selectedId === task.id}
                      onPointerDown={(event) => begin(event, task)}
                      onClick={() => pick(task)}
                    >
                      <span
                        className={styles.blockWater}
                        style={{ transform: `scaleX(${progressOf(task)})` }}
                        aria-hidden="true"
                      />
                      <span className={styles.blockIcon}>
                        {task.done ? (
                          <IconCheck size={18} stroke={2} aria-hidden="true" />
                        ) : (
                          <CategoryIcon category={task.category} />
                        )}
                      </span>
                      <span className={styles.blockTitle}>{task.title}</span>
                      <span className={styles.blockTime}>{spanText(task.start, task.minutes)}</span>
                      <span className="visually-hidden">
                        {categoryName(task.category)}
                        {task.done ? ", done" : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              {ghost === null ? null : (
                <div
                  className={styles.ghost}
                  data-slot-preview=""
                  data-blocked={ghost.blocked || undefined}
                  style={{ left: along(ghost.start), width: share(ghost.task.minutes) }}
                  aria-hidden="true"
                >
                  <span>{ghost.blocked ? "Too narrow here" : clockText(ghost.start)}</span>
                </div>
              )}
            </div>
          </section>
          <span className={styles.waveFront} aria-hidden="true" />
        </div>

        <div className={styles.dock}>
          {placing !== null ? (
            <Placement tide={tide} styles={styles} />
          ) : selected === undefined ? (
            <p className={styles.hint}>Select a task to move, start or finish it.</p>
          ) : (
            <section
              className={styles.actions}
              key={selected.id}
              aria-label={`Actions for ${selected.title}`}
            >
              <h2>{selected.title}</h2>
              <div>
                <Button className={styles.action} onClick={() => tide.toggleDone(selected.id)}>
                  <IconCheck size={18} aria-hidden="true" />
                  {selected.done ? "Reopen" : "Done"}
                </Button>
                {selected.done || tide.timer?.taskId === selected.id ? null : (
                  <Button className={styles.action} onClick={() => tide.start(selected.id)}>
                    <IconPlayerPlayFilled size={18} aria-hidden="true" />
                    Focus
                  </Button>
                )}
                <Button className={styles.action} onClick={() => tide.placeBegin(selected.id)}>
                  <IconArrowsHorizontal size={18} aria-hidden="true" />
                  {isScheduled(selected) ? "Move" : "Float"}
                </Button>
                {isScheduled(selected) ? (
                  <Button className={styles.action} onClick={() => tide.unschedule(selected.id)}>
                    <IconStack2 size={18} aria-hidden="true" />
                    To shelf
                  </Button>
                ) : null}
                <Button
                  className={styles.action}
                  onClick={() => setEditing({ mode: "edit", id: selected.id })}
                >
                  <IconPencil size={18} aria-hidden="true" />
                  Edit
                </Button>
                <Button className={styles.action} onClick={() => tide.remove(selected.id)}>
                  <IconTrash size={18} aria-hidden="true" />
                  Remove
                </Button>
              </div>
            </section>
          )}
        </div>

        <div className={styles.bank}>
          <section
            ref={shelf}
            className={styles.shelf}
            aria-labelledby="river-shelf"
            data-target={drag?.target?.kind === "waiting" || undefined}
          >
            <h2 className={styles.shelfTitle} id="river-shelf">
              On the shelf
            </h2>
            {waiting.length === 0 ? (
              <p>Everything is afloat. Add a task, or bring one back here.</p>
            ) : (
              <ul className={styles.chips}>
                {waiting.map((task) => (
                  <li key={task.id} data-lifted={drag?.task.id === task.id || undefined}>
                    <button
                      type="button"
                      className={styles.chip}
                      data-task-block={task.id}
                      data-category={task.category}
                      data-done={task.done || undefined}
                      aria-pressed={tide.selectedId === task.id}
                      onPointerDown={(event) => begin(event, task)}
                      onClick={() => pick(task)}
                    >
                      {task.done ? (
                        <IconCheck size={18} aria-hidden="true" />
                      ) : (
                        <CategoryIcon category={task.category} />
                      )}
                      <span className={styles.chipTitle}>{task.title}</span>
                      <span>{task.minutes} min</span>
                      <span className="visually-hidden">
                        {categoryName(task.category)}
                        {task.done ? ", done" : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <FocusCard tide={tide} />
        </div>
      </main>

      {drag === null ? null : (
        <div
          ref={previewRef}
          className={styles.preview}
          data-category={drag.task.category}
          aria-hidden="true"
        >
          <CategoryIcon category={drag.task.category} />
          <span className={styles.chipTitle}>{drag.task.title}</span>
          <span>
            {target === null || target.blocker !== undefined
              ? `${drag.task.minutes} min`
              : spanText(target.start, drag.task.minutes)}
          </span>
        </div>
      )}

      {timed === undefined ? null : (
        <section className={styles.live} aria-label="Focus in progress">
          <span className={styles.liveTitle}>{timed.title}</span>
          <span className={styles.liveTime}>{timerText(remainingSeconds(timed))}</span>
          {tide.running ? (
            <Button className={styles.iconButton} aria-label="Pause focus" onClick={tide.pause}>
              <IconPlayerPauseFilled size={18} aria-hidden="true" />
            </Button>
          ) : (
            <Button
              className={styles.iconButton}
              aria-label="Resume focus"
              onClick={() => tide.start(timed.id)}
            >
              <IconPlayerPlayFilled size={18} aria-hidden="true" />
            </Button>
          )}
        </section>
      )}

      <Notices tide={tide} styles={styles} />
      <WeekSheet open={week} onOpenChange={setWeek} span={lastWeekSpan} />
      <TaskDialog
        tide={tide}
        editing={editing}
        onClose={() => setEditing(null)}
        styles={styles}
        theme={styles["theme"] ?? ""}
        waitingLabel="On the shelf"
        marker={(category) => (
          <span className={styles.marker} data-category={category}>
            <CategoryIcon category={category} />
          </span>
        )}
      />
    </div>
  )
}
