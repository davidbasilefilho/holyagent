"use client"

import { Button } from "@base-ui/react/button"
import { Progress } from "@base-ui/react/progress"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarPlus,
  IconCheck,
  IconCircleDotted,
  IconListDetails,
  IconMinus,
  IconMoon,
  IconPlayerStop,
  IconPlus,
  IconRings,
  IconStack2,
  IconTargetArrow,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { type CategoryId, CATEGORY_NAME, DAY_END, HOURS, type Task, TODAY } from "../../tide/data"
import {
  CATEGORY_ICON,
  FastForward,
  Hidden,
  IconButton,
  NoticeLine,
  PlacingBar,
  Scroll,
  taskActions,
  TaskMenu,
  useHashView,
  useTaskMenu,
  useTimerControls,
} from "../../tide/parts"
import { type DaySummary, type Planner, usePlanner, weekTotals } from "../../tide/planner"
import { TaskDialog, useTaskDialog } from "../../tide/task-dialog"
import { amount, clock, countdown, progress, remaining, span, spokenSpan } from "../../tide/time"
import { usePlacing } from "../../tide/use-placing"
import { angleOf, arc, minuteOf, nearestTurn, RING, sector, SIZE, turnTo } from "./dial"

import styles from "./nocturne.module.css"

const WORDS = { schedule: "Place on the ring", back: "Take off the ring" }

const Mark = ({
  category,
  done = false,
}: {
  readonly category: CategoryId
  readonly done?: boolean
}) => {
  const Icon = done ? IconCheck : CATEGORY_ICON[category]
  return (
    <span className={styles.mark} data-category={category}>
      <Icon size={18} stroke={1.75} aria-hidden="true" />
    </span>
  )
}

/** What the middle of the ring says: where a task would land, or the time left on the one in focus. */
function Readout({ planner }: { readonly planner: Planner }) {
  const { focusTask, placing, placingTask, dispatch, minute } = planner
  const { main, active, label, Icon, toggle, stop } = useTimerControls(planner)
  if (placing !== null && placingTask !== undefined) {
    const { start, blockedBy } = placing
    return (
      <div className={styles.readout} data-blocked={blockedBy !== null}>
        <p className={styles.subject}>{placingTask.title}</p>
        <p className={styles.numeral}>{start === null ? "--:--" : clock(start)}</p>
        <p className={styles.under}>
          {start === null
            ? "Drop it on the ring"
            : blockedBy === null
              ? `until ${clock(start + placingTask.duration)}`
              : `Taken by ${blockedBy}`}
        </p>
        {placing.held ? null : (
          <PlacingBar
            planner={planner}
            className={styles.placing}
            earlier={<IconMinus size={20} aria-hidden="true" />}
            later={<IconPlus size={20} aria-hidden="true" />}
          />
        )}
      </div>
    )
  }
  if (focusTask === undefined)
    return (
      <div className={styles.readout}>
        <p className={styles.numeral}>{clock(minute)}</p>
        <p className={styles.under}>Nothing is left for today</p>
      </div>
    )
  const spent = remaining(focusTask) === 0 && !focusTask.done
  const left = countdown(remaining(focusTask))
  const minutes = Math.floor(focusTask.focused / 60)
  return (
    <div className={styles.readout}>
      <p className={styles.subject}>{focusTask.title}</p>
      <p className={styles.numeral} data-long={left.length > 5}>
        {left}
        <Hidden> left</Hidden>
      </p>
      <Progress.Root
        className={styles.under}
        value={minutes}
        max={focusTask.duration}
        getAriaValueText={() => `${minutes} of ${focusTask.duration} minutes focused`}
        aria-label={`Focus on ${focusTask.title}`}
      >
        {focusTask.done ? "done, " : "left, "}
        {minutes} of {focusTask.duration} min focused
      </Progress.Root>
      <div className={styles.controls}>
        <Button
          ref={main}
          className={styles.primary}
          disabled={focusTask.done}
          onClick={spent ? () => dispatch({ type: "toggleDone", id: focusTask.id }) : toggle}
        >
          {spent || focusTask.done ? (
            <IconCheck size={20} aria-hidden="true" />
          ) : (
            <Icon size={20} aria-hidden="true" />
          )}
          {focusTask.done ? "Done" : spent ? "Mark done" : label}
        </Button>
        {active ? (
          <>
            <IconButton
              className={styles.round}
              theme={styles.theme}
              label="Stop the timer"
              onClick={stop}
            >
              <IconPlayerStop size={20} aria-hidden="true" />
            </IconButton>
            <FastForward planner={planner} className={styles.round} theme={styles.theme} />
          </>
        ) : null}
        {spent ? (
          <Button
            className={styles.secondary}
            onClick={() => dispatch({ type: "extend", id: focusTask.id })}
          >
            <IconPlus size={20} aria-hidden="true" /> 15 min
          </Button>
        ) : null}
      </div>
    </div>
  )
}

/** One of the seven rings: filled to the share of the plan that was focused. */
function DayRing({ day, order }: { readonly day: DaySummary; readonly order: number }) {
  const share = day.planned === 0 ? 0 : Math.min(1, day.focused / day.planned)
  return (
    <Toggle className={styles.dayRing} value={day.id}>
      <span className={styles.small}>
        <svg viewBox="-60 -60 120 120" aria-hidden="true">
          <circle className={styles.smallTrack} r="48" />
          <circle
            className={styles.smallFill}
            r="48"
            pathLength={1}
            strokeDasharray={`${share} 1`}
            transform="rotate(-90)"
            style={{ "--order": order } as CSSProperties}
          />
        </svg>
        <span className={styles.share}>{Math.round(share * 100)}%</span>
      </span>
      <span className={styles.dayName}>{day.today ? "Today" : `${day.short} ${day.date}`}</span>
      <span className={styles.daySum}>
        {amount(day.focused)}
        <br />
        of {amount(day.planned)}
      </span>
    </Toggle>
  )
}

function Week({ planner }: { readonly planner: Planner }) {
  const { week } = planner
  const [chosen, setChosen] = useState("sun")
  const totals = weekTotals(week)
  const day = week.find(({ id }) => id === chosen)
  return (
    <div className={styles.week}>
      <p className={styles.weekSum}>
        <strong>{amount(totals.focused)}</strong> focused of {amount(totals.planned)} planned,{" "}
        {TODAY.weekSpan}. {totals.done} of {totals.total} tasks done.
      </p>
      <ToggleGroup
        className={styles.rings}
        aria-label="Days of the week"
        value={[chosen]}
        onValueChange={([next]) => {
          if (next !== undefined) setChosen(next)
        }}
      >
        {week.map((entry, index) => (
          <DayRing key={entry.id} day={entry} order={index} />
        ))}
      </ToggleGroup>
      {day === undefined ? null : (
        <section key={day.id} className={styles.dayDetail} aria-labelledby="night-day">
          <h2 id="night-day" className={styles.heading}>
            {day.name} {day.date}
            <span>
              {day.done} of {day.total} done
            </span>
          </h2>
          <ul className={styles.dayTasks}>
            {day.tasks.map((task) => (
              <li key={task.id} data-done={task.done}>
                <Mark category={task.category} done={task.done} />
                <span className={styles.dayTitle}>
                  {task.title}
                  <Hidden>{task.done ? ", done" : ", not done"}</Hidden>
                </span>
                <span className={styles.dayWhen}>{span(task.start ?? 0, task.duration)}</span>
                <span className={styles.dayAmount}>
                  {Math.round(task.focused / 60)} of {task.duration} min
                </span>
                <span className={styles.dayBar} data-category={task.category}>
                  <span style={{ scale: `${progress(task)} 1` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

const PANES = [
  { pane: "waiting", label: "Unscheduled", Icon: IconStack2 },
  { pane: "details", label: "Selected", Icon: IconTargetArrow },
  { pane: "agenda", label: "Agenda", Icon: IconListDetails },
] as const
type Pane = (typeof PANES)[number]["pane"]

/** Vision 3, Nocturne: the waking hours are a ring, and a task is an arc on it. */
export function Nocturne() {
  const planner = usePlanner({ strict: true, selectedId: "talk" })
  const { dispatch, placing, placingTask, running, session, minute, now, waiting } = planner
  const { selected, scheduled, today } = planner
  const dialog = useTaskDialog()
  const menu = useTaskMenu()
  const [view, show] = useHashView(["day", "week"], "day")
  const [pane, setPane] = useState<Pane>("waiting")
  const [hovered, setHovered] = useState<string | null>(null)
  const dial = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)

  // Selecting a task turns the ring so it sits at the top, by the shorter way round.
  const [turn, setTurn] = useState(() => (selected === undefined ? 0 : turnTo(selected)))
  const settled =
    selected === undefined || selected.start === null ? turn : nearestTurn(turn, turnTo(selected))
  if (settled !== turn) setTurn(settled)

  /** The moment under a point of the ring, or null in its middle and beyond its labels. */
  const minuteAt = ({ x, y }: { x: number; y: number }, box: DOMRect) => {
    const across = ((x - box.left) / box.width - 0.5) * SIZE
    const down = ((y - box.top) / box.height - 0.5) * SIZE
    const radius = Math.hypot(across, down)
    return radius < RING.inner - 24 || radius > SIZE / 2 + 12 ? null : minuteOf(across, down, turn)
  }
  const { grab, ghost, lifted, overTray } = usePlacing({
    planner,
    surface: dial,
    tray: list,
    anchor: "middle",
    minuteAt,
  })

  const pick = (task: Task) => () => {
    dispatch({ type: "select", id: task.id })
    setPane("details")
  }

  // The whole arc answers a pointer; its badge is the button for the keyboard and a screen reader.
  useEffect(() => {
    const element = dial.current
    if (element === null) return undefined
    const taskAt = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("button") !== null) return
      const box = element.getBoundingClientRect()
      const across = ((event.clientX - box.left) / box.width - 0.5) * SIZE
      const down = ((event.clientY - box.top) / box.height - 0.5) * SIZE
      const radius = Math.hypot(across, down)
      if (radius < RING.inner || radius > RING.outer) return
      const moment = minuteOf(across, down, turn)
      return scheduled.find(
        ({ start, duration }) => start !== null && moment >= start && moment < start + duration,
      )
    }
    const down = (event: PointerEvent) => {
      const task = taskAt(event)
      if (task !== undefined) grab(task.id)(event)
    }
    const click = (event: MouseEvent) => {
      const task = taskAt(event)
      if (task !== undefined) pick(task)()
    }
    const hover = (event: PointerEvent) =>
      setHovered(event.pointerType === "mouse" ? (taskAt(event)?.id ?? null) : null)
    const leave = () => setHovered(null)
    element.addEventListener("pointerdown", down)
    element.addEventListener("click", click)
    element.addEventListener("pointermove", hover)
    element.addEventListener("pointerleave", leave)
    return () => {
      element.removeEventListener("pointerdown", down)
      element.removeEventListener("click", click)
      element.removeEventListener("pointermove", hover)
      element.removeEventListener("pointerleave", leave)
    }
  })

  const lift = planner.tasks.find(({ id }) => id === lifted)
  const spin = (angle: number) => ({ "--angle": `${angle + turn}deg` }) as CSSProperties
  const upright = (angle: number, away: number): CSSProperties =>
    ({ ...spin(angle), "--away": away / SIZE }) as CSSProperties
  const preview =
    placing === null || placing.start === null || placingTask === undefined
      ? null
      : sector(angleOf(placing.start) + 0.4, angleOf(placing.start + placingTask.duration) - 0.4)

  return (
    <div className={`${styles.theme} ${styles.page}`} data-pane={pane}>
      <header className={styles.header}>
        <h1 className={styles.today}>
          {TODAY.weekday} <span>{`${TODAY.date} ${TODAY.month}`}</span>
        </h1>
        <nav aria-label="Views">
          <ToggleGroup
            className={styles.switch}
            value={[view]}
            onValueChange={([next]) => {
              if (next === "day" || next === "week") show(next)
            }}
          >
            <Toggle className={styles.tab} value="day">
              <IconCircleDotted size={20} stroke={1.75} aria-hidden="true" /> Day
            </Toggle>
            <Toggle className={styles.tab} value="week">
              <IconRings size={20} stroke={1.75} aria-hidden="true" /> Week
            </Toggle>
          </ToggleGroup>
        </nav>
        <Button className={styles.secondary} onClick={dialog.add}>
          <IconPlus size={20} aria-hidden="true" /> Add task
        </Button>
      </header>

      <main className={styles.main}>
        <div className={styles.view} data-on={view === "day"}>
          <div className={styles.day}>
            <section
              ref={list}
              className={styles.side}
              data-part="waiting"
              data-over={overTray}
              aria-labelledby="night-waiting"
            >
              <h2 id="night-waiting" className={styles.heading}>
                Unscheduled <span>{waiting.length}</span>
              </h2>
              <Scroll theme={styles.theme}>
                {waiting.length === 0 ? (
                  <p className={styles.quiet}>Every task has its place on the ring.</p>
                ) : (
                  <ul className={styles.list}>
                    {waiting.map((task) => (
                      <li key={task.id} className={styles.row} data-done={task.done}>
                        <Button
                          className={styles.item}
                          data-task={task.id}
                          data-lifted={placing?.taskId === task.id}
                          aria-pressed={selected?.id === task.id}
                          onPointerDown={grab(task.id)}
                          onContextMenu={menu.openAt(task.id)}
                          onClick={pick(task)}
                        >
                          <Mark category={task.category} done={task.done} />
                          <span className={styles.itemTitle}>{task.title}</span>
                          <Hidden>
                            {`, ${CATEGORY_NAME[task.category]}${task.done ? ", done" : ""},`}
                          </Hidden>
                          <span className={styles.itemMeta}>{amount(task.duration)}</span>
                        </Button>
                        <IconButton
                          className={styles.round}
                          theme={styles.theme}
                          label={`Place ${task.title} on the ring`}
                          onClick={() => dispatch({ type: "begin", id: task.id, held: false })}
                        >
                          <IconCalendarPlus size={20} stroke={1.75} aria-hidden="true" />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                )}
              </Scroll>
            </section>

            <section className={styles.center} aria-label="The day as a ring">
              <div
                ref={dial}
                className={styles.dial}
                data-hovered={hovered !== null}
                data-loose={placing?.held === false}
              >
                <svg
                  className={styles.wheel}
                  viewBox={`${-SIZE / 2} ${-SIZE / 2} ${SIZE} ${SIZE}`}
                  style={{ rotate: `${turn}deg` }}
                  aria-hidden="true"
                >
                  <path
                    className={styles.track}
                    d={arc(
                      RING.middle,
                      angleOf(HOURS[0] === undefined ? 0 : HOURS[0] * 60),
                      angleOf(DAY_END),
                    )}
                  />
                  {HOURS.map((hour) => (
                    <line
                      key={hour}
                      className={styles.tick}
                      y1={-RING.outer}
                      y2={-RING.outer + 10}
                      transform={`rotate(${angleOf(hour * 60)})`}
                    />
                  ))}
                  {scheduled.map((task, index) => {
                    const from = angleOf(task.start ?? 0) + 0.35
                    const to = angleOf((task.start ?? 0) + task.duration) - 0.35
                    return (
                      <g
                        key={`${task.id}-${task.start ?? 0}`}
                        className={styles.arc}
                        data-category={task.category}
                        data-done={task.done}
                        data-hovered={hovered === task.id}
                        data-lifted={placing?.taskId === task.id}
                        style={{ "--order": index } as CSSProperties}
                      >
                        <path
                          className={styles.plan}
                          pathLength={1}
                          d={arc(RING.middle, from, to)}
                        />
                        <path
                          className={styles.spent}
                          pathLength={1}
                          strokeDasharray={`${progress(task)} 2`}
                          data-running={session?.taskId === task.id && running}
                          d={arc(RING.middle, from, to)}
                        />
                        {selected?.id === task.id ? (
                          <path className={styles.chosen} d={arc(RING.outer + 7, from, to)} />
                        ) : null}
                      </g>
                    )
                  })}
                  {preview === null ? null : (
                    <path
                      className={styles.preview}
                      data-blocked={placing?.blockedBy !== null}
                      d={preview}
                    />
                  )}
                  <line
                    className={styles.now}
                    y1={-RING.outer - 8}
                    y2={-RING.inner + 8}
                    transform={`rotate(${angleOf(minute)})`}
                  />
                </svg>
                <svg
                  className={styles.wheel}
                  viewBox={`${-SIZE / 2} ${-SIZE / 2} ${SIZE} ${SIZE}`}
                  aria-hidden="true"
                >
                  <circle className={styles.minute} r={RING.inner - 12} pathLength={60} />
                  <g
                    className={styles.hand}
                    data-running={running}
                    data-fast={planner.fast}
                    style={{ rotate: `${now * 6}deg` }}
                  >
                    <line y1={-RING.inner + 2} y2={-RING.inner + 40} />
                    <circle cy={-RING.inner + 12} r="5" />
                  </g>
                </svg>
                <ul className={styles.hours} aria-hidden="true">
                  {HOURS.map((hour) => (
                    <li
                      key={hour}
                      className={styles.spoke}
                      style={upright(angleOf(hour * 60), 292)}
                      data-main={hour % 3 === 0}
                    >
                      <span>{hour}</span>
                    </li>
                  ))}
                  <li className={styles.spoke} style={upright(0, RING.middle)} data-main="true">
                    <span>
                      <IconMoon size={18} stroke={1.75} aria-hidden="true" />
                    </span>
                  </li>
                </ul>
                <Readout planner={planner} />
                <ul className={styles.badges}>
                  {scheduled.map((task) => (
                    <li
                      key={task.id}
                      className={styles.spoke}
                      style={upright(angleOf((task.start ?? 0) + task.duration / 2), RING.middle)}
                    >
                      <Button
                        className={styles.badge}
                        data-category={task.category}
                        data-short={task.duration < 30}
                        data-task={task.id}
                        aria-pressed={selected?.id === task.id}
                        aria-label={`${task.title}, ${CATEGORY_NAME[task.category]}, ${spokenSpan(task.start ?? 0, task.duration)}${task.done ? ", done" : ""}`}
                        onPointerDown={grab(task.id)}
                        onContextMenu={menu.openAt(task.id)}
                        onClick={pick(task)}
                      >
                        <Mark category={task.category} done={task.done} />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
              <NoticeLine planner={planner} className={styles.notice} />
            </section>

            <nav className={styles.panes} aria-label="Lists">
              <ToggleGroup
                className={styles.switch}
                value={[pane]}
                onValueChange={([next]) => {
                  const found = PANES.find((entry) => entry.pane === next)
                  if (found !== undefined) setPane(found.pane)
                }}
              >
                {PANES.map(({ pane: name, label, Icon }) => (
                  <Toggle key={name} className={styles.tab} value={name}>
                    <Icon size={20} stroke={1.75} aria-hidden="true" /> {label}
                  </Toggle>
                ))}
              </ToggleGroup>
            </nav>

            <div className={styles.right}>
              <section className={styles.side} data-part="details" aria-labelledby="night-selected">
                <h2 id="night-selected" className={styles.heading}>
                  Selected
                </h2>
                {selected === undefined ? (
                  <p className={styles.quiet}>Pick a task on the ring or in a list.</p>
                ) : (
                  <div className={styles.details}>
                    <p className={styles.detailTitle}>
                      <Mark category={selected.category} done={selected.done} />
                      {selected.title}
                    </p>
                    <p className={styles.itemMeta}>
                      {CATEGORY_NAME[selected.category]}, {amount(selected.duration)}
                      {selected.start === null
                        ? ", not on the ring yet"
                        : `, ${span(selected.start, selected.duration)}`}
                    </p>
                    <ul className={styles.actions}>
                      {taskActions(planner, selected, WORDS, dialog.edit).map(
                        ({ key, label, Icon, run }) => (
                          <li key={key}>
                            <Button className={styles.action} onClick={run}>
                              <Icon size={20} stroke={1.75} aria-hidden="true" />
                              {label}
                            </Button>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                )}
              </section>
              <section className={styles.side} data-part="agenda" aria-labelledby="night-agenda">
                <h2 id="night-agenda" className={styles.heading}>
                  Agenda{" "}
                  <span>
                    {today.done} of {today.total} done
                  </span>
                </h2>
                <Scroll theme={styles.theme}>
                  {scheduled.length === 0 ? (
                    <p className={styles.quiet}>The ring is empty. Place a task on it.</p>
                  ) : (
                    <ol className={styles.list}>
                      {scheduled.map((task) => (
                        <li key={task.id} className={styles.row} data-done={task.done}>
                          <Button
                            className={styles.item}
                            aria-pressed={selected?.id === task.id}
                            onContextMenu={menu.openAt(task.id)}
                            onClick={pick(task)}
                          >
                            <span className={styles.itemTime}>{clock(task.start ?? 0)}</span>
                            <span className={styles.itemTitle}>{task.title}</span>
                            {task.done ? <Hidden>, done</Hidden> : null}
                            <Mark category={task.category} done={task.done} />
                          </Button>
                        </li>
                      ))}
                    </ol>
                  )}
                </Scroll>
              </section>
            </div>
          </div>
        </div>
        <div className={styles.view} data-on={view === "week"}>
          <Scroll theme={styles.theme}>
            <Week planner={planner} />
          </Scroll>
        </div>
      </main>

      {lift === undefined ? null : (
        <div ref={ghost} className={styles.ghost} data-category={lift.category} aria-hidden="true">
          <Mark category={lift.category} />
        </div>
      )}
      <TaskMenu
        planner={planner}
        menu={menu}
        words={WORDS}
        onEdit={dialog.edit}
        theme={styles.theme}
      />
      <TaskDialog
        planner={planner}
        dialog={dialog}
        theme={styles.theme}
        kindMark={(category) => <Mark category={category} />}
      />
    </div>
  )
}
