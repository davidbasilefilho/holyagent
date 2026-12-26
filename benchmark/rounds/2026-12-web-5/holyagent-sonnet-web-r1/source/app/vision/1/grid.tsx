"use client"

import { Button } from "@base-ui/react/button"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowsVertical,
  IconCheck,
  IconInbox,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { EXAMPLE_REVIEW } from "../../tide/example"
import { FastClock } from "../../tide/fast-clock"
import {
  categoryName,
  type CategoryId,
  clockText,
  compactLength,
  DAY_LENGTH,
  DAY_START,
  dayTotals,
  HOURS,
  isScheduled,
  lengthText,
  percent,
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
import { useRevealSelected } from "../../tide/use-reveal-selected"
import { prefersReducedMotion, useTaskDrag } from "../../tide/use-task-drag"
import { type Tide, useTide } from "../../tide/use-tide"
import { useToday } from "../../tide/use-today"

import styles from "./grid.module.css"

const HOUR = 96
const yOf = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR

type View = "day" | "week"
type Column = "inbox" | "day" | "focus"

const Square = ({ category }: { readonly category: CategoryId }) => (
  <span className={styles.square} data-category={category} aria-hidden="true" />
)

const TaskActions = ({
  tide,
  task,
  onEdit,
  onPlace,
}: {
  readonly tide: Tide
  readonly task: Task
  readonly onEdit: () => void
  readonly onPlace: () => void
}) => (
  <ul className={styles.actions}>
    {tide.timer?.taskId === task.id || task.done ? null : (
      <li>
        <Button className={styles.action} onClick={() => tide.start(task.id)}>
          <IconPlayerPlayFilled size={16} aria-hidden="true" />
          {tide.timer === null ? "Focus" : "Switch focus"}
        </Button>
      </li>
    )}
    <li>
      <Button className={styles.action} onClick={() => tide.toggleDone(task.id)}>
        <IconCheck size={16} aria-hidden="true" />
        {task.done ? "Reopen" : "Done"}
      </Button>
    </li>
    <li>
      <Button className={styles.action} onClick={onPlace}>
        <IconArrowsVertical size={16} aria-hidden="true" />
        {isScheduled(task) ? "Move" : "Place"}
      </Button>
    </li>
    {isScheduled(task) ? (
      <li>
        <Button className={styles.action} onClick={() => tide.unschedule(task.id)}>
          <IconInbox size={16} aria-hidden="true" />
          To inbox
        </Button>
      </li>
    ) : null}
    <li>
      <Button className={styles.action} onClick={onEdit}>
        <IconPencil size={16} aria-hidden="true" />
        Edit
      </Button>
    </li>
    <li>
      <Button className={styles.action} onClick={() => tide.remove(task.id)}>
        <IconTrash size={16} aria-hidden="true" />
        Remove
      </Button>
    </li>
  </ul>
)

const FocusTimer = ({ tide }: { readonly tide: Tide }) => {
  const { focusTask: task, timer } = tide
  if (task === undefined)
    return <p className={styles.quiet}>Nothing is left to focus on. Add a task to go on.</p>
  const status = timer?.taskId === task.id ? timer.status : null
  return (
    <div className={styles.timer} data-running={status === "running" || undefined}>
      <p className={styles.numerals} role="timer" aria-label={`Time left for ${task.title}`}>
        {timerText(remainingSeconds(task))}
      </p>
      <p className={styles.timerTask}>{task.title}</p>
      <p className={styles.timerMeta}>
        {task.start === null ? "Not on the timeline" : spanText(task.start, task.minutes)}
        <span>
          {Math.floor(task.focused / 60)} of {task.minutes} min
        </span>
      </p>
      <div className={styles.band} aria-hidden="true">
        <span style={{ transform: `scaleX(${progressOf(task)})` }} />
      </div>
      <div className={styles.timerControls}>
        {status === "running" ? (
          <Button className={styles.primary} onClick={tide.pause}>
            <IconPlayerPauseFilled size={16} aria-hidden="true" />
            Pause
          </Button>
        ) : status === "finished" ? (
          <Button className={styles.primary} onClick={tide.extend}>
            <IconPlus size={16} aria-hidden="true" />
            Add 15 min
          </Button>
        ) : (
          <Button
            className={styles.primary}
            onClick={() => tide.start(task.id)}
            disabled={task.done}
            focusableWhenDisabled
          >
            <IconPlayerPlayFilled size={16} aria-hidden="true" />
            {status === "paused" ? "Resume" : task.done ? "Done" : "Start focus"}
          </Button>
        )}
        {status === "finished" ? (
          <Button className={styles.secondary} onClick={() => tide.toggleDone(task.id)}>
            <IconCheck size={16} aria-hidden="true" />
            Done
          </Button>
        ) : (
          <Button className={styles.secondary} onClick={tide.stop} disabled={status === null}>
            <IconPlayerStopFilled size={16} aria-hidden="true" />
            Stop
          </Button>
        )}
      </div>
    </div>
  )
}

const Week = ({ dates }: { readonly dates: ReadonlyArray<{ day: number; month: string }> }) => {
  const review = EXAMPLE_REVIEW
  const longest = Math.max(...review.days.map((day) => day.planned))
  return (
    // It scrolls on a small screen, so the keyboard has to reach it.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={styles.week} aria-label="Last week" tabIndex={0}>
      <section className={styles.weekDays} aria-labelledby="grid-days">
        <h2 className={styles.columnTitle} id="grid-days">
          Day by day
        </h2>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Focused against planned</th>
              <th scope="col" className={styles.number}>
                Focused
              </th>
              <th scope="col" className={styles.number}>
                Planned
              </th>
              <th scope="col" className={styles.number}>
                Done
              </th>
            </tr>
          </thead>
          <tbody>
            {review.days.map((day, index) => (
              <tr key={day.name}>
                <th scope="row">
                  {day.name} <span className={styles.rowDate}>{dates[index]?.day}</span>
                </th>
                <td className={styles.barCell}>
                  <span
                    className={styles.barPlan}
                    style={{ "--length": day.planned / longest, "--row": index } as CSSProperties}
                  >
                    <span style={{ width: percent(day.share) }} />
                  </span>
                  <span className="visually-hidden">{percent(day.share)} of the plan</span>
                </td>
                <td className={styles.number}>{compactLength(day.focused)}</td>
                <td className={styles.number}>{compactLength(day.planned)}</td>
                <td className={styles.number}>
                  {day.done}/{day.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{review.best.name} had the most focus</td>
              <td className={styles.number}>{compactLength(review.focused)}</td>
              <td className={styles.number}>{compactLength(review.planned)}</td>
              <td className={styles.number}>
                {review.done}/{review.count}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section className={styles.weekSide} aria-labelledby="grid-total">
        <h2 className={styles.columnTitle} id="grid-total">
          Focused
        </h2>
        <p className={styles.numerals}>{compactLength(review.focused)}</p>
        <p className={styles.timerTask}>{percent(review.share)} of what was planned</p>
        <h2 className={`${styles.columnTitle} ${styles.second}`}>Where the focus went</h2>
        <ul className={styles.shares}>
          {review.categories.map((category) => (
            <li key={category.id}>
              <Square category={category.id} />
              <span>{category.name}</span>
              <span className={styles.number}>{compactLength(category.focused)}</span>
              <span className={styles.number}>{percent(category.share)}</span>
            </li>
          ))}
        </ul>
      </section>
    </section>
  )
}

/** Vision 1: the day set as a page in the Swiss manner. */
export const Grid = ({ builtOn }: { readonly builtOn: string }) => {
  const tide = useTide()
  const { today, lastWeek, lastWeekSpan } = useToday(builtOn)
  const [view, setView] = useState<View>("day")
  const [column, setColumn] = useState<Column>("day")
  const [editing, setEditing] = useState<Editing | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)
  useRevealSelected(tide.selectedId)

  const { drag, previewRef, begin } = useTaskDrag({
    tide,
    scrollers: [scroller],
    settle: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    onStart: () => setColumn("day"),
    locate: ({ x, y, grabY, source }) => {
      const waiting = inbox.current?.getBoundingClientRect()
      if (waiting && waiting.width > 0 && x < waiting.right && y > waiting.top) return "waiting"
      const area = track.current?.getBoundingClientRect()
      const frame = scroller.current?.getBoundingClientRect()
      if (!area || !frame || x < area.left - 24 || x > area.right + 24) return null
      if (y < frame.top - 8 || y > frame.bottom + 8) return null
      return DAY_START + ((y - (source === "timeline" ? grabY : 12) - area.top) / HOUR) * 60
    },
  })

  const jump = (behavior: ScrollBehavior) => {
    const element = scroller.current
    if (element === null) return
    element.scrollTo({ top: yOf(tide.now) - element.clientHeight * 0.3, behavior })
  }
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || view !== "day") return
    opened.current = true
    jump("instant")
  })

  const scheduled = scheduledTasks(tide.tasks)
  const waiting = waitingTasks(tide.tasks)
  const totals = dayTotals(tide.tasks)
  const { selected, placing, placingTask, timed } = tide
  const target = drag?.target?.kind === "slot" ? drag.target : null
  const ghost =
    target !== null && drag !== null
      ? { start: target.start, task: drag.task, blocked: target.blocker !== undefined }
      : placing !== null && placingTask !== undefined
        ? { start: placing.start, task: placingTask, blocked: false }
        : null

  const place = (task: Task) => {
    setColumn("day")
    tide.placeBegin(task.id)
  }
  const pick = (task: Task) => tide.select(tide.selectedId === task.id ? null : task.id)
  const actionsOf = (task: Task) => (
    <TaskActions
      tide={tide}
      task={task}
      onEdit={() => setEditing({ mode: "edit", id: task.id })}
      onPlace={() => place(task)}
    />
  )

  return (
    <div className={`${styles.theme} ${styles.page}`} data-column={column}>
      <header className={styles.header}>
        <h1 className={styles.date}>
          {view === "day" ? `${today.weekday} ${today.day}` : "Last week"}
          <span>{view === "day" ? `${today.month} ${today.year}` : lastWeekSpan}</span>
        </h1>
        {view === "week" ? (
          <dl className={styles.totals}>
            {timed === undefined ? null : (
              <div data-live={tide.running || undefined}>
                <dt>{timed.title}</dt>
                <dd>{timerText(remainingSeconds(timed))}</dd>
              </div>
            )}
          </dl>
        ) : (
          <dl className={styles.totals}>
            <div>
              <dt>Planned</dt>
              <dd>{compactLength(totals.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{compactLength(totals.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {totals.done}/{totals.count}
              </dd>
            </div>
          </dl>
        )}
        <div className={styles.controls}>
          <ToggleGroup
            className={styles.views}
            aria-label="View"
            value={[view]}
            onValueChange={([next]) => {
              if (next === "day" || next === "week") {
                opened.current = false
                setView(next)
              }
            }}
          >
            <Toggle value="day" className={styles.view}>
              Day
            </Toggle>
            <Toggle value="week" className={styles.view}>
              Week
            </Toggle>
          </ToggleGroup>
          <FastClock tide={tide} styles={styles} />
          <Link href="/" prefetch={false} className={styles.home}>
            Tide
          </Link>
        </div>
      </header>

      {view === "week" ? (
        <main className={styles.main} key="week">
          <Week dates={lastWeek} />
        </main>
      ) : (
        <main className={styles.main} key="day">
          <div className={styles.columns}>
            <section
              ref={inbox}
              className={styles.inbox}
              aria-labelledby="grid-inbox"
              data-target={drag?.target?.kind === "waiting" || undefined}
            >
              <div className={styles.columnHead}>
                <h2 className={styles.columnTitle} id="grid-inbox">
                  Inbox
                </h2>
                <span className={styles.count}>{waiting.length}</span>
                <Button className={styles.textButton} onClick={() => setEditing({ mode: "add" })}>
                  <IconPlus size={16} aria-hidden="true" />
                  New task
                </Button>
              </div>
              {waiting.length === 0 ? (
                <p className={styles.quiet}>Everything has a place on the timeline.</p>
              ) : (
                <ul className={styles.list}>
                  {waiting.map((task) => (
                    <li key={task.id} data-lifted={drag?.task.id === task.id || undefined}>
                      <button
                        type="button"
                        className={styles.row}
                        data-task-block={task.id}
                        data-done={task.done || undefined}
                        aria-pressed={tide.selectedId === task.id}
                        onPointerDown={(event) => begin(event, task)}
                        onClick={() => pick(task)}
                      >
                        <span className={styles.rowTitle}>{task.title}</span>
                        <span className={styles.rowLength}>{task.minutes} min</span>
                        <span className={styles.rowCategory}>
                          <Square category={task.category} />
                          {categoryName(task.category)}
                          {task.done ? ", done" : ""}
                        </span>
                      </button>
                      <Button
                        className={styles.place}
                        aria-label={`Place ${task.title} on the timeline`}
                        onClick={() => place(task)}
                      >
                        <IconArrowsVertical size={18} aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.day} aria-labelledby="grid-day">
              <div className={styles.columnHead}>
                <h2 className={styles.columnTitle} id="grid-day">
                  Timeline
                </h2>
                <Button
                  className={styles.textButton}
                  onClick={() => jump(prefersReducedMotion() ? "instant" : "smooth")}
                >
                  Now <span className={styles.mono}>{clockText(tide.now)}</span>
                </Button>
              </div>
              <section
                ref={scroller}
                className={styles.scroller}
                aria-label="Hours of the day"
                // It scrolls, so the keyboard has to reach it.
                // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
              >
                <div
                  ref={track}
                  className={styles.track}
                  style={{ height: (DAY_LENGTH / 60) * HOUR }}
                >
                  {HOURS.map((hour) => (
                    <div
                      key={hour}
                      className={styles.hour}
                      style={{ top: yOf(hour * 60) }}
                      aria-hidden="true"
                    >
                      <span>{clockText(hour * 60)}</span>
                    </div>
                  ))}
                  {tide.sessions.map((session) => (
                    <span
                      key={`${session.taskId}-${session.start}`}
                      className={styles.session}
                      data-live={(tide.running && session === tide.sessions.at(-1)) || undefined}
                      style={{
                        top: yOf(session.start / 60),
                        height: ((session.end - session.start) / 3600) * HOUR,
                      }}
                      aria-hidden="true"
                    />
                  ))}
                  <div className={styles.now} style={{ top: yOf(tide.now) }} aria-hidden="true">
                    <span>{clockText(tide.now)}</span>
                  </div>
                  <ol className={styles.blocks}>
                    {scheduled.map((task) => (
                      <li
                        key={task.id}
                        style={{ top: yOf(task.start), height: (task.minutes / 60) * HOUR }}
                        data-lifted={
                          drag?.task.id === task.id || placing?.taskId === task.id || undefined
                        }
                      >
                        <button
                          type="button"
                          className={styles.block}
                          data-task-block={task.id}
                          data-size={
                            task.minutes < 30 ? "line" : task.minutes < 45 ? "short" : "full"
                          }
                          data-done={task.done || undefined}
                          data-running={(tide.running && timed?.id === task.id) || undefined}
                          aria-pressed={tide.selectedId === task.id}
                          onPointerDown={(event) => begin(event, task)}
                          onClick={() => pick(task)}
                        >
                          {tide.running && timed?.id === task.id ? (
                            <span
                              className={styles.elapsed}
                              style={{ transform: `scaleY(${progressOf(task)})` }}
                              aria-hidden="true"
                            />
                          ) : null}
                          <span className={styles.blockTitle}>
                            <Square category={task.category} />
                            <span>{task.title}</span>
                          </span>
                          <span className={styles.blockSpan}>
                            {spanText(task.start, task.minutes)}
                          </span>
                          <span className={styles.blockMeta}>
                            {categoryName(task.category)}
                            {task.done
                              ? ", done"
                              : task.focused > 0
                                ? `, ${Math.floor(task.focused / 60)} of ${task.minutes} min focused`
                                : ""}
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
                      style={{ top: yOf(ghost.start), height: (ghost.task.minutes / 60) * HOUR }}
                      aria-hidden="true"
                    >
                      <span>
                        {ghost.blocked
                          ? `No room for ${ghost.task.minutes} min`
                          : spanText(ghost.start, ghost.task.minutes)}
                      </span>
                    </div>
                  )}
                </div>
              </section>
              <Placement tide={tide} styles={styles} />
            </section>

            <section className={styles.focus} aria-labelledby="grid-focus">
              <div className={styles.columnHead}>
                <h2 className={styles.columnTitle} id="grid-focus">
                  Focus
                </h2>
              </div>
              <FocusTimer tide={tide} />
              <div className={styles.selected}>
                <h3 className={styles.columnTitle}>{selected?.title ?? "No task selected"}</h3>
                {selected === undefined ? (
                  <p className={styles.quiet}>
                    Select a task to place, edit or finish it, or drag it to its hour.
                  </p>
                ) : (
                  <>
                    <p className={styles.quiet}>
                      {categoryName(selected.category)}, {lengthText(selected.minutes)}
                    </p>
                    {actionsOf(selected)}
                  </>
                )}
              </div>
            </section>
          </div>

          {selected === undefined || placing !== null ? null : (
            <section className={styles.strip} aria-label={`Actions for ${selected.title}`}>
              <h3>{selected.title}</h3>
              {actionsOf(selected)}
            </section>
          )}

          <nav className={styles.tabs} aria-label="Columns">
            {(["inbox", "day", "focus"] as const).map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={column === name}
                onClick={() => setColumn(name)}
              >
                {name === "inbox"
                  ? `Inbox ${waiting.length}`
                  : name === "day"
                    ? "Timeline"
                    : "Focus"}
                {name === "focus" && timed !== undefined ? (
                  <span className={styles.mono}> {timerText(remainingSeconds(timed))}</span>
                ) : null}
              </button>
            ))}
          </nav>
        </main>
      )}

      {drag === null ? null : (
        <div
          ref={previewRef}
          className={styles.preview}
          style={{ width: Math.min(drag.width, 280) }}
          aria-hidden="true"
        >
          <span className={styles.blockTitle}>
            <Square category={drag.task.category} />
            <span>{drag.task.title}</span>
          </span>
          <span className={styles.blockSpan}>
            {target === null
              ? drag.target === null
                ? lengthText(drag.task.minutes)
                : "Inbox"
              : spanText(target.start, drag.task.minutes)}
          </span>
        </div>
      )}

      <Notices tide={tide} styles={styles} />
      <TaskDialog
        tide={tide}
        editing={editing}
        onClose={() => setEditing(null)}
        styles={styles}
        theme={styles["theme"] ?? ""}
        waitingLabel="In the inbox"
        marker={(category) => <Square category={category} />}
      />
    </div>
  )
}
